import { StateField, type EditorState } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import {
  type App, editorLivePreviewField, MarkdownRenderChild, Menu, type MenuItem, Notice, setIcon, setTooltip,
  type MarkdownPostProcessor, type MarkdownSectionInformation,
} from "obsidian";
import { alignmentChange, isStandaloneImage, readImageAlignment, type ImageAlignment } from "../core/imageAlignment";
import { imageSize, resizableImageAt, resizeImage } from "../core/imageSize";
import { scan } from "../core/scanner";
import { NOTEPIC_ICON_ID } from "./brandIcon";
import { ImageWidthModal } from "./ImageWidthModal";
import { t } from "../i18n";

const ALIGNMENT_ATTRIBUTE = "data-notepic-align";
const IMAGE_EMBED = ".image-embed";
const RESIZE_TOOLBAR_WIDTH = 224;
const ALIGNMENT_ICONS = {
  left: "align-left",
  center: "align-center",
  right: "align-right",
} satisfies Record<ImageAlignment, string>;

const IMAGE_MENU_SECTION = "notepic-image-actions";
const ALIGNMENTS = Object.keys(ALIGNMENT_ICONS) as ImageAlignment[];
const SIZE_STEPS = [
  { action: "shrink", icon: "minus", factor: 0.9 },
  { action: "grow", icon: "plus", factor: 1.1 },
] as const;

function imageMenuGroup(menu: Menu, label: string, icon: string, populate: (group: Menu) => void): void {
  let submenu: Menu | undefined;
  menu.addItem((item) => {
    item.setSection(IMAGE_MENU_SECTION).setTitle(label).setIcon(icon);
    // Obsidian uses this for its own submenus, but older SDK types omit it.
    submenu = (item as MenuItem & { setSubmenu?: () => Menu }).setSubmenu?.();
    if (!submenu) item.setIsLabel(true);
  });
  populate(submenu ?? menu);
}

function layoutMarkerDecorations(state: EditorState): DecorationSet {
  if (!state.field(editorLivePreviewField, false)) return Decoration.none;
  const markers = [];
  const lines = state.doc.iterLines();
  let number = 1;
  for (let line = lines.next(); !line.done; line = lines.next(), number++) {
    if (!readImageAlignment(line.value) || number === state.doc.lines) continue;
    const marker = state.doc.line(number);
    const image = state.doc.line(number + 1);
    if (!isStandaloneImage(image.text) || state.selection.ranges.some(({ from, to }) =>
      from < image.from && to >= marker.from)) continue;
    markers.push(Decoration.replace({ block: true }).range(marker.from, image.from));
  }
  return Decoration.set(markers);
}

const layoutMarkers = StateField.define<DecorationSet>({
  create: layoutMarkerDecorations,
  update(markers, transaction) {
    if (transaction.docChanged || transaction.selection
        || transaction.startState.field(editorLivePreviewField, false)
          !== transaction.state.field(editorLivePreviewField, false)) {
      return layoutMarkerDecorations(transaction.state);
    }
    return markers;
  },
  provide: (field) => EditorView.decorations.from(field),
});

function applyAlignment(element: HTMLElement, alignment?: ImageAlignment): void {
  if (alignment) element.setAttribute(ALIGNMENT_ATTRIBUTE, alignment);
  else element.removeAttribute(ALIGNMENT_ATTRIBUTE);
}

interface ImageControls {
  toolbar: HTMLElement;
  root: HTMLDivElement;
}

function removeControls(controls?: ImageControls): void {
  if (!controls) return;
  controls.toolbar.classList.remove("notepic-tools", "notepic-size-open", "notepic-image-toolbar-start");
  controls.root.remove();
}

class ImageToolbar {
  private observer: MutationObserver;
  private queued = false;
  private destroyed = false;
  private images = new Map<HTMLElement, ImageControls | undefined>();

  private sizeOpenAt?: number;
  private sizeModal?: ImageWidthModal;
  private closeSizeOutside = (event: PointerEvent) => {
    const target = event.target as Element | null;
    if (target?.closest(".notepic-image-layout") && this.view.contentDOM.contains(target)) return;
    this.closeSize();
  };

  private openImageMenu = (event: MouseEvent) => {
    if (!this.view.state.field(editorLivePreviewField, false) || typeof Menu.forEvent !== "function") return;
    const target = event.target as Element | null;
    const element = target?.closest?.<HTMLElement>(IMAGE_EMBED);
    if (!element || !target?.closest(".image-wrapper") || element.closest(".markdown-embed")) return;
    if (!element.querySelector(":scope > .embed-actions")) return;
    const source = this.sourceLine(element);
    if (!source) return;
    const size = this.resizeSource(element);
    if (!source.standalone && !size) return;
    const snapshot = this.view.state.doc;

    // The native image handler and NotePic share the menu for this event.
    // Register during capture so this also works if the widget handles the event itself.
    const menu = Menu.forEvent(event);
    // The desktop system menu drops SVG icons. Use Obsidian's renderer for this menu.
    menu.setUseNativeMenu?.(false);
    menu.addItem((item) => item.setSection(IMAGE_MENU_SECTION)
      .setTitle("NotePic").setIcon(NOTEPIC_ICON_ID).setIsLabel(true));
    const labels = t();
    const onCurrentImage = (action: () => void) => () => {
      if (!this.destroyed && this.view.state.doc === snapshot) action();
    };

    if (source.standalone) {
      const selected = source.previous && readImageAlignment(source.previous.text);
      imageMenuGroup(menu, labels.imageAlignment.menu, "panels-top-left", (group) => {
        for (const alignment of ALIGNMENTS) {
          group.addItem((item) => item.setSection(IMAGE_MENU_SECTION)
            .setTitle(labels.imageAlignment[alignment]).setIcon(ALIGNMENT_ICONS[alignment])
            .setChecked(selected === alignment).onClick(onCurrentImage(() => this.writeAlignment(source, alignment))));
        }
      });
    }
    if (size) {
      imageMenuGroup(menu, labels.imageSize.resize, "scaling", (group) => {
        for (const { action, icon, factor } of SIZE_STEPS) {
          group.addItem((item) => item.setSection(IMAGE_MENU_SECTION)
            .setTitle(labels.imageSize[action]).setIcon(icon)
            .onClick(onCurrentImage(() => this.writeSize(size, size.size.width * factor))));
        }
        group.addItem((item) => item.setSection(IMAGE_MENU_SECTION)
          .setTitle(labels.imageSize.custom).setIcon("ruler")
          .onClick(onCurrentImage(() => this.openCustomWidth(size))));
      });
    }
  };

  constructor(private readonly view: EditorView, private readonly app: App) {
    view.dom.ownerDocument.addEventListener("pointerdown", this.closeSizeOutside, true);
    view.contentDOM.addEventListener("contextmenu", this.openImageMenu, true);
    // Obsidian can fill or replace a widget's toolbar after CodeMirror draws it.
    this.observer = new MutationObserver((changes) => {
      if (changes.some(({ target }) => !(target as Element).closest?.(".notepic-image-layout"))) {
        this.schedule();
      }
    });
    this.observer.observe(view.contentDOM, { childList: true, subtree: true });
    this.schedule();
  }

  update(update: ViewUpdate): void {
    if (this.sizeOpenAt !== undefined && update.docChanged) {
      this.sizeOpenAt = update.changes.mapPos(this.sizeOpenAt, -1);
    }
    if (update.docChanged || update.viewportChanged || update.geometryChanged
        || update.startState.field(editorLivePreviewField, false) !== update.state.field(editorLivePreviewField, false)) {
      this.schedule();
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.observer.disconnect();
    this.view.dom.ownerDocument.removeEventListener("pointerdown", this.closeSizeOutside, true);
    this.view.contentDOM.removeEventListener("contextmenu", this.openImageMenu, true);
    this.sizeModal?.close();
    for (const [image, controls] of this.images) {
      applyAlignment(image);
      removeControls(controls);
    }
    this.images.clear();
  }

  private schedule(): void {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      if (!this.destroyed) this.sync();
    });
  }

  private sourceLine(element: HTMLElement) {
    if (!this.view.contentDOM.contains(element)) return;
    // Use the editor's DOM position, so repeated links resolve to their own lines.
    try {
      const doc = this.view.state.doc;
      const position = this.view.posAtDOM(element);
      const line = doc.lineAt(position);
      const standalone = isStandaloneImage(line.text);
      const ref = resizableImageAt(line.text, position - line.from);
      if (!standalone && !ref) return;
      const previous = line.number > 1 ? doc.line(line.number - 1) : undefined;
      return { line, previous, standalone, ref };
    } catch {
      return;
    }
  }

  private sync(): void {
    const live = this.view.state.field(editorLivePreviewField, false);
    const active = new Set<HTMLElement>();
    if (live) {
      for (const image of this.view.contentDOM.querySelectorAll<HTMLImageElement>("img[src]")) {
        // Transcluded notes render a different file inside this editor.
        if (image.closest(".markdown-embed")) continue;
        const embed = image.closest<HTMLElement>(IMAGE_EMBED);
        const element = embed ?? image;
        const source = this.sourceLine(element);
        if (!source) continue;
        const toolbar = embed?.querySelector<HTMLElement>(":scope > .embed-actions");
        const alignment = source.standalone && source.previous ? readImageAlignment(source.previous.text) : undefined;
        if (!alignment && !toolbar) continue;

        active.add(element);
        applyAlignment(element, alignment);
        let controls = this.images.get(element);
        if (controls?.toolbar !== toolbar || (controls && controls.root.parentElement !== toolbar)) {
          removeControls(controls);
          controls = toolbar ? { toolbar, root: this.addControls(toolbar, element) } : undefined;
        }
        if (controls) {
          const { root, toolbar } = controls;
          const imageBox = image.getBoundingClientRect();
          const viewport = this.view.scrollDOM.getBoundingClientRect();
          toolbar.classList.toggle("notepic-image-toolbar-start",
            imageBox.right - viewport.left < RESIZE_TOOLBAR_WIDTH
            && viewport.right - imageBox.left > imageBox.right - viewport.left);
          const alignmentTrigger = root.querySelector<HTMLButtonElement>(".notepic-image-layout-trigger");
          if (alignmentTrigger) alignmentTrigger.hidden = !source.standalone;
          this.syncSizeControls(root, source.ref ? source.line.from + source.ref.from : undefined);
          for (const button of root.querySelectorAll<HTMLButtonElement>("[data-alignment]")) {
            button.setAttribute("aria-pressed", String(button.dataset.alignment === alignment));
          }
        }
        this.images.set(element, controls);
      }
    }
    for (const [element, controls] of this.images) {
      if (active.has(element)) continue;
      applyAlignment(element);
      removeControls(controls);
      this.images.delete(element);
    }
  }

  private closeSize(): void {
    if (this.sizeOpenAt === undefined) return;
    this.sizeOpenAt = undefined;
    this.schedule();
  }

  private syncSizeControls(root: HTMLElement, position?: number): void {
    const trigger = root.querySelector<HTMLButtonElement>(".notepic-image-size-trigger");
    const actions = root.querySelector<HTMLElement>(".notepic-image-size-choices");
    if (!trigger || !actions) return;
    trigger.hidden = position === undefined;
    const open = position !== undefined && this.sizeOpenAt === position;
    root.parentElement?.classList.toggle("notepic-size-open", open);
    trigger.setAttribute("aria-expanded", String(open));
    actions.hidden = !open;
  }

  private resizeSource(element: HTMLElement) {
    const source = this.sourceLine(element);
    const image = element.querySelector<HTMLImageElement>("img[src]");
    if (!source?.ref || !image) return;
    const bounds = image.getBoundingClientRect();
    const size = imageSize(source.ref, bounds, { width: image.naturalWidth, height: image.naturalHeight });
    if (!size) return;
    return { ref: source.ref, size, from: source.line.from + source.ref.from };
  }

  private writeSize(source: NonNullable<ReturnType<ImageToolbar["resizeSource"]>>, width: number): void {
    const { ref, size, from } = source;
    const insert = resizeImage(ref, size, width);
    if (!insert || insert === ref.originalText) return;
    const changes = this.view.state.changes({ from, to: from + ref.originalText.length, insert });
    this.view.dispatch({ changes, selection: this.view.state.selection.map(changes, 1), userEvent: "input" });
  }

  private openCustomWidth(source: NonNullable<ReturnType<ImageToolbar["resizeSource"]>>): void {
    const snapshot = this.view.state.doc;
    this.closeSize();
    this.sizeModal?.close();
    this.sizeModal = new ImageWidthModal(this.app, source.size.width, (width) => {
      if (this.destroyed || this.view.state.doc !== snapshot) {
        new Notice(t().imageSize.changed);
        return;
      }
      this.writeSize(source, width);
      this.view.focus();
    });
    this.sizeModal.open();
  }

  private writeAlignment(source: NonNullable<ReturnType<ImageToolbar["sourceLine"]>>, alignment: ImageAlignment): void {
    const edit = alignmentChange(source.line, source.previous, alignment);
    if (!edit) return;
    const changes = this.view.state.changes(edit);
    this.view.dispatch({ changes, selection: this.view.state.selection.map(changes, 1), userEvent: "input" });
    this.view.focus();
  }

  private addSizeControls(root: HTMLElement, element: HTMLElement, closeLayout: () => void): void {
    const texts = t().imageSize;
    const makeButton = (parent: HTMLElement, label: string, icon: string) => {
      const button = parent.createEl("button", { type: "button", cls: "clickable-icon" });
      button.setAttribute("aria-label", label);
      setIcon(button, icon);
      setTooltip(button, label);
      return button;
    };
    const trigger = makeButton(root, texts.resize, "scaling");
    trigger.classList.add("notepic-image-size-trigger");
    trigger.hidden = true;
    trigger.setAttribute("aria-expanded", "false");

    const actions = root.createDiv({ cls: "notepic-image-size-choices" });
    actions.hidden = true;
    actions.setAttribute("role", "group");
    actions.setAttribute("aria-label", texts.resize);
    trigger.addEventListener("click", () => {
      const source = this.resizeSource(element);
      if (!source) return;
      const wasOpen = this.sizeOpenAt === source.from;
      closeLayout();
      this.closeSize();
      if (!wasOpen) {
        this.sizeOpenAt = source.from;
        this.syncSizeControls(root, source.from);
      }
    });
    for (const { action, icon, factor } of SIZE_STEPS) {
      const button = makeButton(actions, texts[action], icon);
      button.addEventListener("click", () => {
        const source = this.resizeSource(element);
        if (source) this.writeSize(source, source.size.width * factor);
      });
    }
    const custom = makeButton(actions, texts.custom, "ruler");
    custom.addEventListener("click", () => {
      const source = this.resizeSource(element);
      if (!source) return;
      this.openCustomWidth(source);
    });
  }

  private addControls(toolbar: HTMLElement, element: HTMLElement): HTMLDivElement {
    const texts = t().imageAlignment;
    const doc = toolbar.ownerDocument;
    toolbar.classList.add("notepic-tools");
    const root = toolbar.createDiv({ cls: "notepic-image-layout" });
    const trigger = root.createEl("button", { type: "button", cls: "clickable-icon notepic-image-layout-trigger" });
    trigger.setAttribute("aria-label", texts.layout);
    trigger.setAttribute("aria-expanded", "false");
    setIcon(trigger, "panels-top-left");
    setTooltip(trigger, texts.layout);
    const choices = root.createDiv({ cls: "notepic-image-layout-choices" });
    choices.hidden = true;
    choices.setAttribute("role", "group");
    choices.setAttribute("aria-label", texts.layout);

    const setOpen = (open: boolean) => {
      choices.hidden = !open;
      trigger.setAttribute("aria-expanded", String(open));
    };
    trigger.addEventListener("click", () => {
      this.closeSize();
      setOpen(choices.hidden);
    });
    root.addEventListener("mousedown", (event) => {
      // Preserve the image widget and editor selection while using its controls.
      event.preventDefault();
      event.stopPropagation();
    });
    root.addEventListener("click", (event) => event.stopPropagation());
    root.addEventListener("pointerleave", () => {
      if (!root.contains(doc.activeElement)) setOpen(false);
    });
    root.addEventListener("focusout", (event) => {
      if (!root.contains(event.relatedTarget as Node | null)) setOpen(false);
    });
    root.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      const sizeTrigger = root.querySelector<HTMLButtonElement>('.notepic-image-size-trigger[aria-expanded="true"]');
      if (sizeTrigger) {
        this.closeSize();
        sizeTrigger.focus();
      } else if (!choices.hidden) {
        setOpen(false);
        trigger.focus();
      } else return;
      event.stopPropagation();
    });

    for (const alignment of ALIGNMENTS) {
      const button = choices.createEl("button", { type: "button", cls: "clickable-icon" });
      button.dataset.alignment = alignment;
      button.setAttribute("aria-label", texts[alignment]);
      setIcon(button, ALIGNMENT_ICONS[alignment]);
      setTooltip(button, texts[alignment]);
      button.addEventListener("click", () => {
        const source = this.sourceLine(element);
        if (!source) return;
        setOpen(false);
        this.writeAlignment(source, alignment);
      });
    }

    this.addSizeControls(root, element, () => setOpen(false));
    return root;
  }
}

export function imageAlignmentEditor(app: App) {
  return [layoutMarkers, ViewPlugin.define((view) => new ImageToolbar(view, app))];
}

class PreviewAlignment extends MarkdownRenderChild {
  private observer?: MutationObserver;
  private aligned = new Set<HTMLElement>();
  private alignments: (ImageAlignment | undefined)[];

  constructor(section: HTMLElement, info: MarkdownSectionInformation) {
    super(section);
    const lines = info.text.split(/\r?\n/);
    const source = lines.slice(info.lineStart, info.lineEnd + 1).join("\n");
    const imageRefs = scan(source, { obsidian: true }).filter((ref) => ref.kind !== "ref");
    this.alignments = imageRefs.map((ref) => {
      const lineNumber = info.lineStart + source.slice(0, ref.from).split("\n").length - 1;
      if (lineNumber > 0 && isStandaloneImage(lines[lineNumber])) {
        return readImageAlignment(lines[lineNumber - 1]);
      }
    });
  }

  onload(): void {
    if (!this.alignments.some(Boolean)) return;
    this.observer = new MutationObserver(() => this.sync());
    // Wiki embeds can load their <img> after the Markdown postprocessor runs.
    this.observer.observe(this.containerEl, { childList: true, subtree: true });
    this.sync();
  }

  onunload(): void {
    this.observer?.disconnect();
    for (const element of this.aligned) applyAlignment(element);
    this.aligned.clear();
  }

  private sync(): void {
    const parentEmbed = this.containerEl.closest(".markdown-embed");
    const images = Array.from(this.containerEl.querySelectorAll<HTMLImageElement>("img[src]"))
      .filter((image) => image.closest(".markdown-embed") === parentEmbed);
    for (const element of this.aligned) applyAlignment(element);
    this.aligned.clear();
    // Avoid styling the wrong image if rendering added or removed entries.
    if (images.length !== this.alignments.length) return;
    for (const [index, alignment] of this.alignments.entries()) {
      if (!alignment) continue;
      const element = images[index].closest<HTMLElement>(IMAGE_EMBED) ?? images[index];
      this.aligned.add(element);
      applyAlignment(element, alignment);
    }
  }
}

export const renderImageAlignment: MarkdownPostProcessor = (section, context) => {
  const info = context.getSectionInfo(section);
  if (!info?.text.includes("notepic:align=")) return;
  context.addChild(new PreviewAlignment(section, info));
};

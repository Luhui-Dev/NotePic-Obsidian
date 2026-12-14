import { StateField, type EditorState } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import {
  editorLivePreviewField, MarkdownRenderChild, setIcon, setTooltip,
  type MarkdownPostProcessor, type MarkdownSectionInformation,
} from "obsidian";
import { alignmentChange, isStandaloneImage, readImageAlignment, type ImageAlignment } from "../core/imageAlignment";
import { scan } from "../core/scanner";
import { t } from "../i18n";

const ALIGNMENT_ATTRIBUTE = "data-notepic-align";
const IMAGE_EMBED = ".image-embed";
const ALIGNMENT_ICONS = {
  left: "align-left",
  center: "align-center",
  right: "align-right",
} satisfies Record<ImageAlignment, string>;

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

const imageAlignmentWidgets = ViewPlugin.fromClass(class {
  private observer: MutationObserver;
  private queued = false;
  private destroyed = false;
  private images = new Map<HTMLElement, HTMLDivElement | undefined>();

  constructor(private readonly view: EditorView) {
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
    if (update.docChanged || update.viewportChanged
        || update.startState.field(editorLivePreviewField, false) !== update.state.field(editorLivePreviewField, false)) {
      this.schedule();
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.observer.disconnect();
    for (const [image, controls] of this.images) {
      applyAlignment(image);
      controls?.remove();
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
      const line = doc.lineAt(this.view.posAtDOM(element));
      if (!isStandaloneImage(line.text)) return;
      const previous = line.number > 1 ? doc.line(line.number - 1) : undefined;
      return { line, previous };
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
        const alignment = source.previous && readImageAlignment(source.previous.text);
        if (!alignment && !toolbar) continue;

        active.add(element);
        applyAlignment(element, alignment);
        let controls = this.images.get(element);
        if (controls?.parentElement !== toolbar) {
          controls?.remove();
          controls = toolbar ? this.addControls(toolbar, element) : undefined;
        }
        for (const button of controls?.querySelectorAll<HTMLButtonElement>("[data-alignment]") ?? []) {
          button.setAttribute("aria-pressed", String(button.dataset.alignment === alignment));
        }
        this.images.set(element, controls);
      }
    }
    for (const [element, controls] of this.images) {
      if (active.has(element)) continue;
      applyAlignment(element);
      controls?.remove();
      this.images.delete(element);
    }
  }

  private addControls(toolbar: HTMLElement, element: HTMLElement): HTMLDivElement {
    const texts = t().imageAlignment;
    const doc = toolbar.ownerDocument;
    const root = doc.createElement("div");
    root.className = "notepic-image-layout";
    const trigger = doc.createElement("button");
    trigger.type = "button";
    trigger.className = "clickable-icon notepic-image-layout-trigger";
    trigger.setAttribute("aria-label", texts.layout);
    trigger.setAttribute("aria-expanded", "false");
    setIcon(trigger, "panels-top-left");
    setTooltip(trigger, texts.layout);
    const choices = doc.createElement("div");
    choices.className = "notepic-image-layout-choices";
    choices.hidden = true;
    choices.setAttribute("role", "group");
    choices.setAttribute("aria-label", texts.layout);

    const setOpen = (open: boolean) => {
      choices.hidden = !open;
      trigger.setAttribute("aria-expanded", String(open));
    };
    trigger.addEventListener("click", () => setOpen(choices.hidden));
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
      if (event.key !== "Escape" || choices.hidden) return;
      event.stopPropagation();
      setOpen(false);
      trigger.focus();
    });

    for (const alignment of Object.keys(ALIGNMENT_ICONS) as ImageAlignment[]) {
      const button = doc.createElement("button");
      button.type = "button";
      button.className = "clickable-icon";
      button.dataset.alignment = alignment;
      button.setAttribute("aria-label", texts[alignment]);
      setIcon(button, ALIGNMENT_ICONS[alignment]);
      setTooltip(button, texts[alignment]);
      button.addEventListener("click", () => {
        const source = this.sourceLine(element);
        if (!source) return;
        const edit = alignmentChange(source.line, source.previous, alignment);
        if (edit) {
          const changes = this.view.state.changes(edit);
          this.view.dispatch({
            changes,
            selection: this.view.state.selection.map(changes, 1),
            userEvent: "input",
          });
        }
        setOpen(false);
        this.view.focus();
      });
      choices.append(button);
    }

    root.append(trigger, choices);
    toolbar.append(root);
    return root;
  }
});

export const imageAlignmentEditor = [layoutMarkers, imageAlignmentWidgets];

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

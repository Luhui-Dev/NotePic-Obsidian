import { EditorState, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { App, editorLivePreviewField, Menu } from "obsidian";
import { afterEach, expect, it, vi } from "vitest";
import { t } from "../src/i18n";
import { NOTEPIC_ICON_ID } from "../src/ui/brandIcon";
import { imageAlignmentEditor } from "../src/ui/ImageAlignment";

vi.mock("obsidian", async (load) => {
  const { StateField } = await import("@codemirror/state");
  return {
    ...await load<typeof import("obsidian")>(),
    editorLivePreviewField: StateField.define({ create: () => true, update: (value) => value }),
    Menu: { forEvent: vi.fn() },
    MarkdownRenderChild: class {},
  };
});

class TestMenu {
  items: TestItem[] = [];
  setUseNativeMenu = vi.fn();

  addItem(configure: (item: TestItem) => void) {
    const item = new TestItem();
    configure(item);
    this.items.push(item);
    return this;
  }
}

class TestItem {
  title = "";
  icon?: string;
  submenu?: TestMenu;
  action?: () => void;

  setTitle(title: string) { this.title = title; return this; }
  setSection() { return this; }
  setIsLabel() { return this; }
  setIcon(icon: string) { this.icon = icon; return this; }
  setChecked() { return this; }
  setSubmenu() { return this.submenu = new TestMenu(); }
  onClick(action: () => void) { this.action = action; return this; }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it.each([
  ["local", (width: number) => `![[image.png|${width}]]`],
  ["remote", (width: number) => `![|${width}](https://cdn.example.test/image.svg)`],
] as const)("extends the native %s image menu and resizes the right-clicked occurrence", async (_kind, embedText) => {
  vi.stubGlobal("MutationObserver", class {
    observe() {}
    disconnect() {}
  });
  const first = embedText(100);
  const second = embedText(200);
  const imageStart = first.length + 2;
  const callbacks = new Map<string, (event: MouseEvent) => void>();
  const image = {
    naturalWidth: 600,
    naturalHeight: 300,
    getBoundingClientRect: () => ({ width: 200, height: 100 }),
    closest: (selector: string) => selector === ".image-embed" ? embed : image,
  };
  const embed = {
    closest: () => null,
    querySelector: (selector: string) => selector === "img[src]" ? image : {},
  };
  const view = {
    state: EditorState.create({ doc: first + "\n\n" + second, extensions: [editorLivePreviewField] }),
    dom: { ownerDocument: { addEventListener() {}, removeEventListener() {} } },
    contentDOM: {
      addEventListener: (name: string, callback: (event: MouseEvent) => void) => callbacks.set(name, callback),
      removeEventListener() {},
      contains: () => true,
      querySelectorAll: () => [],
    },
    posAtDOM: () => imageStart,
    dispatch(changes: TransactionSpec) { this.state = this.state.update(changes).state; },
  };
  const [, extension] = imageAlignmentEditor(new App());
  const plugin = (extension as unknown as { create: (view: EditorView) => { destroy(): void } })
    .create(view as unknown as EditorView);
  try {
    const menus = new WeakMap<MouseEvent, TestMenu>();
    vi.mocked(Menu.forEvent).mockImplementation((event) => {
      event.preventDefault();
      let menu = menus.get(event);
      if (!menu) {
        menu = new TestMenu();
        menus.set(event, menu);
      }
      return menu as unknown as Menu;
    });
    const event = { target: image, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    const mouseEvent = event as unknown as MouseEvent;
    callbacks.get("contextmenu")!(mouseEvent);
    expect(Menu.forEvent).toHaveBeenCalledTimes(1);
    expect(Menu.forEvent).toHaveBeenCalledWith(mouseEvent);
    expect(event.defaultPrevented).toBe(true);

    // A trusted event can run microtasks before the image widget receives the same event.
    await Promise.resolve();
    Menu.forEvent(mouseEvent).addItem((item) => item.setTitle("Copy image"));
    const menu = menus.get(mouseEvent)!;

    const labels = t();
    expect(menu.items.map((item) => item.title)).toEqual([
      "NotePic", labels.imageAlignment.menu, labels.imageSize.resize, "Copy image",
    ]);
    expect(menu.setUseNativeMenu).toHaveBeenCalledWith(false);
    expect(menu.items[0].icon).toBe(NOTEPIC_ICON_ID);
    expect(menu.items[1].submenu?.items.map((item) => item.title)).toEqual([
      labels.imageAlignment.left, labels.imageAlignment.center, labels.imageAlignment.right,
    ]);
    const resize = menu.items[2].submenu?.items;
    expect(resize?.map((item) => item.title)).toEqual([
      labels.imageSize.shrink, labels.imageSize.grow, labels.imageSize.custom,
    ]);
    resize?.find((item) => item.title === labels.imageSize.grow)?.action?.();
    expect(view.state.doc.toString()).toBe(first + "\n\n" + embedText(220));
  } finally {
    plugin.destroy();
  }
});

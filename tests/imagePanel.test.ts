import { expect, it, vi } from "vitest";
import { App, TFile, type WorkspaceLeaf } from "obsidian";
import type NotePicOssPlugin from "../src/main";
import { ImagePanelView } from "../src/ui/ImagePanelView";

function file(name: string) {
  return Object.assign(new TFile(), {
    name, path: name, basename: name.split(".")[0], extension: name.split(".")[1],
  });
}

it("follows Canvas, Bases and local images without changing the selected panel tab", async () => {
  const app = new App();
  const canvas = file("board.canvas");
  const base = file("gallery.base");
  const image = file("cover.png");
  const openFile = vi.fn();
  const getLeaf = vi.fn(() => ({ openFile }));
  const events = new Map<string, (file: TFile) => void>();
  const on = (event: string, handler: (file: TFile) => void) => events.set(event, handler);
  let yaml = 'formulas: { cover: image("cover.png") }';
  let damaged = false;
  Object.assign(app.workspace, { on, getLeavesOfType: () => [], getActiveFile: () => canvas, getLeaf });
  Object.assign(app.metadataCache, { on });
  Object.assign(app.vault, {
    on,
    getFiles: () => [canvas, base, image],
    cachedRead: async (f: TFile) => f === base ? yaml : JSON.stringify({ nodes: [
      { type: "file", file: "cover.png" }, { type: "file", file: "note.md" },
      { type: "group", background: "gone.jpg" },
      ...(damaged ? [{ type: "text", text: null }] : []),
    ] }),
    getAbstractFileByPath: (path: string) => [canvas, base, image].find(f => f.path === path) ?? null,
  });

  const rows: string[] = [];
  type ClickModifiers = { ctrlKey?: boolean; metaKey?: boolean };
  const elements = new Map<string, { onclick?: (event?: ClickModifiers) => void; attrs: Record<string, string> }>();
  function element({ text = "", cls = "" } = {}) {
    const index = text ? rows.push(text) - 1 : -1;
    const attrs: Record<string, string> = {};
    const el = {
      attrs,
      style: { setProperty() {} },
      empty() {},
      setAttr(key: string, value: string) { attrs[key] = value; },
      setText(value: string) { rows[index] = value; },
      addClass() {}, createDiv: element, createSpan: element,
      createEl: (tag: string, opts: { text?: string; cls?: string }) => element(opts),
      win: { createEl: () => ({
        naturalWidth: 480, naturalHeight: 240, onload: () => {},
        set src(_value: string) { this.onload(); },
      }) },
      onclick: undefined,
    };
    if (cls) elements.set(cls, el);
    if (text) elements.set(text, el);
    return el;
  }
  const view = new ImagePanelView({} as WorkspaceLeaf, { settings: {} } as NotePicOssPlugin);
  const contentEl = { ...element(), empty() { rows.length = 0; elements.clear(); } };
  Object.assign(view, { app, contentEl });
  await view.onOpen();
  expect(rows).toContain("board · 2 images");
  expect(rows).toContain("missing");
  expect(rows).not.toContain("note.md");
  expect(elements.has("mdoss-panel-row-action")).toBe(false);
  elements.get("cover.png")!.onclick!({});
  expect(getLeaf).toHaveBeenLastCalledWith(false);
  expect(openFile).toHaveBeenLastCalledWith(image);
  elements.get("mdoss-thumb mdoss-panel-thumb mdoss-openable-thumb")!.onclick!({ ctrlKey: true });
  expect(getLeaf).toHaveBeenLastCalledWith("tab");
  expect(openFile).toHaveBeenLastCalledWith(image);
  damaged = true;
  await view.refresh();
  expect(rows).toContain("cover.png");
  expect(rows).toContain("Some references may be missing. Check these files before deleting images: board.canvas");
  damaged = false;
  events.get("file-open")!(base);
  await vi.waitFor(() => expect(rows).toContain("gallery · 1 images"));
  expect(rows).toContain("cover.png");
  yaml = "views: []";
  events.get("modify")!(base);
  await vi.waitFor(() => expect(rows).toContain("gallery · 0 images"));
  expect(rows).not.toContain("cover.png");

  for (const ext of ["html", "htm", "mdx", "markdown"]) {
    events.get("file-open")!(file("example." + ext));
    expect(rows).toContain("Open a local image, Markdown note (.md), canvas (.canvas), or base (.base).");
    expect(rows.join(" ")).not.toMatch(/html|htm|mdx|\.markdown/i);
  }

  image.stat.size = 1024;
  yaml = 'formulas: { cover: image("cover.png") }';
  events.get("file-open")!(image);
  await vi.waitFor(() => expect(rows).toContain("Referenced by 2 files"));
  expect(rows).toEqual(expect.arrayContaining([
    "cover.png", "File size: 1.0 KB", "Dimensions: 480 × 240 px", "2 refs", "board.canvas", "gallery.base",
  ]));
  expect(elements.has("mdoss-asset-reference-toggle")).toBe(false);
  expect(elements.get("Current note")?.attrs["aria-pressed"]).toBe("true");
  elements.get("mdoss-asset-reference")!.onclick!({ metaKey: true });
  expect(getLeaf).toHaveBeenLastCalledWith("tab");
  expect(openFile).toHaveBeenLastCalledWith(base);

  elements.get("All assets")?.onclick?.();
  await vi.waitFor(() => expect(rows).toContain("No images match this filter."));
  elements.get("All")!.onclick!();
  expect(rows).toContain("board.canvas");
  expect(rows).not.toContain("gallery.base");
  const toggle = elements.get("mdoss-asset-reference-toggle")!;
  expect(toggle.attrs["aria-expanded"]).toBe("false");
  toggle.onclick!();
  expect(rows).toContain("gallery.base");
  expect(toggle.attrs["aria-expanded"]).toBe("true");
  elements.get("mdoss-name mdoss-openable-text")!.onclick!({ ctrlKey: true });
  expect(getLeaf).toHaveBeenLastCalledWith("tab");
  expect(openFile).toHaveBeenLastCalledWith(image);
  elements.get("mdoss-thumb mdoss-panel-thumb")!.onclick!({ metaKey: true });
  expect(getLeaf).toHaveBeenLastCalledWith("tab");
  expect(openFile).toHaveBeenLastCalledWith(image);
  const assetsTab = elements.get("All assets");
  events.get("file-open")!(base);
  expect(elements.get("All assets")).toBe(assetsTab);
  expect(assetsTab?.attrs["aria-pressed"]).toBe("true");
  yaml = "views: []";
  elements.get("Current note")?.onclick?.();
  await vi.waitFor(() => expect(rows).toContain("gallery · 0 images"));

  events.get("file-open")!(file("unused.svg"));
  await vi.waitFor(() => expect(rows).toContain("no refs"));
});

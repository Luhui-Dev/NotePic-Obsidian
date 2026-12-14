import { expect, it, vi } from "vitest";
import { App, TFile, type WorkspaceLeaf } from "obsidian";
import type NotePicOssPlugin from "../src/main";
import { ImagePanelView } from "../src/ui/ImagePanelView";

function file(name: string) {
  return Object.assign(new TFile(), {
    name, path: name, basename: name.split(".")[0], extension: name.split(".")[1],
  });
}

it("shows read-only Canvas and Bases rows, updates on save and opens local images", async () => {
  const app = new App();
  const canvas = file("board.canvas");
  const base = file("gallery.base");
  const image = file("cover.png");
  const openFile = vi.fn();
  const events = new Map<string, (file: TFile) => void>();
  const on = (event: string, handler: (file: TFile) => void) => events.set(event, handler);
  let yaml = 'formulas: { cover: image("cover.png") }';
  Object.assign(app.workspace, { on, getLeavesOfType: () => [], getActiveFile: () => canvas, getLeaf: () => ({ openFile }) });
  Object.assign(app.metadataCache, { on });
  Object.assign(app.vault, {
    on,
    cachedRead: async (f: TFile) => f === base ? yaml : JSON.stringify({ nodes: [
      { type: "file", file: "cover.png" }, { type: "file", file: "note.md" },
      { type: "group", background: "gone.jpg" },
    ] }),
    getAbstractFileByPath: (path: string) => path === image.path ? image : null,
  });

  const rows: string[] = [];
  const elements = new Map<string, { onclick?: () => void }>();
  function element({ text = "", cls = "" } = {}) {
    if (text) rows.push(text);
    const el = {
      empty() { rows.length = 0; elements.clear(); },
      setAttr() {}, addClass() {}, createDiv: element, createSpan: element,
      createEl: (tag: string, opts: { text?: string; cls?: string }) => element(opts),
      onclick: undefined,
    };
    elements.set(cls, el);
    return el;
  }
  const view = new ImagePanelView({} as WorkspaceLeaf, { settings: {} } as NotePicOssPlugin);
  Object.assign(view, { app, contentEl: element() });
  await view.onOpen();
  expect(rows).toContain("board · 2 images");
  expect(rows).toContain("missing");
  expect(rows).not.toContain("note.md");
  expect(elements.has("mdoss-panel-row-action")).toBe(false);
  elements.get("mdoss-name")?.onclick?.();
  elements.get("mdoss-thumb mdoss-panel-thumb mdoss-openable-thumb")?.onclick?.();
  expect(openFile).toHaveBeenCalledWith(image);
  events.get("file-open")!(base);
  await vi.waitFor(() => expect(rows).toContain("gallery · 1 images"));
  expect(rows).toContain("cover.png");
  yaml = "views: []";
  events.get("modify")!(base);
  await vi.waitFor(() => expect(rows).toContain("gallery · 0 images"));
  expect(rows).not.toContain("cover.png");

  for (const ext of ["html", "htm", "mdx", "markdown", "png"]) {
    events.get("file-open")!(file("example." + ext));
    expect(rows).toContain("To view images, open a Markdown note (.md), canvas (.canvas), or base (.base).");
    expect(rows.join(" ")).not.toMatch(/html|htm|mdx|\.markdown/i);
  }
});

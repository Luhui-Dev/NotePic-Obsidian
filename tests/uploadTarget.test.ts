import { App, MarkdownView, TFile, type WorkspaceLeaf } from "obsidian";
import { expect, it, vi } from "vitest";
import { scanNote, uploadSelected } from "../src/core/pipeline";
import NotePicOssPlugin from "../src/main";
import { ImagePanelView } from "../src/ui/ImagePanelView";

vi.mock("../src/ui/ImageAlignment", () => ({}));
vi.mock("../src/ui/ProgressNotice", () => ({
  ProgressNotice: class { finish() {} hide() {} },
}));
vi.mock("../src/core/pipeline", async (load) => ({
  ...await load<typeof import("../src/core/pipeline")>(),
  uploadSelected: vi.fn(),
}));

const local = "![[demo.png]]";
const url = "https://example.invalid/upload.png";

function setup() {
  const app = new App();
  const file = (path: string) => Object.assign(new TFile(), { path, extension: path.split(".").pop() });
  const a = file("A.md"), b = file("B.md"), image = file("demo.png");
  const files = new Map([a, b, image].map(f => [f.path, f]));
  const notes = new Map([[a, local], [b, local]]);
  const process = vi.fn(async (f: TFile, edit: (s: string) => string) => notes.set(f, edit(notes.get(f)!)));
  const trashFile = vi.fn();
  Object.assign(app, { fileManager: { trashFile } });
  Object.assign(app.vault, {
    getAbstractFileByPath: (path: string) => files.get(path),
    process,
    read: async (f: TFile) => notes.get(f),
    cachedRead: async (f: TFile) => notes.get(f),
  });
  Object.assign(app.metadataCache, { getFirstLinkpathDest: () => image });
  function view(f: TFile) {
    const v: MarkdownView = Object.create(MarkdownView.prototype);
    return Object.assign(v, { file: f, editor: {
      getValue: () => notes.get(v.file!),
      offsetToPos: (ch: number) => ({ line: 0, ch }),
      transaction: vi.fn(({ changes }) => notes.set(v.file!, changes[0].text)),
    } });
  }
  const tab = view(a);
  const leaves = [{ view: tab }];
  Object.assign(app.workspace, { getLeavesOfType: () => leaves });
  const plugin: NotePicOssPlugin = Object.assign(Object.create(NotePicOssPlugin.prototype), {
    app, settings: { panelDeleteLocalAfterUpload: true }, requireConfigured: () => ({}),
  });
  const items = scanNote(app, a, local, { obsidian: true });
  vi.mocked(uploadSelected).mockImplementationOnce(async () => ({
    results: [{ ref: items[0].ref, status: "uploaded", newUrl: url }],
    stats: { found: 1, uploaded: 1, skipped: 0, failed: 0 },
  }));
  return { app, plugin, items, notes, tab, leaves, view, files, a, b, image, process, trashFile };
}

it.each([local, "unrelated text"])("writes to the closed source after switching to %s", async (other) => {
  const { plugin, items, notes, tab, a, b, process } = setup();
  notes.set(b, other);
  const upload = plugin.runUpload(a, items);
  tab.file = b;
  await upload;
  expect(notes.get(b)).toBe(other);
  expect(notes.get(a)).toContain(url);
  expect(process).toHaveBeenCalledOnce();
});

it("preserves undo in another tab that still has the original open", async () => {
  const { plugin, items, tab, leaves, view, a, b, process } = setup();
  const other = view(a);
  leaves.push({ view: other });
  const upload = plugin.runUpload(a, items);
  tab.file = b;
  await upload;
  expect(other.editor.transaction).toHaveBeenCalledOnce();
  expect(tab.editor.transaction).not.toHaveBeenCalled();
  expect(process).not.toHaveBeenCalled();
});

it("uses the source editor if the note is reopened during upload", async () => {
  const { plugin, items, tab, leaves, view, a, b, process } = setup();
  const upload = plugin.runUpload(a, items);
  tab.file = b;
  const reopened = view(a);
  leaves.push({ view: reopened });
  await upload;
  expect(reopened.editor.transaction).toHaveBeenCalledOnce();
  expect(tab.editor.transaction).not.toHaveBeenCalled();
  expect(process).not.toHaveBeenCalled();
});

it("does not update a new note created at the deleted source path", async () => {
  const { plugin, items, tab, files, a, process } = setup();
  const upload = plugin.runUpload(a, items);
  files.set(a.path, Object.assign(new TFile(), { path: a.path }));
  expect(await upload).toBeNull();
  expect(tab.editor.transaction).not.toHaveBeenCalled();
  expect(process).not.toHaveBeenCalled();
});

function batch() {
  const state = setup();
  const { plugin, app, a, items } = state;
  const panel = new ImagePanelView({} as WorkspaceLeaf, plugin);
  Object.assign(items[0], { __mdossKey: "demo" });
  Object.assign(panel, { app, currentFile: a, items, render: vi.fn(), rescan: vi.fn() });
  panel["checked"].add("demo");
  return { ...state, panel };
}

it("keeps the local image if the original reference has changed", async () => {
  const { panel, notes, a, trashFile } = batch();
  const upload = panel["uploadSelectedItems"]();
  notes.set(a, "new text");
  await upload;
  expect(notes.get(a)).toBe("new text");
  expect(trashFile).not.toHaveBeenCalled();
});

it("does not trash files when the original note was deleted", async () => {
  const { panel, files, a, trashFile, process } = batch();
  const upload = panel["uploadSelectedItems"]();
  files.delete(a.path);
  await upload;
  expect(process).not.toHaveBeenCalled();
  expect(trashFile).not.toHaveBeenCalled();
});

it("keeps files with an unselected reference in the original batch", async () => {
  const { panel, items, tab, app, notes, a, b, trashFile } = batch();
  notes.set(a, local + "\n" + local);
  const second = scanNote(app, a, notes.get(a)!, { obsidian: true })[1];
  items.push(Object.assign(second, { __mdossKey: "second" }));
  const upload = panel["uploadSelectedItems"]();
  tab.file = b;
  // The second reference disappears before the write. Its upload was never requested.
  notes.set(a, local);
  await panel["onActiveFileChange"](b);
  await upload;
  expect(trashFile).not.toHaveBeenCalled();
});

it("leaves a new note's busy row alone after a single upload", async () => {
  const { panel, items, tab, b } = batch();
  const upload = panel["uploadSingle"](items[0]);
  tab.file = b;
  await panel["onActiveFileChange"](b);
  panel["busyItems"].add("demo");
  await upload;
  expect(panel["busyItems"].has("demo")).toBe(true);
  expect(panel["rescan"]).toHaveBeenCalledOnce();
});

it("does not delete an image still referenced after the upload", async () => {
  const { panel, notes, a, b, tab, trashFile } = batch();
  const upload = panel["uploadSelectedItems"]();
  tab.file = b;
  notes.set(a, local + "\n" + local);
  await panel["onActiveFileChange"](b);
  await upload;
  expect(trashFile).not.toHaveBeenCalled();
});

it("does not clear another note's selection or upload state", async () => {
  const { panel, tab, b, image, trashFile } = batch();
  const upload = panel["uploadSelectedItems"]();
  tab.file = b;
  await panel["onActiveFileChange"](b);
  panel["checked"].add("demo");
  panel["busyItems"].add("demo");
  await upload;
  expect(panel["checked"].has("demo")).toBe(true);
  expect(panel["busyItems"].has("demo")).toBe(true);
  expect(panel["rescan"]).toHaveBeenCalledOnce();
  expect(trashFile).toHaveBeenCalledWith(image);
});

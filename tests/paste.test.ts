import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App, type Editor, type PluginManifest } from "obsidian";
import { DEFAULT_SETTINGS } from "../src/settings";
import NotePicOssPlugin from "../src/main";
import { compressImage } from "../src/core/compressor";

vi.mock("../src/core/compressor", () => ({ compressImage: vi.fn() }));
vi.mock("../src/ui/ImageAlignment", () => ({ imageAlignmentEditor: () => [], renderImageAlignment: vi.fn() }));

// Exercise the actual workspace listener, including synchronous cancellation.
const app = new App();
const plugin = new NotePicOssPlugin(app, {} as PluginManifest);
let paste: (event: ClipboardEvent, editor: Editor, info: { file: { extension: string } }) => void | Promise<void>;
beforeAll(async () => {
  Object.assign(app.workspace, {
    getLeavesOfType: () => [],
    on(name: string, listener: typeof paste) {
      if (name === "editor-paste") paste = listener;
    },
  });
  Object.assign(plugin, {
    app, loadData: async () => null, registerEvent() {}, addSettingTab() {}, registerEditorExtension() {},
    registerMarkdownPostProcessor() {}, registerView() {}, addCommand() {},
    addRibbonIcon: () => ({ setAttribute() {} }),
  });
  await plugin.onload();
});

const image = () => new File(["abc"], "image.png", { type: "image/png" });

function setup(files = [image()]) {
  const doc = { text: "selected" };
  const editor = {
    getSelection: () => doc.text,
    getValue: () => doc.text,
    replaceSelection: (text: string) => { doc.text = text; },
    offsetToPos: (offset: number) => offset,
    replaceRange: (text: string, from: number, to: number) => {
      doc.text = doc.text.slice(0, from) + text + doc.text.slice(to);
    },
  } as unknown as Editor;
  const event = {
    preventDefault: vi.fn(),
    clipboardData: { files, items: [] as { kind: string; getAsFile: () => File }[] },
    defaultPrevented: false,
  };
  const upload = vi.fn(async (_bytes: Uint8Array, ext: string) => "https://cdn/a" + ext);
  const options = { ...DEFAULT_SETTINGS, uploadOnPaste: true, quality: 71 };
  const getUploader = vi.fn((): { upload: typeof upload } | null => ({ upload }));
  const run = (extension = "md") => {
    Object.assign(plugin, { settings: options, requireConfigured: getUploader });
    return paste(event as unknown as ClipboardEvent, editor, { file: { extension } });
  };
  return { doc, event, upload, options, getUploader, run };
}

describe("pasteImages", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("defaults to off and ignores text, other files and handled pastes", async () => {
    expect(DEFAULT_SETTINGS.uploadOnPaste).toBe(false);
    const off = setup();
    off.options.uploadOnPaste = false;
    const handled = setup();
    handled.event.defaultPrevented = true;
    for (const test of [off, handled, setup([]), setup([new File(["text"], "a.txt")])]) {
      await test.run();
      expect(test.event.preventDefault).not.toHaveBeenCalled();
      expect(test.getUploader).not.toHaveBeenCalled();
    }
  });

  it("leaves unsupported editors alone and accepts clipboard items without a file list", async () => {
    const { event, run, options, upload } = setup([]);
    event.clipboardData.items.push({ kind: "file", getAsFile: image });
    options.compress = false;
    await run("canvas");
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
    await run("md");
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(upload).toHaveBeenCalledOnce();
  });

  it("prevents native paste synchronously and uses compressed bytes at the original location", async () => {
    const { run, doc, event, upload } = setup();
    const bytes = new Uint8Array([1]);
    vi.mocked(compressImage).mockResolvedValue({ bytes, ext: ".webp" });
    const pending = run();
    expect(event.preventDefault).toHaveBeenCalledOnce();
    doc.text = "before " + doc.text + " after";
    await pending;
    expect(compressImage).toHaveBeenCalledWith(new Uint8Array([97, 98, 99]), ".png", 71);
    expect(upload).toHaveBeenCalledWith(bytes, ".webp");
    expect(doc.text).toBe("before ![](https://cdn/a.webp) after");
  });

  it("keeps successful images in clipboard order with compression disabled", async () => {
    const { run, doc, options, upload } = setup([image(), image(), new File(["x"], "b.JPG")]);
    options.compress = false;
    upload.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve("https://cdn/1"), 10)))
      .mockRejectedValueOnce(new Error("offline"));
    await run();
    expect(compressImage).not.toHaveBeenCalled();
    expect(doc.text).toBe("![](https://cdn/1)\n![](https://cdn/a.jpg)");
  });

  it("preserves selected text on failure and never falls back to native paste", async () => {
    const missing = setup();
    missing.getUploader.mockReturnValue(null);
    const failed = setup();
    vi.mocked(compressImage).mockRejectedValue(new Error("codec"));
    failed.upload.mockRejectedValue(new Error("offline"));
    for (const test of [missing, failed]) {
      await test.run();
      expect(test.event.preventDefault).toHaveBeenCalledOnce();
      expect(test.doc.text).toBe("selected");
    }
    expect(failed.upload).toHaveBeenCalledWith(new Uint8Array([97, 98, 99]), ".png");
  });

  it("blocks mixed files and unsupported image formats without creating attachments", async () => {
    for (const files of [[image(), new File(["x"], "a.txt")], [new File(["x"], "a.heic", { type: "image/heic" })]]) {
      const test = setup(files);
      await test.run();
      expect(test.event.preventDefault).toHaveBeenCalledOnce();
      expect(test.getUploader).not.toHaveBeenCalled();
      expect(test.doc.text).toBe("selected");
    }
  });

  it("respects undo while uploading", async () => {
    const { run, doc } = setup();
    const pending = run();
    doc.text = "user edits";
    await pending;
    expect(doc.text).toBe("user edits");
  });
});

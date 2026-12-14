import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Editor } from "obsidian";
import { DEFAULT_SETTINGS } from "../src/settings";
import { pasteImages, replacePasteMarker } from "../src/core/paste";
import { compressImage } from "../src/core/compressor";

vi.mock("../src/core/compressor", () => ({ compressImage: vi.fn() }));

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
    clipboardData: { files, items: [] },
    defaultPrevented: false,
  };
  const upload = vi.fn(async (_bytes: Uint8Array, ext: string) => "https://cdn/a" + ext);
  const options = { ...DEFAULT_SETTINGS, uploadOnPaste: true, quality: 71 };
  const getUploader = vi.fn((): { upload: typeof upload } | null => ({ upload }));
  const run = () => pasteImages(event as unknown as ClipboardEvent, editor, options, getUploader,
    async (marker, text) => replacePasteMarker(editor, marker, text));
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

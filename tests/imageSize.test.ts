import { describe, expect, it } from "vitest";
import { imageSize, resizableImageAt, resizeImage } from "../src/core/imageSize";

const rendered = { width: 320, height: 160 };
const intrinsic = { width: 640, height: 320 };

describe("image size", () => {
  it("uses the saved width for each 10% step, even when the page constrains its display", () => {
    const edit = (text: string, factor: number) => {
      const ref = resizableImageAt(text, 0)!;
      const size = imageSize(ref, rendered, intrinsic)!;
      return resizeImage(ref, size, size.width * factor);
    };
    expect(edit("![[NP05-多处共用.svg|576]]", 1.1)).toBe("![[NP05-多处共用.svg|634]]");
    expect(edit("![[NP05-多处共用.svg|634]]", 1.1)).toBe("![[NP05-多处共用.svg|697]]");
    expect(edit("![[NP05-多处共用.svg|576]]", 0.9)).toBe("![[NP05-多处共用.svg|518]]");
    expect(edit("![[NP05-多处共用.svg]]", 1.1)).toBe("![[NP05-多处共用.svg|352]]");
  });

  it("keeps both dimensions at least 12px for wide and tall images", () => {
    const ref = resizableImageAt("![[wide.png]]", 0)!;
    const wide = imageSize(ref, rendered, { width: 1920, height: 480 })!;
    const tall = imageSize(ref, rendered, { width: 480, height: 1920 })!;
    expect(resizeImage(ref, wide, 10)).toBe("![[wide.png|48]]");
    expect(resizeImage(ref, tall, 10)).toBe("![[wide.png|12]]");
    expect(resizeImage(ref, wide, 100_000)).toBe("![[wide.png|100000]]");
  });

  it("preserves explicit proportions, wikilink aliases, and Markdown destinations and titles", () => {
    const wiki = resizableImageAt("![[wide.png|300x100|Cover]]", 0)!;
    expect(resizeImage(wiki, imageSize(wiki, rendered, intrinsic)!, 200)).toBe("![[wide.png|Cover|200x67]]");

    const markdown = '![Cover|300x100](<https://example.test/path (1).png> "Title")';
    const ref = resizableImageAt(markdown, 0)!;
    expect(resizeImage(ref, imageSize(ref, rendered, intrinsic)!, 10))
      .toBe('![Cover|36x12](<https://example.test/path (1).png> "Title")');
  });

  it("resolves the clicked embed among repeated inline images", () => {
    const line = "Text ![[same.png|100]] and ![[same.png|200]].";
    const second = resizableImageAt(line, line.lastIndexOf("![["))!;
    expect(second.originalText).toBe("![[same.png|200]]");
    expect(resizableImageAt(line, 0)).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { applyResults, ItemResult, scanNote } from "../src/core/pipeline";
import { App, TFile } from "./_obsidian-stub";
import { scan, type ImageRef } from "../src/core/scanner";

function mkRef(originalText: string, from: number, kind: ImageRef["kind"] = "md"): ImageRef {
  const base = {
    kind, from, to: from + originalText.length, originalText, rawUrl: "./x.png",
  };
  if (kind === "md") return { ...base, alt: "" } as ImageRef;
  if (kind === "wikilink") return { ...base, wikiAlt: "", wikiSize: undefined } as ImageRef;
  return base as ImageRef;
}

it("excludes resolved non-image files from local upload candidates", () => {
  const app = new App();
  const note = Object.assign(new TFile(), { path: "note.md", extension: "md" });
  app.vault.getAbstractFileByPath = (path) => Object.assign(new TFile(), {
    path, extension: path.split(".").pop(),
  });
  const text = '![](paper.pdf?x=.png) <img src="README"> ![](cover.PNG)';
  const items = scanNote(app as never, note as never, text, { obsidian: true });
  expect(items.map(item => item.ref.rawUrl)).toEqual(["cover.PNG"]);
});

describe("applyResults", () => {
  it("applies replacements in reverse offset order", () => {
    const source = "A ![a](./a.png) B ![b](./b.png) C";
    const results: ItemResult[] = [
      { ref: mkRef("![a](./a.png)", 2), status: "uploaded", newUrl: "https://oss/x.jpg" },
      { ref: mkRef("![b](./b.png)", 18), status: "uploaded", newUrl: "https://oss/y.jpg" },
    ];
    const out = applyResults(source, results);
    expect(out.content).toBe("A ![](https://oss/x.jpg) B ![](https://oss/y.jpg) C");
    expect(out.appliedCount).toBe(2);
    expect(out.driftedCount).toBe(0);
  });

  it("rewrites a sized Wiki SVG to a Markdown image and preserves its alignment marker", () => {
    const src = "%% notepic:align=center %%\n![[NP05-多处共用.svg|576]]";
    const [ref] = scan(src, { obsidian: true });
    const newUrl = "https://cdn.example.com/vault (images)/abcdef.svg";
    const rewritten = applyResults(src, [{ ref, status: "uploaded", newUrl }]);
    expect(rewritten.appliedCount).toBe(1);
    expect(rewritten.content).toBe(`%% notepic:align=center %%\n![|576](<${newUrl}>)`);
    expect(scan(rewritten.content, { obsidian: true })).toMatchObject([
      { kind: "md", alt: "|576", rawUrl: newUrl },
    ]);
  });

  it("ignores failed / skipped results", () => {
    const source = "x ![a](./a.png) y";
    const results: ItemResult[] = [
      { ref: mkRef("![a](./a.png)", 2), status: "failed", reason: "boom" },
    ];
    const out = applyResults(source, results);
    expect(out.content).toBe(source);
    expect(out.appliedCount).toBe(0);
  });

  it("skips refs whose text has drifted (concurrent edit)", () => {
    const source = "DIFFERENT TEXT NOW";
    const results: ItemResult[] = [
      { ref: mkRef("![a](./a.png)", 0), status: "uploaded", newUrl: "https://oss/x.jpg" },
    ];
    const out = applyResults(source, results);
    expect(out.appliedCount).toBe(0);
    expect(out.driftedCount).toBe(1);
    expect(out.content).toBe(source);
  });
});

import { describe, expect, it } from "vitest";
import { rewriteRef } from "../src/core/rewriter";
import type { ImageRef } from "../src/core/scanner";

const NEW = "https://cdn.example.com/md/deadbeef.jpg";

function mdRef(extra: Partial<ImageRef> = {}): ImageRef {
  return {
    kind: "md", from: 0, to: 0,
    originalText: "![cover](./cover.png)",
    rawUrl: "./cover.png", alt: "cover",
    ...extra,
  };
}

describe("rewriter", () => {
  it("rewrites a basic markdown image", () => {
    expect(rewriteRef(mdRef(), NEW)).toBe(`![cover](${NEW})`);
  });

  it("preserves the markdown title with original quote style", () => {
    const r = mdRef({ title: "the title", titleQuote: "'" });
    expect(rewriteRef(r, NEW)).toBe(`![cover](${NEW} 'the title')`);
  });

  it("rewrites reference-style definitions preserving indent + label + rest", () => {
    const r: ImageRef = {
      kind: "ref", from: 0, to: 0,
      originalText: "  [img]: ./pic.png  \"title\"",
      rawUrl: "./pic.png",
      refLabel: "img",
      refIndent: "  ",
      refRest: "  \"title\"",
    };
    expect(rewriteRef(r, NEW)).toBe(`  [img]: ${NEW}  \"title\"`);
  });

  it("rewrites <img> tags by substituting just src", () => {
    const r: ImageRef = {
      kind: "html", from: 0, to: 0,
      originalText: '<img class="hero" src="./a.png" alt="A" />',
      rawUrl: "./a.png",
    };
    expect(rewriteRef(r, NEW)).toBe(
      `<img class="hero" src="${NEW}" alt="A" />`,
    );
  });

  it("wikilink without size emits standard ![]()", () => {
    const r: ImageRef = {
      kind: "wikilink", from: 0, to: 0,
      originalText: "![[a.png]]", rawUrl: "a.png",
      wikiAlt: "", wikiSize: undefined,
    };
    expect(rewriteRef(r, NEW)).toBe(`![](${NEW})`);
  });

  it("keeps width and height in Markdown for a wikilink without alt text", () => {
    const r: ImageRef = {
      kind: "wikilink", from: 0, to: 0,
      originalText: "![[a.png|400x200]]", rawUrl: "a.png",
      wikiAlt: "", wikiSize: "400x200",
    };
    expect(rewriteRef(r, NEW)).toBe(
      `![|400x200](${NEW})`,
    );
  });

  it("keeps the alt text and width in Markdown", () => {
    const r: ImageRef = {
      kind: "wikilink", from: 0, to: 0,
      originalText: "![[a.png|400]]", rawUrl: "a.png",
      wikiAlt: "cover", wikiSize: "400",
    };
    expect(rewriteRef(r, NEW)).toBe(
      `![cover|400](${NEW})`,
    );
  });

  it("escapes both brackets and backslashes in wikilink labels", () => {
    const ref = mdRef({ kind: "wikilink", wikiAlt: "[a]\\b" });
    expect(rewriteRef(ref, NEW)).toBe(`![&#91;a&#93;&#92;b](${NEW})`);
  });

  it("preserves literal characters in wikilink alt text", () => {
    const r: ImageRef = {
      kind: "wikilink", from: 0, to: 0,
      originalText: '![[a.png|<bad>&"alt|400]]',
      rawUrl: "a.png", wikiAlt: '<bad>&"alt', wikiSize: "400",
    };
    expect(rewriteRef(r, NEW)).toBe(
      `![&#60;bad&#62;&#38;"alt|400](${NEW})`,
    );
  });
});

it("only replaces the quoted src value, preserving all other attributes", () => {
  const originalText = `<IMG data-src="b.png" title='x src="other.png"' SRC = 'a.png' />`;
  const ref = mdRef({ kind: "html", originalText, rawUrl: "a.png" });
  expect(rewriteRef(ref, NEW)).toBe(originalText.replace("a.png", NEW));
});

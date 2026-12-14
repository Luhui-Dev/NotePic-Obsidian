import { parseYaml } from "obsidian";
import { extractExt, IMAGE_EXTS } from "./regex";
import { scan, type RefKind } from "./scanner";

// These are read-only references. Offsets inside decoded JSON/YAML strings
// must never be passed to the note rewriter.
export interface AssetLink {
  kind: RefKind | "canvas-file" | "canvas-background" | "base";
  rawUrl: string;
}

function textLinks(text: string): AssetLink[] {
  // Count plain wiki links as well as embeds, preserving code-span skipping.
  return scan(text.replace(/(?<!!)\[\[/g, "![["), { obsidian: true, html: false });
}

function canvasLinks(content: string): AssetLink[] {
  const { nodes = [] } = JSON.parse(content);
  if (!Array.isArray(nodes)) throw new Error("Invalid Canvas nodes");
  const links: AssetLink[] = [];
  for (const node of nodes) {
    if (node?.type === "file" && typeof node.file === "string") {
      links.push({ kind: "canvas-file", rawUrl: node.file });
    } else if (node?.type === "group" && typeof node.background === "string") {
      links.push({ kind: "canvas-background", rawUrl: node.background });
    } else if (node?.type === "text" && typeof node.text === "string") {
      links.push(...textLinks(node.text));
    }
  }
  return links;
}

function baseLinks(content: string): AssetLink[] {
  const links: AssetLink[] = [];
  function addPath(rawUrl: string): void {
    if (!rawUrl.includes("[[") && IMAGE_EXTS.has(extractExt(rawUrl))) {
      links.push({ kind: "base", rawUrl });
    }
  }
  const seen = new Set<object>();
  function visit(value: unknown, key: string): void {
    if (value && typeof value === "object") {
      if (seen.has(value)) return; // YAML aliases can form cycles.
      seen.add(value);
      for (const [name, child] of Object.entries(value)) visit(child, name);
      return;
    }
    if (typeof value !== "string") return;
    const text = value.trim();
    links.push(...textLinks(text));
    // Static arguments only. Never evaluate user formulas or infer paths
    // from property names such as image(note.cover).
    // Only the first argument is a target. In link(path, label), the
    // display label might itself look like an image filename.
    const calls = /\b(?:image|link|file|hasLink)\s*\(\s*(?:"([^"]+)"|'([^']+)')\s*(?=[,)])/g;
    for (const match of text.matchAll(calls)) addPath(match[1] ?? match[2]);
    // Static alternatives in image(if(condition, "a.png", "b.png")).
    const choices = /\bimage\s*\(\s*if\s*\([^,]*,\s*(?:"([^"]+)"|'([^']+)')\s*,\s*(?:"([^"]+)"|'([^']+)')\s*\)/g;
    for (const match of text.matchAll(choices)) {
      addPath(match[1] ?? match[2]);
      addPath(match[3] ?? match[4]);
    }
    if (/^(image|cover|background|thumbnail|banner|src)$/i.test(key)) addPath(text);
  }
  visit(parseYaml(content), "");
  return links;
}

export function structuredLinks(extension: string, content: string): AssetLink[] {
  if (!content.trim()) return [];
  return extension === "canvas" ? canvasLinks(content) : baseLinks(content);
}

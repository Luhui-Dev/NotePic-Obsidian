// Given an ImageRef and a new URL, return the text that should replace
// originalText. Pure function — no IO, no Obsidian API.

import type { ImageRef } from "./scanner";
import { HTML_SRC_RE } from "./regex";

function escapeMarkdownAlt(text: string): string {
  // Entities keep a literal label without introducing brackets or Markdown
  // markup that could change how a subsequent scan recognizes the image.
  return text.replace(/[&<>\[\]\\`*_~]/g, (char) => `&#${char.charCodeAt(0)};`);
}

export function rewriteRef(ref: ImageRef, newUrl: string): string {
  switch (ref.kind) {
    case "md": {
      const alt = ref.alt ?? "";
      if (ref.title != null) {
        const q = ref.titleQuote || '"';
        return `![${alt}](${newUrl} ${q}${ref.title}${q})`;
      }
      return `![${alt}](${newUrl})`;
    }
    case "html": {
      const orig = ref.originalText;
      // Replace just the first src="..."/src='...' value; leave other attrs alone.
      const replaced = orig.replace(HTML_SRC_RE, (_match, _g1) => `src="${newUrl}"`);
      return replaced;
    }
    case "ref": {
      // Reconstruct: <indent>[label]: <url><rest>
      return `${ref.refIndent ?? ""}[${ref.refLabel ?? ""}]: ${newUrl}${ref.refRest ?? ""}`;
    }
    case "wikilink": {
      const alt = escapeMarkdownAlt(ref.wikiAlt ?? "");
      const size = ref.wikiSize ? `|${ref.wikiSize}` : "";
      const destination = /[\s()<>]/.test(newUrl)
        ? `<${newUrl.replace(/</g, "%3C").replace(/>/g, "%3E")}>`
        : newUrl;
      return `![${alt}${size}](${destination})`;
    }
  }
}

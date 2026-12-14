import { scan } from "./scanner";

export type ImageAlignment = "left" | "center" | "right";
const ALIGNMENT_LINE = /^ {0,3}(?:%% notepic:align=(left|center|right) %%|<!-- notepic:align=(left|center|right) -->)[ \t]*$/;

export function readImageAlignment(line: string): ImageAlignment | undefined {
  const match = ALIGNMENT_LINE.exec(line);
  return (match?.[1] ?? match?.[2]) as ImageAlignment | undefined;
}

/** Inline images, lists and tables keep their surrounding text layout. */
export function isStandaloneImage(line: string): boolean {
  if (/^(?: {4}|\t)/.test(line)) return false;
  const text = line.trim();
  const [image, next] = scan(text, { obsidian: true });
  return !!image && !next && image.kind !== "ref" && image.from === 0 && image.to === text.length;
}

/** Store layout beside the embed so edits apply to one occurrence, not the file. */
export function alignmentChange(
  line: { from: number; text: string },
  previous: { from: number; to: number; text: string } | undefined,
  alignment: ImageAlignment,
): { from: number; to?: number; insert: string } | undefined {
  if (!isStandaloneImage(line.text)) return;
  const comment = `%% notepic:align=${alignment} %%`;
  if (previous && readImageAlignment(previous.text)) {
    return { from: previous.from, to: previous.to, insert: comment };
  }
  return { from: line.from, insert: comment + "\n" };
}

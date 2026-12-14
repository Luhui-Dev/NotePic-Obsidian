import { OBSIDIAN_SIZE_RE } from "./regex";
import { scan, type ImageRef } from "./scanner";

const MIN_IMAGE_SIDE = 12;
type Dimensions = { width: number; height: number };

export function resizableImageAt(line: string, offset: number): ImageRef | undefined {
  const refs = scan(line, { obsidian: true }).filter((ref) => ref.kind === "wikilink" || ref.kind === "md");
  if (refs.length === 1 && refs[0].originalText === line.trim()) return refs[0];
  return refs.find((ref) => ref.from === offset)
    ?? refs.find((ref) => ref.from < offset && ref.to >= offset);
}

function markdownSize(alt: string): RegExpExecArray | null {
  return /(?:^|\|)(\d+(?:x\d+)?)$/.exec(alt);
}

export function imageSize(ref: ImageRef, rendered: Dimensions, intrinsic: Dimensions) {
  const token = ref.kind === "wikilink" ? ref.wikiSize : markdownSize(ref.alt ?? "")?.[1];
  const [savedWidth, savedHeight] = token?.split("x").map(Number) ?? [];
  const width = savedWidth > 0 ? savedWidth : rendered.width || intrinsic.width;
  if (!Number.isFinite(width) || width <= 0) return;
  // Respect a deliberately stretched image if the embed supplies both dimensions.
  const ratio = savedWidth > 0 && savedHeight > 0 ? savedWidth / savedHeight
    : intrinsic.width > 0 && intrinsic.height > 0 ? intrinsic.width / intrinsic.height
    : rendered.width > 0 && rendered.height > 0 ? rendered.width / rendered.height : 1;
  return { width, ratio, explicitHeight: savedHeight > 0 };
}

export function resizeImage(ref: ImageRef, current: NonNullable<ReturnType<typeof imageSize>>, requestedWidth: number) {
  if (!Number.isFinite(requestedWidth) || requestedWidth <= 0) return;
  const width = Math.max(MIN_IMAGE_SIDE, Math.ceil(MIN_IMAGE_SIDE * current.ratio), Math.round(requestedWidth));
  const height = Math.max(MIN_IMAGE_SIDE, Math.round(width / current.ratio));
  if (!Number.isSafeInteger(width) || (current.explicitHeight && !Number.isSafeInteger(height))) return;

  const size = current.explicitHeight ? `${width}x${height}` : String(width);
  const original = ref.originalText;
  if (ref.kind === "wikilink") {
    const [target, ...params] = original.slice(3, -2).split("|");
    const labels = params.filter((param) => param.trim() && !OBSIDIAN_SIZE_RE.test(param.trim()));
    return `![[${[target, ...labels, size].join("|")}]]`;
  }
  if (ref.kind === "md") {
    const alt = ref.alt ?? "";
    const previous = markdownSize(alt);
    return `![${alt.slice(0, previous?.index ?? alt.length)}|${size}${original.slice(2 + alt.length)}`;
  }
}

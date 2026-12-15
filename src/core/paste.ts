import { Notice, type Editor } from "obsidian";
import { t } from "../i18n";
import { pLimit } from "../util/concurrency";
import { extFromContentType, uploadImageBytes, type PipelineOptions } from "./pipeline";
import { extractExt, IMAGE_EXTS } from "./regex";
import type { Uploader } from "./uploader";

type ImagePaste = { file: File; ext: string }[] | "mixed" | "unsupported";

/** Return undefined only when the editor should handle the paste natively. */
export function readImagePaste(data: DataTransfer): ImagePaste | undefined {
  const files = data.files.length ? Array.from(data.files) : Array.from(data.items)
    .filter(item => item.kind === "file")
    .map(item => item.getAsFile())
    .filter((file): file is File => file !== null);
  if (!files.length) return;

  const images = files.map(file => ({
    file,
    ext: extFromContentType(file.type) || extractExt(file.name),
  }));
  const imageCount = images.filter(({ file, ext }) =>
    file.type.startsWith("image/") ||
    ((!file.type || file.type === "application/octet-stream") && IMAGE_EXTS.has(ext))
  ).length;
  if (!imageCount) return;

  if (imageCount !== files.length) return "mixed";
  if (images.some(({ ext }) => !IMAGE_EXTS.has(ext))) return "unsupported";
  return images;
}

export async function pasteImages(
  images: ImagePaste,
  editor: Editor,
  options: Pick<PipelineOptions, "compress" | "quality" | "concurrency">,
  getUploader: () => Pick<Uploader, "upload"> | null,
  replaceMarker: (marker: string, text: string) => Promise<void>,
): Promise<void> {
  const N = t().notice;
  if (typeof images === "string") {
    new Notice(images === "mixed" ? N.pasteMixed : N.pasteUnsupported);
    return;
  }
  const uploader = getUploader();
  if (!uploader) return;

  const selection = editor.getSelection();
  const marker = `[${N.pasteProgress}… ${crypto.randomUUID().slice(0, 12)}]`;
  editor.replaceSelection(marker);
  const limit = pLimit(Math.max(1, options.concurrency || 3));
  const results = await Promise.allSettled(images.map(({ file, ext }) => limit(async () => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { newUrl } = await uploadImageBytes(uploader, bytes, ext, options);
    return `![](${newUrl})`;
  })));

  const links: string[] = [];
  const errors: string[] = [];
  for (const result of results) {
    if (result.status === "fulfilled") links.push(result.value);
    else errors.push(result.reason instanceof Error ? result.reason.message : String(result.reason));
  }
  if (errors.length) new Notice(N.pasteFailed(errors.length, errors[0]), 8000);
  await replaceMarker(marker, links.length ? links.join("\n") : selection);
}

export function replacePasteMarker(editor: Editor, marker: string, text: string): void {
  const content = editor.getValue();
  const offset = content.indexOf(marker);
  if (offset < 0 || offset !== content.lastIndexOf(marker)) return;
  editor.replaceRange(text, editor.offsetToPos(offset), editor.offsetToPos(offset + marker.length));
}

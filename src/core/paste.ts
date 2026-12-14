import { Notice, type Editor } from "obsidian";
import { t } from "../i18n";
import { pLimit } from "../util/concurrency";
import { extFromContentType, uploadImageBytes, type PipelineOptions } from "./pipeline";
import { extractExt, IMAGE_EXTS } from "./regex";
import type { Uploader } from "./uploader";

type PasteOptions = Pick<PipelineOptions, "compress" | "quality" | "concurrency"> & {
  uploadOnPaste: boolean;
};

export async function pasteImages(
  event: ClipboardEvent,
  editor: Editor,
  options: PasteOptions,
  getUploader: () => Pick<Uploader, "upload"> | null,
  replaceMarker: (marker: string, text: string) => Promise<void>,
): Promise<void> {
  if (!options.uploadOnPaste || event.defaultPrevented || !event.clipboardData) return;
  const data = event.clipboardData;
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

  // Cancel native attachment creation before the first asynchronous operation.
  event.preventDefault();
  const N = t().notice;
  if (imageCount !== files.length) {
    new Notice(N.pasteMixed);
    return;
  }
  if (images.some(({ ext }) => !IMAGE_EXTS.has(ext))) {
    new Notice(N.pasteUnsupported);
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

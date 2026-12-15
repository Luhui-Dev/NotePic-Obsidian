import { App, TFile } from "obsidian";
import { scan } from "./scanner";
import { Resolver } from "./resolver";
import { structuredLinks } from "./structuredAssets";
import { IMAGE_EXTS, extractExt } from "./regex";

export type ImageAssetStatus = "referenced" | "unreferenced";

export interface ImageAssetReference {
  sourcePath: string;
  rawUrl: string;
  kind: string;
}

export interface ImageAsset {
  file: TFile;
  path: string;
  name: string;
  folder: string;
  extension: string;
  size: number;
  status: ImageAssetStatus;
  references: ImageAssetReference[];
}

const NOTE_EXTS = new Set(["md", "mdx", "markdown", "html", "htm", "canvas", "base"]);

export function isImageFile(file: TFile): boolean {
  return IMAGE_EXTS.has("." + file.extension.toLowerCase());
}

export function isStructuredFile(file: TFile): boolean {
  return ["canvas", "base"].includes(file.extension.toLowerCase());
}

export function scanFileImages(app: App, file: TFile, content: string) {
  const ext = file.extension.toLowerCase();
  const { links, incomplete } = isStructuredFile(file)
    ? structuredLinks(ext, content)
    : { links: scan(content, { obsidian: true, html: ext === "html" || ext === "htm" }), incomplete: false };
  const resolver = new Resolver(app, file.path);
  const items = links.map(ref => {
    const { kind, rawUrl } = ref;
    const vaultPath = kind === "canvas-file" || kind === "canvas-background" || kind === "base";
    // Prefer exact vault-root paths over same-named siblings.
    const exact = vaultPath ? app.vault.getAbstractFileByPath(rawUrl) : null;
    const resolved = exact instanceof TFile
      ? { status: "local" as const, file: exact }
      : resolver.resolve({ kind: vaultPath ? "md" : kind, rawUrl });
    return { ref, resolved };
  }).filter(({ ref, resolved }) => {
    if (resolved.status === "local") return isImageFile(resolved.file);
    return resolved.status !== "skip" && IMAGE_EXTS.has(extractExt(ref.rawUrl));
  });
  return { items, incomplete };
}

export function isScannableNote(file: TFile): boolean {
  return NOTE_EXTS.has(file.extension.toLowerCase());
}

function folderOf(path: string): string {
  const idx = path.lastIndexOf("/");
  return idx === -1 ? "" : path.slice(0, idx);
}

export async function scanVaultImageAssets(
  app: App,
  onSkipped?: (path: string) => void,
): Promise<ImageAsset[]> {
  const files = app.vault.getFiles();
  const images = files.filter(isImageFile);
  const imagePaths = new Set(images.map((f) => f.path));
  const refsByPath = await collectImageReferences(app, files, imagePaths, onSkipped);

  return images
    .map((file) => {
      const references = refsByPath.get(file.path) ?? [];
      const status: ImageAssetStatus = references.length > 0 ? "referenced" : "unreferenced";
      return {
        file,
        path: file.path,
        name: file.name,
        folder: folderOf(file.path),
        extension: file.extension.toLowerCase(),
        size: file.stat?.size ?? 0,
        status,
        references,
      };
    })
    .sort((a, b) => a.path.localeCompare(b.path));
}

export async function scanImageReferences(
  app: App,
  path: string,
  onSkipped: (path: string) => void,
  isCurrent: () => boolean,
): Promise<ImageAssetReference[]> {
  const refs = await collectImageReferences(app, app.vault.getFiles(), new Set([path]), onSkipped, isCurrent);
  return refs.get(path) ?? [];
}

async function collectImageReferences(
  app: App,
  files: TFile[],
  imagePaths: ReadonlySet<string>,
  onSkipped?: (path: string) => void,
  isCurrent?: () => boolean,
): Promise<Map<string, ImageAssetReference[]>> {
  const refsByPath = new Map<string, ImageAssetReference[]>();

  for (const note of files.filter(isScannableNote)) {
    if (isCurrent && !isCurrent()) break;
    const content = await app.vault.cachedRead(note);
    let result;
    try {
      result = scanFileImages(app, note, content);
    } catch (error) {
      if (!isStructuredFile(note)) throw error;
      onSkipped?.(note.path);
      continue;
    }
    if (result.incomplete) onSkipped?.(note.path);
    for (const { ref: { kind, rawUrl }, resolved } of result.items) {
      if (resolved.status !== "local") continue;
      const target = resolved.file.path;
      if (!imagePaths.has(target)) continue;
      const refs = refsByPath.get(target) ?? [];
      refs.push({
        sourcePath: note.path,
        rawUrl,
        kind,
      });
      refsByPath.set(target, refs);
    }
  }

  return refsByPath;
}

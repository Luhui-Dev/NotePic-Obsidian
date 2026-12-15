import { describe, expect, it } from "vitest";
import { App, TFile } from "obsidian";
import { scanVaultImageAssets } from "../src/core/assetScanner";

function file(path: string, size = 0): TFile {
  const f = new TFile();
  f.path = path;
  f.name = path.split("/").pop() ?? path;
  f.basename = f.name.replace(/\.[^.]+$/, "");
  f.extension = (path.match(/\.([^.]+)$/)?.[1] ?? "").toLowerCase();
  f.stat = { size, ctime: 0, mtime: 0 };
  return f;
}

function appWith(files: TFile[], contents: Record<string, string>): App {
  const app = new App();
  app.vault.getFiles = () => files;
  app.vault.cachedRead = async (f: TFile) => contents[f.path] ?? "";
  app.vault.getAbstractFileByPath = (p: string) => files.find((f) => f.path === p) ?? null;
  app.metadataCache.getFirstLinkpathDest = (link: string, _src: string) => {
    const byPath = files.find((f) => f.path === link);
    if (byPath) return byPath;
    return files.find((f) => f.name === link) ?? null;
  };
  return app;
}

describe("scanVaultImageAssets", () => {
  it("classifies vault images by supported local reference syntax", async () => {
    const files = [
      file("notes/a.md"),
      file("notes/b.md"),
      file("notes/c.html"),
      file("assets/wiki.png", 10),
      file("notes/md.jpg", 20),
      file("assets/html.webp", 30),
      file("assets/ref.svg", 40),
      file("assets/unused.avif", 50),
      file("assets/not-image.pdf", 60),
    ];
    const app = appWith(files, {
      "notes/a.md": [
        "![[assets/wiki.png]]",
        "![alt](md.jpg)",
        "[logo]: ../assets/ref.svg",
      ].join("\n"),
      "notes/b.md": '<img src="../assets/html.webp">',
      "notes/c.html": '<img src="../assets/html.webp">',
    });

    const assets = await scanVaultImageAssets(app);
    expect(assets.map((a) => a.path)).toEqual([
      "assets/html.webp",
      "assets/ref.svg",
      "assets/unused.avif",
      "assets/wiki.png",
      "notes/md.jpg",
    ]);
    expect(assets.find((a) => a.path === "assets/unused.avif")?.status).toBe("unreferenced");
    expect(assets.find((a) => a.path === "assets/wiki.png")?.references).toHaveLength(1);
    expect(assets.find((a) => a.path === "notes/md.jpg")?.references[0].rawUrl).toBe("md.jpg");
    expect(assets.find((a) => a.path === "assets/html.webp")?.references).toEqual([
      { sourcePath: "notes/b.md", rawUrl: "../assets/html.webp", kind: "html" },
      { sourcePath: "notes/c.html", rawUrl: "../assets/html.webp", kind: "html" },
    ]);
  });

  it("counts Canvas file nodes, backgrounds and text, preserving root paths", async () => {
    const source = "boards/map.canvas";
    const files = [source, "a.png", "boards/a.png", "bg.jpg", "assets/图 片.webp", "unused.png"].map(p => file(p));
    const app = appWith(files, {
      [source]: JSON.stringify({ nodes: [
        { type: "file", file: "a.png" },
        { type: "group", background: "bg.jpg", label: "unused.png" },
        { type: "text", text: '![[a.png|100]] ![alt](../assets/图%20片.webp) <img src="../bg.jpg">' },
        { type: "text", text: "`![[unused.png]]` ![](https://example.org/unused.png)" },
        { type: "link", url: "https://example.org/unused.png" },
        { type: "file", file: "missing.pdf" },
      ] }),
    });
    const assets = await scanVaultImageAssets(app);
    const refs = (path: string) => assets.find(a => a.path === path)?.references;
    expect(refs("a.png")).toEqual([
      { sourcePath: source, rawUrl: "a.png", kind: "canvas-file" },
      { sourcePath: source, rawUrl: "a.png", kind: "wikilink" },
    ]);
    expect(refs("boards/a.png")).toEqual([]);
    expect(refs("bg.jpg")?.map(r => r.kind)).toEqual(["canvas-background", "html"]);
    expect(refs("assets/图 片.webp")).toHaveLength(1);
    expect(refs("unused.png")).toEqual([]);
  });

  it("finds static Bases references in YAML, ignoring comments, URLs and dynamic properties", async () => {
    const source = "views/gallery.base";
    const files = [source, "图 片.png", "a.jpg", "b.gif", "c.webp", "unused.png"].map(p => file(p));
    const app = appWith(files, {
      [source]: [
        '# image("unused.png")',
        'filters: file.hasLink("[[a.jpg|alias]]")',
        'formulas:',
        '  cover: image("图 片.png")',
        '  other: image(file("b.gif"))',
        '  remote: image("https://example.org/unused.png")',
        '  dynamic: image(note.cover)',
        '  link: link("a.jpg", "unused.png")',
        'views:',
        '  - type: cards',
        '    name: unused.png',
        '    image: ../c.webp',
        '    description: "![[b.gif]] ![alt](../a.jpg)"',
      ].join("\n"),
    });
    const assets = await scanVaultImageAssets(app);
    expect(Object.fromEntries(assets.map(a => [a.path, a.references.length]))).toEqual({
      "图 片.png": 1, "a.jpg": 3, "b.gif": 2, "c.webp": 1, "unused.png": 0,
    });
    expect(assets.flatMap(a => a.references).every(r => r.sourcePath === source)).toBe(true);
  });

  it("keeps each source when Canvas, Bases and Markdown share a local image", async () => {
    const files = ["map.canvas", "gallery.base", "note.md", "a.png", "b.png"].map(p => file(p));
    const assets = await scanVaultImageAssets(appWith(files, {
      "map.canvas": JSON.stringify({ nodes: [{ type: "text", text: "[[a.png]]" }] }),
      "gallery.base": 'formulas:\n  cover: image(if(active, "a.png", "b.png"))',
      "note.md": "![[a.png]]",
    }));
    expect(assets[0].references.map(r => r.sourcePath)).toEqual(["map.canvas", "gallery.base", "note.md"]);
    expect(assets[1].references.map(r => r.sourcePath)).toEqual(["gallery.base"]);
  });

  it("flags malformed Canvas roots without flagging an empty board", async () => {
    const sources = {
      "array.canvas": "[]", "number.canvas": "42", "bool.canvas": "true", "null.canvas": "null",
      "invalid.canvas": '{"nodes":true}', "empty.canvas": '{"nodes":[]}', "blank.canvas": "{}",
    };
    const skipped: string[] = [];
    await scanVaultImageAssets(appWith(Object.keys(sources).map(path => file(path)), sources), path => skipped.push(path));
    expect(skipped).toEqual(["array.canvas", "number.canvas", "bool.canvas", "null.canvas", "invalid.canvas"]);
  });

  it("reports a damaged Canvas once and keeps references on both sides of invalid cards", async () => {
    const files = ["map.canvas", "ok.canvas", "a.png", "b.jpg"].map(path => file(path));
    const skipped: string[] = [];
    const assets = await scanVaultImageAssets(appWith(files, {
      "map.canvas": JSON.stringify({ nodes: [
        { type: "file", file: "a.png" }, null, [], {}, { type: "file", file: 42 },
        { type: "group", background: false }, { type: "text", text: {} }, { type: "text", text: "![[b.jpg]]" },
      ] }),
      "ok.canvas": JSON.stringify({ nodes: [{ type: "group" }, { type: "link", url: "https://example.org" }] }),
    }), path => skipped.push(path));
    expect(skipped).toEqual(["map.canvas"]);
    expect(assets.map(asset => asset.status)).toEqual(["referenced", "referenced"]);
  });

  it("reports malformed sources and keeps scanning valid files", async () => {
    const files = ["bad.canvas", "bad.base", "empty.canvas", "ok.md", "a.png"].map(p => file(p));
    const skipped: string[] = [];
    const assets = await scanVaultImageAssets(appWith(files, {
      "bad.canvas": "{", "bad.base": "views: [", "ok.md": "![[a.png]]",
    }), path => skipped.push(path));
    expect(skipped).toEqual(["bad.canvas", "bad.base"]);
    expect(assets[0].status).toBe("referenced");
  });
});

import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { alignmentChange, isStandaloneImage, readImageAlignment } from "../src/core/imageAlignment";

describe("image alignment", () => {
  const embed = "![[配图.png|480]]";

  it("stores each layout beside its own occurrence and preserves the embed text", () => {
    let state = EditorState.create({ doc: embed + "\n\n" + embed });
    const secondImage = state.doc.line(3);
    state = state.update({ changes: alignmentChange(secondImage, state.doc.line(2), "center") }).state;
    expect(state.doc.toString()).toBe(embed + "\n\n%% notepic:align=center %%\n" + embed);

    state = state.update({
      changes: alignmentChange(state.doc.line(4), state.doc.line(3), "right"),
    }).state;
    state = state.update({ changes: alignmentChange(state.doc.line(1), undefined, "left") }).state;
    expect(state.doc.toString()).toBe(
      "%% notepic:align=left %%\n" + embed + "\n\n%% notepic:align=right %%\n" + embed,
    );
    expect(readImageAlignment(state.doc.line(1).text)).toBe("left");
    expect(readImageAlignment(state.doc.line(4).text)).toBe("right");
    expect(readImageAlignment("<!-- notepic:align=center -->")).toBe("center");
  });

  it("limits layout to standalone image lines", () => {
    expect(isStandaloneImage("![cover|480](https://example.com/image.png)")).toBe(true);
    expect(isStandaloneImage('<img src="https://example.com/image.png" width="480">')).toBe(true);
    expect(isStandaloneImage("Caption " + embed)).toBe(false);
    expect(isStandaloneImage(embed + " " + embed)).toBe(false);
    expect(isStandaloneImage("- " + embed)).toBe(false);
    expect(isStandaloneImage("| " + embed + " |")).toBe(false);
    expect(readImageAlignment("<!-- notepic:align=invalid -->")).toBeUndefined();
  });
});

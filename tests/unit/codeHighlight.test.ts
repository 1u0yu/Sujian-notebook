import { describe, expect, it } from "vitest";
import { tokenizeCodeLine } from "../../src/features/editor/codeHighlight";

describe("tokenizeCodeLine", () => {
  it("highlights keywords, numbers and strings in JS", () => {
    const line = 'const total = "hello" + 42;';
    const tokens = tokenizeCodeLine(line, 0, "js");
    expect(tokens.map((t) => [line.slice(t.from, t.to), t.kind])).toEqual([
      ["const", "keyword"],
      ['"hello"', "string"],
      ["42", "number"],
    ]);
  });

  it("adds the offset to token positions", () => {
    const tokens = tokenizeCodeLine("return 1", 100, "ts");
    expect(tokens).toEqual([
      { from: 100, to: 106, kind: "keyword" },
      { from: 107, to: 108, kind: "number" },
    ]);
  });

  it("uses slash comments by default and hash comments for python", () => {
    const js = tokenizeCodeLine("x = 1 // note", 0, "js");
    expect(js.some((t) => t.kind === "comment" && t.from === 6)).toBe(true);
    const py = tokenizeCodeLine("x = 1 # note", 0, "python");
    expect(py.some((t) => t.kind === "comment" && t.from === 6)).toBe(true);
    const css = tokenizeCodeLine("color: #fff;", 0, "css");
    expect(css.some((t) => t.kind === "comment")).toBe(false);
  });

  it("ignores non-keyword identifiers and keeps strings intact", () => {
    const line = 'const message = "return const";';
    const tokens = tokenizeCodeLine(line, 0, "js");
    expect(tokens.map((t) => [line.slice(t.from, t.to), t.kind])).toEqual([
      ["const", "keyword"],
      ['"return const"', "string"],
    ]);
  });

  it("handles escaped quotes inside strings", () => {
    const line = 'const s = "a \\"quoted\\" word";';
    const tokens = tokenizeCodeLine(line, 0, "js");
    const str = tokens.find((t) => t.kind === "string");
    expect(str && line.slice(str.from, str.to)).toBe('"a \\"quoted\\" word"');
  });
});

import { describe, expect, it } from "vitest";
import { findInlineMath } from "../../src/features/editor/math";

describe("findInlineMath", () => {
  it("finds inline formulas and trims nothing inside the tex", () => {
    const line = "质能方程 $E = mc^2$ 很简洁";
    const matches = findInlineMath(line);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ tex: "E = mc^2", display: false });
    expect(line.slice(matches[0].from, matches[0].to)).toBe("$E = mc^2$");
  });

  it("finds single-line display formulas", () => {
    const line = "$$\\int_0^1 x^2 dx$$";
    expect(findInlineMath(line)).toEqual([
      { from: 0, to: line.length, tex: "\\int_0^1 x^2 dx", display: true },
    ]);
  });

  it("supports multiple formulas on one line", () => {
    const line = "$a$ 和 $b$";
    const matches = findInlineMath(line);
    expect(matches.map((m) => m.tex)).toEqual(["a", "b"]);
  });

  it("ignores currency amounts and escaped dollars", () => {
    expect(findInlineMath("价格 $5 和 $10")).toEqual([]);
    expect(findInlineMath("转义 \\$x$")).toEqual([]);
    expect(findInlineMath("$ x$")).toEqual([]);
  });

  it("ignores empty or whitespace-only formulas", () => {
    expect(findInlineMath("$$$$")).toEqual([]);
    expect(findInlineMath("$ $")).toEqual([]);
  });
});

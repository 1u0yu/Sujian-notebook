import { describe, expect, it } from "vitest";
import { applyFormat } from "../../src/features/editor/format";

describe("inline formatting", () => {
  it("wraps a selection in bold and selects the inner text", () => {
    const result = applyFormat("hello world", 6, 11, "bold");
    expect(result.value).toBe("hello **world**");
    expect(result.selection).toEqual({ from: 8, to: 13 });
  });

  it("unwraps bold when markers are inside the selection", () => {
    const result = applyFormat("hello **world**", 6, 15, "bold");
    expect(result.value).toBe("hello world");
    expect(result.selection).toEqual({ from: 6, to: 11 });
  });

  it("unwraps bold when markers surround the selection", () => {
    const result = applyFormat("hello **world**", 8, 13, "bold");
    expect(result.value).toBe("hello world");
    expect(result.selection).toEqual({ from: 6, to: 11 });
  });

  it("inserts empty markers at the cursor and removes them on second toggle", () => {
    const added = applyFormat("ab", 1, 1, "bold");
    expect(added.value).toBe("a****b");
    expect(added.selection).toEqual({ from: 3, to: 3 });
    const removed = applyFormat(added.value, added.selection.from, added.selection.to, "bold");
    expect(removed.value).toBe("ab");
    expect(removed.selection).toEqual({ from: 1, to: 1 });
  });

  it("treats bold as italic-compatible instead of unwrapping it", () => {
    const result = applyFormat("**word**", 0, 8, "italic");
    expect(result.value).toBe("***word***");
    expect(result.selection).toEqual({ from: 1, to: 9 });
  });

  it("removes one italic layer from bold+italic text", () => {
    const result = applyFormat("***word***", 1, 9, "italic");
    expect(result.value).toBe("**word**");
    expect(result.selection).toEqual({ from: 0, to: 8 });
  });

  it("wraps strikethrough and inline code", () => {
    expect(applyFormat("abc", 0, 3, "strikethrough").value).toBe("~~abc~~");
    const code = applyFormat("abc", 0, 3, "inlineCode");
    expect(code.value).toBe("`abc`");
    expect(code.selection).toEqual({ from: 1, to: 4 });
  });

  it("inserts a link with selected label or placeholder", () => {
    const withSelection = applyFormat("see docs", 4, 8, "link");
    expect(withSelection.value).toBe("see [docs](链接地址)");
    expect(withSelection.selection).toEqual({ from: 11, to: 15 });

    const collapsed = applyFormat("", 0, 0, "link");
    expect(collapsed.value).toBe("[链接文字](链接地址)");
    expect(collapsed.selection).toEqual({ from: 1, to: 5 });
  });
});

describe("headings", () => {
  it("adds, switches and removes heading prefixes", () => {
    const h1 = applyFormat("Title", 0, 0, "heading1");
    expect(h1.value).toBe("# Title");
    expect(h1.selection).toEqual({ from: 2, to: 2 });

    const h2 = applyFormat(h1.value, 2, 2, "heading2");
    expect(h2.value).toBe("## Title");
    expect(h2.selection).toEqual({ from: 3, to: 3 });

    const plain = applyFormat(h2.value, 3, 3, "heading2");
    expect(plain.value).toBe("Title");
    expect(plain.selection).toEqual({ from: 0, to: 0 });
  });

  it("applies to every selected line and preserves the selected text", () => {
    const doc = "one\ntwo\nthree";
    const result = applyFormat(doc, 4, 7, "heading3");
    expect(result.value).toBe("one\n### two\nthree");
    expect(result.selection).toEqual({ from: 8, to: 11 });
  });

  it("does not include the next line when selection ends at its start", () => {
    const result = applyFormat("one\ntwo", 0, 4, "heading2");
    expect(result.value).toBe("## one\ntwo");
  });
});

describe("block formatting", () => {
  it("toggles quote prefixes", () => {
    const quoted = applyFormat("a\nb", 0, 3, "quote");
    expect(quoted.value).toBe("> a\n> b");
    const plain = applyFormat(quoted.value, 0, quoted.value.length, "quote");
    expect(plain.value).toBe("a\nb");
  });

  it("toggles bullet lists and replaces ordered prefixes", () => {
    const bullet = applyFormat("a\nb", 0, 3, "bulletList");
    expect(bullet.value).toBe("- a\n- b");
    const ordered = applyFormat(bullet.value, 0, bullet.value.length, "orderedList");
    expect(ordered.value).toBe("1. a\n2. b");
    const plain = applyFormat(ordered.value, 0, ordered.value.length, "orderedList");
    expect(plain.value).toBe("a\nb");
    const removed = applyFormat(bullet.value, 0, bullet.value.length, "bulletList");
    expect(removed.value).toBe("a\nb");
  });

  it("wraps a selection in a fenced code block and unwraps it again", () => {
    const wrapped = applyFormat("let x = 1;\nlet y = 2;", 0, 21, "codeBlock");
    expect(wrapped.value).toBe("```\nlet x = 1;\nlet y = 2;\n```");
    expect(wrapped.selection).toEqual({ from: 4, to: 25 });
    const unwrapped = applyFormat(wrapped.value, 0, wrapped.value.length, "codeBlock");
    expect(unwrapped.value).toBe("let x = 1;\nlet y = 2;");
  });

  it("inserts an empty code block template on a blank line", () => {
    const result = applyFormat("abc\n\ndef", 4, 4, "codeBlock");
    expect(result.value).toBe("abc\n```\n\n```\ndef");
    expect(result.selection).toEqual({ from: 8, to: 8 });
  });

  it("clamps out-of-range selections", () => {
    const result = applyFormat("abc", -5, 99, "bold");
    expect(result.value).toBe("**abc**");
  });
});

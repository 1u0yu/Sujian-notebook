import { describe, expect, it } from "vitest";
import { pushRecent, RECENT_LIMIT, type RecentFile } from "../../src/features/external/recent";

function entry(path: string, openedAt = 1): RecentFile {
  return { path, name: path.split("/").pop() ?? path, openedAt };
}

describe("pushRecent", () => {
  it("puts the newest entry first and dedupes by path", () => {
    const list = [entry("/a/one.md", 1), entry("/a/two.md", 2)];
    const next = pushRecent(list, entry("/a/one.md", 3));
    expect(next.map((item) => item.path)).toEqual(["/a/one.md", "/a/two.md"]);
    expect(next[0].openedAt).toBe(3);
  });

  it("truncates to the limit", () => {
    let list: RecentFile[] = [];
    for (let i = 0; i < RECENT_LIMIT + 3; i++) {
      list = pushRecent(list, entry(`/a/${i}.md`, i));
    }
    expect(list).toHaveLength(RECENT_LIMIT);
    expect(list[0].path).toBe(`/a/${RECENT_LIMIT + 2}.md`);
    expect(list[list.length - 1].path).toBe("/a/3.md");
  });
});

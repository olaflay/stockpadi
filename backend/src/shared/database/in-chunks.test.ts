import { describe, expect, it, vi } from "vitest";
import { queryInChunks } from "./in-chunks.js";

describe("queryInChunks", () => {
  it("deduplicates ids, splits requests into bounded chunks, and merges results", async () => {
    const ids = ["a", "b", "c", "a", "d", "e"];
    const fetcher = vi.fn(async (chunk: string[]) => ({
      data: chunk.map((id) => ({ id })),
      error: null,
    }));

    const result = await queryInChunks(ids, fetcher, 2);
    expect(result.error).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls.map((c) => c[0])).toEqual([["a", "b"], ["c", "d"], ["e"]]);
    expect(result.data.map((r) => r.id)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("stops early and returns the first query error", async () => {
    const fetcher = vi.fn(async (chunk: string[]) => (
      chunk.includes("c") ? { data: null, error: { message: "boom" } } : { data: [{ id: chunk[0] }], error: null }
    ));

    const result = await queryInChunks(["a", "b", "c", "d"], fetcher, 2);
    expect(result.error).toEqual({ message: "boom" });
    expect(result.data).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

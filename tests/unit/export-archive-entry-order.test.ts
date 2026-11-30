import { describe, expect, it } from "vitest";
import { orderExportArchiveEntries } from "../../lib/manufacturing/export-archive-entry-order";

describe("orderExportArchiveEntries", () => {
  it("returns the same path order for unsorted and reversed inputs", () => {
    const entries = [
      { archivePath: "models/b.3mf" },
      { archivePath: "models/a.3mf" },
      { archivePath: "metadata/manifest.json" },
    ];

    const sorted = orderExportArchiveEntries(entries);
    const reversed = orderExportArchiveEntries([...entries].reverse());

    expect(sorted?.map(({ archivePath }) => archivePath)).toEqual([
      "metadata/manifest.json",
      "models/a.3mf",
      "models/b.3mf",
    ]);
    expect(reversed).toEqual(sorted);
  });

  it("returns null for duplicate exact paths", () => {
    expect(
      orderExportArchiveEntries([
        { archivePath: "models/part.3mf", value: "first" },
        { archivePath: "models/part.3mf", value: "second" },
      ]),
    ).toBeNull();
  });

  it("returns null for an empty path", () => {
    expect(orderExportArchiveEntries([{ archivePath: "" }])).toBeNull();
  });

  it("returns a new empty array for an empty collection", () => {
    const entries: readonly { archivePath: string }[] = [];

    const sorted = orderExportArchiveEntries(entries);

    expect(sorted).toEqual([]);
    expect(sorted).not.toBe(entries);
  });

  it("keeps each record associated with its archive path without mutating input", () => {
    const entries = [
      { archivePath: "z/mesh.3mf", artifact: "mesh" },
      { archivePath: "a/manifest.json", artifact: "manifest" },
    ];

    const sorted = orderExportArchiveEntries(entries);

    expect(sorted).toEqual([entries[1], entries[0]]);
    expect(sorted?.[0]).toBe(entries[1]);
    expect(sorted?.[1]).toBe(entries[0]);
    expect(entries.map(({ archivePath }) => archivePath)).toEqual([
      "z/mesh.3mf",
      "a/manifest.json",
    ]);
  });
});

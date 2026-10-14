import { describe, it, expect, vi } from "vitest";
import { listAllPages, bucketRestoreOptions } from "./backup.lib.mjs";

/** A fake bucket listing of `total` files, served in pages. */
function pagedLister(total, pageSize) {
  return vi.fn(async (_prefix, { limit, offset }) => ({
    data: Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => ({
      name: `file-${offset + i}.jpg`,
      id: `id-${offset + i}`,
    })),
    error: null,
  }));
}

describe("listAllPages", () => {
  it("returns everything in a single short page", async () => {
    const r = await listAllPages(pagedLister(3, 1000), "", { pageSize: 1000 });
    expect(r.items).toHaveLength(3);
    expect(r.complete).toBe(true);
  });

  // The bug itself: a church with a few years of photos is past one page, and
  // the old code took the first page and reported success.
  it("pages past the first 1,000 files", async () => {
    const r = await listAllPages(pagedLister(2500, 1000), "", { pageSize: 1000 });
    expect(r.items).toHaveLength(2500);
    expect(r.complete).toBe(true);
  });

  // The off-by-one that makes hand-rolled paging wrong: a final page exactly
  // the size of the limit looks like there might be more.
  it("handles a total that is an exact multiple of the page size", async () => {
    const lister = pagedLister(2000, 1000);
    const r = await listAllPages(lister, "", { pageSize: 1000 });
    expect(r.items).toHaveLength(2000);
    expect(r.complete).toBe(true);
    // 1000, 1000, then an empty page proving the end.
    expect(lister).toHaveBeenCalledTimes(3);
  });

  it("handles an empty bucket", async () => {
    const r = await listAllPages(pagedLister(0, 1000), "", { pageSize: 1000 });
    expect(r.items).toEqual([]);
    expect(r.complete).toBe(true);
  });

  // A listing failure must be visible. The old code dropped it on the floor and
  // the backup still exited 0.
  it("reports an incomplete listing instead of pretending it finished", async () => {
    const onError = vi.fn();
    const lister = vi.fn(async (_p, { offset }) =>
      offset === 0
        ? {
            data: Array.from({ length: 1000 }, (_, i) => ({ name: `f${i}`, id: `i${i}` })),
            error: null,
          }
        : { data: null, error: { message: "network" } },
    );
    const r = await listAllPages(lister, "", { pageSize: 1000, onError });
    expect(r.complete).toBe(false);
    // What it did read is kept: some of the data beats none, as long as nobody
    // is told it is a complete backup.
    expect(r.items).toHaveLength(1000);
    expect(onError).toHaveBeenCalledOnce();
  });
});

describe("bucketRestoreOptions", () => {
  // The one that matters. A bucket of children's photos must not come back
  // public because the backup happened to predate the metadata.
  it("defaults to private when the backup recorded nothing", () => {
    expect(bucketRestoreOptions(undefined).public).toBe(false);
    expect(bucketRestoreOptions({}).public).toBe(false);
  });

  it("stays private when the bucket was private", () => {
    expect(bucketRestoreOptions({ public: false }).public).toBe(false);
  });

  it("restores a genuinely public bucket as public", () => {
    expect(bucketRestoreOptions({ public: true }).public).toBe(true);
  });

  // Anything other than exactly `true` is not a recorded "yes".
  it("treats a truthy-but-not-true value as private", () => {
    expect(bucketRestoreOptions({ public: "true" }).public).toBe(false);
    expect(bucketRestoreOptions({ public: 1 }).public).toBe(false);
  });

  it("carries limits through when they were recorded", () => {
    expect(bucketRestoreOptions({ public: true, file_size_limit: 5242880 })).toEqual({
      public: true,
      fileSizeLimit: 5242880,
    });
    expect(bucketRestoreOptions({ allowed_mime_types: ["image/png"] })).toEqual({
      public: false,
      allowedMimeTypes: ["image/png"],
    });
  });
});

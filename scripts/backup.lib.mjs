// Pure helpers for scripts/backup.mjs, split out so they can be tested without
// a Supabase project, a passphrase or a filesystem.

/**
 * Read every entry under one storage prefix, a page at a time.
 *
 * OPS-01: the backup used to call `list(prefix, { limit: 1000 })` once and take
 * whatever came back. A church with a few years of photos has more than a
 * thousand files in a bucket, so the backup quietly contained the first
 * thousand of them and still reported success. The failure mode is the worst
 * kind: silent, and only discovered when somebody needs the backup.
 *
 * `listPage(prefix, { limit, offset })` returns `{ data, error }`, matching the
 * Supabase client. A page shorter than `limit` is the last one. An error stops
 * paging for that prefix and is recorded rather than thrown, so one unreadable
 * folder does not abandon the rest of the backup — but it does mean the run is
 * incomplete, which the caller reports and exits non-zero on.
 */
export async function listAllPages(listPage, prefix, { pageSize = 1000, onError } = {}) {
  const all = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await listPage(prefix, { limit: pageSize, offset });
    if (error) {
      if (onError) onError(error);
      return { items: all, complete: false };
    }
    const page = data ?? [];
    all.push(...page);
    // A short page is the end. An exactly-full page means there may be more,
    // so one extra request is made and comes back empty: correct, and cheap.
    if (page.length < pageSize) return { items: all, complete: true };
  }
}

/**
 * How a bucket should be recreated during a restore.
 *
 * OPS-01: restore used to create any missing bucket with `public: true`,
 * including ones holding photographs of children. A restore must never be the
 * thing that publishes a church's private files.
 *
 * With no recorded metadata (a backup taken before this was written), the
 * answer is private. Being wrong in the private direction is recoverable; being
 * wrong the other way is not.
 */
export function bucketRestoreOptions(meta) {
  const m = meta ?? {};
  return {
    public: m.public === true,
    ...(m.file_size_limit ? { fileSizeLimit: m.file_size_limit } : {}),
    ...(m.allowed_mime_types ? { allowedMimeTypes: m.allowed_mime_types } : {}),
  };
}

// Maintenance utility: list auth users who never confirmed their email.
// Useful after bulk CSV imports to see who hasn't accepted their invite.
//
// Usage (needs the instance's server env vars):
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/list-unconfirmed-users.mjs
const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.");
  process.exit(1);
}
const { createClient } = await import("@supabase/supabase-js");
const sb = createClient(url, key);
let page = 1,
  all = [];
while (true) {
  const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) {
    console.error(error);
    process.exit(1);
  }
  all.push(...data.users);
  if (data.users.length < 1000) break;
  page++;
}
const unconf = all.filter((u) => !u.email_confirmed_at && !u.deleted_at && u.email);
console.log(
  JSON.stringify(
    {
      total: all.length,
      unconfirmed: unconf.length,
      emails: unconf.map((u) => ({ email: u.email, created_at: u.created_at })),
    },
    null,
    2,
  ),
);

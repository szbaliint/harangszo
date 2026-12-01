// Migration 017 (the day's readings) against a real Postgres (PGlite, in memory): it runs twice on the schema before it
// and on schema.sql; anyone may read daily_readings, nobody but the import (service_role) may write it, and
// import_daily_readings() upserts by day within the table's limits.
//
// Not part of `npm test`: it needs @electric-sql/pglite, which is not a repo dependency. Run it with a directory
// that has PGlite installed (outside the repo):
//   mkdir -p /tmp/pg && (cd /tmp/pg && npm init -y >/dev/null && npm i @electric-sql/pglite)
//   PGLITE_DIR=/tmp/pg node tests/sql/readings.pglite.mjs
// Exit code 0 = every check passed. Supabase's auth/storage schemas and roles are stubbed below (just enough to run).
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const dir = process.env.PGLITE_DIR;
if (!dir) { console.error("Set PGLITE_DIR to a directory with @electric-sql/pglite installed (see the comment at the top)."); process.exit(2); }
const { PGlite } = createRequire(path.resolve(dir) + "/")("@electric-sql/pglite");

const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
const MIGRATION = read("supabase/migrations/017_daily_readings.sql");
const STUBS = `
  create role anon; create role authenticated; create role service_role bypassrls;
  -- as on Supabase: every role may use new tables of public (RLS and the migration's grants decide)
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to service_role;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
  grant usage on schema auth to anon, authenticated, service_role;
  create schema storage;
  create table storage.buckets (id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id),
    name text, owner uuid default auth.uid());
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant select, insert, update, delete on storage.objects to authenticated, service_role;
  grant select on storage.buckets to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
`;

let passed = 0;
const ok = (name, fn) => Promise.resolve().then(fn).then(() => { passed++; console.log("  ok  " + name); },
  e => { console.error("  FAIL " + name + "\n       " + e.message); process.exitCode = 1; });
async function fresh(schemaSql) { const db = new PGlite(); await db.exec(STUBS); await db.exec(schemaSql); return db; }
const rejects = async (db, sql, params, re) => { await assert.rejects(db.query(sql, params), re); };

console.log("Runs twice");
let before = null;
try { before = execFileSync("git", ["-C", ROOT, "show", "1fa5f52:supabase/schema.sql"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch { }
if (before) {
  await ok("017 twice on the schema before 017", async () => {
    const db = await fresh(before);
    await db.exec(MIGRATION); await db.exec(MIGRATION);
    assert.equal((await db.query(`select count(*)::int as n from public.daily_readings`)).rows[0].n, 0);
    await db.close();
  });
} else console.log("  (skipped: the pre-017 schema is not in this git checkout)");

const db = await fresh(read("supabase/schema.sql"));
await ok("schema.sql again, then 017 twice on top", async () => { await db.exec(read("supabase/schema.sql")); await db.exec(MIGRATION); await db.exec(MIGRATION); });

const ROWS = [
  { day: "2026-11-30", day_name: "Szent András apostol – Ü", readings: ["Róm 10,9-18", "Zsolt 18", "Mt 4,18-22"], gospel: "Mt 4,18-22", url: "https://igenaptar.katolikus.hu/nap/index.php?holnap=2026-11-30" },
  { day: "2026-12-01", day_name: "1. adventi hét kedd", readings: ["Iz 11,1-10", "Zsolt 71", "Lk 10,21-24"], gospel: "Lk 10,21-24", url: "https://igenaptar.katolikus.hu/nap/index.php?holnap=2026-12-01" },
];
const asRole = async (role, fn) => { await db.exec(`set role ${role}`); try { return await fn(); } finally { await db.exec(`reset role`); } };

console.log("import_daily_readings()");
await ok("the import (service_role) writes days and replaces a day it writes again", async () => {
  assert.equal((await asRole("service_role", () => db.query(`select public.import_daily_readings($1::jsonb) as n`, [JSON.stringify(ROWS)]))).rows[0].n, 2);
  const again = [{ ...ROWS[1], day_name: "Advent 1. hete, kedd", readings: ["Iz 11,1-10", "Zsolt 71", "Lk 10,21-24"] }, ROWS[1]];  // the same day twice: one row
  assert.equal((await asRole("service_role", () => db.query(`select public.import_daily_readings($1::jsonb) as n`, [JSON.stringify(again)]))).rows[0].n, 1);
  const r = (await db.query(`select day::text, day_name, readings, gospel, url from public.daily_readings order by day`)).rows;
  assert.deepEqual(r.map(x => x.day), ["2026-11-30", "2026-12-01"]);
  assert.deepEqual(r[0].readings, ["Róm 10,9-18", "Zsolt 18", "Mt 4,18-22"]);
  assert.equal(r[0].gospel, "Mt 4,18-22");
  assert.match(r[1].url, /^https:\/\/igenaptar\.katolikus\.hu\//);
  assert.equal(await asRole("service_role", async () => (await db.query(`select public.import_daily_readings('[]'::jsonb) as n`)).rows[0].n), 0);
  assert.equal(await asRole("service_role", async () => (await db.query(`select public.import_daily_readings(null) as n`)).rows[0].n), 0);
});

await ok("the table's limits: name 1–200, Gospel ≤ 60, each reading 1–80 (≤ 12), https links only", async () => {
  const bad = [
    { ...ROWS[0], day: "2026-12-02", day_name: "" },
    { ...ROWS[0], day: "2026-12-02", day_name: "x".repeat(201) },
    { ...ROWS[0], day: "2026-12-02", gospel: "M".repeat(61) },
    { ...ROWS[0], day: "2026-12-02", readings: ["R".repeat(81)] },
    { ...ROWS[0], day: "2026-12-02", readings: [""] },
    { ...ROWS[0], day: "2026-12-02", readings: Array(13).fill("Zsolt 1") },
    { ...ROWS[0], day: "2026-12-02", url: "http://igenaptar.katolikus.hu/" },
    { ...ROWS[0], day: "2026-12-02", url: "javascript:alert(1)" },
  ];
  for (const b of bad) await rejects(db, `select public.import_daily_readings($1::jsonb)`, [JSON.stringify([b])], /daily_readings_check|null value/);
  // no Gospel and no link is allowed (a day the source has no Gospel for)
  await db.query(`select public.import_daily_readings($1::jsonb)`, [JSON.stringify([{ day: "2026-12-03", day_name: "1. adventi hét csütörtök", readings: [] }])]);
  assert.equal((await db.query(`select gospel, url from public.daily_readings where day = '2026-12-03'`)).rows[0].gospel, null);
});

console.log("Who may do what");
await ok("anon and signed-in users read every row", async () => {
  for (const role of ["anon", "authenticated"]) {
    const n = await asRole(role, async () => (await db.query(`select count(*)::int as n from public.daily_readings`)).rows[0].n);
    assert.equal(n, 3, role);
  }
});
await ok("anon and signed-in users cannot write the table or run the import", async () => {
  for (const role of ["anon", "authenticated"]) {
    await asRole(role, async () => {
      await assert.rejects(db.query(`insert into public.daily_readings (day, day_name) values ('2027-01-01', 'x')`), /permission denied|row-level security/, role);
      await assert.rejects(db.query(`update public.daily_readings set day_name = 'x'`), /permission denied/, role);
      await assert.rejects(db.query(`delete from public.daily_readings`), /permission denied/, role);
      await assert.rejects(db.query(`select public.import_daily_readings($1::jsonb)`, [JSON.stringify(ROWS)]), /permission denied/, role);
    });
  }
  assert.equal((await db.query(`select day_name from public.daily_readings where day = '2026-11-30'`)).rows[0].day_name, "Szent András apostol – Ü");
});
await ok("RLS is on and the only policy is the public read", async () => {
  assert.equal((await db.query(`select relrowsecurity from pg_class where oid = 'public.daily_readings'::regclass`)).rows[0].relrowsecurity, true);
  const pols = (await db.query(`select polname, polcmd from pg_policy where polrelid = 'public.daily_readings'::regclass`)).rows;
  assert.deepEqual(pols.map(p => [p.polname, p.polcmd]), [["daily_readings public read", "r"]]);
});

await db.close();
console.log(process.exitCode ? "FAILED" : `all ${passed} checks passed`);

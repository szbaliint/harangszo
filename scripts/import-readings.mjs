// Imports the day's readings from igenaptar.katolikus.hu into daily_readings (migration 017), for the map's
// "Mai evangélium" line: each day's liturgical name, the references of its readings and the link to the day's page.
// Never the Bible text itself (the Hungarian lectionary is under copyright): the map links to igenaptar for that.
// Polite: one request per month page (this month and the next, in Budapest), one after the other, with a clear User-Agent.
// Runs in GitHub Actions every night (.github/workflows/import-readings.yml); a run with nothing new rewrites the same days.
//
// Env: SUPABASE_URL, SUPABASE_SECRET_KEY   Optional: DRY_RUN=1 (only read and show), SOURCE_HTML=<local month page>
// No dependencies (Node 22).
import fs from "node:fs";
import { USER_AGENT, monthUrl, monthsFrom, decodePage, parseMonth, mergeDays } from "./lib/readings.mjs";

const url = (process.env.SUPABASE_URL || "").replace(/\/$/, ""), key = process.env.SUPABASE_SECRET_KEY || "";
const DRY = process.env.DRY_RUN === "1";
const H = () => ({ apikey: key, ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}), "Content-Type": "application/json" });

async function monthPage(ym) {
  const res = await fetch(monthUrl(ym), { headers: { "User-Agent": USER_AGENT, Accept: "text/html" }, redirect: "follow" });
  if (!res.ok) throw new Error(`${monthUrl(ym)} → HTTP ${res.status}`);
  return decodePage(new Uint8Array(await res.arrayBuffer()), res.headers.get("content-type") || "");
}

async function main() {
  if (!DRY && (!url || !key)) throw new Error("Set the SUPABASE_URL and SUPABASE_SECRET_KEY repository secrets first.");
  const lists = [];
  if (process.env.SOURCE_HTML) lists.push(parseMonth(fs.readFileSync(process.env.SOURCE_HTML, "utf8")));
  else for (const ym of monthsFrom(new Date())) { console.log(`Reading ${monthUrl(ym)}`); lists.push(parseMonth(await monthPage(ym))); }
  const rows = mergeDays(lists);
  const withGospel = rows.filter(r => r.gospel).length;
  console.log(`${rows.length} days (${rows[0]?.day || "–"} – ${rows[rows.length - 1]?.day || "–"}), ${withGospel} with a Gospel.`);
  // The page's layout may have changed: write nothing rather than half a month of wrong rows.
  if (rows.length < 10 || withGospel < rows.length * 0.8) throw new Error("The month pages do not look as usual (too few days or Gospels); their layout may have changed. Nothing was written.");
  let n = null;
  if (!DRY) {
    const res = await fetch(`${url}/rest/v1/rpc/import_daily_readings`, { method: "POST", headers: H(), body: JSON.stringify({ rows }) });
    if (!res.ok) throw new Error(`import_daily_readings → HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    n = await res.json();
  }
  const md = [`# Igenaptár – napi olvasmányok${DRY ? " (próbafuttatás)" : ""}`, "", ...(n == null ? [] : [`${n} nap mentve.`, ""]),
    ...rows.map(r => `- **${r.day}** ${r.day_name}: ${r.readings.join(" · ")}${r.gospel ? "" : " (nincs evangélium)"}`)].join("\n") + "\n";
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  console.log(md);
}

main().catch(err => { console.error(err.message || err); process.exit(1); });

// The day's readings (daily_readings, migration 017) on the map: today's Gospel as a link to igenaptar under the
// Indulások header's church-year line, the day's own name preferred there when it says more than the week, the Gospel
// of the church page's selected day, the offline copy, and nothing at all when there is no data or no Supabase.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium, devices } from "./helpers/playwright.mjs";
import { startServer } from "./helpers/server.mjs";
import { mockSupabase } from "./helpers/supabase-mock.mjs";

const { defaultBrowserType: _, ...IPHONE } = devices["iPhone 13"];
const DATA = JSON.parse(readFileSync(new URL("./fixtures/board-churches.json", import.meta.url), "utf8"));
const day = d => `https://igenaptar.katolikus.hu/nap/index.php?holnap=${d}`;
const READINGS = [
  { day: "2026-11-30", day_name: "Szent András apostol – Ü", gospel: "Mt 4,18-22", url: day("2026-11-30") },
  { day: "2026-12-01", day_name: "1. adventi hét kedd", gospel: "Lk 10,21-24", url: day("2026-12-01") },
  { day: "2026-12-02", day_name: "1. adventi hét szerda", gospel: "Mt 15,29-37", url: day("2026-12-02") },
  { day: "2026-12-06", day_name: "Advent 2. vasárnapja", gospel: "Mk 1,1-8", url: day("2026-12-06") },
];

let server, browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.stop(); });

async function open({ now = "2026-12-01T09:00:00+01:00", readings = READINGS, live = true, url = "/index.html", context } = {}) {
  const ctx = context || await browser.newContext({ ...IPHONE, timezoneId: "Europe/Budapest", serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message));
  let calls = [];
  if (live) ({ calls } = await mockSupabase(page, { rpc: { public_data: () => DATA, track: () => null }, tables: { daily_readings: readings } }));
  await page.route(/igenaptar\.katolikus\.hu/, r => r.abort());
  await page.clock.setFixedTime(new Date(now));
  await page.goto(server.url + url);
  await page.locator("#i-rows li, #i-empty .board-empty, .pass, .detail").first().waitFor({ timeout: 15000 });
  return { page, errors, calls, ctx, close: () => ctx.close() };
}
const gospelLink = page => page.locator("#i-read a");

test("Indulások: today's Gospel as a link to the day's page on igenaptar, under the church-year line", async () => {
  const { page, errors, calls, close } = await open();
  try {
    await gospelLink(page).waitFor();
    assert.match(await gospelLink(page).textContent(), /^Mai evangélium: Lk 10,21-24/);
    assert.deepEqual(await gospelLink(page).evaluate(a => [a.getAttribute("href"), a.target, a.rel.split(" ").includes("noopener")]),
      [day("2026-12-01"), "_blank", true]);
    // A plain weekday's name ("1. adventi hét kedd") says no more than the week: the line keeps the next Sunday.
    assert.equal(await page.locator("#i-lit").textContent(), "Advent 1. hete · vasárnap: Advent 2. vasárnapja");
    // The church-year line, then the Gospel, then the segments.
    const y = s => page.locator(s).evaluate(e => e.getBoundingClientRect().top);
    assert.ok(await y("#i-lit") < await y("#i-read") && await y("#i-read") < await y("#i-seg"));
    // Today and the next 7 days, from our own database only; the Bible text is never asked for.
    const q = calls.filter(c => c.path === "/rest/v1/daily_readings").map(c => decodeURIComponent(c.query));
    assert.equal(q.length, 1);
    assert.match(q[0], /day=gte\.2026-12-01/); assert.match(q[0], /day=lte\.2026-12-08/);
    assert.match(q[0], /select=day,day_name,gospel,url(&|$)/);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("the day's own name from the table is preferred when it is a feast or a saint", async () => {
  const { page, errors, close } = await open({ now: "2026-11-30T09:00:00+01:00" });
  try {
    await gospelLink(page).waitFor();
    assert.equal(await page.locator("#i-lit").textContent(), "Advent 1. hete · Szent András apostol – Ü");
    assert.match(await gospelLink(page).textContent(), /^Mai evangélium: Mt 4,18-22/);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("no row for today, or no table yet: no Gospel line and no error", async () => {
  for (const readings of [[], 404]) {
    const { page, errors, close } = await open({ now: "2026-12-04T09:00:00+01:00", readings });
    try {
      await page.waitForTimeout(400);
      assert.equal(await page.locator("#i-read").isHidden(), true, String(readings));
      assert.equal(await page.locator("#i-read").textContent(), "");
      assert.equal(await page.locator("#i-lit").textContent(), "Advent 1. hete · vasárnap: Advent 2. vasárnapja");
      assert.deepEqual(errors, []);
    } finally { await close(); }
  }
});

test("demo mode (no Supabase): no readings line and no request for one", async () => {
  const ctx = await browser.newContext({ ...IPHONE, timezoneId: "Europe/Budapest", serviceWorkers: "block" });
  const page = await ctx.newPage(); const reqs = [];
  page.on("request", r => { if (/daily_readings|igenaptar/.test(r.url())) reqs.push(r.url()); });
  try {
    await page.route(/commons\.wikimedia\.org/, r => r.abort());
    await page.clock.setFixedTime(new Date("2026-12-01T09:00:00+01:00"));
    await page.goto(server.url + "/index.html");
    await page.waitForSelector(".pass, .board-empty");
    assert.equal(await page.locator("#i-read").isHidden(), true);
    assert.deepEqual(reqs, []);
  } finally { await ctx.close(); }
});

test("the next visit shows the saved Gospel offline", async () => {
  const first = await open();
  try {
    await gospelLink(first.page).waitFor();
    assert.ok(await first.page.evaluate(() => JSON.parse(localStorage.getItem("harangszo.readings.v1")).rows.map(r => r.day).join() === "2026-12-01,2026-12-02,2026-12-06"));
    const page = await first.ctx.newPage();
    await mockSupabase(page, { rpc: { public_data: () => DATA, track: () => null } });
    await page.route(/\/rest\/v1\/daily_readings/, r => r.abort("internetdisconnected"));
    await page.clock.setFixedTime(new Date("2026-12-02T08:00:00+01:00"));
    await page.goto(server.url + "/index.html");
    await page.locator("#i-read a").waitFor({ timeout: 5000 });
    assert.match(await page.locator("#i-read a").textContent(), /^Mai evangélium: Mt 15,29-37/, "the next day from the saved week");
  } finally { await first.close(); }
});

test("church page: the selected day's Gospel, a link; a day without one shows none", async () => {
  const { page, errors, close } = await open({ url: "/index.html#t=403" });
  try {
    await page.locator(".detail #d-gospel a").waitFor();
    assert.match(await page.locator("#d-gospel a").textContent(), /^Mai evangélium: Lk 10,21-24/);
    // The Gospel sits under the day's line, before the day's times.
    const y = s => page.locator(s).evaluate(e => e.getBoundingClientRect().top);
    assert.ok(await y("#d-dayline") < await y("#d-gospel") && await y("#d-gospel") < await y("#d-day"));
    await page.locator('.d-days button[data-off="1"]').click();
    assert.match(await page.locator("#d-gospel a").textContent(), /^Evangélium: Mt 15,29-37/);
    assert.equal(await page.locator("#d-gospel a").getAttribute("href"), day("2026-12-02"));
    await page.locator('.d-days button[data-off="2"]').click();
    assert.equal(await page.locator("#d-gospel").count(), 0, "no row for 3 December: nothing");
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

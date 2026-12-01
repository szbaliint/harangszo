// Church page additions: "A közelben" (the 5 nearest other churches, the walk from this one and their next time of the
// selected day, as board rows), "Térképen" (the map on this church) and the week split by kind (Mise / Gyónás /
// Szentségimádás, only the kinds the church has). Live mode against the fake Supabase; Wednesday 25 November 2026, 17:48.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium, devices } from "./helpers/playwright.mjs";
import { startServer } from "./helpers/server.mjs";
import { mockSupabase } from "./helpers/supabase-mock.mjs";

const { defaultBrowserType: _, ...IPHONE } = devices["iPhone 13"];
const VIEWS = { "iPhone 13": IPHONE, "1440x900": { viewport: { width: 1440, height: 900 } } };
const DATA = JSON.parse(readFileSync(new URL("./fixtures/board-churches.json", import.meta.url), "utf8"));
// The Mátyás-templom also has adoration on Fridays.
const MORE = DATA.map(c => c.id === 403 ? { ...c, services: [...c.services, { kind: "adoration", days: [5], start: "15:00", end: "16:00", note: "csendes" }] } : c);

let server, browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.stop(); });

async function open(id, { view = "iPhone 13", data = MORE } = {}) {
  const context = await browser.newContext({ ...VIEWS[view], timezoneId: "Europe/Budapest", serviceWorkers: "block" });
  const page = await context.newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message));
  await mockSupabase(page, { rpc: { public_data: () => data, track: () => null } });
  await page.route(/upload\.wikimedia\.org/, r => r.abort());
  await page.clock.setFixedTime(new Date("2026-11-25T17:48:00+01:00"));
  await page.goto(`${server.url}/index.html#t=${id}`);
  await page.waitForSelector(`.detail[data-id="${id}"]`, { timeout: 15000 });
  await page.waitForFunction(() => !/\bvt-/.test(document.documentElement.className));
  return { page, errors, close: () => context.close() };
}
const nearRows = page => page.$$eval("#d-near .brow", bs => bs.map(b => [b.dataset.id, b.querySelector(".b-t").textContent, b.querySelector(".b-name").textContent,
  b.querySelector(".b-sub").textContent, b.querySelector(".b-w").textContent]));

test("A közelben: the five nearest other churches from this one, their next time today and the walk, as board rows", async () => {
  const { page, errors, close } = await open(401);
  try {
    assert.equal(await page.locator("#d-near h3").textContent(), "A közelben");
    assert.deepEqual(await page.$$eval("#d-near .bcols span", s => s.map(x => x.textContent)), ["Idő", "Templom", "Séta"]);
    assert.deepEqual(await nearRows(page), [
      ["402", "18:00", "Árpád-házi Szent Erzsébet-templom", "szentmise", "2 p"],
      ["406", "18:45", "Vízivárosi Szent Ferenc sebei templom", "szentmise", "2 p"],
      ["403", "18:00", "Mátyás-templom", "szentmise", "7 p"],
      ["405", "17:00", "Országúti Ferences templom", "most tart szentségimádás 19:00-ig", "8 p"],
      ["407", "18:00", "Krisztinavárosi Havas Boldogasszony-templom", "szentmise", "15 p"],
    ]);
    // Going on now: the board's red "most tart" chip; nothing else in the list has one.
    assert.deepEqual(await page.$$eval("#d-near .chip", cs => cs.map(c => [c.closest(".brow").dataset.id, c.className, c.textContent])), [["405", "chip now", "most tart"]]);
    // After the folds, before the honest line.
    const y = s => page.locator(s).evaluate(e => e.getBoundingClientRect().top);
    assert.ok(await y(".d-folds") < await y("#d-near") && await y("#d-near") < await y("#d-honest"));
    // Another day: their times of that day (only the Mátyás-templom has a Thursday Mass in the fixture).
    await page.locator('.d-days button[data-off="1"]').click();
    assert.deepEqual((await nearRows(page)).map(r => [r[1], r[3]]), [["–", "nincs alkalom"], ["–", "nincs alkalom"], ["07:00", "szentmise"], ["–", "nincs alkalom"], ["–", "nincs alkalom"]]);
    // A row opens that church.
    await page.locator('#d-near .brow[data-id="403"]').click();
    await page.waitForSelector('.detail[data-id="403"]');
    assert.equal(await page.locator(".d-name").textContent(), "Mátyás-templom");
    assert.ok(!(await nearRows(page)).some(r => r[0] === "403"), "never itself");
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("Térképen (phone): the Térkép tab on this church, picked in the mini pass", async () => {
  const { page, errors, close } = await open(401);
  try {
    const btn = page.locator(".d-actions #on-map");
    assert.equal((await btn.textContent()).trim(), "Térképen");
    const [go, map] = await page.$$eval(".d-gorow > *", els => els.map(e => e.getBoundingClientRect()).map(r => ({ top: Math.round(r.top), h: r.height })));
    assert.equal(go.top, map.top, "beside Útvonal"); assert.ok(map.h >= 44);
    await btn.click();
    await page.waitForFunction(() => document.querySelector("#app").dataset.view === "map");
    assert.equal(await page.locator('.tab[data-tab="map"]').getAttribute("aria-pressed"), "true");
    assert.equal(await page.evaluate(() => S.pick), 401);
    assert.match(await page.locator("#mapcard").textContent(), /Szent Anna-templom/);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("Térképen (desktop): the map beside the page comes to the church; the page stays", async () => {
  const { page, errors, close } = await open(401, { view: "1440x900" });
  try {
    await page.locator("#on-map").click();
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => document.querySelector("#app").dataset.view), "church");
    assert.equal(await page.locator('.detail[data-id="401"]').count(), 1);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("the week, one kind at a time: Mise first, then Gyónás and Szentségimádás, only the kinds the church has", async () => {
  const { page, errors, close } = await open(403);
  try {
    await page.click("#f-week summary");
    await page.locator("#d-wseg").waitFor({ state: "visible" });
    const seg = () => page.$$eval("#d-wseg button", bs => bs.map(b => [b.dataset.wk, b.getAttribute("aria-pressed")]));
    assert.deepEqual(await seg(), [["mass", "true"], ["conf", "false"], ["ador", "false"]]);
    assert.equal(await page.locator("#f-week .count").textContent(), "6", "every rule of the week counts");
    const head = () => page.locator("#week-t thead th:nth-child(2)").textContent();
    const day = n => page.locator(`#week-t tbody tr:nth-child(${n}) td`).first().textContent();   // 1 = Monday
    assert.equal(await head(), "Szentmise");
    assert.match(await day(3), /^07:00.*18:00/, "Wednesday's Masses");
    assert.doesNotMatch(await day(3), /17:00/, "no confession among the Masses");
    await page.click('#d-wseg [data-wk="conf"]');
    assert.equal(await head(), "Gyónás");
    assert.equal(await day(3), "17:00–17:45");
    assert.equal(await day(1), "–");
    await page.click('#d-wseg [data-wk="ador"]');
    assert.equal(await head(), "Szentségimádás");
    assert.equal(await day(5), "15:00–16:00csendes");
    assert.deepEqual(await seg(), [["mass", "false"], ["conf", "false"], ["ador", "true"]]);
    // The fold stays open, and the chosen kind survives the minute's re-render.
    await page.evaluate(() => render());
    assert.equal(await page.locator("#f-week").getAttribute("open"), "");
    assert.equal(await head(), "Szentségimádás");
    // The three segments fit side by side, none overflowing.
    assert.equal(await page.locator("#d-wseg").evaluate(e => e.scrollWidth <= e.clientWidth && [...e.children].every(b => b.scrollWidth <= b.clientWidth)), true);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("a church with Masses only has no week segments; another church starts on Mise again", async () => {
  const { page, errors, close } = await open(406);
  try {
    await page.click("#f-week summary");
    await page.locator("#week-t").waitFor({ state: "visible" });
    assert.equal(await page.locator("#d-wseg").count(), 0);
    assert.equal(await page.locator("#week-t thead th:nth-child(2)").textContent(), "Szentmise");
    await page.evaluate(() => { S.wk = "ador"; select(403, { week: true }); });
    await page.waitForSelector('.detail[data-id="403"] #d-wseg');
    assert.equal(await page.locator('#d-wseg [aria-pressed="true"]').getAttribute("data-wk"), "mass");
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

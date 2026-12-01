// Gyors keresések: ready-made searches with their own links (#k=…) that open Keresés with the right day, kind and
// filters (feasts on their next date, Rorate only in Advent, a language on its nearest day), and the page that lists them
// (#gyors, from Keresés and the footer) with the languages Masses are said in. Live mode, the fake Supabase.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium, devices } from "./helpers/playwright.mjs";
import { startServer } from "./helpers/server.mjs";
import { mockSupabase } from "./helpers/supabase-mock.mjs";

const { defaultBrowserType: _, ...IPHONE } = devices["iPhone 13"];
const BOARD = JSON.parse(readFileSync(new URL("./fixtures/board-churches.json", import.meta.url), "utf8"));
// Languages: English on Sundays at one church, German at two on Wednesdays; Hungarian is not a foreign language.
const add = { 402: [{ kind: "mass", days: [0], start: "11:30", tags: ["lang:en"] }], 404: [{ kind: "mass", days: [3], start: "08:00", tags: ["lang:de"] }],
  405: [{ kind: "mass", days: [0], start: "09:00", tags: ["lang:hu"] }] };
const DATA = BOARD.map(c => ({ ...c, services: [...c.services.map((s, i) => c.id === 403 && i === 1 ? { ...s, tags: ["lang:de"] } : s), ...(add[c.id] || [])] }));
const TUE = "2026-12-01T09:00:00+01:00";   // Advent

let server, browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.stop(); });

async function open({ hash = "", now = TUE } = {}) {
  const context = await browser.newContext({ ...IPHONE, timezoneId: "Europe/Budapest", serviceWorkers: "block" });
  const page = await context.newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message));
  await mockSupabase(page, { rpc: { public_data: () => DATA, track: () => null } });
  await page.route(/upload\.wikimedia\.org/, r => r.abort());
  await page.clock.setFixedTime(new Date(now));
  await page.goto(`${server.url}/index.html${hash}`);
  await page.locator("#i-rows li, .board-empty, .pass, .presets, #s-results .lhead").first().waitFor({ timeout: 15000 });
  await settled(page);
  return { page, errors, close: () => context.close() };
}
const settled = page => page.waitForFunction(() => !/\bvt-/.test(document.documentElement.className));
const rowsOf = (page, sel) => page.$$eval(`${sel} .q-row`, as => as.map(a => [a.querySelector(".q-name").textContent, a.querySelector(".q-sub").textContent, a.getAttribute("href")]));
const heading = page => page.locator("#s-results .l-h").textContent();
const pressed = page => page.locator('#s-filters [data-kind][aria-pressed="true"]').getAttribute("data-kind");

test("#gyors: the ready-made searches in plain words, each with its own link, then the languages with their counts", async () => {
  const { page, errors, close } = await open({ hash: "#gyors" });
  try {
    assert.equal(await page.locator(".presets h1").textContent(), "Gyors keresések");
    assert.equal(await page.locator('.tab[aria-pressed="true"]').getAttribute("data-tab"), "list", "inside Keresés");
    assert.deepEqual(await rowsOf(page, ".q-list:first-of-type"), [
      ["Vasárnapi szentmise", "vasárnap, dec. 6.", "#k=vasarnap"],
      ["Szombat esti (előesti) szentmise", "szombat, dec. 5., 16 órától", "#k=szombat-este"],
      ["Esti szentmise", "ma, 17 órától", "#k=este"],
      ["Gyónás", "ma", "#k=gyonas"],
      ["Szentségimádás", "ma", "#k=szentsegimadas"],
      ["Rorate, adventi hajnali mise", "holnap", "#k=rorate"],
      ["Éjféli mise szenteste", "csütörtök, dec. 24., 22 órától", "#k=ejfeli"],
      ["Karácsony napja", "péntek, dec. 25.", "#k=karacsony"],
      ["Húsvétvasárnap", "vasárnap, 2027. márc. 28.", "#k=husvet"],
    ]);
    assert.equal(await page.locator("#q-langs").textContent(), "Szentmise idegen nyelven");
    assert.deepEqual(await rowsOf(page, '[aria-labelledby="q-langs"]'), [
      ["Német nyelvű szentmise", "2 templom", "#k=nyelv:de"],
      ["Angol nyelvű szentmise", "1 templom", "#k=nyelv:en"],
    ]);
    // Every row is a 44px+ target; the page fits the phone.
    for (const h of await page.$$eval(".q-row", as => as.map(a => a.getBoundingClientRect().height))) assert.ok(h >= 44, String(h));
    assert.equal(await page.evaluate(() => document.querySelector("#col").scrollWidth <= innerWidth), true);
    // Vissza: Keresés, and the address forgets #gyors.
    await page.click("#q-back"); await settled(page);
    await page.waitForSelector("#q");
    assert.equal(await page.evaluate(() => location.hash), "");
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("a language: Keresés with that kind of Mass on the nearest day that has one, and its link in the address", async () => {
  const { page, errors, close } = await open({ hash: "#gyors" });
  try {
    await page.click('.q-row[href="#k=nyelv:en"]'); await settled(page);
    await page.waitForSelector("#s-results .l-h");
    assert.equal(await page.evaluate(() => location.hash), "#k=nyelv:en");
    assert.equal(await heading(page), "Angol nyelvű szentmise");
    assert.equal(await page.locator("#s-results .s-pnote").textContent(), "A legközelebbi nap, amikor van: vasárnap, dec. 6.");
    assert.deepEqual(await page.$eval("#day", s => [s.value, s.selectedOptions[0].textContent]), ["5", "Vasárnap, dec. 6."]);
    assert.equal(await pressed(page), "mass");
    assert.equal(await page.evaluate(() => S.f.tag), "lang:en");
    assert.deepEqual(await page.$$eval("#s-results .brow", bs => bs.map(b => [b.querySelector(".b-t").textContent, b.querySelector(".b-name").textContent])),
      [["11:30", "Árpád-házi Szent Erzsébet-templom"]]);
    // A filter changed by hand: no longer the ready-made search, and the link leaves the address.
    await page.click('#s-filters [data-kind=""]');
    assert.equal(await heading(page), "A közelben");
    assert.equal(await page.locator("#s-results .s-pnote").count(), 0);
    assert.equal(await page.evaluate(() => location.hash), "");
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("shared links open Keresés set up: Christmas on its date, the evening from 17:00, confession today", async () => {
  let t = await open({ hash: "#k=karacsony" });
  try {
    assert.equal(await heading(t.page), "Karácsony napja");
    assert.deepEqual(await t.page.$eval("#day", s => [s.value, s.selectedOptions[0].textContent]), ["24", "Péntek, dec. 25."]);
    assert.equal(await t.page.inputValue("#date"), "2026-12-25");
    assert.equal(await pressed(t.page), "mass");
    assert.match(await t.page.locator("#s-results .feastline").first().textContent(), /Karácsony/);
    assert.deepEqual(t.errors, []);
  } finally { await t.close(); }
  t = await open({ hash: "#k=este", now: "2026-11-25T09:00:00+01:00" });   // a Wednesday
  try {
    assert.equal(await heading(t.page), "Esti szentmise");
    assert.equal(await t.page.evaluate(() => S.f.from), 1020);
    assert.equal(await t.page.locator("#s-more summary .count").textContent(), "1", "Kezdés counts among the filters");
    const rows = await t.page.$$eval("#s-results .brow", bs => bs.map(b => b.querySelector(".b-t").textContent));
    assert.ok(rows.length >= 5 && rows.every(x => x >= "17:00"), rows.join());
    assert.equal(await t.page.locator('#s-results .brow:has-text("Mátyás-templom") .b-t').textContent(), "18:00", "its first Mass from 17:00, not the 07:00 one");
  } finally { await t.close(); }
  t = await open({ hash: "#k=gyonas", now: "2026-11-25T09:00:00+01:00" });
  try {
    assert.equal(await heading(t.page), "Gyónás");
    assert.equal(await pressed(t.page), "conf");
    assert.equal(await t.page.evaluate(() => S.dayOffset), 0);
  } finally { await t.close(); }
});

test("Rorate: in Advent the next morning; outside it Advent's first weekday, and the note says when Advent starts", async () => {
  let t = await open({ hash: "#k=rorate", now: "2026-12-01T06:00:00+01:00" });
  try {
    assert.equal(await t.page.evaluate(() => [S.dayOffset, S.f.rorate]).then(String), "0,true", "before 8 o'clock: this morning");
    assert.equal(await t.page.locator("#s-results .s-pnote").count(), 0);
  } finally { await t.close(); }
  t = await open({ hash: "#k=rorate", now: "2027-02-10T09:00:00+01:00" });
  try {
    assert.equal(await heading(t.page), "Rorate, adventi hajnali mise");
    assert.equal(await t.page.locator("#s-results .s-pnote").textContent(),
      "A rorate adventi hajnali mise. Advent első napja: 2027. november 28., itt az első adventi hétköznap látszik.");
    assert.equal(await t.page.inputValue("#date"), "2027-11-29");
    assert.equal(await t.page.evaluate(() => S.f.rorate), true);
    await t.page.click('.tab[data-tab="list"]'); // already there: nothing breaks
    assert.deepEqual(t.errors, []);
  } finally { await t.close(); }
});

test("from Keresés and from the footer; an unknown link does nothing; Escape closes the list", async () => {
  const { page, errors, close } = await open();
  try {
    await page.click('#app .about a[href="#gyors"]'); await settled(page);
    await page.waitForSelector(".presets");
    assert.equal(await page.evaluate(() => location.hash), "#gyors");
    await page.keyboard.press("Escape"); await settled(page);
    await page.waitForSelector("#s-filters .s-quick");
    assert.equal(await page.locator(".presets").count(), 0);
    assert.match(await page.locator("#s-filters .s-quick").textContent(), /^Gyors keresések/);
    await page.click("#s-filters .s-quick"); await settled(page);
    await page.waitForSelector(".presets");
    // A tab tapped on the list's page leaves it.
    await page.click('.tab[data-tab="list"]'); await settled(page);
    await page.waitForSelector("#q");
    assert.equal(await page.locator(".presets").count(), 0);
    await page.evaluate(() => { location.hash = "#k=nincs-ilyen"; });
    await page.waitForTimeout(200);
    assert.equal(await page.locator("#s-results .l-h").textContent(), "A közelben");
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

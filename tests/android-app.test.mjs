// The Android app (android/): the site inside it sends the home-screen widgets a snapshot through the app's bridge
// (window.HarangszoApp.postMessage, faked here), answers Back and opens a widget's church (window.HarangszoWeb); the
// footer offers the download in an Android browser and "Az alkalmazásról" inside the app; app/index.html is the
// download page; app/version.json matches android/version.properties. Live mode, the fake Supabase; Thursday
// 3 December 2026 (Advent; 8 December, a holy day, is within the week), 17:00 in Budapest.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { chromium, devices } from "./helpers/playwright.mjs";
import { startServer, ROOT } from "./helpers/server.mjs";
import { mockSupabase } from "./helpers/supabase-mock.mjs";
import { typeProblems } from "./helpers/type-check.mjs";

const { defaultBrowserType: _i, ...IPHONE } = devices["iPhone 13"];
const { defaultBrowserType: _p, ...PIXEL } = devices["Pixel 7"];
const NOW = "2026-12-03T17:00:00+01:00";
const HERE = { latitude: 47.5062, longitude: 19.0392 }; // Batthyány tér
const DAYS = ["2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09"];
const all = [0, 1, 2, 3, 4, 5, 6];
const DATA = [
  { id: 501, name: "Szent Anna-templom", city: "Budapest", address: "Batthyány tér 7.", rite: "rk", lat: 47.5065, lon: 19.0385, imp: 80, services: [
    { kind: "mass", days: all, start: "18:00" },
    { kind: "mass", days: [0], start: "10:00" },
    { kind: "rorate", days: [1, 2, 3, 4, 5, 6], start: "06:30" },                 // only in Advent
    { kind: "confession", days: [1, 2, 3, 4, 5], start: "17:00", end: "18:15" },
    { kind: "adoration", days: [5], start: "16:00", end: "17:00" },
    { kind: "mass", days: all, start: "08:00", period: "summer_months" },          // never in December
    { kind: "mass", days: [], start: "11:00", feast: "dec8" },                    // the holy day's own time replaces the rest
  ] },
  { id: 502, name: "Ferences templom", city: "Budapest", address: "Ferenciek tere 9.", rite: "rk", lat: 47.4935, lon: 19.0555, imp: 70,
    services: [{ kind: "mass", days: all, start: "07:00" }],
    dated: [{ date: "2026-12-05", kind: "mass", start: "09:30" }] },                // the parish's own week: that day only this
  { id: 503, name: "Szent Imre-templom", city: "Budapest", address: "Villányi út 25.", rite: "gk", lat: 47.4790, lon: 19.0450, imp: 60,
    own_feasts: [{ key: "own_1", name: "Templombúcsú", md: "12-07" }],
    services: [{ kind: "mass", days: all, start: "08:00" }, { kind: "mass", days: [], start: "12:00", feast: "own_1" }] },
  { id: 504, name: "Debreceni Szent Anna-székesegyház", city: "Debrecen", address: "Szent Anna u. 15.", rite: "rk", lat: 47.5316, lon: 21.6273, imp: 70,
    services: [{ kind: "mass", days: all, start: "07:30" }] },
];
const READINGS = [
  { day: "2026-12-03", day_name: "Xavéri Szent Ferenc áldozópap – E", gospel: "Mt 7,21.24-27", url: "https://igenaptar.katolikus.hu/nap/index.php?holnap=2026-12-03" },
  { day: "2026-12-04", day_name: "1. adventi hét péntek", gospel: "Mt 9,27-31", url: "https://evil.example/igenaptar.katolikus.hu/" },
];
// The app's bridge, as WebBridge.kt offers it: postMessage(text) only.
const BRIDGE = () => { window.__msgs = []; window.HarangszoApp = { postMessage: m => window.__msgs.push(m) }; };

let server, browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.stop(); });

async function open({ app = true, view = IPHONE, geo = false, url = "/index.html", init } = {}) {
  const context = await browser.newContext({ ...view, timezoneId: "Europe/Budapest", serviceWorkers: "block",
    ...(geo ? { geolocation: HERE, permissions: ["geolocation"] } : {}) });
  const page = await context.newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message));
  if (app) await page.addInitScript(BRIDGE);
  if (init) await page.addInitScript(init);
  await mockSupabase(page, { rpc: { public_data: () => DATA, track: () => null }, tables: { daily_readings: READINGS } });
  await page.route(/upload\.wikimedia\.org|igenaptar\.katolikus\.hu/, r => r.abort());
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto(server.url + url);
  await page.locator("#i-rows li, .board-empty, .pass, .detail").first().waitFor({ timeout: 15000 });
  return { page, errors, close: () => context.close() };
}
// The messages the page has sent, parsed; and waiting for the next snapshot after `n` messages.
const msgs = page => page.evaluate(() => window.__msgs.map(m => JSON.parse(m)));
const count = page => page.evaluate(() => window.__msgs.length);
// The first snapshot sent after the first `after` messages for which `ok` holds (the page may send one more on its own,
// e.g. when the readings arrive).
async function nextSnapshot(page, after = 0, ok = () => true) {
  const end = Date.now() + 8000;
  for (;;) {
    const s = (await msgs(page)).slice(after).filter(m => m.type === "snapshot").map(m => m.snapshot).find(ok);
    if (s) return s;
    if (Date.now() > end) throw new Error("no such snapshot");
    await new Promise(r => setTimeout(r, 50));
  }
}
const times = (snap, day, id) => snap.days[day].filter(i => i.id === id).map(i => i.t);

test("on load the app gets a snapshot: 7 days of the nearest churches, with feasts, seasons, dated rows and own feasts", async () => {
  const { page, errors, close } = await open();
  try {
    const raw = await page.waitForFunction(() => window.__msgs.find(m => JSON.parse(m).type === "snapshot"), null, { timeout: 8000 }).then(h => h.jsonValue());
    assert.ok(raw.length < 300000, "small enough for the bridge");
    const s = JSON.parse(raw).snapshot;
    assert.equal(s.v, 1);
    assert.ok(!isNaN(Date.parse(s.generated)));
    assert.equal(s.lang, "hu");
    // No own position yet: the chosen town, not "mine" (the widgets then ask for the position).
    assert.deepEqual(s.origin, { lat: 47.4979, lon: 19.0402, label: "Budapest", mine: false });
    assert.deepEqual(Object.keys(s.days), DAYS);
    // Only churches within 25 km: Debrecen is not there.
    assert.ok(Object.values(s.days).every(list => list.every(i => i.id !== 504)));
    // Today, Thursday in Advent: Rorate, confession until 18:15, the evening Mass; never the summer-only time.
    assert.deepEqual(times(s, "2026-12-03", 501), ["06:30", "17:00", "18:00"]);
    const conf = s.days["2026-12-03"].find(i => i.k === "conf");
    assert.deepEqual(conf, { t: "17:00", end: "18:15", k: "conf", w: "gyónás", id: 501, name: "Szent Anna-templom", walk: conf.walk, dist: conf.dist });
    assert.ok(conf.dist > 0.8 && conf.dist < 1.2 && conf.walk >= 10 && conf.walk <= 14, JSON.stringify(conf));
    assert.equal(s.days["2026-12-03"].find(i => i.k === "rorate").w, "rorate");
    assert.equal(s.days["2026-12-03"].find(i => i.id === 503).w, "liturgia", "a Greek Catholic church's Mass is its liturgy");
    // Ranked by time, then distance.
    const today = s.days["2026-12-03"].map(i => i.t);
    assert.deepEqual(today, [...today].sort());
    // Friday's adoration; Sunday's order; the holy day's own time; the parish's dated week; the church's own feast.
    assert.ok(s.days["2026-12-04"].some(i => i.id === 501 && i.k === "ador" && i.t === "16:00" && i.end === "17:00"));
    assert.deepEqual(times(s, "2026-12-06", 501), ["10:00", "18:00"]);
    assert.deepEqual(times(s, "2026-12-08", 501), ["11:00"]);
    assert.deepEqual(times(s, "2026-12-05", 502), ["09:30"]);
    assert.deepEqual(times(s, "2026-12-04", 502), ["07:00"]);
    assert.deepEqual(times(s, "2026-12-07", 503), ["12:00"]);
    assert.deepEqual(times(s, "2026-12-09", 503), ["08:00"]);
    assert.deepEqual(s.saved, []);
    // The days' Gospel: the readings table's name (Hungarian), only an igenaptar link; else the church-year line.
    assert.equal(s.readings.length, 7);
    assert.deepEqual(s.readings[0], { day: "2026-12-03", name: "Xavéri Szent Ferenc áldozópap – E", gospel: "Mt 7,21.24-27", url: READINGS[0].url });
    assert.deepEqual(s.readings[1], { day: "2026-12-04", name: "1. adventi hét péntek", gospel: "Mt 9,27-31", url: "" });
    assert.equal(s.readings[2].gospel, "");
    assert.match(s.readings[2].name, /^Advent 1\. hete/);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("locate, save and the language: a new snapshot each time; the last own position stays for the widgets", async () => {
  const { page, errors, close } = await open({ geo: true });
  try {
    await nextSnapshot(page);
    let n = await count(page);
    await page.locator("#i-locate").click();
    let s = await nextSnapshot(page, n, x => x.origin.mine);
    assert.equal(s.origin.mine, true);
    assert.equal(s.origin.label, "a helyzeted");
    assert.ok(Math.abs(s.origin.lat - HERE.latitude) < 1e-4 && Math.abs(s.origin.lon - HERE.longitude) < 1e-4);
    const anna = s.days["2026-12-03"].find(i => i.id === 501 && i.t === "18:00");
    assert.ok(anna.dist < 0.1 && anna.walk === 1, JSON.stringify(anna));
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("harangszo.app.pos.v1"))), { lat: 47.5062, lon: 19.0392 });

    // A widget's church: the app asks the page to open it; Save sends the saved list with its 7 days.
    n = await count(page);
    assert.equal(await page.evaluate(() => window.HarangszoWeb.open(504)), true);
    await page.locator('[data-save="504"]').first().click();
    s = await nextSnapshot(page, n, x => x.saved.length > 0);
    assert.equal(s.saved.length, 1);
    assert.equal(s.saved[0].id, 504);
    assert.equal(s.saved[0].name, "Debreceni Szent Anna-székesegyház");
    assert.deepEqual(Object.keys(s.saved[0].days), DAYS);
    assert.deepEqual(s.saved[0].days["2026-12-03"].map(i => [i.t, i.k, i.w]), [["07:30", "mass", "mise"]]);
    // Back: the page closes the church page first; then there is nothing of its own to close.
    assert.equal(await page.evaluate(() => window.HarangszoWeb.back()), true);
    await page.waitForFunction(() => document.querySelector("#app").dataset.view === "most");
    assert.equal(await page.evaluate(() => window.HarangszoWeb.back()), false);

    // English: the words follow the language.
    n = await count(page);
    await page.locator('#about a[data-setlang="en"]').click();
    s = await nextSnapshot(page, n, x => x.lang === "en");
    assert.equal(s.lang, "en");
    assert.equal(s.origin.label, "your location");
    assert.equal(s.days["2026-12-03"].find(i => i.k === "conf").w, "confession");
    assert.equal(s.days["2026-12-03"].find(i => i.id === 501 && i.t === "18:00").w, "Mass");
    assert.match(s.readings[0].name, /Advent/, "in English the day is named from the calendar");

    // Back in the front: sent again.
    n = await count(page);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await nextSnapshot(page, n);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("the next start in the app measures the widgets from the last own position, while the board keeps the town", async () => {
  const { page, close } = await open({ init: () => localStorage.setItem("harangszo.app.pos.v1", JSON.stringify({ lat: 47.5062, lon: 19.0392 })) });
  try {
    const s = await nextSnapshot(page, 0, x => x.origin.mine);
    assert.deepEqual(s.origin, { lat: 47.5062, lon: 19.0392, label: "a helyzeted", mine: true });
    assert.match(await page.locator("#i-line").textContent(), /· Budapest$/, "the board itself still asks for the position");
  } finally { await close(); }
});

test("a widget's church on start (#t=) and Back from it", async () => {
  const { page, errors, close } = await open({ url: "/index.html?app=android&v=1#t=502" });
  try {
    await page.locator(".detail").waitFor();
    assert.equal(await page.evaluate(() => window.HarangszoWeb.back()), true);
    await page.waitForFunction(() => document.querySelector("#app").dataset.view === "most");
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("outside the app: no bridge, no messages, no snapshot kept; the download link only in an Android browser", async () => {
  for (const [view, shown] of [[IPHONE, false], [PIXEL, true]]) {
    const { page, errors, close } = await open({ app: false, view, geo: true });
    try {
      await page.locator("#i-locate").click();
      await page.locator("#i-line", { hasText: "a helyzeted" }).waitFor();
      assert.equal(await page.evaluate(() => typeof window.HarangszoWeb), "undefined");
      assert.equal(await page.evaluate(() => localStorage.getItem("harangszo.app.pos.v1")), null, "the browser keeps no position");
      assert.equal(await page.locator("#android-dl").isVisible(), shown);
      assert.equal(await page.locator("#app-about").isVisible(), false);
      if (shown) {
        assert.equal(await page.locator("#android-dl a").getAttribute("href"), "app/");
        assert.equal(await page.locator("#android-dl a").textContent(), "Letöltés Androidra");
      }
      assert.deepEqual(errors, []);
    } finally { await close(); }
  }
});

test("inside the app: no download link; Az alkalmazásról asks the app for its dialog", async () => {
  const { page, errors, close } = await open({ view: PIXEL });
  try {
    assert.equal(await page.locator("#android-dl").isVisible(), false);
    await page.locator("#app-about").scrollIntoViewIfNeeded();
    assert.equal(await page.locator("#app-about").textContent(), "Az alkalmazásról");
    await page.locator("#app-about").click();
    assert.ok((await msgs(page)).some(m => m.type === "about"));
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("demo data never reaches the widgets", async () => {
  const context = await browser.newContext({ ...IPHONE, serviceWorkers: "block" });
  const page = await context.newPage();
  try {
    await page.addInitScript(BRIDGE);
    await page.goto(server.url + "/index.html");
    await page.locator("#i-rows li, .board-empty, .pass").first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(600);
    assert.deepEqual(await msgs(page), []);
  } finally { await context.close(); }
});

test("app/index.html: the download page, the newest APK from version.json, in Hungarian and English", async () => {
  for (const [q, h1, btn] of [["", "Harangszó Androidra", "Letöltés · 1.0"], ["?lang=en", "Harangszó for Android", "Download · 1.0"]]) {
    const context = await browser.newContext({ ...PIXEL, serviceWorkers: "block" }), page = await context.newPage();
    const errors = []; page.on("pageerror", e => errors.push(e.message));
    try {
      await page.goto(server.url + "/app/index.html" + q);
      assert.equal(await page.locator("h1").innerText(), h1);
      await page.waitForFunction(() => /releases\/download/.test(document.querySelector("#dl").href));
      assert.equal(await page.locator("#dl").getAttribute("href"), "https://github.com/szbaliint/harangszo/releases/download/app-v1.0/harangszo-1.0.apk");
      assert.equal((await page.locator("#dl").innerText()).trim(), btn);
      assert.equal(await page.locator('a[href="../jogi.html#adatkezeles"]:visible').count(), 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(await typeProblems(page), []);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});

test("app/version.json matches android/version.properties, names this repository's release, and is deployed", () => {
  const props = Object.fromEntries(readFileSync(path.join(ROOT, "android/version.properties"), "utf8").split("\n")
    .filter(l => /^\w+=/.test(l)).map(l => l.split("=").map(s => s.trim())));
  const v = JSON.parse(readFileSync(path.join(ROOT, "app/version.json"), "utf8"));
  assert.equal(v.versionCode, Number(props.versionCode));
  assert.equal(v.versionName, props.versionName);
  assert.equal(v.apkUrl, `https://github.com/szbaliint/harangszo/releases/download/app-v${v.versionName}/harangszo-${v.versionName}.apk`);
  assert.ok(v.notes.hu && v.notes.en);
  const yml = readFileSync(path.join(ROOT, ".github/workflows/pages.yml"), "utf8");
  assert.match(yml, /cp app\/index\.html app\/version\.json _site\/app\//);
  // The release workflow: tags app-v*, the APK named as apkUrl says.
  const android = readFileSync(path.join(ROOT, ".github/workflows/android.yml"), "utf8");
  assert.match(android, /tags:\s*\[\s*"app-v\*"\s*\]/);
  assert.ok(android.includes('"harangszo-${NAME}.apk"'), "the release asset is named as apkUrl says");
  assert.match(android, /ANDROID_KEYSTORE_BASE64/);
});

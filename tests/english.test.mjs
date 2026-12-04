// The English UI: lang.js picks the language (?lang=, the saved choice, else the browser's: Hungarian for a Hungarian
// browser, English for any other), the "HU · EN" switch changes it in place, and app.js's T dictionary says every
// screen in English. Parish data stays as entered. rolunk.html and jogi.html hold both languages. Live mode, the fake
// Supabase, the board fixture; Wednesday 25 November 2026, 17:48 in Budapest, as tests/shots.mjs.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { chromium, devices } from "./helpers/playwright.mjs";
import { startServer, ROOT } from "./helpers/server.mjs";
import { startPwaServer } from "./helpers/pwa-server.mjs";
import { mockSupabase } from "./helpers/supabase-mock.mjs";
import { typeProblems } from "./helpers/type-check.mjs";

const { defaultBrowserType: _, ...IPHONE } = devices["iPhone 13"];
const DESK = { viewport: { width: 1280, height: 800 } };
const BOARD = JSON.parse(readFileSync(new URL("./fixtures/board-churches.json", import.meta.url), "utf8"));
// English on Sundays at one church, German at two on Wednesdays (as presets.test.mjs).
const add = { 402: [{ kind: "mass", days: [0], start: "11:30", tags: ["lang:en"] }], 404: [{ kind: "mass", days: [3], start: "08:00", tags: ["lang:de"] }] };
const DATA = BOARD.map(c => ({ ...c, services: [...c.services.map((s, i) => c.id === 403 && i === 1 ? { ...s, tags: ["lang:de"] } : s), ...(add[c.id] || [])] }));
const NOW = "2026-11-25T17:48:00+01:00";
const HERE = { latitude: 47.5062, longitude: 19.0392 }; // Batthyány tér
const READINGS = [{ day: "2026-11-25", day_name: "Évközi 34. hét szerda", gospel: "Lk 21,12-19", url: "https://igenaptar.katolikus.hu/nap/index.php?holnap=2026-11-25" }];

let server, browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.stop(); });

async function open({ locale = "en-US", view = IPHONE, url = "/index.html", now = NOW, geo = false, init, wait = true } = {}) {
  const context = await browser.newContext({ ...view, locale, timezoneId: "Europe/Budapest", serviceWorkers: "block",
    ...(geo ? { geolocation: HERE, permissions: ["geolocation"] } : {}) });
  const page = await context.newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message));
  if (init) await page.addInitScript(init);
  await mockSupabase(page, { rpc: { public_data: () => DATA, track: () => null }, tables: { daily_readings: READINGS } });
  await page.route(/upload\.wikimedia\.org|igenaptar\.katolikus\.hu/, r => r.abort());
  await page.clock.setFixedTime(new Date(now));
  await page.goto(server.url + url);
  if (wait) {
    await page.locator("#i-rows li, .board-empty, .presets, #s-results .lhead, .detail").first().waitFor({ timeout: 15000 });
    await settled(page);
  }
  return { page, errors, close: () => context.close() };
}
const settled = page => page.waitForFunction(() => !/\bvt-/.test(document.documentElement.className));
const locate = async page => { await page.locator("#i-locate").click(); await page.locator("#i-line", { hasText: "your location" }).waitFor(); };

// Hungarian UI words that must not show in English (church names, addresses and photo credits are data and are left out;
// none of these words is in the fixture's own notes).
const HU_WORDS = ["indulás", "indulj", "térkép", "keresés", "mentett", "mentés", "perc", "óra", "most tart", "útvonal", "vissza", "holnap", "ma",
  "gyónás", "gyóntatás", "szentmise", "szentségimádás", "kiindulópont", "séta", "állapot", "évközi", "evangélium", "nyitva", "zárva", "hívás",
  "honlap", "megosztás", "javítás", "heti rend", "ünnep", "esemény", "közelben", "gyors keresések", "rólunk", "plébániáknak", "távolság",
  "dátum", "szűrők", "betöltése", "vasárnap", "hétfő", "kedd", "szerda", "csütörtök", "péntek", "szombat", "helyzet", "nincs", "idő",
  "alkalom", "templomok", "nyelven", "időszámítás", "adventi", "kész", "bezárás", "frissítés"];
const DATA_SEL = ".b-name, .pass-name, .d-name, .d-where, .ph-credit, .mc-t strong, .s-church";
function hungarianLeft(page, root = "body") {
  return page.evaluate(([words, data, root]) => {
    const re = new RegExp(`(?<!\\p{L})(${words.join("|")})(?!\\p{L})`, "iu"), out = [];
    const walk = document.createTreeWalker(document.querySelector(root), NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      const el = n.parentElement; if (!el || el.closest(data) || el.closest("script,style")) continue;
      if (el.tagName !== "OPTION" && !el.checkVisibility({ visibilityProperty: true })) continue;
      const m = re.exec(n.textContent); if (m) out.push(`"${m[1]}" in "${n.textContent.trim().slice(0, 70)}"`);
    }
    for (const el of document.querySelector(root).querySelectorAll("[aria-label], [placeholder], [title]")) {
      if (el.closest(data) || !el.checkVisibility()) continue;
      for (const a of ["aria-label", "placeholder", "title"]) { const v = el.getAttribute(a), m = v && re.exec(v); if (m && !el.matches("[data-setlang]")) out.push(`${a}="${v}"`); }
    }
    return out;
  }, [HU_WORDS, DATA_SEL, root]);
}

test("the language: English for a non-Hungarian browser, Hungarian for a Hungarian one; the saved choice and ?lang= win", async () => {
  const tabs = page => page.$$eval(".tab span", s => s.map(x => x.textContent));
  for (const [locale, lang, first] of [["en-US", "en", "Departures"], ["en-GB", "en", "Departures"], ["de-DE", "en", "Departures"], ["hu-HU", "hu", "Indulások"], ["hu", "hu", "Indulások"]]) {
    const { page, errors, close } = await open({ locale });
    try {
      assert.equal(await page.evaluate(() => document.documentElement.lang), lang, locale);
      assert.equal((await tabs(page))[0], first, locale);
      assert.equal(await page.locator(".ind h1").textContent(), first, locale);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  }
  // The saved choice wins over the browser's language.
  let t = await open({ locale: "en-US", init: () => localStorage.setItem("harangszo.lang", "hu") });
  try { assert.deepEqual(await tabs(t.page), ["Indulások", "Térkép", "Keresés", "Mentett"]); } finally { await t.close(); }
  // A shared ?lang=en link wins over both, becomes the choice, and keeps its #… route.
  t = await open({ locale: "hu-HU", url: "/index.html?lang=en#k=nyelv:en" });
  try {
    assert.deepEqual(await tabs(t.page), ["Departures", "Map", "Search", "Saved"]);
    await t.page.locator("#s-results .l-h").waitFor();
    assert.equal(await t.page.locator("#s-results .l-h").textContent(), "Mass in English");
    assert.equal(await t.page.evaluate(() => localStorage.getItem("harangszo.lang")), "en");
    await t.page.goto(server.url + "/index.html");
    await t.page.locator("#i-rows li").first().waitFor();
    assert.equal(await t.page.locator(".ind h1").textContent(), "Departures", "kept after the link");
  } finally { await t.close(); }
});

test("the HU · EN switch in the footer changes the app in place and keeps the choice; the current one is marked", async () => {
  const { page, errors, close } = await open({ locale: "hu-HU", geo: true });
  try {
    await page.locator("#i-locate").click(); await page.locator("#i-line", { hasText: "a helyzeted" }).waitFor();
    const sw = page.locator("#about .langsw");
    assert.equal(await sw.getAttribute("aria-label"), "Nyelv · Language");
    assert.equal(await sw.locator('[aria-current="true"]').textContent(), "HU");
    assert.equal(await page.locator(".langsw-top").isVisible(), false, "on a phone only in the footer");
    // Each language is a 44px target.
    for (const box of await sw.locator("a").evaluateAll(as => as.map(a => { const r = a.getBoundingClientRect(), s = getComputedStyle(a, "::before"); return r.height + parseFloat(s.top) * -2; })))
      assert.ok(box >= 44, String(box));
    await page.evaluate(() => { window.__same = 1; });
    await sw.locator('[data-setlang="en"]').click();
    await page.locator(".ind h1", { hasText: "Departures" }).waitFor();
    assert.equal(await page.evaluate(() => window.__same), 1, "no reload");
    assert.equal(await page.evaluate(() => [document.documentElement.lang, localStorage.getItem("harangszo.lang"), location.search].join()), "en,en,");
    assert.equal(await sw.locator('[aria-current="true"]').textContent(), "EN");
    assert.equal(await page.locator("#i-line").textContent(), "Wednesday, 25 Nov · 17:48 · your location");
    assert.equal(await page.locator("#i-st").textContent(), "Leave 17:58", "the pass, still from the visitor's position");
    assert.deepEqual(await hungarianLeft(page), []);
    // And back, in place.
    await sw.locator('[data-setlang="hu"]').click();
    await page.locator(".ind h1", { hasText: "Indulások" }).waitFor();
    assert.equal(await page.locator("#i-st").textContent(), "Indulj 17:58");
    assert.equal(await page.evaluate(() => localStorage.getItem("harangszo.lang")), "hu");
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("Departures in English: the header lines, the pass, the board's kinds, walks and status chips", async () => {
  const { page, errors, close } = await open({ geo: true });
  try {
    await locate(page);
    assert.equal(await page.locator("#i-lit").textContent(), "Week 34 in Ordinary Time · This Sunday: First Sunday of Advent",
      "the church-year line from the calendar, not the readings table's Hungarian name");
    const read = page.locator("#i-read a");
    assert.match(await read.textContent(), /^Today's Gospel: Lk 21,12-19 \(Hungarian\)/, "the reference as given; the page it opens is Hungarian");
    assert.equal(await read.getAttribute("hreflang"), "hu");
    assert.deepEqual(await page.$$eval("#i-seg button", bs => bs.map(b => b.textContent)), ["All", "Mass", "Confession", "Adoration"]);
    assert.deepEqual(await page.$$eval("#i-cols span", s => s.map(x => x.textContent)), ["Time", "Church", "Walk", "Status"]);
    assert.equal(await page.locator("#i-dir").textContent(), "Directions");
    assert.equal(await page.locator("#i-meta").textContent(), "Mass · 140 m · 2 min walk");
    const rows = await page.$$eval("#i-rows .brow", bs => bs.map(b => [b.querySelector(".b-t").textContent, b.querySelector(".b-name").textContent,
      b.querySelector(".b-sub").textContent, b.querySelector(".b-w").textContent, b.querySelector(".chip").textContent]));
    const row = name => rows.find(r => r[1] === name && r[0] !== "18:30");
    assert.deepEqual(row("Szent Anna-templom"), ["16:30", "Szent Anna-templom", "confession until 18:15", "1 min", "now on"]);
    assert.deepEqual(row("Mátyás-templom"), ["18:00", "Mátyás-templom", "Mass", "7 min", "leave 17:53"]);
    assert.deepEqual(row("Krisztinavárosi Havas Boldogasszony-templom").slice(4), ["12 min"]);
    assert.deepEqual(row("Szent István-bazilika").slice(4), ["at 18:45"]);
    // "until 18:15" never breaks; the row's label is English too.
    assert.equal(await page.locator('#i-rows .b-sub .nw', { hasText: "until 18:15" }).count(), 1);
    assert.match(await page.locator("#i-rows .brow").first().getAttribute("aria-label"), /^16:30, Szent Anna-templom, confession until 18:15, 1 min walk, now on$/);
    assert.equal(await page.locator("#i-origin label").textContent(), "Starting point");
    assert.equal(await page.locator("#about a[href='rolunk.html']").textContent(), "About & FAQ");
    assert.deepEqual(await hungarianLeft(page), []);
    assert.deepEqual(await typeProblems(page), []);
    assert.equal(await page.evaluate(() => document.querySelector("#col").scrollWidth <= innerWidth), true);
    // A chosen town: "Next", and the segments' empty states.
    await page.selectOption("#i-origin-sel", "Budapest");
    assert.equal(await page.locator("#i-st").textContent(), "Next");
    await page.locator('#i-seg [data-nk="ador"]').click();
    assert.deepEqual(await hungarianLeft(page), []);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("the church page in English: fields, actions, days, the week, nearby, the honest line, the suggestion sheet", async () => {
  const { page, errors, close } = await open({ geo: true });
  try {
    await locate(page);
    await page.locator(".pass-open").click(); await settled(page);
    await page.locator(".detail").waitFor();
    assert.equal(await page.locator("#back").textContent(), "Back");
    assert.deepEqual(await page.$$eval("#d-next .d-fields > div", ds => ds.map(d => [d.querySelector("small").textContent, d.querySelector("b").textContent])),
      [["Time", "18:00"], ["Service", "Mass"], ["Distance", "140 m"], ["Walk", "2 min"]]);
    assert.equal(await page.locator(".d-note").textContent(), "leave 17:58in 12 min");
    assert.equal(await page.locator(".d-tags").textContent(), "Roman Catholic");
    assert.deepEqual(await page.$$eval(".d-tile span", s => s.map(x => x.textContent)), ["Save", "Share", "Suggest"]);
    assert.deepEqual(await page.$$eval(".d-gorow > *", s => s.map(x => x.textContent)), ["Directions", "On map"]);
    assert.deepEqual(await page.$$eval(".d-days button span", s => s.map(x => x.textContent)), ["Today", "Thu", "Fri", "Sat", "Sun", "Mon", "Tue"]);
    assert.equal(await page.locator(".d-other span").textContent(), "Other day…");
    assert.equal(await page.locator("#d-dayline").textContent(), "Wednesday, 25 November · Week 34 in Ordinary Time");
    assert.match(await page.locator("#d-gospel").textContent(), /^Today's Gospel: Lk 21,12-19 \(Hungarian\)/);
    assert.equal(await page.locator("#d-near-h").textContent(), "Nearby");
    assert.equal(await page.locator('#d-honest a[href="rolunk.html#forrasok"]').textContent(), "Where does the data come from?");
    // The week, opened: English day and kind names; a Sunday ahead shows its own weekday.
    await page.locator("#f-week summary").click();
    assert.equal(await page.locator("#f-week summary").evaluate(s => s.firstChild.textContent), "Weekly schedule");
    assert.deepEqual(await page.$$eval("#week-t thead th", s => s.map(x => x.textContent)), ["Day", "Mass"]);
    assert.deepEqual(await page.$$eval("#week-t tbody th", s => s.map(x => x.textContent)), ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    await page.locator('.d-days button[data-off="4"]').click();
    assert.match(await page.locator("#d-dayline").textContent(), /^Sunday, 29 November · /);
    assert.match(await page.locator("#d-dayline").textContent(), /Week 1 of Advent$/);
    assert.deepEqual(await hungarianLeft(page), []);
    assert.deepEqual(await typeProblems(page), []);
    // Suggest: the sheet in English (what is stored is the same key in either language).
    await page.locator("#go-suggest").click();
    await page.locator("#s-form").waitFor();
    assert.equal(await page.locator("#suggest-h").textContent(), "Correction or new time");
    assert.deepEqual(await page.$$eval("#s-type option", o => o.map(x => [x.value, x.textContent])),
      [["conf", "Confession time"], ["mass", "Mass time"], ["hours", "Opening hours"], ["event", "Event"], ["place", "Location or other"]]);
    assert.equal(await page.locator("#s-send").textContent(), "Send suggestion");
    await page.locator("#s-send").click();
    assert.equal(await page.locator("#s-status").textContent(), "Write at least a few words about what has changed.");
    assert.deepEqual(await hungarianLeft(page, "#suggest"), []);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("Search in English: filters, days, results with metric distances (decimal point), the summary", async () => {
  const { page, errors, close } = await open();
  try {
    await page.locator('.tab[data-tab="list"]').click(); await settled(page);
    await page.locator("#s-results .lhead").waitFor();
    assert.equal(await page.locator(".srch h1").textContent(), "Search");
    assert.equal(await page.locator("#q").getAttribute("placeholder"), "Church or town");
    assert.deepEqual(await page.$$eval("#day option", o => o.slice(0, 3).map(x => x.textContent)), ["Today", "Tomorrow", "Friday, 27 Nov"]);
    assert.equal(await page.locator("#s-more summary").evaluate(s => s.firstChild.textContent), "More filters");
    await page.locator("#s-more summary").click();
    assert.deepEqual(await page.$$eval("#s-filters .s-opt > span", s => s.map(x => x.textContent)),
      ["Distance from", "Kind of Mass", "Starts", "Open now", "Event this week"]);
    assert.deepEqual(await page.$$eval("#tagf option", o => o.map(x => x.textContent)), ["Any Mass", "In German", "In English"]);
    assert.deepEqual(await page.$$eval("#fromf option", o => o.map(x => x.textContent)), ["Any time", "From 12:00", "From 16:00", "From 17:00", "From 18:00", "From 22:00"]);
    assert.equal(await page.locator("#s-results .l-h").textContent(), "Nearby");
    assert.equal(await page.locator("#s-results .summary").textContent(), "10 churches · confession at 4 churches today · winter time · distance from Budapest");
    const dists = await page.$$eval("#s-results .brow .b-w", s => s.map(x => x.textContent));
    assert.ok(dists.length === 10 && dists.every(d => /^(\d+ m|\d+\.\d km|\d+ km)$/.test(d)), dists.join(" | "));
    assert.ok(dists.some(d => d.includes(".")), "at least one with a decimal point");
    assert.deepEqual(await hungarianLeft(page), []);
    // Typing: the results' heading; nothing found.
    await page.fill("#q", "nincs ilyen templom");
    await page.locator("#s-results .ui-empty").waitFor();
    assert.equal(await page.locator("#s-results .l-h").textContent(), "Results");
    assert.equal(await page.locator("#s-results .ui-empty").textContent(), "No church matches the filters. Try another day, or turn a filter off.");
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("Quick searches in English: titles, days, the languages with their counts, and a language's note", async () => {
  const { page, errors, close } = await open({ url: "/index.html#gyors", now: "2026-12-01T09:00:00+01:00" });
  try {
    await page.locator(".presets").waitFor();
    assert.equal(await page.locator(".presets h1").textContent(), "Quick searches");
    assert.equal(await page.locator("#q-back").textContent(), "Search");
    const rows = sel => page.$$eval(`${sel} .q-row`, as => as.map(a => [a.querySelector(".q-name").textContent, a.querySelector(".q-sub").textContent, a.getAttribute("href")]));
    assert.deepEqual(await rows(".q-list:first-of-type"), [
      ["Sunday Mass", "Sunday, 6 Dec", "#k=vasarnap"],
      ["Saturday evening (vigil) Mass", "Saturday, 5 Dec, from 16:00", "#k=szombat-este"],
      ["Evening Mass", "today, from 17:00", "#k=este"],
      ["Confession", "today", "#k=gyonas"],
      ["Adoration", "today", "#k=szentsegimadas"],
      ["Rorate, Advent dawn Mass", "tomorrow", "#k=rorate"],
      ["Midnight Mass on Christmas Eve", "Thursday, 24 Dec, from 22:00", "#k=ejfeli"],
      ["Christmas Day", "Friday, 25 Dec", "#k=karacsony"],
      ["Easter Sunday", "Sunday, 28 Mar 2027", "#k=husvet"],
    ]);
    assert.equal(await page.locator("#q-langs").textContent(), "Mass in other languages");
    assert.deepEqual(await rows('[aria-labelledby="q-langs"]'), [["Mass in German", "2 churches", "#k=nyelv:de"], ["Mass in English", "1 church", "#k=nyelv:en"]]);
    // The foot points visitors to the Visitors section.
    assert.equal(await page.locator('.q-foot a[href="rolunk.html#latogatoknak"]').textContent(), "Visiting? What to know about Mass here");
    assert.deepEqual(await hungarianLeft(page), []);
    await page.click('.q-row[href="#k=nyelv:en"]'); await settled(page);
    await page.locator("#s-results .l-h").waitFor();
    assert.equal(await page.locator("#s-results .l-h").textContent(), "Mass in English");
    assert.equal(await page.locator("#s-results .s-pnote").textContent(), "The nearest day with one: Sunday, 6 Dec.");
    assert.deepEqual(await page.$eval("#day", s => [s.value, s.selectedOptions[0].textContent]), ["5", "Sunday, 6 Dec"]);
    // Switching the language keeps the ready-made search and says it again.
    await page.evaluate(() => Lang.set("hu"));
    await page.locator("#s-results .l-h", { hasText: "Angol nyelvű szentmise" }).waitFor();
    assert.equal(await page.locator("#s-results .s-pnote").textContent(), "A legközelebbi nap, amikor van: vasárnap, dec. 6.");
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("on a computer the switch is in the top bar; the tabs keep their whole labels in both languages", async () => {
  const { page, errors, close } = await open({ view: DESK, geo: true });
  try {
    const top = page.locator(".langsw-top");
    assert.equal(await top.isVisible(), true);
    for (const lang of ["en", "hu"]) {
      if (lang === "hu") { await top.locator('[data-setlang="hu"]').click(); await page.locator(".tab span", { hasText: "Indulások" }).waitFor(); }
      const r = await page.evaluate(() => ({
        clipped: [...document.querySelectorAll(".tab")].filter(t => t.scrollWidth > t.clientWidth + 0.5).map(t => t.textContent),
        right: document.querySelector(".langsw-top").getBoundingClientRect().right, bar: document.querySelector(".tabs").getBoundingClientRect().right,
        overlap: [...document.querySelectorAll(".tab")].some((t, i, a) => i && t.getBoundingClientRect().left < a[i - 1].getBoundingClientRect().right - 0.5),
      }));
      assert.deepEqual(r.clipped, [], lang);
      assert.ok(r.right <= r.bar - 6, `${lang}: the switch inside the bar (${r.right} / ${r.bar})`);
      assert.equal(r.overlap, false, lang);
    }
    // On the church page the switch is there too, and the page follows it.
    await page.locator(".pass-open").click(); await settled(page);
    await page.locator("#back", { hasText: "Vissza" }).waitFor();
    await page.locator("#f-week summary").click();
    await top.locator('[data-setlang="en"]').click();
    await page.locator("#back", { hasText: "Back" }).waitFor();
    assert.equal(await page.locator("#f-week").getAttribute("open"), "", "the open fold stays open");
    assert.deepEqual(await hungarianLeft(page, "#col"), []);
    assert.deepEqual(await hungarianLeft(page, ".tabs"), []);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("every string of T is in both languages, of the same kind", async () => {
  const { page, close } = await open({ wait: false });
  try {
    await page.waitForFunction(() => typeof T === "object");
    const r = await page.evaluate(() => {
      const kind = v => Array.isArray(v) ? "array" + v.length : typeof v;
      return {
        missing: Object.keys(T.hu).filter(k => !(k in T.en)), extra: Object.keys(T.en).filter(k => !(k in T.hu)),
        mismatched: Object.keys(T.hu).filter(k => k in T.en && kind(T.hu[k]) !== kind(T.en[k])),
        statics: [...document.querySelectorAll("[data-i18n],[data-i18n-html],[data-i18n-aria]")].map(e => e.dataset.i18n || e.dataset.i18nHtml || e.dataset.i18nAria).filter(k => !(k in T.en) || !(k in T.hu)),
      };
    });
    assert.deepEqual(r, { missing: [], extra: [], mismatched: [], statics: [] });
  } finally { await close(); }
});

test("app/index.html in English: the Android download page, its English half only", async () => {
  const { page, errors, close } = await open({ url: "/app/index.html", wait: false });
  try {
    assert.equal(await page.title(), "Harangszó for Android");
    assert.equal(await page.locator("h1").innerText(), "Harangszó for Android");
    await page.waitForFunction(() => /· 1\.0$/.test(document.querySelector("#dl").textContent));
    assert.equal((await page.locator("#dl").innerText()).trim(), "Download · 1.0");
    assert.deepEqual(await hungarianLeft(page, "body"), []);
    assert.deepEqual(await typeProblems(page), []);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("rolunk.html in English: the same page, its English half, the Visitors section; anchors still work", async () => {
  const { page, errors, close } = await open({ url: "/rolunk.html#forrasok", wait: false });
  try {
    assert.equal(await page.title(), "About & FAQ – Harangszó");
    assert.equal(await page.locator("h1").innerText(), "About & FAQ");
    assert.equal(await page.locator(".lg-back").innerText(), "Back to the map");
    assert.deepEqual(await page.$$eval(".lg-toc a", as => as.map(a => [a.innerText, a.getAttribute("href")])), [["Who we are", "#kik"], ["For visitors", "#latogatoknak"],
      ["Where the data comes from", "#forrasok"], ["When it is updated", "#frissites"], ["If you find a mistake", "#hiba"], ["Android app", "#android"], ["Frequently asked questions", "#gyik"]]);
    // #forrasok lands on its English heading.
    assert.ok(Math.abs(await page.locator('#forrasok [data-l="en"] h2').evaluate(h => h.getBoundingClientRect().top)) < 40);
    const text = await page.locator("main").innerText();
    for (const s of ["not an official website", "the sound of the bell", "don't need a ticket", "dress respectfully", "check with the parish",
      "Mass in English", "Quick searches", "Suggest button", "[CONTACT EMAIL ADDRESS]"]) assert.ok(text.includes(s), s);
    assert.ok(!text.includes("Kik vagyunk") && !text.includes("Látogatóknak"), "the Hungarian half is hidden");
    assert.equal(await page.locator('#latogatoknak a[href="./#k=nyelv:en"]:visible').textContent(), "Mass in English");
    assert.equal(await page.locator('#latogatoknak a[href="./#gyors"]:visible').textContent(), "Quick searches");
    assert.deepEqual(await hungarianLeft(page, "body"), []);
    assert.deepEqual(await typeProblems(page), []);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    // The switch in the header: Hungarian in place.
    await page.locator('.lg-head [data-setlang="hu"]').click();
    assert.equal(await page.locator("h1").innerText(), "Rólunk és GYIK");
    assert.equal(await page.title(), "Rólunk és GYIK – Harangszó");
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("jogi.html in English: a faithful translation that says the Hungarian prevails; the opt-out in English", async () => {
  const { page, errors, close } = await open({ url: "/jogi.html", wait: false });
  try {
    assert.equal(await page.title(), "Legal information – Harangszó");
    assert.equal(await page.locator("h1").innerText(), "Legal information");
    assert.match(await page.locator("#en-note").innerText(), /Hungarian version prevails/);
    for (const id of ["impresszum", "adatkezeles", "feltetelek"]) assert.equal(await page.locator(`section#${id} [data-l="en"] h2`).isVisible(), true, id);
    const text = await page.locator("main").innerText();
    for (const s of ["GDPR", "NAIH", "Supabase", "GitHub", "we do not use cookies", "harangszo.saved.v1", "harangszo.lang", "upload.wikimedia.org",
      "igenaptar.katolikus.hu", "only if you tap the link", "[OPERATOR'S NAME]", "[CONTACT EMAIL ADDRESS]", "My location", "Suggest"]) assert.ok(text.includes(s), s);
    assert.equal(await page.locator('#impresszum a[href="rolunk.html"]:visible').textContent(), "About & FAQ");
    assert.equal(await page.locator("#track-state").innerText(), "Statistics are on for this device.");
    await page.click("#track-toggle");
    assert.equal(await page.locator("#track-state").innerText(), "Statistics are off for this device.");
    assert.equal(await page.locator("#track-toggle").innerText(), "Turn back on");
    assert.equal(await page.evaluate(() => localStorage.getItem("harangszo.notrack")), "1");
    await page.locator('.lg-head [data-setlang="hu"]').click();
    assert.equal(await page.locator("#track-state").innerText(), "A statisztika ezen az eszközön ki van kapcsolva.");
    assert.equal(await page.locator("#en-note").isVisible(), false);
    assert.deepEqual(await typeProblems(page), []);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("lang.js is deployed and in the offline shell; English works offline from the service worker's cache", async () => {
  const cp = readFileSync(path.join(ROOT, ".github/workflows/pages.yml"), "utf8").split("\n").find(l => /^\s*cp index\.html/.test(l));
  assert.ok(cp.split(/\s+/).includes("lang.js"));
  for (const f of ["index.html", "rolunk.html", "jogi.html"]) assert.match(readFileSync(path.join(ROOT, f), "utf8"), /<head>[\s\S]*<script src="lang\.js"><\/script>[\s\S]*<\/head>/, f);
  const pwa = await startPwaServer();
  const context = await browser.newContext({ ...IPHONE, locale: "en-US", timezoneId: "Europe/Budapest" });
  try {
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(NOW));
    await mockSupabase(page, { rpc: { public_data: () => DATA, track: () => null } });
    await page.goto(pwa.url + "/index.html?sw=1");
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
    await page.waitForFunction(() => { try { return !!localStorage.getItem("harangszo-data-v2"); } catch (_) { return false; } });
    await page.route("**/rest/v1/rpc/public_data", r => r.abort("internetdisconnected"));
    await context.setOffline(true);
    const res = await page.goto(pwa.url + "/index.html?sw=1&lang=en#k=nyelv:de");
    assert.ok(res.fromServiceWorker());
    await page.locator("#s-results .l-h").waitFor();
    assert.equal(await page.locator("#s-results .l-h").textContent(), "Mass in German");
    assert.equal(await page.locator("#offnote").textContent(), "No internet · the list still works");
  } finally { await context.close(); await pwa.stop(); }
});

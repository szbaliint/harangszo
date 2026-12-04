// rolunk.html, "Rólunk és GYIK": who runs Harangszó (volunteers, not official), where the data comes from, when it is
// updated, how to report a mistake and give feedback, and a short FAQ; linked from the map's footer, the church page's
// honest line and jogi.html; deployed by pages.yml; the same reading-page layout as jogi.html. The page holds an English
// version too (english.test.mjs); a Hungarian browser sees the Hungarian one.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { chromium, devices } from "./helpers/playwright.mjs";
import { startServer, ROOT } from "./helpers/server.mjs";
import { mockSupabase } from "./helpers/supabase-mock.mjs";
import { typeProblems } from "./helpers/type-check.mjs";

const { defaultBrowserType: _, ...IPHONE } = devices["iPhone 13"];
let server, browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.stop(); });

for (const scheme of ["light", "dark"]) {
  test(`the page: its sections, the FAQ, the sources and the feedback address, on a phone (${scheme})`, async () => {
    const c = await browser.newContext({ ...IPHONE, colorScheme: scheme, serviceWorkers: "block" }), p = await c.newPage();
    const errors = []; p.on("pageerror", e => errors.push(e.message));
    const outside = []; p.on("request", r => { if (!r.url().startsWith(server.url)) outside.push(r.url()); });
    try {
      await p.goto(server.url + "/rolunk.html");
      assert.equal(await p.title(), "Rólunk és GYIK – Harangszó");
      // A Hungarian browser: the Hungarian half of the page (the English one is there, hidden; english.test.mjs).
      assert.equal(await p.locator("h1").innerText(), "Rólunk és GYIK");
      assert.deepEqual(await p.$$eval(".lg-toc a", as => as.map(a => [a.innerText, a.getAttribute("href")])),
        [["Kik vagyunk", "#kik"], ["Látogatóknak", "#latogatoknak"], ["Honnan jönnek az adatok", "#forrasok"], ["Mikor frissül", "#frissites"], ["Ha hibát találsz", "#hiba"], ["Android-alkalmazás", "#android"], ["Gyakori kérdések", "#gyik"]]);
      for (const id of ["kik", "latogatoknak", "forrasok", "frissites", "hiba", "android", "gyik"]) assert.equal(await p.locator(`section#${id} h2:visible`).count(), 1, id);
      const text = await p.locator("main").innerText();
      for (const s of ["önkéntes", "nem a Magyar Katolikus Egyház", "miserend.hu", "Székesfehérvári Egyházmegye", "pesti ferencesek",
        "OpenStreetMap", "Wikimedia Commons", "igenaptar.katolikus.hu", "Javítás", "A plébánia adatai szerint", "sütiket", "plébániai felületen",
        "nem kell jegy", "kérdezd meg a plébániát"]) assert.ok(text.includes(s), s);
      assert.ok(!text.includes("Who we are") && !text.includes("For visitors"), "the English half is hidden");
      // Látogatóknak: Mass in other languages (the ready-made searches), Mass or a tourist visit, times may change.
      assert.equal(await p.locator('#latogatoknak a[href="./#k=nyelv:en"]:visible').count(), 1);
      assert.equal(await p.locator('#latogatoknak a[href="./#gyors"]:visible').count(), 1);
      assert.deepEqual(await p.$$eval('#gyik [data-l="hu"] h3', hs => hs.map(h => h.textContent)), [
        "Hivatalos egyházi oldal a Harangszó?", "Miért hiányzik egy időpont, vagy miért más, mint a templom ajtaján?", "Mennyire frissek az adatok?",
        "Követ az oldal? Kell regisztrálni?", "Hogyan szerkesztheti a plébániánk a saját miserendjét?"]);
      // The feedback address is still the operator's to fill in, marked as in jogi.html.
      assert.equal(await p.locator('#hiba [data-l="hu"] .lg-todo[data-op="email"]').textContent(), "[KAPCSOLATI E-MAIL CÍM]");
      for (const href of ["jogi.html#impresszum", "jogi.html#adatkezeles", "plebania.html", "jogi.html", "./", "app/"]) assert.ok(await p.locator(`a[href="${href}"]`).count() >= 1, href);
      // The same navy header as jogi.html; no sideways scroll; Overpass only; nothing loaded from elsewhere.
      assert.equal(await p.locator(".lg-head").evaluate(e => getComputedStyle(e).backgroundColor), "rgb(19, 35, 63)");
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(await typeProblems(p), []);
      assert.deepEqual(outside, []);
      assert.deepEqual(errors, []);
    } finally { await c.close(); }
  });
}

test("links to it: the map's footer, the church page's honest line and jogi.html; and it is deployed", async () => {
  const c = await browser.newContext({ ...IPHONE, serviceWorkers: "block" }), p = await c.newPage();
  try {
    await mockSupabase(p, { rpc: { public_data: () => [{ id: 101, name: "Szent István-bazilika", city: "Budapest", address: "Szent István tér 1.", rite: "rk", lat: 47.5, lon: 19.05, imp: 90, services: [{ kind: "mass", days: [0, 1, 2, 3, 4, 5, 6], start: "18:00" }] }], track: () => null } });
    await p.clock.setFixedTime(new Date("2026-11-25T10:00:00+01:00"));
    await p.goto(server.url + "/index.html");
    await p.locator(".pass").waitFor({ timeout: 15000 });
    assert.equal(await p.locator('#about a[href="rolunk.html"]').textContent(), "Rólunk és GYIK");
    await p.locator(".pass-open").click();
    await p.locator('#d-honest a[href="rolunk.html#forrasok"]').waitFor();
    assert.equal(await p.locator('#d-honest a[href="rolunk.html#forrasok"]').textContent(), "Honnan jönnek az adatok?");
    await p.goto(server.url + "/jogi.html");
    assert.equal(await p.locator('#impresszum a[href="rolunk.html"]:visible').count(), 1);
  } finally { await c.close(); }
  const cp = readFileSync(path.join(ROOT, ".github/workflows/pages.yml"), "utf8").split("\n").find(l => /^\s*cp index\.html/.test(l));
  assert.ok(cp.split(/\s+/).includes("rolunk.html"));
});

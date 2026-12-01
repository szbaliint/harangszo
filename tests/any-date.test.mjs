// Any day up to a year ahead: the date field beside Keresés' day select and the church page's "Másik nap…" under its
// 7-day strip; the board (Indulások) stays on today. Demo mode (data.js), a Monday morning in Budapest.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium, devices } from "./helpers/playwright.mjs";
import { startServer } from "./helpers/server.mjs";

const { defaultBrowserType: _, ...IPHONE } = devices["iPhone 13"];
const NOW = new Date("2026-11-09T06:30:00+01:00");
let server, browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.stop(); });

async function open() {
  const context = await browser.newContext({ ...IPHONE, timezoneId: "Europe/Budapest", locale: "hu-HU" });
  const page = await context.newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message));
  await page.route(/commons\.wikimedia\.org/, r => r.abort());
  await page.clock.setFixedTime(NOW);
  await page.goto(`${server.url}/index.html`);
  await page.waitForSelector(".pass");
  return { page, errors, close: () => context.close() };
}
const settled = page => page.waitForFunction(() => !/\bvt-/.test(document.documentElement.className));
const selected = page => page.$eval("#day", s => [s.value, s.selectedOptions[0].textContent]);

test("Keresés: a date field beside the day select, from today to a year ahead, kept in step with it", async () => {
  const { page, errors, close } = await open();
  try {
    await page.click('.tab[data-tab="list"]'); await page.waitForSelector("#date"); await settled(page);
    assert.deepEqual(await page.$eval("#date", i => [i.type, i.min, i.max, i.value]), ["date", "2026-11-09", "2027-11-10", "2026-11-09"]);
    assert.equal(await page.locator("#day option").count(), 8, "today and the next 7 days");
    // The edges of the select and the date field line up.
    const [a, b] = await page.$$eval("#day, #date", els => els.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }));
    assert.deepEqual(a, b);
    // Christmas: the select gains that day, the list is for it.
    await page.fill("#date", "2026-12-25");
    await page.waitForFunction(() => S.dayOffset === 46);
    assert.deepEqual(await selected(page), ["46", "Péntek, dec. 25."]);
    await page.locator("#date").blur(); await page.evaluate(() => render());
    assert.match(await page.locator("#s-results .summary").textContent(), /aznap/);
    assert.match(await page.locator("#s-results .feastline").textContent(), /Karácsony/);
    assert.equal(await page.locator('#s-filters .ui-toggle[data-f="open"]').count(), 0, "Most nyitva only for today");
    // Back to tomorrow from the select: the date field follows.
    await page.selectOption("#day", "1");
    assert.equal(await page.inputValue("#date"), "2026-11-10");
    assert.equal(await page.locator("#day option").count(), 8);
    // A day in the past is not taken.
    await page.fill("#date", "2026-11-01");
    await page.locator("#date").blur(); await page.evaluate(() => render());
    assert.equal(await page.evaluate(() => S.dayOffset), 1);
    assert.equal(await page.inputValue("#date"), "2026-11-10");
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("the board stays on today whatever day Keresés shows", async () => {
  const { page, errors, close } = await open();
  try {
    const pass = await page.locator("#i-time").textContent();
    await page.click('.tab[data-tab="list"]'); await page.waitForSelector("#date"); await settled(page);
    await page.fill("#date", "2027-03-28");
    await page.waitForFunction(() => S.dayOffset > 100);
    await page.click('.tab[data-tab="most"]'); await page.waitForSelector("#i-line"); await settled(page);
    assert.match(await page.locator("#i-line").textContent(), /^Hétfő, nov\. 9\./);
    assert.equal(await page.locator("#i-time").textContent(), pass);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test("church page: \"Másik nap…\" shows any day; the strip and the field follow each other", async () => {
  const { page, errors, close } = await open();
  try {
    await page.click('.tab[data-tab="list"]'); await settled(page);
    await page.click('#s-results .brow[data-id="1"]'); await page.waitForSelector(".detail"); await settled(page);
    const field = page.locator(".d-other #d-date");
    assert.equal((await page.locator(".d-other").textContent()).trim(), "Másik nap…");
    assert.deepEqual(await field.evaluate(i => [i.min, i.value]), ["2026-11-09", "2026-11-09"]);
    // It sits between the strip and the day's line.
    const y = s => page.locator(s).evaluate(e => e.getBoundingClientRect().top);
    assert.ok(await y(".d-days") < await y(".d-other") && await y(".d-other") < await y("#d-dayline"));
    await field.fill("2026-12-24");
    await page.waitForFunction(() => /^Csütörtök, december 24\./.test(document.querySelector("#d-dayline").textContent));
    assert.equal(await page.locator('.d-days button[aria-pressed="true"]').count(), 0, "beyond the strip's week: no day pressed");
    assert.match(await page.locator("#d-next .d-note").textContent(), /Csütörtök, dec\. 24\.$/);
    await page.locator('.d-days button[data-off="2"]').click();
    assert.equal(await page.locator('.d-days button[data-off="2"]').getAttribute("aria-pressed"), "true");
    assert.equal(await field.inputValue(), "2026-11-11");
    assert.equal(await page.evaluate(() => S.dayOffset), 2, "the same day as Keresés");
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

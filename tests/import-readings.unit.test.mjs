// scripts/lib/readings.mjs: reading igenaptar.katolikus.hu's month page (a hand-made fixture of its shape; no network).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BASE, USER_AGENT, monthUrl, monthsFrom, decodePage, decodeEntities, textOf, linksOf, dayUrl, parseMonth, mergeDays } from "../scripts/lib/readings.mjs";

const HTML = readFileSync(new URL("../scripts/fixtures/igenaptar-month.html", import.meta.url), "utf8");
const day = (rows, d) => rows.find(r => r.day === d);

test("each day: its name, its readings in order, its Gospel and the day page's link", () => {
  const rows = parseMonth(HTML);
  assert.deepEqual(rows.map(r => r.day), ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-03", "2026-12-08", "2026-12-25", "2026-12-27", "2026-12-31"]);
  assert.deepEqual(day(rows, "2026-11-29"), {
    day: "2026-11-29", day_name: "Advent 1. vasárnapja",
    readings: ["Iz 63,16b-17.19b;64,1.2b.3-8", "Zsolt 79", "1Kor 1,3-9", "Mk 13,33-37"], gospel: "Mk 13,33-37",
    url: "https://igenaptar.katolikus.hu/nap/index.php?holnap=2026-11-29",
  });
  // class='nagy', entities in the name, no second reading
  assert.equal(day(rows, "2026-11-30").day_name, "Szent András apostol – Ü");
  assert.deepEqual(day(rows, "2026-11-30").readings, ["Róm 10,9-18", "Zsolt 18", "Mt 4,18-22"]);
  // class="nagy" with double quotes; the empty second-reading link is skipped
  assert.deepEqual(day(rows, "2026-12-01").readings, ["Iz 11,1-10", "Zsolt 71", "Lk 10,21-24"]);
  assert.equal(day(rows, "2026-12-01").gospel, "Lk 10,21-24");
});

test("memorials (szentek/), other sites, the month list and impossible dates stay out", () => {
  const rows = parseMonth(HTML);
  assert.equal(day(rows, "2026-12-03").day_name, "1. adventi hét csütörtök", "the memorial's saint is not the day's name");
  assert.ok(!JSON.stringify(rows).includes("Xavéri"));
  assert.ok(!JSON.stringify(rows).includes("Mt 1,1"), "a link to another site is not a reading");
  assert.ok(!JSON.stringify(rows).includes("Impresszum"));
  assert.equal(day(rows, "2026-12-32"), undefined);
});

test("links: http becomes https, absolute links are kept on igenaptar, the #part is dropped", () => {
  const rows = parseMonth(HTML);
  assert.equal(day(rows, "2026-12-08").url, "https://igenaptar.katolikus.hu/nap/index.php?holnap=2026-12-08");
  assert.equal(day(rows, "2026-12-08").day_name, "A Boldogságos Szűz Mária szeplőtelen fogantatása – FÜ");
  assert.deepEqual(day(rows, "2026-12-08").readings, ["Ter 3,9-15.20", "Zsolt 97", "Ef 1,3-6.11-12", "Lk 1,26-38"]);
  for (const r of rows) assert.match(r.url, /^https:\/\/igenaptar\.katolikus\.hu\/nap\/index\.php\?holnap=\d{4}-\d{2}-\d{2}$/);
  assert.equal(dayUrl("nap/index.php?holnap=2026-12-01#evangelium"), "https://igenaptar.katolikus.hu/nap/index.php?holnap=2026-12-01");
  assert.equal(dayUrl("https://example.com/nap/index.php?holnap=2026-12-01"), null);
  assert.equal(dayUrl("javascript:alert(1)"), null);
});

test("a day's second celebration is skipped; long references fit the table or are left out", () => {
  const rows = parseMonth(HTML);
  const xmas = day(rows, "2026-12-25");
  assert.equal(xmas.day_name, "Urunk születése: Karácsony – Ünnepi mise – FÜ");
  assert.deepEqual(xmas.readings, ["Iz 52,7-10", "Zsolt 97", "Zsid 1,1-6", "Jn 1,1-18 röv.: Jn 1,1-5.9-14"], "the night Mass's readings are not mixed in");
  assert.equal(xmas.gospel, "Jn 1,1-18 röv.: Jn 1,1-5.9-14");
  const fam = day(rows, "2026-12-27");
  assert.deepEqual(fam.readings, ["Sir 3,3-7.14-17a"], "a reference over 80 characters is left out");
  assert.equal(fam.gospel, null, "a Gospel over 60 characters is left out, never cut");
  for (const r of rows) {
    assert.deepEqual(Object.keys(r).sort(), ["day", "day_name", "gospel", "readings", "url"], "names, references and the link only: never the text");
    assert.ok(r.day_name.length >= 1 && r.day_name.length <= 200);
    assert.ok(r.gospel === null || r.gospel.length <= 60);
    assert.ok(r.readings.length <= 12 && r.readings.every(x => x.length >= 1 && x.length <= 80));
  }
});

test("months: this one and the next, in Budapest", () => {
  assert.deepEqual(monthsFrom(new Date("2026-12-01T10:00:00Z")), ["2026-12", "2027-01"]);
  assert.deepEqual(monthsFrom(new Date("2026-11-30T23:30:00Z")), ["2026-12", "2027-01"], "already 1 December in Budapest");
  assert.deepEqual(monthsFrom(new Date("2027-06-15T12:00:00Z")), ["2027-06", "2027-07"]);
  assert.equal(monthUrl("2026-12"), "https://igenaptar.katolikus.hu/?homost=2026-12");
  assert.equal(BASE, "https://igenaptar.katolikus.hu/");
  assert.equal(USER_AGENT, "Harangszo-readings-import/1.0 (+https://github.com/szbaliint/harangszo)");
});

test("one row per day across pages, by date", () => {
  const a = [{ day: "2026-12-02", day_name: "A" }, { day: "2026-12-01", day_name: "B" }], b = [{ day: "2026-12-01", day_name: "C" }, { day: "2027-01-01", day_name: "D" }];
  assert.deepEqual(mergeDays([a, b]).map(r => r.day + r.day_name), ["2026-12-01B", "2026-12-02A", "2027-01-01D"]);
});

test("text: tags, entities and white space", () => {
  assert.equal(decodeEntities("&amp;&#337;&#x171;&ndash;&nbsp;&foo;"), "&őű– &foo;".replace(" ", " "));
  assert.equal(textOf("<b>Szent</b>\n  Andr&aacute;s &ndash; <i>Ü</i>"), "Szent András – Ü");
  assert.deepEqual(linksOf(`<a href=x.php class=nagy>A</a><A HREF="y">B</A><a class='k' href='z'>C</a>`),
    [{ href: "x.php", cls: "nagy", text: "A" }, { href: "y", cls: "", text: "B" }, { href: "z", cls: "k", text: "C" }]);
});

test("the page is read in the charset it declares", () => {
  const latin2 = Uint8Array.from([0x3c, 0x61, 0x3e, 0xf5, 0xfb, 0x3c, 0x2f, 0x61, 0x3e]); // <a>őű</a> in ISO-8859-2
  assert.equal(decodePage(latin2, "text/html; charset=ISO-8859-2"), "<a>őű</a>");
  assert.equal(decodePage(new TextEncoder().encode("<a>őű</a>"), "text/html; charset=UTF-8"), "<a>őű</a>");
  assert.equal(decodePage(new TextEncoder().encode(`<meta charset="utf-8"><a>ő</a>`), ""), `<meta charset="utf-8"><a>ő</a>`);
});

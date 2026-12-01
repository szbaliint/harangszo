// The pure parts of the readings import (scripts/import-readings.mjs): reading igenaptar.katolikus.hu's month page.
// A month page lists every day as
//   29. vasárnap: <a href='nap/index.php?holnap=2026-11-29' class=nagy>Advent 1. vasárnapja</a><br>
//   <a href='nap/index.php?holnap=2026-11-29'>Iz 63,16b-17.19b;64,1.2b.3-8</a> &nbsp; <a href='…#zsoltar'>Zsolt 79</a> &nbsp;
//   <a href='…#masodikolv'>1Kor 1,3-9</a> &nbsp; <a href='…#evangelium'>Mk 13,33-37</a><br><p>
// (quotes vary, the second reading's link is empty on weekdays, memorials link to szentek/ and are skipped).
// Only the day's name, the references and the day page's link are kept, never the Bible text.

export const BASE = "https://igenaptar.katolikus.hu/";
export const HOST = "igenaptar.katolikus.hu";
export const USER_AGENT = "Harangszo-readings-import/1.0 (+https://github.com/szbaliint/harangszo)";
// The limits of the daily_readings table (migration 017).
export const LIMITS = { name: 200, gospel: 60, reading: 80, readings: 12 };

export const monthUrl = ym => `${BASE}?homost=${ym}`;
// "YYYY-MM" of the month a moment falls in, in Budapest, and of the month after it.
export function monthsFrom(date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Budapest", year: "numeric", month: "2-digit" })
    .formatToParts(date).map(p => [p.type, p.value]));
  const y = +parts.year, m = +parts.month, next = m === 12 ? [y + 1, 1] : [y, m + 1];
  const f = (yy, mm) => `${yy}-${String(mm).padStart(2, "0")}`;
  return [f(y, m), f(...next)];
}

// The page's text in the charset it declares (the header first, then a <meta>; UTF-8 when it says nothing).
export function decodePage(bytes, contentType = "") {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 2048));
  const cs = (/charset=["']?([\w-]+)/i.exec(contentType) || /<meta[^>]+charset=["']?([\w-]+)/i.exec(head) || [, "utf-8"])[1].toLowerCase();
  try { return new TextDecoder(cs).decode(bytes); } catch { return new TextDecoder("utf-8").decode(bytes); }
}

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", shy: "",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ouml: "ö", uuml: "ü", Aacute: "Á", Eacute: "É", Iacute: "Í",
  Oacute: "Ó", Uacute: "Ú", Ouml: "Ö", Uuml: "Ü", odblac: "ő", udblac: "ű", Odblac: "Ő", Udblac: "Ű", bdquo: "„", rdquo: "”", ldquo: "“" };
export function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") { const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
    return Object.hasOwn(NAMED, e) ? NAMED[e] : m;
  });
}
// The text of a bit of markup: tags dropped, entities decoded, white space folded.
export const textOf = html => decodeEntities(String(html).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

const attr = (attrs, name) => { const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(attrs); return m ? decodeEntities(m[1] ?? m[2] ?? m[3]) : ""; };
// Every <a …>…</a> of the page, in order: its href, its class and its text.
export function linksOf(html) {
  const out = [];
  for (const m of String(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) out.push({ href: attr(m[1], "href"), cls: attr(m[1], "class"), text: textOf(m[2]) });
  return out;
}

// The day page's address as an absolute https link on igenaptar (no #part); null for anything else.
export function dayUrl(href) {
  let u; try { u = new URL(href, BASE); } catch { return null; }
  if (u.hostname !== HOST || !/^https?:$/.test(u.protocol)) return null;
  u.protocol = "https:"; u.hash = "";
  return u.href;
}
const DAY_PAGE = /(^|\/)nap\/(index\.php)?$/;
// A reference that fits the table: "Jn 1,1-18 röv.: Jn 1,1-5.9-14" is kept whole when it fits, else its long form.
function fit(ref, max) {
  if (ref.length <= max) return ref;
  const long = ref.split(/\s+röv\.?:/)[0].trim();
  return long && long.length <= max ? long : null;
}

// The days of one month page: [{day, day_name, readings, gospel, url}], in the page's order. A day's name is its
// link with class "nagy"; the links after it to the same day's page are its readings in order, the one to
// "#evangelium" its Gospel. A second "nagy" link for a day already read (another celebration) is skipped with its links.
export function parseMonth(html) {
  const days = new Map(); let cur = null;
  for (const a of linksOf(html)) {
    const m = /[?&]holnap=(\d{4}-\d{2}-\d{2})\b/.exec(a.href);
    if (!m || !DAY_PAGE.test(a.href.split(/[?#]/)[0]) || !dayUrl(a.href)) continue;
    const day = m[1], part = (a.href.split("#")[1] || "").toLowerCase();
    if (/(^|\s)nagy(\s|$)/i.test(a.cls)) {
      if (days.has(day) || !a.text) { cur = null; continue; }
      cur = { day, day_name: a.text.slice(0, LIMITS.name), readings: [], gospel: null, url: dayUrl(a.href) };
      days.set(day, cur);
      continue;
    }
    if (!cur || cur.day !== day || !a.text) continue;
    const ref = fit(a.text, LIMITS.reading);
    if (ref && cur.readings.length < LIMITS.readings) cur.readings.push(ref);
    if (part === "evangelium" && !cur.gospel) cur.gospel = fit(a.text, LIMITS.gospel);
  }
  return [...days.values()].filter(d => validDay(d.day));
}
const validDay = s => { const d = new Date(s + "T12:00:00Z"); return !isNaN(d) && d.toISOString().slice(0, 10) === s; };

// Several month pages into one list: one row per day (the first page that has it wins), by date.
export function mergeDays(lists) {
  const by = new Map();
  for (const list of lists) for (const d of list) if (!by.has(d.day)) by.set(d.day, d);
  return [...by.values()].sort((a, b) => a.day.localeCompare(b.day));
}

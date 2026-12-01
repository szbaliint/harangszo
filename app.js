"use strict";
/* Harangszó public site.
   Data: Supabase (public_data RPC) when configured in config.js, otherwise the sample file data.js.
   Map: Google Maps when a key is configured, otherwise OpenStreetMap via Leaflet. Both cluster markers.
   Home is "Indulások": the nearby Masses and confessions of today as a departure board, ranked by start time with the
   walk built in, and the one to leave for now as a pass on top.
   Performance: per-day schedules and distances are cached; map markers are created once and only the
   ones whose visibility or colour changed are touched; the board's rows are kept and moved, not rebuilt; the church
   list is kept in localStorage so repeat visits render immediately and refresh in the background. */

const CFG = window.HARANGSZO_CONFIG || {};
const real = v => typeof v === "string" && v && !v.startsWith("__");
const SB_URL = real(CFG.supabaseUrl) ? CFG.supabaseUrl.replace(/\/$/, "") : "";
const SB_KEY = real(CFG.supabaseAnonKey) ? CFG.supabaseAnonKey : "";
const LIVE = !!(SB_URL && SB_KEY);
// New publishable keys (sb_publishable_…) go only in the apikey header; legacy anon JWT keys also as Bearer.
const SB_HEADERS = { apikey: SB_KEY, ...(SB_KEY.startsWith("eyJ") ? { Authorization: `Bearer ${SB_KEY}` } : {}) };
const MAPS_KEY = real(CFG.googleMapsKey) ? CFG.googleMapsKey : "";
const REPO = CFG.repo || "szbaliint/harangszo";
const LIST_LIMIT = 60;
const CACHE_KEY = "harangszo-data-v2";
const C = window.LitCal;

/* ---------- Helpers ---------- */
const DAYN = ["Vasárnap", "Hétfő", "Kedd", "Szerda", "Csütörtök", "Péntek", "Szombat"];
const DAY_SHORT = ["V", "H", "K", "Sze", "Cs", "P", "Szo"];
const MON = ["jan.", "febr.", "márc.", "ápr.", "máj.", "jún.", "júl.", "aug.", "szept.", "okt.", "nov.", "dec."];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Midnight ("00:00", e.g. the Christmas Eve midnight Mass) belongs to the end of the evening, so it sorts last and shows as 24:00.
const mins = t => { if (!t) return 0; const [h, m] = t.split(":").map(Number); return h === 0 && m === 0 ? 1440 : h * 60 + m; };
const showT = t => t === "00:00" ? "24:00" : t;
// Minutes since midnight as "HH:MM".
const hhmm = m => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
const ymd = C.ymd;
const fold = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const km = (a, b) => { const R = 6371, r = x => x * Math.PI / 180, dLa = r(b[0] - a[0]), dLo = r(b[1] - a[1]); const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const massWord = c => c.rite === "gk" ? "Szent Liturgia" : "Szentmise";
const riteName = c => c.rite === "gk" ? "görögkatolikus" : "római katolikus";
const range = (a, b) => b ? a + "–" + b : a;
const SOURCES = { szfvar: "Székesfehérvári Egyházmegye miserendje", miserend: "miserend.hu" };
// Escape, then turn bare web addresses into links (notes come from parishes and the community).
const linkify = t => esc(t).replace(/(https?:\/\/[^\s<]+[^\s<.,;:)])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
const longDate = iso => { const d = new Date(iso + "T12:00"); return isNaN(d) ? iso : `${d.getFullYear()}. ${MON[d.getMonth()]} ${d.getDate()}.`; };
const shortDate = d => `${MON[d.getMonth()]} ${d.getDate()}.`;
// "H, K, Sze" or "H–Szo" for a run of consecutive days (Monday first).
function daysText(days) {
  const order = [1, 2, 3, 4, 5, 6, 0].filter(d => days.includes(d));
  if (order.length === 7) return "minden nap";
  const idx = order.map(d => (d + 6) % 7), consecutive = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  return consecutive && order.length > 2 ? DAY_SHORT[order[0]] + "–" + DAY_SHORT[order[order.length - 1]] : order.map(d => DAY_SHORT[d]).join(", ");
}

/* ---------- Data ---------- */
let CHURCHES = [], BY_ID = new Map();
// Internal shape: {id,name,city,addr,rite,lat,lon,web,phone,onlyServices,hours:[{days,o,c}],
//   svc:[{k:'mass'|'conf'|'ador'|'rorate', d:[], t, u, n, p:'all'|'summer'|'winter', feast:null|key}], feastSunday:[], ev:[{date,t,title,n}]}
// Only https links from the database ever reach an href or src.
const httpsUrl = v => typeof v === "string" && /^https:\/\//.test(v) ? v : "";
// A church photograph (Wikimedia Commons or the parish's own), with its credit line and, for Commons, its file page.
const photoOf = c => httpsUrl(c.photo_url) ? { src: c.photo_url, credit: c.photo_credit || "", page: httpsUrl(c.photo_page) } : null;
const KIND = { mass: "mass", confession: "conf", adoration: "ador", rorate: "rorate", prayer: "prayer" };
function fromSample(c) {
  const svc = [
    ...c.mass.map(m => ({ k: "mass", d: m.d, t: m.t, u: null, n: m.n, p: m.p || "all", feast: null })),
    ...c.conf.map(m => ({ k: "conf", d: m.d, t: m.f, u: m.u, n: m.n, p: m.p || "all", feast: null })),
    ...(c.ador || []).map(m => ({ k: "ador", d: m.d, t: m.f, u: m.u, n: m.n, p: "all", feast: null })),
    ...(c.rorate || []).map(m => ({ k: "rorate", d: m.d, t: m.t, u: null, n: m.n, p: "all", feast: null })),
    ...Object.entries(c.feasts || {}).flatMap(([key, rows]) => rows.map(m => ({ k: m.k, d: [], t: m.t, u: m.u || null, n: m.n, p: "all", feast: key }))),
  ];
  return { id: c.id, name: c.name, city: c.city, addr: c.addr, rite: c.rite, lat: c.lat, lon: c.lon,
    onlyServices: !c.hours, hours: c.hours || [], svc, feastSunday: c.feastSunday || [], ownFeasts: c.ownFeasts || [], ev: c.ev || [], imp: c.imp ?? 60,
    web: c.web, phone: c.phone, note: c.note || "", approx: !!c.approx, photo: photoOf(c) };
}
function fromDb(c) {
  return { id: c.id, photo: photoOf(c), name: c.name, city: c.city || "", addr: c.address || "", rite: c.rite, lat: c.lat, lon: c.lon,
    web: c.website, phone: c.phone, onlyServices: !!c.open_only_services,
    hours: (c.hours || []).map(h => ({ days: h.days, o: h.opens, c: h.closes })),
    svc: (c.services || []).map(s => ({ k: KIND[s.kind] || "mass", d: s.days || [], t: s.start, u: s.end || null, n: s.note, p: s.period || "all", feast: s.feast || null,
      v: s.valid || null, w: s.weeks && s.weeks.length ? s.weeks : null, e: s.every || null, a: s.anchor || null, g: s.tags || [],
      cel: s.celebrant || "", pl: s.place || "", pid: s.place_id || null, skip: !!s.skip })),
    feastSunday: c.feast_sunday || [], imp: c.imp ?? 30,
    // The church's own feasts (its búcsú…): [{key, name, md}], a fixed date every year.
    ownFeasts: Array.isArray(c.own_feasts) ? c.own_feasts : [],
    note: c.schedule_note || "", parishUpdated: c.parish_updated || null, source: c.schedule_source || null, sourceUrl: httpsUrl(c.schedule_source_url) || null, updated: c.schedule_updated || null, approx: !!c.location_approx,
    ev: (c.events || []).map(e => ({ date: e.date, t: e.start || "", title: e.title, n: e.note })),
    // Times for given dates from the parish's own weekly schedule; on those dates they replace the regular rules.
    dated: (c.dated || []).map(d => ({ date: d.date, k: KIND[d.kind] || "mass", d: [], t: d.start, u: d.end || null, n: d.note, g: d.tags || [], url: httpsUrl(d.url) || null,
      cel: d.celebrant || "", pl: d.place || "", pid: d.place_id || null })) };
}
function setChurches(list) {
  CHURCHES = list;
  BY_ID = new Map(list.map(c => [c.id, c]));
  // A time held at another church of the list ("a temetőkápolnában") also shows there, and counts there on the map.
  for (const c of list) for (const key of ["svc", "dated"]) for (const s of c[key] || []) {
    if (s.guestOf || !s.pid) continue;
    const at = BY_ID.get(s.pid); if (!at) continue;
    s.away = at.name; (at[key] ||= []).push({ ...s, pid: null, pl: "", away: null, guestOf: c.name, guestId: c.id });
  }
  for (const c of list) { c.key = fold(c.name + " " + c.city + " " + c.addr); c.score = c.imp + (c.svc.some(s => !s.feast) ? 25 : 0); }
  // Kinds of Mass worth filtering by: the ones at least a few churches have, and every language (languages first).
  const n = new Map();
  for (const c of list) for (const t of new Set(c.svc.filter(s => s.k === "mass" || s.k === "rorate").flatMap(tagsOf))) n.set(t, (n.get(t) || 0) + 1);
  TAG_OPTIONS = [...n].filter(([t, k]) => (k >= 2 || t.startsWith("lang:")) && !["irregular", "word", "confession", "organ", "choir"].includes(t))
    .sort((a, b) => a[0].startsWith("lang:") - b[0].startsWith("lang:") || b[1] - a[1]).map(([t]) => t);
  if (S.f.tag && !TAG_OPTIONS.includes(S.f.tag)) S.f.tag = "";
  dayCache.clear(); distCache.origin = null; depCache.key = ""; LANGS_IN_DATA = null;
}
let TAG_OPTIONS = [];
const readCache = () => { try { return localStorage.getItem(CACHE_KEY); } catch (e) { return null; } };
const writeCache = text => { try { if (text.length < 4.5e6) localStorage.setItem(CACHE_KEY, text); } catch (e) { } };
async function fetchLive() {
  const res = await fetch(`${SB_URL}/rest/v1/rpc/public_data`, { method: "POST", headers: { ...SB_HEADERS, "Content-Type": "application/json" }, body: "{}" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.text();
}

/* ---------- Schedule for one church on one day ---------- */
const hasSchedule = c => c.svc.some(s => !s.feast) || (c.dated || []).length > 0;
const isRegular = s => !s.feast;
function dayContext(date) {
  return { date, dow: date.getDay(), key: ymd(date), summer: C.isSummerTime(date), advent: C.inAdvent(date), feasts: C.feastsOn(date), holiday: C.isHoliday(date) };
}
// Seasons: a date range (`v`) wins; otherwise the period's own rule (clock change, Advent, Lent, school year… see calendar.js).
const seasonOk = (s, ctx) => C.inPeriod(ctx.date, s.p, s.v);
// Week of the month and "every n-th week".
const weekOk = (s, ctx) => C.weekOk(ctx.date, s.w) && C.everyOk(ctx.date, s.e, s.a);
const tagsOf = s => s.g || [];
// "Celebrál: P. Kamill · Helyszín: Temetőkápolna" under a time; "a Plébánia tartja" when another church holds it here.
const whoWhere = s => [s.cel ? "Celebrál: " + s.cel : "", s.place || s.away || s.pl ? "Helyszín: " + (s.place || s.away || s.pl) : "", s.guestOf ? s.guestOf + " tartja" : ""].filter(Boolean).join(" · ");
const tagsHTML = g => g && g.length ? `<span class="tags">${g.map(t => `<span class="tag">${esc(C.tagLabel(t))}</span>`).join("")}</span>` : "";
function dayInfo(c, ctx) {
  let rows, feast = null, feastMode = null;
  // Times another parish holds here (guests) are added on top; they never replace this church's own schedule.
  const dated = (c.dated || []).filter(d => d.date === ctx.key && !d.guestOf);
  const regularOn = s => isRegular(s) && seasonOk(s, ctx) && weekOk(s, ctx) && s.d.includes(ctx.dow) && (s.k !== "rorate" || ctx.advent) && !(s.skip && ctx.holiday);
  const guests = [...(c.dated || []).filter(d => d.date === ctx.key && d.guestOf), ...c.svc.filter(s => s.guestOf && regularOn(s))];
  // The church's own feast on this day (its búcsú) comes first: its own rows, or its Sunday order, win over the calendar's feasts.
  const mine = C.ownFeastsOn(c.ownFeasts, ctx.date), feasts = mine.length ? [...mine.map(f => f.key), ...ctx.feasts] : ctx.feasts;
  // A row for this very feast wins over a row for all holy days / public holidays.
  const allCustom = feasts.length ? c.svc.filter(s => s.feast && !s.guestOf && feasts.includes(s.feast)) : [];
  const own = allCustom.filter(s => !C.isGroup(s.feast)), ofMine = own.filter(s => mine.some(f => f.key === s.feast));
  const custom = ofMine.length ? ofMine : mine.some(f => c.feastSunday.includes(f.key)) ? [] : own.length ? own : allCustom;
  const sundayFeast = feasts.find(k => c.feastSunday.includes(k) && (!custom.length || !C.isGroup(k)));
  const feastName = mine.length ? mine[0].name : ctx.feasts.length ? C.FEAST_BY_KEY[ctx.feasts[0]]?.name : null;
  if (dated.length) { rows = dated; feastMode = "dated"; feast = feastName; }
  else if (custom.length) { rows = custom; feast = feastName; feastMode = "custom"; }
  else if (sundayFeast) { rows = c.svc.filter(s => isRegular(s) && !s.guestOf && s.k !== "rorate" && seasonOk(s, ctx) && !s.w && !s.e && s.d.includes(0)); feast = feastName; feastMode = "sunday"; }
  else rows = c.svc.filter(s => !s.guestOf && regularOn(s));
  rows = [...rows, ...guests];
  const items = rows.map(s => ({ k: s.k, t: s.t, end: s.k === "mass" || s.k === "rorate" ? null : s.u, n: s.k === "prayer" ? "" : s.n, g: tagsOf(s),
    cel: s.cel || "", place: s.away || s.pl || "", away: !!s.away, guestOf: s.guestOf || "",
    what: s.k === "mass" ? massWord(c) : s.k === "rorate" ? "Rorate" : s.k === "conf" ? "Gyóntatás" : s.k === "prayer" ? (s.n || "Ájtatosság") : "Szentségimádás" }));
  for (const e of c.ev) if (e.date === ctx.key) items.push({ k: "ev", t: e.t, end: null, what: e.title, n: e.n, g: [] });
  items.sort((a, b) => mins(a.t) - mins(b.t));
  return { items, feast, feastMode, datedUrl: dated[0]?.url || null,
    hasMass: items.some(i => !i.away && (i.k === "mass" || i.k === "rorate")), hasConf: items.some(i => !i.away && i.k === "conf"), hasRorate: items.some(i => !i.away && i.k === "rorate"),
    hasAdor: items.some(i => !i.away && i.k === "ador") };
}
// Cache of dayInfo per date (a few dates at most), so typing and filtering don't recompute schedules.
const dayCache = new Map();
function dayInfoCached(c, ctx) {
  let m = dayCache.get(ctx.key);
  if (!m) { if (dayCache.size > 8) dayCache.clear(); m = new Map(); dayCache.set(ctx.key, m); }
  let v = m.get(c.id); if (!v) { v = dayInfo(c, ctx); m.set(c.id, v); }
  return v;
}
const distCache = { origin: null, map: new Map() };
function distOf(c) {
  const key = S.origin + ORIGINS[S.origin].join();
  if (distCache.origin !== key) { distCache.origin = key; distCache.map = new Map(); }
  let d = distCache.map.get(c.id); if (d === undefined) { d = km(ORIGINS[S.origin], [c.lat, c.lon]); distCache.map.set(c.id, d); }
  return d;
}
function openState(c, now) {
  if (c.onlyServices) return { known: false, label: "Szertartásokkor nyitva" };
  if (!c.hours.length) return { known: false, label: "" };
  const dow = now.getDay(), m = now.getHours() * 60 + now.getMinutes();
  const h = c.hours.find(x => x.days.includes(dow));
  if (!h) return { known: true, open: false, label: "Ma zárva" };
  if (m >= mins(h.o) && m < mins(h.c)) return { known: true, open: true, label: "Nyitva " + h.c + "-ig" };
  if (m < mins(h.o)) return { known: true, open: false, label: "Nyit " + h.o + "-kor" };
  return { known: true, open: false, label: "Zárva" };
}
function hoursText(c, dow) {
  if (c.onlyServices) return "Szertartásokkor";
  if (!c.hours.length) return "–";
  const h = c.hours.find(x => x.days.includes(dow)); return h ? h.o + "–" + h.c : "Zárva";
}

/* ---------- State ---------- */
// tab: "most" (Indulások, home), "map" (Térkép), "list" (Keresés), "saved" (Mentett). sel: the open church page.
// pick: the church tapped on the phone map (shown in its mini pass). nk: Indulások' segment ("" Mind, "mass", "conf", "ador").
// f.from: only times starting at or after this minute of the day (0 = any).
const NO_FILTERS = () => ({ open: false, mass: false, conf: false, ador: false, ev: false, rorate: false, tag: "", from: 0 });
const S = { q: "", dayOffset: 0, origin: "Budapest", f: NO_FILTERS(), nk: "",
  sel: null, pick: null, loading: true, error: "", tab: "most", moreOpen: false, weekOpen: false, wk: null,
  // sub: "presets" = Gyors keresések (inside Keresés); preset: the ready-made search Keresés shows now ({key, title, note}).
  sub: null, preset: null };
try { const saved = JSON.parse(localStorage.getItem("harangszo") || "{}"); if (saved.origin && ORIGINS[saved.origin]) S.origin = saved.origin; } catch (e) { }
const now = () => new Date();
const selDate = () => { const d = now(); d.setDate(d.getDate() + S.dayOffset); return d; };
const isToday = () => S.dayOffset === 0;
// Measured from the visitor's own position (asked for only from a "Saját helyzetem" control), not a town's default point.
const mine = () => S.origin === "Saját helyzetem";
let lastRows = [];
// Saved ("Mentett") churches: ids in localStorage, nothing on the server. Works in memory when storage is blocked.
const Saved = (() => {
  const KEY = "harangszo.saved.v1"; let set = null;
  const load = () => {
    if (set) return set;
    let arr = [];
    try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); if (Array.isArray(v)) arr = v.map(Number).filter(Number.isFinite); } catch (e) { }
    return set = new Set(arr);
  };
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify([...set])); } catch (e) { } };
  return {
    ids: () => [...load()],
    has: id => load().has(id),
    toggle(id) { const s = load(); if (s.has(id)) s.delete(id); else s.add(id); store(); return s.has(id); },
  };
})();

function filtered() {
  const ctx = dayContext(selDate()), q = fold(S.q.trim()), n = now();
  const wk = C.addDays(ctx.date, 7), wkEnd = ymd(wk), today = ctx.key;
  const out = [];
  for (const c of CHURCHES) {
    if (q && !c.key.includes(q)) continue;
    const di = dayInfoCached(c, ctx);
    if (S.f.mass && !di.hasMass) continue;
    if (S.f.conf && !di.hasConf) continue;
    if (S.f.ador && !di.hasAdor) continue;
    if (S.f.rorate && !di.hasRorate) continue;
    if (S.f.tag && !di.items.some(i => (i.k === "mass" || i.k === "rorate") && i.g.includes(S.f.tag))) continue;
    if (S.f.ev && !c.ev.some(e => e.date >= today && e.date < wkEnd)) continue;
    if (S.f.from && !di.items.some(i => i.t && !i.away && i.k !== "ev" && kindWanted(i) && mins(i.t) >= S.f.from)) continue;
    let os = null;
    if (S.f.open) { os = openState(c, n); if (!(os.known && os.open)) continue; }
    out.push({ c, di, dist: distOf(c), os });
  }
  out.sort((a, b) => a.dist - b.dist);
  return lastRows = out;
}
function upcoming(items) {
  if (!isToday()) return items;
  const m = now().getHours() * 60 + now().getMinutes();
  return items.filter(i => !i.t || mins(i.end || i.t) >= m);
}

// The next Mass or confession of the day (from now on, if it is today): its time and kind, for markers.
function nextOf(di) {
  const m = now().getHours() * 60 + now().getMinutes();
  // Times this parish holds elsewhere count at that place, not here.
  const items = di.items.filter(i => (i.k === "mass" || i.k === "rorate" || i.k === "conf") && i.t && !i.away);
  const up = isToday() ? items.filter(i => mins(i.end || i.t) >= m) : items;
  const i = up[0];
  return i ? { t: showT(i.t), cls: i.k === "conf" ? "conf" : "mass", k: i.k } : { t: "–", cls: "none", k: null };
}

/* ---------- Words, numbers, the church year ---------- */
const MONTHS = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];
// A number and its unit never part at a line break: "140 m", "1,3 km", "7 p", "2 perc" (a no-break space).
const NB = "\u00a0";
const kmText = d => d < 1 ? Math.round(d * 1000 / 10) * 10 + NB + "m" : (d < 10 ? d.toFixed(1).replace(".", ",") : Math.round(d)) + NB + "km";
// Walking at 5 km/h, only where walking makes sense (about half an hour at most); otherwise null.
const WALK_KMH = 5, WALK_MAX = 30;
const walkMin = d => { const m = Math.max(1, Math.round(d / WALK_KMH * 60)); return m <= WALK_MAX ? m : null; };
const distText = d => kmText(d) + (walkMin(d) ? `, ${walkMin(d)}${NB}perc gyalog` : "");
const KIND_WORD = { mass: "mise", rorate: "rorate", conf: "gyónás", ador: "szentségimádás", prayer: "ájtatosság", ev: "esemény" };
const nowMin = () => { const n = now(); return n.getHours() * 60 + n.getMinutes(); };
const daysBetween = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
// The liturgical week of a date: "Évközi 32. hét", "Advent 2. hete", "Nagyböjt 3. hete", "Nagyhét", "Húsvéti idő 4. hete"…
function litWeek(date) {
  const y = date.getFullYear(), d = C.addDays(date, 0), E = C.easter(y), adv = C.adventStart(y), ash = C.addDays(E, -46), palm = C.addDays(E, -7);
  const nth = from => Math.floor(daysBetween(from, d) / 7) + 1;
  if (d >= adv && d <= new Date(y, 11, 24)) return `Advent ${nth(adv)}. hete`;
  if (C.inChristmas(d)) return "Karácsonyi idő";
  if (d >= ash && d < palm) return d < C.addDays(E, -42) ? "Nagyböjt" : `Nagyböjt ${nth(C.addDays(E, -42))}. hete`;
  if (d >= palm && d < E) return "Nagyhét";
  if (d >= E && d <= C.addDays(E, 49)) return d < C.addDays(E, 7) ? "Húsvét nyolcada" : `Húsvéti idő ${nth(E)}. hete`;
  if (d < ash) { const ep = new Date(y, 0, 6), bapt = C.addDays(ep, 7 - ep.getDay()); return `Évközi ${nth(bapt)}. hét`; }
  // After Pentecost: counted back from Christ the King, the 34th week.
  const king = C.addDays(adv, -7), sunday = C.addDays(d, -d.getDay());
  return `Évközi ${34 - Math.round(daysBetween(sunday, king) / 7)}. hét`;
}
// The name of a Sunday where the calendar knows it: its feast, else "Advent 1. vasárnapja", "Évközi 33. vasárnap"…
// (Christmas time's Sundays are left unnamed rather than guessed.)
function sundayName(sun) {
  const feast = C.feastsOn(sun).filter(k => !C.isGroup(k)).map(k => C.FEAST_BY_KEY[k].name)[0];
  if (feast) return feast;
  if (daysBetween(C.easter(sun.getFullYear()), sun) === 56) return "Szentháromság vasárnapja";
  const w = litWeek(sun); let m;
  if ((m = /^Advent (\d)\. hete$/.exec(w))) return `Advent ${m[1]}. vasárnapja`;
  if ((m = /^Nagyböjt (\d)\. hete$/.exec(w))) return `Nagyböjt ${m[1]}. vasárnapja`;
  if ((m = /^Húsvéti idő (\d)\. hete$/.exec(w))) return `Húsvét ${m[1]}. vasárnapja`;
  if ((m = /^Évközi (\d+)\. hét$/.exec(w))) return `Évközi ${m[1]}. vasárnap`;
  return null;
}
// The header's church-year line: "Évközi 34. hét · vasárnap: Advent 1. vasárnapja" (a feast of today instead, if any).
// `name`: the day's own name from the readings table ("Szent András apostol – Ü"), preferred where there is one.
function litLine(d, name = "") {
  if (d.getDay() === 0) return name || sundayName(d) || litWeek(d);
  const today = name || C.feastsOn(d).filter(k => !C.isGroup(k)).map(k => C.FEAST_BY_KEY[k].name)[0];
  const sun = sundayName(C.addDays(d, 7 - d.getDay()));
  return [litWeek(d), today || (sun ? "vasárnap: " + sun : "")].filter(Boolean).join(" · ");
}
const dayLine = d => `${DAYN[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}. · ${litWeek(d)}`;
const inLong = d => d < 60 ? `${d}${NB}perc múlva` : `${Math.floor(d / 60)}${NB}óra${d % 60 ? ` ${d % 60}${NB}perc` : ""} múlva`;

/* ---------- The day's readings (daily_readings, migration 017): today's Gospel as a link to igenaptar ---------- */
// Only the references, the day's name and the link come from our own database; igenaptar.katolikus.hu is reached only
// when the visitor follows the link. Today and the next 7 days are kept on the device for offline use. None in demo mode.
const READ_KEY = "harangszo.readings.v1", READINGS = new Map();
let readDay = ""; // the day the readings were last asked for (an app left open past midnight asks again)
const READ_HOST = /^https:\/\/igenaptar\.katolikus\.hu\/[^\s"'<>`]*$/;
function setReadings(rows) {
  READINGS.clear();
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || typeof r.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.day)) continue;
    const gospel = typeof r.gospel === "string" ? r.gospel.trim().slice(0, 60) : "", name = typeof r.day_name === "string" ? r.day_name.trim().slice(0, 200) : "";
    READINGS.set(r.day, { name, gospel, url: READ_HOST.test(httpsUrl(r.url)) ? r.url : "" });
  }
}
if (LIVE) try { setReadings(JSON.parse(localStorage.getItem(READ_KEY) || "null")?.rows); } catch (e) { }
async function fetchReadings() {
  const from = ymd(now()), to = ymd(C.addDays(now(), 7)); readDay = from;
  try {
    const res = await fetch(`${SB_URL}/rest/v1/daily_readings?select=day,day_name,gospel,url&day=gte.${from}&day=lte.${to}&order=day.asc`, { headers: SB_HEADERS });
    if (!res.ok) return; // not there yet (migration 017) or a server error: the line simply does not show
    const rows = await res.json(); if (!Array.isArray(rows)) return;
    try { localStorage.setItem(READ_KEY, JSON.stringify({ rows })); } catch (e) { }
    const before = JSON.stringify([...READINGS]); setReadings(rows);
    if (JSON.stringify([...READINGS]) !== before && !typing()) render();
  } catch (e) { } // offline: the saved days stay
}
// The table's name for a plain weekday ("1. adventi hét kedd", "Adventi köznapok - december 24.") says no more than the
// church-year line already does; a feast's or a saint's ("Szent András apostol – Ü") does.
const ownDayName = n => !n || /(^|\s)(hét|hete)\s+(hétfő|kedd|szerda|csütörtök|péntek|szombat)$/i.test(n) || /köznap/i.test(n)
  || /^(karácsonyi|húsvéti|nagyböjti|adventi|évközi) idő\b/i.test(n) ? "" : n;
const readingOn = d => READINGS.get(ymd(d)) || null;
// "Mai evangélium: Mt 8,5-11" (today) or "Evangélium: Mt 8,5-11", a link to the day's page where there is one.
function gospelHTML(r, label) {
  if (!r || !r.gospel) return "";
  const text = `${label}: ${esc(r.gospel)}`;
  return r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${text}${ICONS.ext}<span class="sr"> (új lapon, igenaptar.katolikus.hu)</span></a>` : text;
}
function kindName(c, i) {
  if (i.k === "mass") return c.rite === "gk" ? "Szent Liturgia" : i.g.includes("vigil") ? "Előesti szentmise" : "Szentmise";
  if (i.k === "rorate") return "Rorate szentmise";
  if (i.k === "conf") return "Gyóntatás";
  if (i.k === "ador") return "Szentségimádás";
  return i.what;
}
// The kind under a church's name on the board: "szentmise", "gyónás 18:15-ig", "szentségimádás 19:00-ig".
function kindShort(c, i) {
  const w = i.k === "mass" ? (c.rite === "gk" ? "Szent Liturgia" : i.g.includes("vigil") ? "előesti szentmise" : "szentmise")
    : i.k === "rorate" ? "rorate szentmise" : i.k === "conf" ? "gyónás" : i.k === "ador" ? "szentségimádás" : (i.what || "").toLowerCase();
  return w + (i.end ? " " + showT(i.end) + "-ig" : "");
}
// What else to know about a time: until when, "vasárnapra érvényes", the parish's note, the kind of Mass, who and where.
const noteOf = i => [i.end ? showT(i.end) + "-ig" : "", i.g.includes("vigil") ? "vasárnapra érvényes" : "", i.k === "prayer" || i.k === "ev" ? "" : i.n,
  ...i.g.filter(t => t !== "vigil").map(C.tagLabel), whoWhere(i)].filter(Boolean);
const dirOf = c => `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lon}`;
const webOf = c => c.web ? (/^https?:/i.test(c.web) ? c.web : "https://" + c.web) : "";
const whereOf = c => [c.city, c.addr].filter(Boolean).join(", ");

/* ---------- Indulások: today's departures near the origin ---------- */
// The nearest NEAR_CHURCHES churches within NEAR_KM; every Mass, confession and adoration of theirs still to come today
// (or going on), ranked by start time. The same time twice at one church (two rules, e.g. in two languages) is one row.
const NEAR_KM = 25, NEAR_CHURCHES = 40, BOARD_MAX = 30, LEAVE_SOON = 15;
const MASSK = ["mass", "rorate"];
const BOARD_KINDS = { "": ["mass", "rorate", "conf", "ador"], mass: MASSK, conf: ["conf"], ador: ["ador"] };
// The pass is a Mass or a confession; on the Szentségimádás segment, an adoration.
const PASS_KINDS = ["mass", "rorate", "conf"], passKinds = kind => kind === "ador" ? ["ador"] : PASS_KINDS;
// One departure: the church, its distance and walk, the item, start/end in minutes, going on now, when to leave.
function depOf(c, dist, i, m) {
  const start = mins(i.t), end = i.end ? mins(i.end) : null, walk = walkMin(dist);
  const group = MASSK.includes(i.k) ? "mass" : i.k;
  return { key: `${c.id}|${group}|${i.t}|${i.end || ""}`, c, dist, i, start, end, walk, running: end != null && start <= m && m < end, leave: walk != null ? start - walk : null };
}
let depCache = { key: "", v: null };
function departures(kind = S.nk) {
  const ctx = dayContext(now()), m = nowMin(), o = ORIGINS[S.origin];
  const key = [ctx.key, m, S.origin, o.join(), CHURCHES.length, kind].join("|");
  if (depCache.key === key) return depCache.v;
  const near = [];
  for (const c of CHURCHES) { const dist = distOf(c); if (dist <= NEAR_KM) near.push({ c, dist }); }
  near.sort((a, b) => a.dist - b.dist);
  const kinds = BOARD_KINDS[kind] || BOARD_KINDS[""], all = [];
  for (const r of near.slice(0, NEAR_CHURCHES)) {
    const seen = new Set();
    for (const i of dayInfoCached(r.c, ctx).items) {
      if (!i.t || i.away || !kinds.includes(i.k) || mins(i.end || i.t) < m) continue;
      const x = depOf(r.c, r.dist, i, m);
      if (!x.running && x.start < m) continue; // started, and no end to say it is still going on
      if (seen.has(x.key)) continue; seen.add(x.key);
      all.push(x);
    }
  }
  all.sort((a, b) => a.start - b.start || a.dist - b.dist);
  // The pass: the earliest Mass or confession (adoration, on its segment) still reachable on foot (start minus the walk is not past), else the
  // nearest one still to come, else the nearest one going on.
  const pk = passKinds(kind), cand = all.filter(x => pk.includes(x.i.k));
  const byDist = (a, b) => a.dist - b.dist || a.start - b.start;
  const pass = cand.find(x => !x.running && x.leave != null && x.leave >= m)
    || cand.filter(x => !x.running).sort(byDist)[0] || cand.filter(x => x.running).sort(byDist)[0] || null;
  const rows = all.filter(x => x !== pass).slice(0, BOARD_MAX);
  return (depCache = { key, v: { pass, rows, any: near.length > 0 } }).v;
}
const passId = () => S.loading || S.error ? null : departures().pass?.c.id ?? null;
// The status column: "most tart" (red) while it goes on; "indulj 17:54" (amber) when the walk says leave within a
// quarter of an hour (only from the visitor's own position); otherwise grey: "42 perc" to the start, then the time to
// leave ("19:24-kor") or the wait ("1 óra 12 p").
function statusOf(x, m) {
  if (x.running) return { cls: "now", text: "most tart" };
  const until = x.start - m, lv = mine() ? x.leave : null;
  if (lv != null && lv >= m && lv - m <= LEAVE_SOON) return { cls: "go", text: lv - m <= 1 ? "indulj most" : "indulj " + hhmm(lv) };
  if (until < 60) return { cls: "ok", text: until <= 0 ? "most" : until + NB + "perc" };
  if (lv != null && lv >= m) return { cls: "ok", text: hhmm(lv) + "-kor", label: "indulás " + hhmm(lv) + "-kor" };
  return { cls: "ok", text: Math.floor(until / 60) + NB + "óra" + (until % 60 ? " " + until % 60 + NB + "p" : "") };
}
// The pass's own status line.
function passStatus(x, m) {
  if (x.running) return "Most tart";
  if (!mine() || x.leave == null || x.leave < m) return "Következő";
  return x.leave - m <= 1 ? "Indulj most" : "Indulj " + hhmm(x.leave);
}

/* ---------- Shared pieces: icons, photo, rows ---------- */
const svgI = (d, w = 22) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  back: svgI('<path d="M15 5l-7 7 7 7"/>', 20),
  share: svgI('<path d="M12 3v12M8 7l4-4 4 4"/><path d="M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2"/>'),
  save: svgI('<path d="M6 3h12v18l-6-4-6 4z"/>'),
  phone: svgI('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>'),
  web: svgI('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
  edit: svgI('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
  route: svgI('<path d="M12 3 4 20l8-4 8 4z"/>', 18),
  locate: svgI('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>', 18),
  search: svgI('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 20),
  map: svgI('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>', 18),
  ext: svgI('<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>', 14),
};
const saveLabel = on => on ? "Eltávolítás a mentettek közül" : "Mentés a mentettek közé";
function setSaveBtn(b, on) { b.setAttribute("aria-pressed", String(on)); b.title = saveLabel(on); }
// A church photograph with its credit in the corner. One <img> per photo is kept, so the minute re-render never
// reloads or flashes it. A photo that fails to load is dropped: the page shows no image (never a placeholder).
const hasPhoto = c => !!(c && c.photo && c.photo.src && !c.photo.failed);
const imgs = new Map();
const creditHTML = c => !c.photo.credit ? "" : c.photo.page
  ? `<a class="ph-credit" href="${esc(c.photo.page)}" target="_blank" rel="noopener noreferrer">${esc(c.photo.credit)}</a>` : `<span class="ph-credit">${esc(c.photo.credit)}</span>`;
const photoHTML = (c, cls = "") => `<div class="ph ${cls}" data-photo="${c.id}">${creditHTML(c)}</div>`;
function fillPhotos(root) {
  root.querySelectorAll(".ph[data-photo]").forEach(slot => {
    const c = BY_ID.get(+slot.dataset.photo); if (!hasPhoto(c) || slot.querySelector("img")) return;
    let img = imgs.get(c.photo.src);
    if (!img) {
      img = document.createElement("img");
      img.className = "ph-img"; img.setAttribute("loading", "eager"); img.decoding = "async"; img.width = 1000; img.height = 750;
      img.addEventListener("error", () => { c.photo.failed = true; imgs.delete(c.photo.src); render(); });
      img.src = c.photo.src; imgs.set(c.photo.src, img);
    }
    img.alt = c.name; slot.prepend(img);
  });
}
// A list row (Keresés, Mentett, Térkép on desktop): time | church, what · where | distance.
const listRow = (id, t, name, sub, dist, cur) => `<li><button class="brow l3" type="button" data-id="${id}"${cur ? ' aria-current="true"' : ""}>`
  + `<b class="b-t">${esc(t)}</b><span class="b-n"><span class="b-name" title="${esc(name)}">${esc(name)}</span>${sub ? `<small class="b-sub">${esc(sub)}</small>` : ""}</span>`
  + `<span class="b-w">${esc(dist)}</span></button></li>`;
const timeWord = (c, i) => i.k === "prayer" ? i.what : i.k === "mass" && c.rite === "gk" ? "liturgia" : KIND_WORD[i.k];
// In a list: the next time of the selected day (a time the filters ask for first), else why there is none.
// The kinds Keresés' filters ask for (none asked: any time).
function kindWanted(i) {
  const isMass = i.k === "mass" || i.k === "rorate";
  if (!(S.f.conf || S.f.ador || S.f.rorate || S.f.tag || S.f.mass)) return true;
  return (S.f.conf && i.k === "conf") || (S.f.ador && i.k === "ador") || (S.f.rorate && i.k === "rorate") || (S.f.tag ? isMass && i.g.includes(S.f.tag) : S.f.mass && isMass);
}
function rowNext(r) {
  const i = upcoming(r.di.items).find(i => i.t && !i.away && i.k !== "ev" && kindWanted(i) && (!S.f.from || mins(i.t) >= S.f.from));
  if (i) return { t: showT(i.t), word: timeWord(r.c, i) };
  return { t: "–", word: !hasSchedule(r.c) && !r.di.feastMode ? "még nincs időpont" : isToday() ? "ma már nincs" : "nincs alkalom" };
}
function listRowHTML(r) {
  const n = rowNext(r), os = S.f.open && isToday() ? (r.os || openState(r.c, now())) : null;
  return listRow(r.c.id, n.t, r.c.name, [n.word, os && os.label, whereOf(r.c)].filter(Boolean).join(" · "), kmText(r.dist), S.sel === r.c.id);
}
const stateHTML = () => `<div class="ui-empty"><p>${S.error ? esc(S.error) : "Templomok betöltése…"}</p></div>`;
const LIST_COLS = `<div class="bcols l3" aria-hidden="true"><span>Idő</span><span>Templom</span><span>Távolság</span></div>`;

/* ---------- Views and motion ---------- */
const app = $("#app"), col = $("#col"), panel = $("#panel"), isDesktop = () => window.matchMedia("(min-width:900px)").matches;
const motionOk = () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
// The spring of styles.css (--spring), for the animations made in script.
const spring = () => getComputedStyle(document.documentElement).getPropertyValue("--spring").trim() || "cubic-bezier(.2,.8,.2,1)";
const EASE = "cubic-bezier(.2,.8,.2,1)"; // --ease
// Something new arrives in place: it fades in while moving `from` (a transform) to where it is; under reduced motion a
// 150ms fade only.
function arrive(el, from, ms) {
  if (!el?.animate) return;
  if (motionOk()) el.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }], { duration: ms, easing: EASE, id: "arrive" });
  else el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "linear", id: "arrive" });
}
const TAB_NAME = { most: "Indulások", map: "Térkép", list: "Keresés", saved: "Mentett" };
function setView() {
  const view = S.sel ? "church" : S.tab;
  app.dataset.view = view; app.dataset.tab = S.tab;
  document.querySelectorAll(".tab").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.tab === S.tab)));
  $("#mapui").inert = !isDesktop() && view !== "map";
}
/* The column's content changes inside a view transition (styles.css "Motion"); the map underneath never takes part.
   open: the church page comes in from the right on the spring; back: it leaves along the same path; tab: 150ms cross-fade.
   Reduced motion: every one of them is a 150ms cross-fade. */
let vtSeq = 0;
function withTransition(update, kind = "tab") {
  const root = document.documentElement, cls = "vt-" + kind;
  if (document.startViewTransition) {
    let ran = false;
    const run = () => { ran = true; update(); };
    try {
      root.classList.remove("vt-open", "vt-back", "vt-tab"); root.classList.add(cls);
      const seq = ++vtSeq, t = document.startViewTransition(run);
      t.ready.catch(() => { }); t.updateCallbackDone.catch(() => { });
      t.finished.catch(() => { }).finally(() => { if (seq === vtSeq) root.classList.remove(cls); });
      return;
    } catch (e) { root.classList.remove(cls); if (!ran) update(); return; }
  }
  // No View Transitions: the new content comes in with the same motion as a keyframe animation.
  update();
  col.classList.remove("c-open", "c-back", "c-tab"); void col.offsetWidth; col.classList.add("c-" + kind);
}
col.addEventListener("animationend", e => { if (e.target === col) col.classList.remove("c-open", "c-back", "c-tab"); });
const focusSearch = () => $("#q")?.focus({ preventScroll: true });
function openTab(tab) {
  if (tab === S.tab && !S.sel && !S.sub) { col.scrollTo({ top: 0, behavior: motionOk() ? "smooth" : "auto" }); if (tab === "list") focusSearch(); return; }
  if (S.sub) { S.sub = null; dropHash(); }
  S.tab = tab; S.sel = null; S.pick = null; S.weekOpen = false;
  Track.ev("tab", tab); // Indulások counts as "most", Keresés as "list" (track() knows them); opening on Indulások does not count
  withTransition(() => { render(); if (tab === "list") focusSearch(); }, "tab");
}
// Tabs answer on pointer-down, like a native tab bar; the click that follows is ignored (keyboard clicks still work).
(function tabs() {
  let downOn = null, t = null;
  $("#tabs").addEventListener("pointerdown", e => {
    const b = e.target.closest(".tab"); if (!b || e.button) return;
    downOn = b.dataset.tab; clearTimeout(t); t = setTimeout(() => downOn = null, 800); openTab(b.dataset.tab);
  });
  $("#tabs").addEventListener("click", e => {
    const b = e.target.closest(".tab"); if (!b) return;
    if (downOn === b.dataset.tab) { downOn = null; return; }
    openTab(b.dataset.tab);
  });
})();
function select(id, { week = false } = {}) {
  const c = BY_ID.get(id); if (!c) return;
  S.sel = id; S.pick = null; S.weekOpen = week; S.wk = null;
  if (LIVE) Track.once("view", id);
  MapView.focus(c.lat, c.lon, 15);
  withTransition(render, "open");
}
function back() { S.sel = null; S.weekOpen = false; withTransition(render, "back"); }
document.addEventListener("keydown", e => {
  if (e.key !== "Escape" || $("#suggest").open || $("#install").open) return; // the sheets close themselves
  if (S.sel) back(); else if (S.sub) closePresets();
});
$("#map-search").addEventListener("click", () => openTab("list"));
const saveOrigin = () => { try { localStorage.setItem("harangszo", JSON.stringify({ origin: S.origin })); } catch (_) { } };
const originOptions = () => Object.keys(ORIGINS).map(k => `<option value="${esc(k)}" ${k === S.origin ? "selected" : ""}>${esc(k === "Saját helyzetem" ? "A helyzetem" : k)}</option>`).join("")
  + (navigator.geolocation && !ORIGINS["Saját helyzetem"] ? `<option value="__me">Saját helyzetem…</option>` : "");
function setOrigin(v) {
  if (v === "__me") return locateMe();
  if (!ORIGINS[v]) return;
  S.origin = v; if (v !== "Saját helyzetem") saveOrigin();
  Track.ev("filter", "origin"); render();
}

/* ---------- The board: rows kept by key, reranked by FLIP ---------- */
// Each row's last status, to see which one changed; the changed ones flash amber and hold it until the next tap or key.
const lastStatus = new Map(), changed = new Set(); let statusOrigin = null;
function clearChanged() {
  if (!changed.size) return;
  changed.clear(); document.querySelectorAll(".brows>li.changed").forEach(li => li.classList.remove("changed"));
}
document.addEventListener("pointerdown", clearChanged, true);
document.addEventListener("keydown", clearChanged, true);
function boardLi(key) {
  const li = document.createElement("li"); li.dataset.key = key;
  li.innerHTML = `<button class="brow" type="button"><b class="b-t"></b><span class="b-n"><span class="b-name"></span><small class="b-sub"></small></span><span class="b-w"></span><span class="chip"></span></button>`;
  return li;
}
const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
function fillLi(li, x, m) {
  const b = li.firstChild, st = statusOf(x, m), sub = kindShort(x.c, x.i), w = x.walk != null ? x.walk + NB + "p" : kmText(x.dist);
  b.dataset.id = x.c.id;
  // The name shows at most two lines (the church page has it in full); its title and the row's label keep it whole.
  const nameEl = b.children[1].children[0]; setText(b.children[0], showT(x.i.t)); setText(nameEl, x.c.name); if (nameEl.title !== x.c.name) nameEl.title = x.c.name;
  // "gyónás 18:15-ig": the closing time never breaks at its hyphen.
  const subEl = b.children[1].children[1], subHTML = esc(sub).replace(/ (\d\d:\d\d-ig)$/, ' <span class="nw">$1</span>');
  if (subEl.innerHTML !== subHTML) subEl.innerHTML = subHTML;
  setText(b.children[2], w);
  const chip = b.children[3]; setText(chip, st.text); chip.className = "chip " + st.cls;
  b.setAttribute("aria-label", [showT(x.i.t), x.c.name, sub, x.walk != null ? x.walk + NB + "perc séta" : kmText(x.dist), st.label || st.text].join(", "));
  // A changed status flashes once; it stays marked until the visitor next taps or types.
  const prev = lastStatus.get(x.key);
  if (prev && prev !== st.cls) changed.add(x.key);
  lastStatus.set(x.key, st.cls);
  li.classList.toggle("changed", changed.has(x.key));
}
// Rows that stay keep their element and move from where they are now to where they belong (FLIP, on the spring, 350ms,
// interruptible: a running move is measured mid-flight and continued from there). New rows fade in; gone rows go.
function syncRows(ul, list, m, animate) {
  const first = new Map(), old = new Map();
  for (const li of ul.children) { if (!li.dataset.key) continue; old.set(li.dataset.key, li); if (animate) first.set(li.dataset.key, li.getBoundingClientRect().top); }
  for (const li of ul.children) for (const a of li.getAnimations?.() || []) if (a.id === "flip") a.cancel();
  const next = list.map(x => { const li = old.get(x.key) || boardLi(x.key); fillLi(li, x, m); return li; });
  if (next.length !== ul.children.length || next.some((li, n) => ul.children[n] !== li)) ul.replaceChildren(...next);
  if (!animate || !motionOk()) return;
  const easing = spring();
  for (const li of next) {
    const y0 = first.get(li.dataset.key);
    if (y0 == null) { li.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" }); continue; }
    const dy = y0 - li.getBoundingClientRect().top;
    if (Math.abs(dy) > .5) li.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 350, easing, id: "flip" });
  }
}

/* ---------- Indulások ---------- */
// Four segments: "Szentségimádás" takes the room it needs (the compact .seg4), and may break at its soft hyphen.
const SEG = [["", "Mind"], ["mass", "Mise"], ["conf", "Gyónás"], ["ador", "Szentség&shy;imádás"]];
function indSkeleton() {
  return `<div class="ind">
    <header class="bhead"><div class="bh-row"><h1>Indulások</h1><button class="bbtn" id="i-locate" type="button" hidden>${ICONS.locate}Saját helyzetem</button></div>
      <p class="bh-line" id="i-line"></p><p class="bh-lit" id="i-lit"></p><p class="bh-lit bh-read" id="i-read" hidden></p>
      <div class="ui-seg seg4" id="i-seg" role="group" aria-label="Alkalom">${SEG.map(([k, l]) => `<button type="button" data-nk="${k}" aria-pressed="false">${l}</button>`).join("")}</div></header>
    <div id="i-pass"></div>
    <div class="bcols" id="i-cols" aria-hidden="true"><span>Idő</span><span>Templom</span><span>Séta</span><span>Állapot</span></div>
    <ul class="brows" id="i-rows" aria-label="Ma még a közelben"></ul>
    <div id="i-empty"></div>
    <p class="ind-origin" id="i-origin"></p>
  </div>`;
}
const headLine = d => `${DAYN[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}. · ${hhmm(d.getHours() * 60 + d.getMinutes())} · ${mine() ? "a helyzeted" : S.origin}`;
function passHTML(x, m) {
  const c = x.c, notes = [x.i.g.includes("vigil") ? "vasárnapra érvényes" : "", x.i.n, ...x.i.g.filter(t => t !== "vigil").map(C.tagLabel)].filter(Boolean).join(" · ");
  const meta = [kindShort(c, x.i), kmText(x.dist), x.walk != null ? x.walk + NB + "perc gyalog" : ""].filter(Boolean).join(" · ");
  // Amber only from the visitor's own position; from a town's default point the navy panel.
  // With a photo, the tear line (as on the church page's pass) parts it from the body.
  return `<article class="pass${mine() ? " go" : ""}" data-id="${c.id}">${hasPhoto(c) ? photoHTML(c, "pass-ph") + '<div class="perf" aria-hidden="true"></div>' : ""}<div class="pass-body">
    <p class="pass-st" id="i-st">${esc(passStatus(x, m))}</p><p class="pass-t" id="i-time">${esc(showT(x.i.t))}</p>
    <a class="pass-go" id="i-dir" href="${dirOf(c)}" target="_blank" rel="noopener noreferrer">Útvonal</a>
    <h2 class="pass-name" id="i-name">${esc(c.name)}</h2><p class="pass-meta" id="i-meta">${esc(meta)}</p>${notes ? `<p class="pass-meta" id="i-note">${esc(notes)}</p>` : ""}</div>
    <button class="pass-open" type="button" data-open="${c.id}" aria-label="${esc(c.name)}: a templom oldala"></button></article>`;
}
const emptyHTML = (h, p, act = true) => `<div class="board-empty"><h2>${esc(h)}</h2><p>${esc(p)}</p>${act ? `<button class="ui-btn secondary" type="button" data-tabgo="list">Keresés</button>` : ""}</div>`;
function renderMost() {
  const fresh = panel.dataset.v !== "most";
  if (fresh) { panel.dataset.v = "most"; panel.innerHTML = indSkeleton(); }
  const t = now(), m = nowMin(), rd = readingOn(t);
  setText($("#i-line"), headLine(t)); setText($("#i-lit"), litLine(t, ownDayName(rd?.name)));
  // Today's Gospel under the church-year line, only when the readings table has it.
  const read = $("#i-read"), rsig = rd ? rd.gospel + "|" + rd.url : "";
  if (read.dataset.sig !== rsig) { read.dataset.sig = rsig; read.innerHTML = gospelHTML(rd, "Mai evangélium"); read.hidden = !read.innerHTML; }
  $("#i-locate").hidden = mine() || !navigator.geolocation;
  panel.querySelectorAll("#i-seg [data-nk]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.nk === S.nk)));
  $("#i-origin").innerHTML = `<label for="i-origin-sel">Kiindulópont</label><select id="i-origin-sel">${originOptions()}</select>`;
  const passBox = $("#i-pass"), ul = $("#i-rows"), empty = $("#i-empty");
  if (S.loading || S.error) { passBox.innerHTML = ""; delete passBox.dataset.sig; ul.replaceChildren(); $("#i-cols").hidden = true; empty.innerHTML = stateHTML(); return; }
  // Measured from another place than last time: a new board, nothing "changed".
  if (statusOrigin !== S.origin + ORIGINS[S.origin].join()) { statusOrigin = S.origin + ORIGINS[S.origin].join(); lastStatus.clear(); changed.clear(); }
  const { pass, rows, any } = departures();
  const sig = pass ? pass.key + "|" + hasPhoto(pass.c) + "|" + S.origin : "";
  if (!pass) { passBox.innerHTML = ""; delete passBox.dataset.sig; }
  // A new pass (another Mass, place or filter; not the minute's status update) comes up into its place.
  else if (passBox.dataset.sig !== sig) { passBox.innerHTML = passHTML(pass, m); passBox.dataset.sig = sig; fillPhotos(passBox); if (!fresh) arrive(passBox.firstElementChild, "translateY(8px)", 220); }
  else setText($("#i-st"), passStatus(pass, m));
  $("#i-cols").hidden = !rows.length;
  syncRows(ul, rows, m, !fresh);
  const what = S.nk === "mass" ? "szentmise" : S.nk === "conf" ? "gyóntatás" : S.nk === "ador" ? "szentségimádás" : "szentmise vagy gyóntatás";
  empty.innerHTML = !any ? emptyHTML("A közelben nincs ismert templom", `${NEAR_KM}${NB}km-en belül nincs templom a listánkban. Válassz másik kiindulópontot lent, vagy keress települést.`)
    : !pass ? emptyHTML("Ma már nincs több indulás", `A közelben ma már nincs ismert ${what}. A templomok heti rendjét a Keresésben találod, ott holnapot is választhatsz.`)
    : !rows.length ? emptyHTML("Utána ma már nincs más", `Ennél később ma nincs ismert ${what} a közelben.`, false) : "";
}
panel.addEventListener("click", e => {
  const sv = e.target.closest("[data-save]");
  if (sv) { const id = +sv.dataset.save, on = Saved.toggle(id); if (on) Track.once("save", id); panel.querySelectorAll(`[data-save="${id}"]`).forEach(b => setSaveBtn(b, on)); return; }
  const nk = e.target.closest("[data-nk]");
  if (nk) { if (S.nk === nk.dataset.nk) return; S.nk = nk.dataset.nk; if (S.nk) Track.ev("filter", S.nk); return render(); }
  if (e.target.closest("#i-locate")) return locateMe();
  const tg = e.target.closest("[data-tabgo]"); if (tg) return openTab(tg.dataset.tabgo);
  const op = e.target.closest("[data-open]"); if (op) return select(+op.dataset.open);
  if (e.target.closest("a#i-dir")) { Track.once("dir", +e.target.closest(".pass").dataset.id); return; }
  const kd = e.target.closest("button[data-kind]");
  if (kd) { const k = kd.dataset.kind; S.f.mass = k === "mass"; S.f.conf = k === "conf"; S.f.ador = k === "ador"; if (k) Track.ev("filter", k); clearPreset(); return render(); }
  const row = e.target.closest(".brow[data-id]"); if (row) select(+row.dataset.id);
});
panel.addEventListener("change", e => {
  const t = e.target;
  if (t.id === "i-origin-sel" || t.id === "origin") return setOrigin(t.value);
  if (t.dataset.f) { S.f[t.dataset.f] = t.checked; if (t.checked) Track.ev("filter", t.dataset.f); }
  else if (t.id === "day") { setDayOffset(+t.value); Track.ev("filter", "day"); }
  else if (t.id === "date") { const off = offsetOf(t.value); if (off == null) return render(); setDayOffset(off); Track.ev("filter", "day"); }
  else if (t.id === "tagf") { S.f.tag = t.value; if (t.value) Track.ev("filter", "tag"); }
  else if (t.id === "fromf") { S.f.from = +t.value || 0; if (S.f.from) Track.ev("filter", "from"); }
  else return;
  clearPreset();
  render();
});
panel.addEventListener("toggle", e => { if (e.target.id === "s-more") S.moreOpen = e.target.open; }, true);

/* ---------- Keresés: field, day, filters, results ---------- */
function dayLabel(off) { const d = new Date(); d.setDate(d.getDate() + off); return off === 0 ? "Ma" : off === 1 ? "Holnap" : DAYN[d.getDay()] + ", " + shortDate(d); }
// Any day from today up to a year ahead (Christmas, Easter…): the date field's value as a day offset, null when out of range.
const DATE_MAX = 366;
function offsetOf(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ""); if (!m) return null;
  const off = daysBetween(now(), new Date(+m[1], +m[2] - 1, +m[3]));
  return off >= 0 && off <= DATE_MAX ? off : null;
}
// A native date field (today at the earliest), showing the selected day.
const dateField = (id, label) => `<input type="date" id="${id}" min="${ymd(now())}" max="${ymd(C.addDays(now(), DATE_MAX))}" value="${ymd(selDate())}" aria-label="${label}">`;
// The day select: today and the next 7 days, and the picked day when it lies further.
const dayOptions = () => [...Array(8).keys(), ...(S.dayOffset > 7 ? [S.dayOffset] : [])]
  .map(i => `<option value="${i}" ${i === S.dayOffset ? "selected" : ""}>${dayLabel(i)}</option>`).join("");
// "Kezdés": only times from this hour on (the evening and Saturday-evening ready-made searches use it).
const FROM_OPTS = [[0, "Bármikor"], [720, "12 órától"], [960, "16 órától"], [1020, "17 órától"], [1080, "18 órától"], [1320, "22 órától"]];
const filterCount = () => (S.f.from ? 1 : 0) + (S.f.open ? 1 : 0) + (S.f.ev ? 1 : 0) + (S.f.rorate ? 1 : 0) + (S.f.tag ? 1 : 0) + (S.origin !== "Budapest" ? 1 : 0);
function filtersHTML() {
  const ctx = dayContext(selDate()), kind = S.f.conf ? "conf" : S.f.mass ? "mass" : S.f.ador ? "ador" : "", n = filterCount();
  const tagLabel = t => esc(C.tagLabel(t)[0].toUpperCase() + C.tagLabel(t).slice(1));
  const tog = (k, label) => `<label class="s-opt"><span>${label}</span><input class="ui-toggle" type="checkbox" data-f="${k}"${S.f[k] ? " checked" : ""}></label>`;
  return `<div class="ui-seg seg4 s-kind" role="group" aria-label="Alkalom">${SEG
    .map(([k, l]) => `<button type="button" data-kind="${k}" aria-pressed="${kind === k}">${l}</button>`).join("")}</div>
    <label class="s-day"><span>Nap</span><select id="day">${dayOptions()}</select></label>
    <label class="s-day"><span>Dátum</span>${dateField("date", "Dátum: bármelyik nap egy éven belül")}</label>
    <details class="ui-fold s-more" id="s-more"${S.moreOpen ? " open" : ""}><summary>További szűrők${n ? `<span class="count">${n}</span>` : ""}</summary>
    <div class="s-opts">
      <label class="s-opt"><span>Távolság innen</span><select id="origin">${originOptions()}</select></label>
      ${TAG_OPTIONS.length ? `<label class="s-opt"><span>A mise jellege</span><select id="tagf"><option value="">Bármilyen mise</option>${TAG_OPTIONS.map(t => `<option value="${esc(t)}" ${S.f.tag === t ? "selected" : ""}>${tagLabel(t)}</option>`).join("")}</select></label>` : ""}
      <label class="s-opt"><span>Kezdés</span><select id="fromf">${FROM_OPTS.map(([m, l]) => `<option value="${m}" ${S.f.from === m ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      ${isToday() ? tog("open", "Most nyitva") : ""}${tog("ev", "Esemény a héten")}${ctx.advent ? tog("rorate", "Rorate") : ""}
    </div></details>
    <a class="s-quick" href="#gyors" data-route="gyors"><span>Gyors keresések<small>vasárnap, este, gyónás, ünnepek, idegen nyelven</small></span></a>`;
}
// The church list: nearest first, as many as LIST_LIMIT, with a summary line.
function listHTML(rows, title) {
  if (S.loading || S.error) return stateHTML();
  const ctx = dayContext(selDate()), shown = rows.slice(0, LIST_LIMIT), more = rows.length - shown.length;
  const feastNames = ctx.feasts.map(k => C.FEAST_BY_KEY[k].name).join(", ");
  let nConf = 0; for (const r of rows) if (r.di.hasConf) nConf++;
  return `<div class="lhead"><h2 class="l-h">${esc(title || S.preset?.title || (S.q.trim() ? "Találatok" : "A közelben"))}</h2>`
    + (S.preset?.note ? `<p class="feastline s-pnote">${esc(S.preset.note)}</p>` : "")
    + `<p class="summary">${rows.length.toLocaleString("hu-HU")} templom · ${nConf} helyen gyóntatnak ${isToday() ? "ma" : "aznap"} · ${ctx.summer ? "nyári" : "téli"} időszámítás · távolság: ${esc(mine() ? "a helyzeted" : S.origin)}</p>`
    + `${feastNames ? `<p class="feastline">Ünnep: ${esc(feastNames)}. Ahol a templom megadta, az ünnepi miserend látszik.</p>` : ""}</div>`
    + (shown.length ? LIST_COLS : "")
    + `<ul class="brows">${shown.map(listRowHTML).join("") || `<li class="ui-empty">Nincs a szűrőknek megfelelő templom. Próbálj másik napot, vagy kapcsolj ki egy szűrőt.</li>`}`
    + `${more > 0 ? `<li class="ui-empty">További ${more.toLocaleString("hu-HU")} templom. Írj be egy települést, vagy válassz másik kiindulópontot.</li>` : ""}</ul>`;
}
function renderSearch(rows) {
  if (panel.dataset.v !== "list") {
    panel.dataset.v = "list";
    panel.innerHTML = `<div class="srch"><header class="bhead"><h1>Keresés</h1><label class="s-field" for="q">${ICONS.search}`
      + `<input id="q" type="search" placeholder="Templom vagy település" autocomplete="off" enterkeyhint="search" value="${esc(S.q)}"><span class="sr">Templom vagy település keresése</span></label></header>`
      + `<div class="s-filters" id="s-filters"></div><div class="s-results" id="s-results" aria-live="polite"></div></div>`;
  }
  // While the date field has focus (the picker open, or typing a date on a computer) it stays as it is; the day select
  // follows it. Everything else of the filters is drawn again.
  if (document.activeElement?.id === "date" && $("#day")) $("#day").innerHTML = dayOptions();
  else $("#s-filters").innerHTML = filtersHTML();
  $("#s-results").innerHTML = listHTML(rows);
}
let searchTimer, searchTrackTimer;
// Statistics: a search is counted once typing has stopped. A word that finds churches is part of their public
// name, town or address; a word that finds nothing is kept so the missing church or spelling can be added.
function trackSearch() {
  const raw = S.q.trim(), q = fold(raw);
  if (q.length < 3 || S.loading || !CHURCHES.length) return;
  Track.once(CHURCHES.some(c => c.key.includes(q)) ? "search" : "search_none", raw.toLowerCase().slice(0, 40));
}
panel.addEventListener("input", e => {
  if (e.target.id !== "q") return;
  S.q = e.target.value; clearTimeout(searchTimer); clearPreset();
  clearTimeout(searchTrackTimer); searchTrackTimer = setTimeout(trackSearch, 2000);
  searchTimer = setTimeout(render, 150);
});
panel.addEventListener("keydown", e => { if (e.target.id === "q" && e.key === "Enter") e.target.blur(); });

/* ---------- Gyors keresések: ready-made searches with shareable links (#k=…), and the page that lists them (#gyors) ---------- */
// Each one opens Keresés with its day, kind and filters set. Feasts resolve to their next date (calendar.js); Rorate
// only in Advent (outside it: Advent's first weekday, and the note says when Advent starts); a language to the nearest
// day in a week that has such a Mass.
const DAYW_LC = DAYN.map(d => d.toLowerCase());
// "ma", "holnap", "vasárnap, dec. 6.", "vasárnap, 2027. márc. 28."
function whenText(off) {
  if (off === 0) return "ma"; if (off === 1) return "holnap";
  const d = dayAt(off); return `${DAYW_LC[d.getDay()]}, ${d.getFullYear() !== now().getFullYear() ? d.getFullYear() + ". " : ""}${shortDate(d)}`;
}
const offTo = date => Math.max(0, daysBetween(now(), date));
const nextDow = dow => (dow - now().getDay() + 7) % 7;
const feastOff = key => { const d = C.nextFeastDate(key, now()); return d ? offTo(d) : 0; };
const hourText = m => m ? ` ${Math.floor(m / 60)} órától` : "";
function rorateDay() {
  const t = now();
  if (C.inAdvent(t)) return { day: nowMin() < 480 || !C.inAdvent(C.addDays(t, 1)) ? 0 : 1, note: "" };
  const start = C.adventStart(t.getFullYear()) > t ? C.adventStart(t.getFullYear()) : C.adventStart(t.getFullYear() + 1), first = C.addDays(start, 1);
  return { day: offTo(first), note: `A rorate adventi hajnali mise. Advent első napja: ${start.getFullYear()}. ${MONTHS[start.getMonth()]} ${start.getDate()}., itt az első adventi hétköznap látszik.` };
}
const PRESETS = [
  { key: "vasarnap", title: "Vasárnapi szentmise", get: () => ({ day: nextDow(0), kind: "mass" }) },
  { key: "szombat-este", title: "Szombat esti (előesti) szentmise", get: () => ({ day: nextDow(6), kind: "mass", from: 960 }) },
  { key: "este", title: "Esti szentmise", get: () => ({ day: 0, kind: "mass", from: 1020 }) },
  { key: "gyonas", title: "Gyónás", get: () => ({ day: 0, kind: "conf" }) },
  { key: "szentsegimadas", title: "Szentségimádás", get: () => ({ day: 0, kind: "ador" }) },
  { key: "rorate", title: "Rorate, adventi hajnali mise", get: () => ({ ...rorateDay(), kind: "", rorate: true }) },
  { key: "ejfeli", title: "Éjféli mise szenteste", get: () => ({ day: feastOff("dec24"), kind: "mass", from: 1320 }) },
  { key: "karacsony", title: "Karácsony napja", get: () => ({ day: feastOff("dec25"), kind: "mass" }) },
  { key: "husvet", title: "Húsvétvasárnap", get: () => ({ day: feastOff("easter"), kind: "mass" }) },
];
// The languages Masses are said in (lang: tags, Hungarian left out), with how many churches have them, most first.
let LANGS_IN_DATA = null;
function langsInData() {
  if (LANGS_IN_DATA) return LANGS_IN_DATA;
  const n = new Map();
  for (const c of CHURCHES) for (const t of new Set(c.svc.filter(s => s.k === "mass" || s.k === "rorate").flatMap(tagsOf))) if (t.startsWith("lang:") && t !== "lang:hu") n.set(t, (n.get(t) || 0) + 1);
  return LANGS_IN_DATA = [...n].sort((a, b) => b[1] - a[1] || C.tagLabel(a[0]).localeCompare(C.tagLabel(b[0]), "hu")).map(([tag, count]) => ({ tag, count }));
}
const langTitle = tag => { const l = C.tagLabel(tag); return l[0].toUpperCase() + l.slice(1) + " szentmise"; };
// A language: the nearest day within a week on which some church has such a Mass.
function langPreset(code) {
  const tag = "lang:" + code;
  if (!/^[a-z]{2,3}$/.test(code)) return null;
  const has = CHURCHES.filter(c => c.svc.some(s => (s.k === "mass" || s.k === "rorate") && tagsOf(s).includes(tag)));
  let day = null;
  for (let off = 0; off < 8 && day == null; off++) {
    const ctx = dayContext(dayAt(off));
    if (has.some(c => dayInfoCached(c, ctx).items.some(i => (i.k === "mass" || i.k === "rorate") && i.g.includes(tag) && (off > 0 || mins(i.end || i.t) >= nowMin())))) day = off;
  }
  const note = !has.length ? "Ilyen nyelvű misét még nem ismerünk." : day == null ? "A következő héten nem ismerünk ilyen nyelvű misét." : day > 0 ? `A legközelebbi nap, amikor van: ${whenText(day).replace(/[^.]$/, "$&.")}` : "";
  return { key: "nyelv:" + code, title: langTitle(tag), get: () => ({ day: day ?? 0, kind: "mass", tag, note }) };
}
const presetOf = key => PRESETS.find(p => p.key === key) || (/^nyelv:/.test(key) ? langPreset(key.slice(6)) : null);
function presetSub(p) {
  const r = p.get();
  if (p.key === "rorate" && r.note) { const a = C.addDays(dayAt(r.day), -1); return `csak adventben: ${a.getFullYear() !== now().getFullYear() ? a.getFullYear() + ". " : ""}${shortDate(a)} – dec. 24.`; }
  return whenText(r.day) + (r.from ? "," + hourText(r.from) : "");
}
// Open Keresés with a ready-made search: every other filter and the search word are cleared.
function applyPreset(key) {
  const p = presetOf(key); if (!p) return false;
  const r = p.get();
  S.q = ""; S.f = { ...NO_FILTERS(), mass: r.kind === "mass", conf: r.kind === "conf", ador: r.kind === "ador", tag: r.tag || "", from: r.from || 0 };
  setDayOffset(Math.min(r.day, DATE_MAX)); S.f.rorate = !!r.rorate && C.inAdvent(selDate());
  S.preset = { key: p.key, title: p.title, note: r.note || "" };
  S.tab = "list"; S.sel = null; S.sub = null; S.pick = null; S.moreOpen = false;
  Track.ev("filter", "preset");
  return true;
}
// A change to the filters by hand: Keresés no longer shows the ready-made search, and its link leaves the address.
const dropHash = () => { if (/^#(k=|gyors$)/.test(location.hash)) try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { } };
function clearPreset() { if (!S.preset) return; S.preset = null; dropHash(); }
function presetsHTML() {
  const row = (href, key, name, sub) => `<li><a class="q-row" href="${href}" data-route="${esc(key)}"><span class="q-name">${esc(name)}</span><small class="q-sub">${esc(sub)}</small></a></li>`;
  const langs = S.loading || S.error ? [] : langsInData();
  return `<div class="presets"><header class="bhead"><div class="bh-row"><button class="bbtn" id="q-back" type="button">${ICONS.back}Keresés</button></div>
      <h1 class="q-title">Gyors keresések</h1><p class="bh-line">Kész keresések egy koppintásra. Mindegyiknek saját linkje van, el is küldheted.</p></header>
    <ul class="q-list" aria-label="Gyors keresések">${PRESETS.map(p => row("#k=" + p.key, "k=" + p.key, p.title, presetSub(p))).join("")}</ul>
    ${langs.length ? `<h2 class="q-h" id="q-langs">Szentmise idegen nyelven</h2><ul class="q-list" aria-labelledby="q-langs">${langs.map(l =>
      row("#k=nyelv:" + l.tag.slice(5), "k=nyelv:" + l.tag.slice(5), langTitle(l.tag), `${l.count}${NB}templom`)).join("")}</ul>` : ""}
    <p class="q-foot">A keresések a templomok rendes heti miserendjét és ünnepi rendjét nézik. Fontos alkalom előtt kérdezd meg a plébániát.</p></div>`;
}
function renderPresets() { panel.dataset.v = "presets"; panel.innerHTML = presetsHTML(); }
function closePresets() { S.sub = null; dropHash(); withTransition(render, "back"); }
// Routes: "#gyors" (the list) and "#k=<key>" (a ready-made search); "#t=<id>" (a church) is handled by openDeepLink.
function route(hash, { animate = true } = {}) {
  let h = ""; try { h = decodeURIComponent(String(hash || "").replace(/^#/, "")); } catch (e) { return false; }
  if (h === "gyors") { S.tab = "list"; S.sel = null; S.pick = null; S.sub = "presets"; }
  else if (h.startsWith("k=")) { if (!applyPreset(h.slice(2))) return false; }
  else return false;
  if (animate) withTransition(render, "tab"); else render();
  return true;
}
// Links to a route inside the app (Gyors keresések in Keresés and the footer, the list's rows): the address changes,
// so it can be shared, but no history entry is added (the app's own Vissza leads back).
document.addEventListener("click", e => {
  const a = e.target.closest("a[data-route]"); if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  try { history.replaceState(null, "", "#" + a.dataset.route); } catch (err) { }
  route("#" + a.dataset.route);
});
window.addEventListener("hashchange", () => route(location.hash));
panel.addEventListener("click", e => { if (e.target.closest("#q-back")) closePresets(); });

/* ---------- Mentett, and the list beside the map (desktop Térkép) ---------- */
function renderSaved() {
  panel.dataset.v = "saved";
  const head = sub => `<header class="bhead"><h1>Mentett</h1>${sub ? `<p class="bh-line">${esc(sub)}</p>` : ""}</header>`;
  if (S.loading || S.error) { panel.innerHTML = head("") + stateHTML(); return; }
  const ctx = dayContext(selDate());
  const saved = Saved.ids().map(id => BY_ID.get(id)).filter(Boolean).map(c => ({ c, di: dayInfoCached(c, ctx), dist: distOf(c), os: null })).sort((a, b) => a.dist - b.dist);
  panel.innerHTML = head(saved.length ? `${saved.length} templom · ${dayLabel(S.dayOffset).toLowerCase()} · távolság: ${mine() ? "a helyzeted" : S.origin}` : "")
    + (saved.length ? `${LIST_COLS}<ul class="brows">${saved.map(listRowHTML).join("")}</ul>`
      : emptyHTML("Még nincs mentett templom", "A templom oldalán a Mentés gombbal teheted ide, és itt mindig kéznél lesz.", false));
}
function renderMapList(rows) {
  panel.dataset.v = "map";
  panel.innerHTML = `<header class="bhead"><h1>Térkép</h1><p class="bh-line">Koppints egy templomra a térképen, vagy válassz a listából.</p>`
    + `<button class="s-field" type="button" data-tabgo="list">${ICONS.search}<span>${esc(S.q.trim() || "Templom vagy település")}</span></button></header>` + listHTML(rows);
}

/* ---------- Térkép (phone): the mini pass of the tapped or the next church ---------- */
function renderMapCard() {
  const el = $("#mapcard");
  el.classList.remove("go", "is-pass");
  if (S.loading || S.error) { el.innerHTML = `<p class="mc-msg">${S.error ? esc(S.error) : "Templomok betöltése…"}</p>`; return; }
  const dep = departures(), m = nowMin();
  let x = null, isPass = false;
  if (S.pick && BY_ID.has(S.pick)) {
    const c = BY_ID.get(S.pick), di = dayInfoCached(c, dayContext(now())), dist = distOf(c);
    const up = di.items.filter(i => i.t && !i.away && ALLK.includes(i.k) && mins(i.end || i.t) >= m);
    const i = up.find(i => MASSK.includes(i.k)) || up[0];
    x = i ? depOf(c, dist, i, m) : { c, dist, i: null, walk: walkMin(dist) };
  } else if (dep.pass) { x = dep.pass; isPass = true; el.classList.add("is-pass"); if (mine()) el.classList.add("go"); }
  if (!x) { el.innerHTML = `<p class="mc-msg">Ma már nincs több ismert szentmise vagy gyóntatás a közelben.</p>`; return; }
  const after = dep.rows.find(r => r.c.id !== x.c.id), st = x.i ? statusOf(x, m) : null;
  // The pass (navy; amber from the visitor's own position) says its own status first in words; a tapped church gets
  // the board's status chip.
  const meta = [isPass ? passStatus(x, m) : "", x.i ? kindShort(x.c, x.i) : "ma már nincs", kmText(x.dist), x.walk != null ? x.walk + NB + "perc gyalog" : ""].filter(Boolean).join(" · ");
  el.innerHTML = `<button class="mc-main" type="button" data-id="${x.c.id}"><b class="mid">${x.i ? esc(showT(x.i.t)) : "–"}</b><span class="mc-t"><strong>${esc(x.c.name)}</strong>`
    + `<span>${esc(meta)}</span></span>${st && !isPass ? `<span class="chip ${st.cls}">${esc(st.text)}</span>` : ""}</button>`
    + (after ? `<button class="mc-row" type="button" data-id="${after.c.id}"><b>${esc(showT(after.i.t))}</b><span>${esc(after.c.name)} · ${esc(kindShort(after.c, after.i))}</span>`
      + `<span class="chip ${statusOf(after, m).cls}">${esc(statusOf(after, m).text)}</span></button>` : "");
}
const ALLK = ["mass", "rorate", "conf", "ador", "prayer"];
$("#mapcard").addEventListener("click", e => { const b = e.target.closest("[data-id]"); if (b) select(+b.dataset.id); });
function locateMe({ quiet = false } = {}) {
  if (!navigator.geolocation) { toast("Ez a böngésző nem adja meg a helyzetet. Válassz kiindulópontot."); return; }
  if (!quiet) toast("Helymeghatározás…");
  navigator.geolocation.getCurrentPosition(p => {
    ORIGINS["Saját helyzetem"] = [p.coords.latitude, p.coords.longitude]; S.origin = "Saját helyzetem"; Track.once("locate");
    MapView.me?.(p.coords.latitude, p.coords.longitude);
    MapView.focus(p.coords.latitude, p.coords.longitude, 13); toast("");
    render();
  }, () => toast("A helyzeted nem érhető el. Engedélyezd a böngészőben, vagy válassz kiindulópontot."), { timeout: 10000, maximumAge: 300000 });
}
$("#locate-btn").addEventListener("click", () => locateMe());

/* ---------- Church page ---------- */
const SEASON_NAME = Object.fromEntries(Object.entries(C.PERIOD_INFO).map(([k, v]) => [k, v.adj]));
const ORDW = { 1: "első", 2: "második", 3: "harmadik", 4: "negyedik", 5: "ötödik", "-1": "utolsó" };
const DAYW = ["vasárnapján", "hétfőjén", "keddjén", "szerdáján", "csütörtökén", "péntekjén", "szombatján"];
// "minden hónap utolsó szombatján" when a parish note does not already say it; "a hónap 4. vasárnapja kivételével" for most weeks.
const DAYW_EXC = ["vasárnapja", "hétfője", "keddje", "szerdája", "csütörtöke", "péntekje", "szombatja"];
function weeksText(w, dow) {
  const missing = [1, 2, 3, 4, 5].filter(n => !w.includes(n));
  if (!w.includes(-1) && w.length >= 3 && missing.length <= 2) return "a hónap " + missing.map(n => ORDW[n]).join(" és ") + " " + DAYW_EXC[dow] + " kivételével";
  return "a hónap " + w.map(n => ORDW[n]).join(" és ") + " " + DAYW[dow];
}
const EVERYW = { 2: "kéthetente", 3: "háromhetente", 4: "négyhetente" };
// "kéthetente, legközelebb nov. 8."
function everyText(s, dow) {
  if (!s.e) return "";
  const from = now(), next = C.nextDate(from, d => d.getDay() === dow && C.everyOk(d, s.e, s.a) && seasonOk(s, { date: d }));
  return (EVERYW[s.e] || s.e + " hetente") + (next ? ", legközelebb " + shortDate(next) : "");
}
const rangeText = v => v.split(",").map(r => r.split("/").map(x => { const [m, d] = x.split("-").map(Number); return `${MON[m - 1]} ${d}.`; }).join(" – ")).join(", ");
// The week is shown one kind at a time (Mise / Gyónás / Szentségimádás), only the kinds this church has; Mise first.
// Prayers (Vesperás, rózsafüzér…) stay with the Masses, by their own names.
const WEEK_KINDS = [["mass", "Mise"], ["conf", "Gyónás"], ["ador", "Szentség&shy;imádás"]];
const weekRegular = (c, ctx) => c.svc.filter(s => isRegular(s) && s.k !== "rorate" && seasonOk(s, ctx));
const ofWeekKind = (s, kind) => kind === "mass" ? s.k === "mass" || s.k === "prayer" : s.k === kind;
const weekKinds = (c, ctx) => { const reg = weekRegular(c, ctx); return WEEK_KINDS.map(([k]) => k).filter(k => reg.some(s => ofWeekKind(s, k))); };
const weekKindOf = (c, ctx) => { const ks = weekKinds(c, ctx); return ks.includes(S.wk) ? S.wk : ks[0] || "mass"; };
function weekTable(c, ctx, kind = weekKindOf(c, ctx)) {
  const today = now().getDay();
  const reg = weekRegular(c, ctx);
  // The label goes into HTML as is: a prayer's name is the parish's own text, so it is escaped here.
  const svcLabel = s => s.k === "prayer" ? `${esc(showT(s.t))} ${esc(s.n || "ájtatosság")}` : esc(showT(s.t));
  const withHours = c.onlyServices || c.hours.length > 0;
  const item = (s, dow, label) => {
    const extra = [s.w ? weeksText(s.w, dow) : "", everyText(s, dow), s.skip ? "ünnepnapokon nincs" : "", s.k === "prayer" ? "" : s.n, whoWhere(s)].filter(Boolean).join(" · ");
    return `<span class="wt"><span class="t">${label}</span>${extra ? `<small>${esc(extra)}</small>` : ""}${tagsHTML(s.g)}</span>`;
  };
  const rows = [1, 2, 3, 4, 5, 6, 0].map(dow => {
    const list = reg.filter(s => ofWeekKind(s, kind) && s.d.includes(dow)).sort((a, b) => mins(a.t) - mins(b.t))
      .map(s => item(s, dow, kind === "mass" ? svcLabel(s) : esc(range(showT(s.t), s.u && showT(s.u))))).join("");
    return `<tr class="${dow === today ? "today" : ""}"><th scope="row">${DAYN[dow].slice(0, 3)}.</th><td>${list || "–"}</td>${withHours ? `<td class="hrs">${esc(hoursText(c, dow))}</td>` : ""}</tr>`;
  }).join("");
  const head = kind === "conf" ? "Gyónás" : kind === "ador" ? "Szentségimádás" : massWord(c) === "Szent Liturgia" ? "Liturgia" : "Szentmise";
  return `<thead><tr><th scope="col">Nap</th><th scope="col">${head}</th>${withHours ? `<th scope="col">Nyitva</th>` : ""}</tr></thead><tbody>${rows}</tbody>`;
}
// The week's segmented control, only when the church has more than one kind.
function weekSegHTML(c, ctx) {
  const ks = weekKinds(c, ctx), cur = weekKindOf(c, ctx);
  if (ks.length < 2) return "";
  return `<div class="ui-seg d-wseg" id="d-wseg" role="group" aria-label="A heti rend: alkalom">${WEEK_KINDS.filter(([k]) => ks.includes(k))
    .map(([k, l]) => `<button type="button" data-wk="${k}" aria-pressed="${k === cur}">${l}</button>`).join("")}</div>`;
}
// Which named seasons does this church use, which one applies now, and when does it change?
function seasonNote(c, ctx) {
  const groups = new Map();
  for (const s of c.svc) if (isRegular(s) && s.p !== "all" && s.k !== "rorate") groups.set(s.p + "|" + (s.v || ""), s);
  if (!groups.size) return "";
  const activeOn = d => [...groups.values()].filter(s => seasonOk(s, { date: d })).map(s => s.p).sort().join(",");
  const nowKey = activeOn(ctx.date);
  let change = null;
  for (let i = 1; i <= 366 && !change; i++) { const d = C.addDays(ctx.date, i); if (activeOn(d) !== nowKey) change = d; }
  const describe = s => s.v ? rangeText(s.v) : s.p === "summer" || s.p === "winter" ? "óraátállításhoz igazodva"
    : ["advent", "lent", "eastertide", "christmas"].includes(s.p) ? "az egyházi év szerint" : rangeText(C.PERIOD_INFO[s.p].range || "");
  const names = key => key.split(",").filter(Boolean).map(p => SEASON_NAME[p]).join(" és ") || "–";
  const active = [...groups.values()].filter(s => nowKey.split(",").includes(s.p));
  const list = [...new Map([...groups.values()].map(s => [s.p, s])).values()].map(s => `${SEASON_NAME[s.p]}: ${describe(s)}`).join(" · ");
  const az = w => /^[aáeéiíoóöőuúüű]/i.test(w) ? "az" : "a";
  return `<p class="muted season">${active.length ? `Most ${az(names(nowKey))} <b>${names(nowKey)}</b> miserend érvényes.` : ""}${change ? ` Következő váltás: ${change.getFullYear() !== ctx.date.getFullYear() ? change.getFullYear() + ". " : ""}${shortDate(change)} (${names(activeOn(change))} rend).` : ""}<br>${esc(list)}</p>`;
}
// The coming days (from today, a week ahead) that have times from the parish's own weekly schedule.
function datedDays(c) {
  const today = ymd(now()), until = ymd(C.addDays(now(), 7));
  return [...new Set((c.dated || []).map(d => d.date))].filter(d => d >= today && d < until).sort();
}
// Those days, day by day, with the source link (https only).
function datedWeekHTML(c, days = datedDays(c)) {
  if (!days.length) return "";
  const today = ymd(now()), url = httpsUrl(c.dated.find(d => d.url)?.url);
  const rows = days.map(day => {
    const dt = new Date(day + "T12:00"), list = c.dated.filter(d => d.date === day).sort((a, b) => mins(a.t) - mins(b.t));
    const ms = list.filter(i => i.k === "mass" || i.k === "rorate").map(i => showT(i.t)).join(" · ");
    const cs = list.filter(i => i.k === "conf").map(i => range(i.t, i.u)).join(" · ");
    const other = list.filter(i => i.k === "prayer" || i.k === "ador").map(i => `${showT(i.t)} ${i.n || (i.k === "ador" ? "szentségimádás" : "")}`).join(" · ");
    return `<tr class="${day === today ? "today" : ""}"><th scope="row">${DAYN[dt.getDay()].slice(0, 3)}.<small>${shortDate(dt)}</small></th><td><span class="wt"><span class="t">${esc(ms) || "–"}</span></span>${cs ? `<span class="wt"><small>gyónás: ${esc(cs)}</small></span>` : ""}${other ? `<span class="wt"><small>${esc(other)}</small></span>` : ""}</td></tr>`;
  }).join("");
  return `<div class="week"><table><thead><tr><th scope="col">Nap</th><th scope="col">Szentmise</th></tr></thead><tbody>${rows}</tbody></table></div>${url ? `<p class="muted source">Forrás: <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">a templom heti miserendje (PDF)</a></p>` : ""}`;
}
const rorateRules = c => c.svc.filter(s => isRegular(s) && s.k === "rorate").sort((a, b) => mins(a.t) - mins(b.t));
function rorateHTML(c, rr = rorateRules(c)) {
  if (!rr.length) return "";
  const y = now().getMonth() === 11 && now().getDate() > 24 ? now().getFullYear() + 1 : now().getFullYear();
  const s = C.adventStart(y);
  return `<h4 class="d-sub">Rorate · advent idején (${shortDate(s)} – dec. 24.)</h4><ul class="d-mini">${rr.map(r =>
    `<li><b class="t">${esc(showT(r.t))}</b><span>${daysText(r.d)}${r.n ? `<small>${esc(r.n)}</small>` : ""}</span></li>`).join("")}</ul>`;
}
const ownFeastOf = (c, k) => c.ownFeasts.find(f => f.key === k);
// Feasts in the next 120 days that have their own times here (or follow the Sunday order), one per date.
// The church's own feasts come first on a day they share with a built-in one.
function feastList(c) {
  const keys = new Set([...c.feastSunday, ...c.svc.filter(s => s.feast).map(s => s.feast)]);
  if (!keys.size) return [];
  const from = now(), limit = C.addDays(from, 120), seen = new Set();
  const next = k => ownFeastOf(c, k) ? C.nextOwnFeastDate(ownFeastOf(c, k).md, from) : C.nextFeastDate(k, from), rank = k => ownFeastOf(c, k) ? 0 : C.isGroup(k) ? 2 : 1;
  return [...keys].map(k => ({ k, d: next(k) })).filter(x => x.d && x.d <= limit).sort((a, b) => a.d - b.d || rank(a.k) - rank(b.k))
    .filter(x => !seen.has(+x.d) && seen.add(+x.d)).map(x => C.isGroup(x.k) ? { k: C.feastsOn(x.d)[0], d: x.d } : x);
}
function feastScheduleHTML(c, list = feastList(c)) {
  if (!list.length) return "";
  return `<h4 class="d-sub">Ünnepi miserend</h4><div class="ev-list">${list.map(({ k, d }) => {
    const di = dayInfo(c, dayContext(d));
    const times = di.items.filter(i => i.k !== "ev").map(i => `${esc(range(showT(i.t), i.end))} ${i.k === "mass" ? "mise" : i.k === "conf" ? "gyónás" : i.k === "ador" ? "szentségimádás" : i.k === "prayer" ? esc(i.what) : "rorate"}${i.n ? " (" + esc(i.n) + ")" : ""}`).join(" · ");
    return `<div class="ev"><div class="date"><b>${d.getDate()}</b><small>${MON[d.getMonth()]}</small></div><div><h5>${esc((ownFeastOf(c, k) || C.FEAST_BY_KEY[k]).name)}</h5>
      <div class="muted">${DAYN[d.getDay()]}${di.feastMode === "sunday" ? " · vasárnapi rend szerint" : ""}</div><div class="feast-times">${times || "–"}</div></div></div>`;
  }).join("")}</div>`;
}
const upcomingEvents = c => c.ev.filter(e => e.date >= ymd(now())).sort((a, b) => a.date.localeCompare(b.date));
function eventsHTML(list) {
  if (!list.length) return "";
  return `<div class="ev-list">${list.map(e => {
    const dt = new Date(e.date + "T12:00");
    return `<div class="ev"><div class="date"><b>${dt.getDate()}</b><small>${MON[dt.getMonth()]}</small></div><div><h5>${esc(e.title)}</h5><div class="muted">${DAYN[dt.getDay()]}${e.t ? ", " + esc(e.t) : ""}${e.n ? " · " + esc(e.n) : ""}</div></div></div>`;
  }).join("")}</div>`;
}
// The parish's own notes (lines ending in ":" are headings of the list that follows them).
function noteHTML(c) {
  const lines = (c.note || "").split("\n").filter(Boolean);
  if (!lines.length) return "";
  return `<div class="schednote">${lines.map(l => /:$/.test(l) ? `<p class="note-h">${linkify(l)}</p>` : `<p>${linkify(l)}</p>`).join("")}</div>`;
}
// Where the times come from, and the honest caveat, at the foot of the church page.
function honestHTML(c) {
  const src = c.parishUpdated ? `A plébánia adatai szerint · frissítve ${esc(longDate(c.parishUpdated))}`
    : c.source ? `Forrás: ${c.sourceUrl ? `<a href="${esc(c.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(SOURCES[c.source] || c.source)}</a>` : esc(SOURCES[c.source] || c.source)}${c.updated ? ` · frissítve ${esc(longDate(c.updated))}` : ""}`
    : "";
  return `<div class="d-honest" id="d-honest">${src ? `<p class="source">${src}</p>` : ""}<p>Az időpontokat a plébániák és a hívek töltik fel, változhatnak. Fontos alkalom előtt kérdezd meg a plébániát. <a href="rolunk.html#forrasok">Honnan jönnek az adatok?</a></p></div>`;
}
let toastTimer;
function toast(msg) {
  const t = $("#toast"); if (!t) return;
  clearTimeout(toastTimer);
  if (!msg) { t.classList.remove("on"); return; }
  t.textContent = msg; t.classList.add("on");
  toastTimer = setTimeout(() => t.classList.remove("on"), 2400);
}
// Share sheet where the device has one; otherwise copy the church's link.
async function shareChurch(c) {
  Track.once("share", c.id);
  const url = location.origin + location.pathname + "#t=" + c.id;
  if (navigator.share) { try { await navigator.share({ title: c.name, url }); } catch (e) { } return; }
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; }
  catch (e) {
    const ta = document.createElement("textarea"); ta.value = url; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand("copy"); } catch (_) { }
    ta.remove();
  }
  toast(ok ? "Link másolva" : "A link másolása nem sikerült");
}
const noSchedule = c => !c.svc.length && !(c.dated || []).length;
const dayAt = off => { const d = now(); d.setDate(d.getDate() + off); return d; };
// Same effect as the day select in Keresés.
function setDayOffset(off) { S.dayOffset = off; if (!isToday()) S.f.open = false; if (!C.inAdvent(selDate())) S.f.rorate = false; }
const kindLabel = (c, k) => k === "mass" ? massWord(c) : k === "conf" ? "Gyóntatás" : k === "ador" ? "Szentségimádás" : k === "rorate" ? "Rorate" : k === "prayer" ? "Imaóra, ájtatosság" : "Esemény";
// The pass's labelled fields: the next time of the selected day (from now on, today; a Mass first), its kind, the
// distance and the walk; then its notes and status. Without a time: the distance and the walk, and why.
function nextHTML(c, di) {
  const m = nowMin(), dist = distOf(c), walk = walkMin(dist);
  const up = di.items.filter(i => i.t && !i.away && (!isToday() || mins(i.end || i.t) >= m));
  const i = up.find(x => x.k === "mass" || x.k === "rorate") || up[0];
  const field = (label, value, cls = "") => `<div><small>${label}</small><b${cls ? ` class="${cls}"` : ""}>${esc(value)}</b></div>`;
  const where = field("Táv", kmText(dist)) + field("Séta", walk != null ? walk + NB + "perc" : "–");
  if (!i) {
    const why = noSchedule(c) ? `<div class="ui-empty d-empty"><p>Ehhez a templomhoz még nincs feltöltött időpont. Ha tudod a miserendet, küldd be a Javítás gombbal.</p></div>`
      : `<p class="d-nomore">${isToday() ? "Ma már nincs több alkalom" : "Nincs alkalom ezen a napon"}</p>`;
    return `<div id="d-next"><div class="d-fields two">${where}</div>${why}</div>`;
  }
  const today = isToday(), x = today && i.k !== "ev" && i.k !== "prayer" ? depOf(c, dist, i, m) : null, st = x ? statusOf(x, m) : null;
  const diff = mins(i.t) - m;
  const note = [...noteOf(i), today ? (x && x.running ? "" : diff > 0 && diff < 180 ? inLong(diff) : "") : dayLabel(S.dayOffset)].filter(Boolean).join(" · ");
  return `<div id="d-next"><div class="d-fields">${field("Idő", showT(i.t), "big")}${field("Alkalom", kindName(c, i).toLowerCase().replace("szent liturgia", "Szent Liturgia"))}${where}</div>`
    + `${note || (st && st.cls !== "ok") ? `<p class="d-note">${st && st.cls !== "ok" ? `<span class="chip ${st.cls}">${esc(st.text)}</span>` : ""}${note ? `<span>${esc(note)}</span>` : ""}</p>` : ""}</div>`;
}
// The selected day: its line, the feast, then its times (past ones greyed, "most tart" while one goes on).
function dayBoxHTML(c, di) {
  const m = nowMin(), url = httpsUrl(di.datedUrl);
  const feast = di.feastMode === "dated" ? `<p class="d-feast">A templom heti miserendje szerint${di.feast ? " · " + esc(di.feast) : ""}${url ? ` · <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">forrás</a>` : ""}</p>`
    : di.feast ? `<p class="d-feast">Ünnepi miserend · ${esc(di.feast)}${di.feastMode === "sunday" ? " (vasárnapi rend szerint)" : ""}</p>` : "";
  const rows = di.items.map(i => {
    const past = isToday() && i.t && mins(i.end || i.t) < m, running = isToday() && i.t && i.end && mins(i.t) <= m && m < mins(i.end);
    const main = i.k === "ev" || i.k === "prayer" ? i.what : i.k === "mass" ? kindName(c, i) : kindLabel(c, i.k);
    const sub = [i.end ? showT(i.end) + "-ig" : "", i.k === "prayer" ? "" : i.n, whoWhere(i)].filter(Boolean).join(" · ");
    return `<li class="d-row${past ? " past" : ""}"><span class="d-t">${esc(showT(i.t)) || "–"}</span><span class="d-k">${esc(main)}${sub ? `<small>${esc(sub)}</small>` : ""}${tagsHTML(i.g)}</span>`
      + `${running ? `<span class="chip now">most tart</span>` : ""}</li>`;
  }).join("") || `<li class="d-row d-none">Nincs meghirdetett alkalom ezen a napon.</li>`;
  const gospel = gospelHTML(readingOn(selDate()), isToday() ? "Mai evangélium" : "Evangélium");
  return `<div class="d-daybox" id="d-daybox"><p class="d-dayline" id="d-dayline">${esc(dayLine(selDate()))}</p>${gospel ? `<p class="d-gospel" id="d-gospel">${gospel}</p>` : ""}${feast}<ul class="d-list" id="d-day" aria-label="${esc(dayLabel(S.dayOffset))}">${rows}</ul></div>`;
}
// "A közelben": the NEARBY nearest other churches, measured from this one, with the walk from here and their next time of
// the selected day (from now on, today), as board rows; a tap opens that church.
const NEARBY = 5, nearCache = { key: "", map: new Map() };
function nearbyOf(c) {
  const key = CHURCHES.length + "|" + (CHURCHES[0]?.id ?? "");
  if (nearCache.key !== key) { nearCache.key = key; nearCache.map = new Map(); }
  let list = nearCache.map.get(c.id);
  if (!list) {
    list = [];
    for (const o of CHURCHES) if (o.id !== c.id) list.push({ c: o, dist: km([c.lat, c.lon], [o.lat, o.lon]) });
    list = list.sort((a, b) => a.dist - b.dist).slice(0, NEARBY); nearCache.map.set(c.id, list);
  }
  return list;
}
function nearbyHTML(c) {
  const list = nearbyOf(c); if (!list.length) return "";
  const ctx = dayContext(selDate());
  const rows = list.map(r => {
    const di = dayInfoCached(r.c, ctx), i = upcoming(di.items).find(i => i.t && !i.away && i.k !== "ev"), w = walkMin(r.dist);
    const sub = i ? kindShort(r.c, i) : !hasSchedule(r.c) && !di.feastMode ? "még nincs időpont" : isToday() ? "ma már nincs" : "nincs alkalom";
    // A time going on now (its start already past) says so, red, as on the board.
    const run = i && isToday() && i.end && mins(i.t) <= nowMin() && nowMin() < mins(i.end);
    return `<li><button class="brow l3" type="button" data-id="${r.c.id}"><b class="b-t">${esc(i ? showT(i.t) : "–")}</b><span class="b-n">`
      + `<span class="b-name" title="${esc(r.c.name)}">${esc(r.c.name)}</span><small class="b-sub">${run ? `<span class="chip now">most tart</span> ` : ""}${esc(sub).replace(/ (\d\d:\d\d-ig)$/, ' <span class="nw">$1</span>')}</small></span>`
      + `<span class="b-w">${esc(w != null ? w + NB + "p" : kmText(r.dist))}</span></button></li>`;
  }).join("");
  return `<section class="d-near" id="d-near" aria-labelledby="d-near-h"><h3 class="d-near-h" id="d-near-h">A közelben</h3>`
    + `<div class="bcols l3" aria-hidden="true"><span>Idő</span><span>Templom</span><span>Séta</span></div><ul class="brows">${rows}</ul></section>`;
}
// "Térképen": the map, on this church. On a phone the Térkép tab with the church picked (its mini pass); on a computer
// the map beside the page simply comes closer.
function showOnMap(c) {
  MapView.focus(c.lat, c.lon, 16);
  if (isDesktop()) return;
  S.sel = null; S.tab = "map"; S.pick = c.id; S.weekOpen = false;
  Track.ev("tab", "map");
  withTransition(render, "tab");
}
const foldHTML = (id, title, body, count) => body
  ? `<details class="ui-fold" id="${id}"><summary>${title}${count ? `<span class="count">${count}</span>` : ""}</summary><div class="d-fold">${body}</div></details>` : "";
function renderDetail() {
  const c = BY_ID.get(S.sel); if (!c) { S.sel = null; setView(); return renderMost(); }
  const ctx = dayContext(selDate()), di = dayInfoCached(c, ctx), os = openState(c, now());
  // The minute timer re-renders the page: keep open folds of the same church ("Heti rend" opens the week).
  const prev = panel.querySelector(".detail"), same = prev && +prev.dataset.id === c.id;
  const openFolds = same ? [...prev.querySelectorAll(".ui-fold[open]")].map(f => f.id) : S.weekOpen ? ["f-week"] : [];
  panel.dataset.v = "c" + c.id;
  const dir = dirOf(c), web = webOf(c), saved = Saved.has(c.id);
  const tiles = [c.phone ? `<a class="d-tile d-act" href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}" aria-label="Hívás: ${esc(c.phone)}" title="${esc(c.phone)}">${ICONS.phone}<span>Hívás</span></a>` : "",
    web ? `<a class="d-tile d-act" href="${esc(web)}" target="_blank" rel="noopener noreferrer" title="${esc(c.web)}">${ICONS.web}<span>Honlap</span></a>` : "",
    `<button class="d-tile d-act" id="save-church" type="button" data-save="${c.id}" aria-pressed="${saved}" title="${saveLabel(saved)}">${ICONS.save}<span>Mentés</span></button>`,
    `<button class="d-tile d-act" id="share" type="button">${ICONS.share}<span>Megosztás</span></button>`,
    `<button class="d-tile d-act" id="go-suggest" type="button" aria-haspopup="dialog">${ICONS.edit}<span>Javítás</span></button>`].filter(Boolean).join("");
  const showDays = !noSchedule(c) || c.ev.length > 0;
  const days = [...Array(7).keys()].map(i => `<button type="button" data-off="${i}" aria-pressed="${i === S.dayOffset}" aria-label="${esc(dayLabel(i))}"><span>${i === 0 ? "Ma" : DAY_SHORT[dayAt(i).getDay()]}</span><b>${dayAt(i).getDate()}</b></button>`).join("");
  // The week table lists Masses (with prayers), confessions and adoration, one kind at a time; its fold counts those rules.
  const reg = c.svc.filter(s => isRegular(s) && ["mass", "prayer", "conf", "ador"].includes(s.k) && seasonOk(s, ctx));
  const dDays = datedDays(c), feasts = feastList(c), rr = rorateRules(c), evs = upcomingEvents(c);
  const folds = [
    foldHTML("f-week", (c.dated || []).length ? "Általános heti rend" : "Heti rend", c.svc.some(s => !s.feast) || c.hours.length ? `${weekSegHTML(c, ctx)}<div class="week"><table id="week-t">${weekTable(c, ctx)}</table></div>${seasonNote(c, ctx)}` : "", reg.length),
    foldHTML("f-dated", "A templom heti miserendje", datedWeekHTML(c, dDays), dDays.length),
    foldHTML("f-feasts", "Ünnepek és advent", feastScheduleHTML(c, feasts) + rorateHTML(c, rr), feasts.length + rr.length),
    foldHTML("f-events", "Események", eventsHTML(evs), evs.length),
    foldHTML("f-note", "Megjegyzés", noteHTML(c), 0),
  ].join("");
  panel.innerHTML = `<div class="detail" data-id="${c.id}">
    <div class="d-top d-bar"><button class="bbtn" id="back" type="button">${ICONS.back}Vissza</button></div>
    <article class="d-pass">${hasPhoto(c) ? photoHTML(c, "d-ph") : ""}
      <div class="d-head"><h2 class="d-name">${esc(c.name)}</h2><p class="d-where">${esc(whereOf(c))}</p>
        <p class="d-tags">${[os.label, riteName(c)].filter(Boolean).map(esc).join(" · ")}</p></div>
      <div class="perf" aria-hidden="true"></div>${nextHTML(c, di)}</article>
    ${c.approx ? `<p class="d-approx">A templom helye a térképen hozzávetőleges (a település közepe). Útvonaltervezés előtt ellenőrizd a címet.</p>` : ""}
    <div class="d-actions"><div class="d-gorow"><a class="d-go d-act" href="${dir}" target="_blank" rel="noopener noreferrer">${ICONS.route}Útvonal</a><button class="d-map" id="on-map" type="button">${ICONS.map}Térképen</button></div><div class="d-tiles">${tiles}</div></div>
    ${showDays ? `<div class="d-days" role="group" aria-label="Nap">${days}</div><label class="d-other"><span>Másik nap…</span>${dateField("d-date", "Másik nap")}</label>${dayBoxHTML(c, di)}` : ""}
    ${folds ? `<div class="d-folds">${folds}</div>` : ""}
    ${nearbyHTML(c)}
    ${honestHTML(c)}
  </div>`;
  fillPhotos(panel);
  $("#back").addEventListener("click", back);
  // Statistics: taps on Útvonal / Hívás / Honlap.
  panel.querySelectorAll("a.d-act").forEach(a => a.addEventListener("click", () => Track.once(a.href.startsWith("tel:") ? "call" : a.href === dir ? "dir" : "web", c.id)));
  $("#share").addEventListener("click", () => shareChurch(c));
  $("#on-map").addEventListener("click", () => showOnMap(c));
  // The week's kind: only its table is drawn again (the fold stays open).
  $("#d-wseg")?.addEventListener("click", e => {
    const b = e.target.closest("button[data-wk]"); if (!b || b.getAttribute("aria-pressed") === "true") return;
    S.wk = b.dataset.wk;
    panel.querySelectorAll("#d-wseg button").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    $("#week-t").innerHTML = weekTable(c, ctx);
  });
  $("#go-suggest").addEventListener("click", () => openSuggest(c));
  // A day from the strip, or any day from "Másik nap…" (the strip then has none pressed beyond its week).
  const showDay = off => {
    const was = S.dayOffset;
    setDayOffset(off);
    panel.querySelectorAll(".d-days button").forEach(x => x.setAttribute("aria-pressed", String(+x.dataset.off === off)));
    const dd = $("#d-date"); if (dd && document.activeElement !== dd) dd.value = ymd(selDate());
    const d2 = dayInfoCached(c, dayContext(selDate()));
    $("#d-next").outerHTML = nextHTML(c, d2);
    $("#d-daybox").outerHTML = dayBoxHTML(c, d2);
    // The day's times come in from the side the tapped day lies on (the strip's highlight itself moves at once).
    if (S.dayOffset !== was) arrive($("#d-daybox"), `translateX(${S.dayOffset > was ? 12 : -12}px)`, 200);
    const near = $("#d-near"); if (near) near.outerHTML = nearbyHTML(c);
    drawMarkers(filtered());
  };
  panel.querySelector(".d-days")?.addEventListener("click", e => { const b = e.target.closest("button[data-off]"); if (b) showDay(+b.dataset.off); });
  $("#d-date")?.addEventListener("change", e => { const off = offsetOf(e.target.value); if (off == null) e.target.value = ymd(selDate()); else showDay(off); });
  for (const id of openFolds) document.getElementById(id)?.setAttribute("open", "");
}

/* ---------- Suggestions: database when live, otherwise a pre-filled GitHub issue ---------- */
const TYPES = { conf: "Gyóntatási időpont", mass: "Mise időpont", hours: "Nyitvatartás", event: "Esemény", place: "Hely vagy egyéb" };
function suggestForm(c) {
  return `<p class="s-church">${esc(c.name)}</p><form class="suggest" id="s-form" novalidate>
    <label class="ui-field" for="s-type"><span>Mit javítanál?</span><select id="s-type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
    <label class="ui-field" for="s-text"><span>Leírás</span><textarea id="s-text" maxlength="600" rows="4" placeholder="Pl. Szerdánként 17:00–18:00 között is gyóntatnak, a hirdetőtábla szerint."></textarea></label>
    ${LIVE ? `<label class="ui-field" for="s-contact"><span>E-mail vagy telefon (nem kötelező, csak ha visszakérdeznénk)</span><input id="s-contact" type="text" maxlength="200" autocomplete="email"></label>` : ""}
    <p class="s-legal">A beküldéssel hozzájárulsz, hogy a javaslatot és a megadott elérhetőséget az <a href="jogi.html#adatkezeles" target="_blank" rel="noopener">adatkezelési tájékoztató</a> szerint kezeljük.</p>
    <div class="s-send"><button class="ui-btn primary" type="submit" id="s-send">Javaslat beküldése</button><span class="status" id="s-status" role="status"></span></div>
    <p class="muted">${LIVE ? "A javaslatot egy szerkesztő ellenőrzi, mielőtt megjelenik." : "A beküldés egy GitHub-hibajegyet nyit meg kitöltve (GitHub-fiók kell hozzá)."}</p>
  </form>`;
}
// "Javítás": the suggestion form in a sheet, filled when it opens (so the minute re-render never wipes a draft).
const suggestEl = $("#suggest");
function openSuggest(c) { $("#suggest-body").innerHTML = suggestForm(c); bindSuggest(c); if (!suggestEl.open) suggestEl.showModal(); }
$("#suggest-done").addEventListener("click", () => suggestEl.close());
suggestEl.addEventListener("click", e => { if (e.target === suggestEl) suggestEl.close(); }); // tap on the backdrop
function bindSuggest(c) {
  const st = $("#s-status");
  $("#s-form").addEventListener("submit", async e => {
    e.preventDefault();
    const text = $("#s-text").value.trim(), type = $("#s-type").value;
    if (text.length < 5) { st.textContent = "Írj legalább pár szót arról, mi változott."; st.className = "status err"; return; }
    if (!LIVE) {
      const title = `[${TYPES[type]}] ${c.name} (${c.city})`;
      const body = `**Templom:** ${c.name}, ${c.city}, ${c.addr} (id: ${c.id})\n**Típus:** ${TYPES[type]}\n\n${text}`;
      window.open(`https://github.com/${REPO}/issues/new?labels=javaslat&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`, "_blank", "noopener");
      st.textContent = "Megnyitottuk a beküldő oldalt egy új lapon."; st.className = "status ok"; return;
    }
    $("#s-send").disabled = true; st.textContent = "Küldés…"; st.className = "status";
    try {
      const contact = ($("#s-contact")?.value || "").trim() || null;
      const res = await fetch(`${SB_URL}/rest/v1/suggestions`, { method: "POST",
        headers: { ...SB_HEADERS, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ church_id: c.id, type, text, contact }) });
      if (!res.ok) throw new Error("HTTP " + res.status);
      $("#s-text").value = ""; if ($("#s-contact")) $("#s-contact").value = "";
      st.textContent = "Köszönjük! A javaslat ellenőrzésre vár."; st.className = "status ok"; Track.ev("suggest", c.id);
    } catch (err) {
      st.textContent = "Nem sikerült elküldeni. Ellenőrizd az internetkapcsolatot, és próbáld újra."; st.className = "status err";
    } finally { $("#s-send").disabled = false; }
  });
}

/* ---------- Installable app: offline note, new version, install ---------- */
// "Nincs internet · a lista működik" while the device is offline or the map library could not load.
const Offline = (() => {
  const note = $("#offnote"); let failed = false, retry = null;
  const show = () => { note.hidden = navigator.onLine && !failed; };
  window.addEventListener("offline", show);
  window.addEventListener("online", () => { if (retry) { const r = retry; retry = null; failed = false; r(); } show(); });
  show();
  // reload: how to try loading the map again once back online (Google Maps); without it the note stays.
  return { mapFailed(reload) { failed = true; retry = reload || null; show(); } };
})();
const NO_DATA = "Nincs internetkapcsolat, és még nincs elmentett templomlista ezen az eszközön. Csatlakozz az internethez, és frissítsd az oldalt.";

// Service worker (sw.js): not on a local server unless ?sw=1, so development always sees fresh files.
(function serviceWorker() {
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  if (!("serviceWorker" in navigator) || (local && !/[?&]sw=1(&|$)/.test(location.search))) return;
  const el = $("#update"); let reloading = false;
  const offer = worker => {
    el.classList.add("on");
    $("#update-btn").onclick = () => { reloading = true; el.classList.remove("on"); worker.postMessage("skipWaiting"); };
  };
  $("#update-x").addEventListener("click", () => el.classList.remove("on"));
  // Only reload when the visitor asked for the new version (the very first install also changes the controller).
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (reloading) location.reload(); });
  navigator.serviceWorker.register("sw.js", { scope: "./" }).then(reg => {
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const w = reg.installing; if (!w) return;
      w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) offer(w); });
    });
    // An installed app can stay open for days: look for a new version whenever it comes back to the front.
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => { }); });
  }).catch(() => { }); // without a service worker the site still works as a normal page
})();

// "Telepítés a kezdőképernyőre": the browser's own prompt (Android, Chrome), or the steps on an iPhone.
(function install() {
  const btn = $("#install-btn"), sheet = $("#install");
  const standalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const ios = (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) && navigator.standalone === false;
  let prompt = null;
  const update = () => { btn.hidden = standalone() || !(prompt || ios); };
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); prompt = e; update(); });
  window.addEventListener("appinstalled", () => { prompt = null; update(); Track.once("install"); });
  btn.addEventListener("click", async () => {
    if (prompt) { const p = prompt; prompt = null; try { await p.prompt(); await p.userChoice; } catch (_) { } update(); return; }
    if (ios && !sheet.open) sheet.showModal();
  });
  $("#install-done").addEventListener("click", () => sheet.close());
  sheet.addEventListener("click", e => { if (e.target === sheet) sheet.close(); }); // tap on the backdrop
  update();
})();

/* ---------- Map ---------- */
/* The map never draws every church one by one. Below street level, churches that are close together on screen
   are merged into one navy circle with their number ("37"); tapping it zooms in on them. A church that stands
   alone keeps its own marker: a dot when zoomed out, a navy time label when zoomed in (the pass's church amber, only
   from the visitor's own position; a church with nothing more that day a small grey dot). From SHOW_ALL_ZOOM on,
   every church has its own marker. */
const HU_BOUNDS = { s: 45.7, w: 16.1, n: 48.6, e: 22.9 };
// How far the map may pan. Wider than Hungary on purpose: if the screen shows more than this, the map is pinned
// to its middle and cannot shift Hungary out from under the side column.
const PAN_BOUNDS = { s: 43.5, w: 11.5, n: 50.5, e: 27.5 };
const SHOW_ALL_ZOOM = 14, LABEL_ZOOM = 12.5, CLUSTER_PX = 72;
// Web Mercator world pixels at a zoom level (both map libraries use 256px tiles).
const worldPx = (lat, lon, z) => { const k = 256 * 2 ** z, sn = Math.sin(lat * Math.PI / 180);
  return [(lon + 180) / 360 * k, (0.5 - Math.log((1 + sn) / (1 - sn)) / (4 * Math.PI)) * k]; };
const clusterSize = n => n < 10 ? 30 : n < 100 ? 36 : n < 1000 ? 42 : 50;
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
// Google's markers are images: a web font cannot reach them, so they use the platform's bold sans.
const FONT = "-apple-system,'SF Pro Text',Roboto,system-ui,sans-serif";
// Room the floating UI takes on each side of the map, so the first view of Hungary is not hidden under the search
// field and the mini pass (phone) or the zoom buttons (desktop; the column sits beside the map, not over it).
function fitPadding() {
  const W = innerWidth, H = innerHeight, ctrls = $(".ctrls");
  if (isDesktop()) return { top: 24, bottom: 24, left: 24, right: Math.max(0, W - ctrls.getBoundingClientRect().left) + 24 };
  return { top: $("#map-search").getBoundingClientRect().bottom + 8, bottom: Math.max(0, H - $("#mapcard").getBoundingClientRect().top) + 8, left: 8, right: 8 };
}
const OSM_DATA_CREDIT = 'Templomhelyek: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

// Church markers are created once per church on first show; each draw only adds/removes the ones whose visibility
// changed and re-styles the ones whose look changed. Cluster markers are thrown away once hidden.
function makeDiffer(create, restyle, addMany, removeMany) {
  const cache = new Map(); let shown = new Set();
  return list => {
    const next = new Set(), toAdd = [];
    for (const p of list) {
      let e = cache.get(p.key);
      if (!e) { e = { mk: create(p), sig: "", temp: !!p.n }; cache.set(p.key, e); }
      const sig = p.cls + "|" + (p.label || "") + (p.dot ? "." : "") + (p.sel ? "*" : "") + (p.next ? "!" + placeKey(p) : "") + (p.n || "");
      if (e.sig !== sig) { restyle(e.mk, p); e.sig = sig; }
      next.add(p.key);
      if (!shown.has(p.key)) toAdd.push(e.mk);
    }
    const toRemove = [];
    for (const k of shown) if (!next.has(k)) { const e = cache.get(k); toRemove.push(e.mk); if (e.temp) cache.delete(k); }
    if (toRemove.length) removeMany(toRemove);
    if (toAdd.length) addMany(toAdd);
    shown = next;
  };
}
// Tapping a number zooms in until its churches spread out; tapping a church shows it in the mini pass (phone)
// or opens its page in the column (desktop).
const openCluster = p => MapView.zoomTo(p.b);
function tapChurch(id) {
  if (isDesktop() || S.sel || S.tab !== "map") return select(id);
  S.pick = id; renderMapCard(); queueMarkers();
}
// Stacking, bottom to top: dots and grey markers, number circles, time labels, the selected church, the visitor's own
// position, the pass's church (always on top; its label keeps off the visitor's dot, see placePass). Tiers are Z_TIER
// apart because Leaflet adds each marker's screen y to its offset; Google takes the same numbers as they are.
const Z_TIER = 1e5, Z_ME = 5 * Z_TIER;
const zIndexOf = p => p.next ? 6 * Z_TIER : p.sel ? 4 * Z_TIER : p.n ? 2 * Z_TIER + Math.min(p.n, 9999)
  : (p.dot || p.cls === "none" ? Z_TIER : 3 * Z_TIER) + Math.round(p.c.score);
const mkClass = p => p.next ? "next" : p.cls === "none" ? "none" : "on";
function leafletView() {
  const map = L.map("map", { minZoom: 6, maxZoom: 18, zoomSnap: .25, zoomControl: false, maxBounds: [[PAN_BOUNDS.s, PAN_BOUNDS.w], [PAN_BOUNDS.n, PAN_BOUNDS.e]] });
  // CARTO's base map (OpenStreetMap data), turned fully grey in styles.css.
  const dark = window.matchMedia("(prefers-color-scheme: dark)");
  const tiles = () => L.tileLayer(`https://{s}.basemaps.cartocdn.com/${dark.matches ? "dark_all" : "rastertiles/voyager"}/{z}/{x}/{y}{r}.png`, { maxZoom: 19, subdomains: "abcd",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-közreműködők &copy; <a href="https://carto.com/attributions">CARTO</a>' });
  let base = tiles().addTo(map);
  dark.addEventListener?.("change", () => { map.removeLayer(base); base = tiles().addTo(map); });
  $("#zoom-in").addEventListener("click", () => map.zoomIn()); $("#zoom-out").addEventListener("click", () => map.zoomOut());
  let meMk = null;
  { const p = fitPadding(); map.fitBounds([[HU_BOUNDS.s, HU_BOUNDS.w], [HU_BOUNDS.n, HU_BOUNDS.e]], { paddingTopLeft: [p.left, p.top], paddingBottomRight: [p.right, p.bottom] }); }
  const layer = L.layerGroup().addTo(map);
  const icons = {};
  const icon = p => { const k = mkClass(p) + p.label + p.dot + p.sel + (p.n || "") + placeKey(p); return icons[k] || (icons[k] = L.divIcon({ className: "mkicon", iconSize: [0, 0],
    html: p.n ? `<div class="mkclu" style="--s:${clusterSize(p.n)}px" aria-label="${p.n} templom">${p.n.toLocaleString("hu-HU")}</div>`
      : p.dot ? `<div class="mkdot mk-${mkClass(p)}${p.sel ? " sel" : ""}"></div>`
      : `<div class="mkwrap${p.side && p.side !== "up" ? " side-" + p.side : ""}${p.sh ? " sh-" + p.sh : ""}"><span class="mk mk-${mkClass(p)}${p.sel ? " sel" : ""}">${esc(p.label)}</span></div>` })); };
  const draw = makeDiffer(
    p => { const mk = L.marker([p.lat, p.lon], { title: p.n ? `${p.n} templom – nagyíts rá` : p.c.name, icon: icon({ cls: "none", label: "–", dot: true, sel: false }), keyboard: false });
      mk.on("click", () => p.n ? openCluster(p) : tapChurch(p.c.id)); return mk; },
    (mk, p) => { mk.setIcon(icon(p)); mk.setZIndexOffset(zIndexOf(p)); },
    arr => arr.forEach(m => layer.addLayer(m)),
    arr => arr.forEach(m => layer.removeLayer(m)));
  let resizeT; window.addEventListener("resize", () => { clearTimeout(resizeT); resizeT = setTimeout(() => { map.invalidateSize(); queueMarkers(); }, 150); });
  map.on("moveend", () => queueMarkers());
  return {
    draw, ready: () => true,
    view() { const b = map.getBounds().pad(0.05); return { s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast(), zoom: map.getZoom() }; },
    focus(lat, lon, z) { map.flyTo([lat, lon], Math.max(map.getZoom(), z), { duration: .5, animate: motionOk() }); },
    zoomTo(b) { const z = map.getZoom(), t = Math.min(map.getBoundsZoom([[b.s, b.w], [b.n, b.e]], false, L.point(60, 60)), 17);
      map.flyTo([(b.s + b.n) / 2, (b.w + b.e) / 2], Math.max(t, z + 1.5), { duration: .5, animate: motionOk() }); },
    me(lat, lon) { if (meMk) meMk.setLatLng([lat, lon]); else meMk = L.marker([lat, lon], { icon: L.divIcon({ className: "mkicon", iconSize: [0, 0], html: '<div class="me-dot"></div>' }), interactive: false, zIndexOffset: Z_ME }).addTo(map); }
  };
}
// Google Maps in the same grey as the Leaflet map, no Google buttons, the same navy labels as markers.
const GM_LIGHT = [{ stylers: [{ saturation: -100 }] }, { featureType: "poi", stylers: [{ visibility: "off" }] }, { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "landscape", elementType: "geometry", stylers: [{ lightness: 45 }] }, { featureType: "road", elementType: "geometry", stylers: [{ color: "#ffffff" }] },
  { featureType: "road", elementType: "labels.icon", stylers: [{ visibility: "off" }] }, { featureType: "water", elementType: "geometry", stylers: [{ color: "#d3dae4" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#6b7488" }] }];
const GM_DARK = [{ stylers: [{ saturation: -100 }] }, { featureType: "poi", stylers: [{ visibility: "off" }] }, { featureType: "transit", stylers: [{ visibility: "off" }] },
  { elementType: "geometry", stylers: [{ color: "#141e30" }] }, { elementType: "labels.text.fill", stylers: [{ color: "#8d99af" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#0b1322" }] }, { featureType: "road", elementType: "geometry", stylers: [{ color: "#24324b" }] },
  { featureType: "road", elementType: "labels.icon", stylers: [{ visibility: "off" }] }, { featureType: "water", elementType: "geometry", stylers: [{ color: "#0a111d" }] },
  { featureType: "administrative", elementType: "geometry.stroke", stylers: [{ color: "#33425f" }] }];
const svgUrl = s => "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(s);
const xmlEsc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
// A label with a small pointer; the pointer's tip is the church (ax, ay). side: where the label stands from the church
// ("up" as every pin; the pass's label may stand "right", "left" or "down", see placePass); sh: above or below, the
// label may reach out to the left ("l") or right ("r") of its pointer instead of being centred on it.
const pinSVG = (fill, ink, label, sel, ring, side = "up", sh = "") => {
  const w = Math.round(16 + label.length * 7.4), h = 24, r = 7, t = 5, x0 = 7, y0 = 7, W = w + 14, H = h + 14, my = y0 + h / 2;
  const mx = sh === "r" ? x0 + SH_TAIL : sh === "l" ? x0 + w - SH_TAIL : x0 + w / 2;
  const d = `M${x0 + r} ${y0}${side === "down" ? `H${mx - t}l${t} ${-t} ${t} ${t}` : ""}H${x0 + w - r}a${r} ${r} 0 0 1 ${r} ${r}`
    + `${side === "left" ? `V${my - t}l${t} ${t} ${-t} ${t}` : ""}V${y0 + h - r}a${r} ${r} 0 0 1 ${-r} ${r}`
    + `${side === "up" ? `H${mx + t}l${-t} ${t} ${-t} ${-t}` : ""}H${x0 + r}a${r} ${r} 0 0 1 ${-r} ${-r}`
    + `${side === "right" ? `V${my + t}l${-t} ${-t} ${t} ${-t}` : ""}V${y0 + r}a${r} ${r} 0 0 1 ${r} ${-r}z`;
  const [ax, ay] = side === "down" ? [mx, y0 - t] : side === "left" ? [x0 + w + t, my] : side === "right" ? [x0 - t, my] : [mx, y0 + h + t];
  return { url: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <path d="${d}" fill="${fill}" stroke="${sel ? ring : fill}" stroke-width="${sel ? 2 : 1}"/>
    <text x="${x0 + w / 2}" y="${my + 4.5}" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="800" fill="${ink}">${xmlEsc(label)}</text></svg>`), w: W, h: H, ax, ay };
};
const cluSVG = (fill, ink, ring, label, d) => svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="${d}" height="${d}" viewBox="0 0 ${d} ${d}">
  <circle cx="${d / 2}" cy="${d / 2}" r="${d / 2 - 1.5}" fill="${fill}" stroke="${ring}" stroke-width="2"/>
  <text x="${d / 2}" y="${d / 2 + 4.5}" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="800" fill="${ink}">${label}</text></svg>`);
const dotSVG = (fill, ring, r) => svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><circle cx="10" cy="10" r="${r}" fill="${fill}" stroke="${ring}" stroke-width="2"/></svg>`);
function googleView() {
  let gmap = null, pendingFocus = null, draw = null, meMk = null, moved = false;
  const dark = window.matchMedia("(prefers-color-scheme: dark)");
  const pal = () => ({ pin: css("--pin"), onPin: css("--on-pin"), amber: css("--amber"), onAmber: css("--on-amber"), grey: css("--ink-3"), bg: css("--bg") });
  let colors = null, iconCache = {};
  const icon = p => {
    const cls = mkClass(p), k = cls + p.label + p.dot + p.sel + (p.n || "") + placeKey(p); if (iconCache[k]) return iconCache[k];
    if (p.n) { const d = clusterSize(p.n); return iconCache[k] = { url: cluSVG(colors.pin, colors.onPin, colors.bg, p.n.toLocaleString("hu-HU"), d), scaledSize: new google.maps.Size(d, d), anchor: new google.maps.Point(d / 2, d / 2) }; }
    const fill = cls === "next" ? colors.amber : cls === "none" ? colors.grey : colors.pin, ink = cls === "next" ? colors.onAmber : colors.onPin;
    if (p.dot || cls === "none") return iconCache[k] = { url: dotSVG(fill, colors.bg, cls === "none" ? 4.5 : p.sel ? 7 : 6), scaledSize: new google.maps.Size(20, 20), anchor: new google.maps.Point(10, 10) };
    const sv = pinSVG(fill, ink, p.label, p.sel, colors.pin, p.side, p.sh);
    return iconCache[k] = { url: sv.url, scaledSize: new google.maps.Size(sv.w, sv.h), anchor: new google.maps.Point(sv.ax, sv.ay) };
  };
  window.__initGoogle = () => {
    colors = pal();
    gmap = new google.maps.Map(document.getElementById("map"), { center: { lat: 47.16, lng: 19.5 }, zoom: 7, isFractionalZoomEnabled: true, disableDefaultUI: true, keyboardShortcuts: false,
      gestureHandling: "greedy", clickableIcons: false, backgroundColor: css("--land"), styles: dark.matches ? GM_DARK : GM_LIGHT,
      restriction: { latLngBounds: { north: PAN_BOUNDS.n, south: PAN_BOUNDS.s, west: PAN_BOUNDS.w, east: PAN_BOUNDS.e } } });
    // Fit twice: on the first call the map has no size yet and its pan limit keeps it centred; once it has
    // drawn, the padding can shift Hungary out from under the search field and the mini pass.
    const fitHU = () => gmap.fitBounds({ north: HU_BOUNDS.n, south: HU_BOUNDS.s, west: HU_BOUNDS.w, east: HU_BOUNDS.e }, fitPadding());
    fitHU(); google.maps.event.addListenerOnce(gmap, "idle", () => { if (!pendingFocus && !moved) fitHU(); });
    dark.addEventListener?.("change", () => { gmap.setOptions({ styles: dark.matches ? GM_DARK : GM_LIGHT }); colors = pal(); iconCache = {}; queueMarkers(); });
    draw = makeDiffer(
      p => { const mk = new google.maps.Marker({ position: { lat: p.lat, lng: p.lon }, title: p.n ? `${p.n} templom – nagyíts rá` : p.c.name, optimized: true });
        mk.addListener("click", () => p.n ? openCluster(p) : tapChurch(p.c.id)); return mk; },
      (mk, p) => { mk.setIcon(icon(p)); mk.setZIndex(zIndexOf(p)); },
      arr => arr.forEach(m => m.setMap(gmap)),
      arr => arr.forEach(m => m.setMap(null)));
    gmap.addListener("idle", () => queueMarkers());
    if (pendingFocus) api.focus(...pendingFocus);
  };
  $("#zoom-in").addEventListener("click", () => gmap && gmap.setZoom(gmap.getZoom() + 1)); $("#zoom-out").addEventListener("click", () => gmap && gmap.setZoom(gmap.getZoom() - 1));
  window.gm_authFailure = () => { Track.once("error", "map"); $("#notice").innerHTML = "<b>Térképhiba.</b> A Google Maps kulcs nem érvényes ehhez a címhez. Ellenőrizd a kulcs webhely-korlátozását."; };
  const load = () => {
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(MAPS_KEY)}&callback=__initGoogle&language=hu&region=HU&loading=async`;
    s.async = true; s.onerror = () => { s.remove(); Offline.mapFailed(load); }; document.head.appendChild(s);
  };
  load();
  const api = {
    draw: list => draw && draw(list), ready: () => !!(draw && gmap.getBounds()),
    view() { const b = gmap.getBounds(), ne = b.getNorthEast(), sw = b.getSouthWest(), dy = (ne.lat() - sw.lat()) * .05, dx = (ne.lng() - sw.lng()) * .05;
      return { s: sw.lat() - dy, w: sw.lng() - dx, n: ne.lat() + dy, e: ne.lng() + dx, zoom: gmap.getZoom() }; },
    focus(lat, lon, z) { moved = true; if (!gmap) { pendingFocus = [lat, lon, z]; return; } gmap.panTo({ lat, lng: lon }); if (gmap.getZoom() < z) gmap.setZoom(z); },
    zoomTo(b) { if (!gmap) return; moved = true; const z = gmap.getZoom();
      if (b.n - b.s < 1e-4 && b.e - b.w < 1e-4) { gmap.panTo({ lat: b.s, lng: b.w }); gmap.setZoom(Math.max(z + 2, SHOW_ALL_ZOOM)); return; }
      gmap.fitBounds({ north: b.n, south: b.s, east: b.e, west: b.w }, 60);
      google.maps.event.addListenerOnce(gmap, "idle", () => { if (gmap.getZoom() <= z) gmap.setZoom(z + 1); else if (gmap.getZoom() > 17) gmap.setZoom(17); }); },
    me(lat, lon) { if (!gmap) return; const pos = { lat, lng: lon }; if (meMk) meMk.setPosition(pos); else meMk = new google.maps.Marker({ position: pos, map: gmap, clickable: false, zIndex: Z_ME,
      icon: { path: google.maps.SymbolPath.CIRCLE, scale: 7, fillColor: "#1a73e8", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 3 } }); }
  };
  return api;
}
const MapView = MAPS_KEY ? googleView() : (typeof L !== "undefined" ? leafletView() : { draw() { }, ready: () => false, view() { }, focus() { }, zoomTo() { } });
if (!MAPS_KEY && typeof L === "undefined") Offline.mapFailed();

let mapRows = [], markerJob = null;
function drawMarkers(rows) { mapRows = rows; queueMarkers(); }
// Deferred so the column paints first; only the latest request runs.
function queueMarkers() {
  if (markerJob) (window.cancelIdleCallback || clearTimeout)(markerJob);
  markerJob = window.requestIdleCallback ? requestIdleCallback(updateMarkers, { timeout: 250 }) : setTimeout(updateMarkers, 50);
}
// The selected church's label also names it: "18:00 Mátyás-templom".
const shortName = n => n.length > 22 ? n.slice(0, 21).trimEnd() + "…" : n;
/* The pass's label goes on the side of its church that is free: above, as every pin, else right, left or below, with
   its tail on the church. Boxes are in world pixels at the map's zoom (a label about 7.4px a letter, 23px tall, 6px
   off its church). The visitor's dot must stay clear (it weighs most), then the other pins; a number circle the label
   still covers moves off it, as it stands for an area, not one church. */
const PIN_H = 23, PIN_GAP = 6, SH_TAIL = 14;
const PLACES = [["up", ""], ["right", ""], ["left", ""], ["down", ""], ["up", "r"], ["up", "l"], ["down", "r"], ["down", "l"]];
const placeKey = p => (p.side || "") + (p.sh || "");
const labelW = s => 16 + s.length * 7.4;
const unworld = (x, y, z) => { const k = 256 * 2 ** z, n = Math.PI - 2 * Math.PI * y / k; return [Math.atan(Math.sinh(n)) * 180 / Math.PI, x / k * 360 - 180]; };
const overlap = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
function markerBox(p, z) {
  const [x, y] = worldPx(p.lat, p.lon, z);
  if (p.n) { const r = clusterSize(p.n) / 2; return [x - r, y - r, x + r, y + r]; }
  if (p.dot) return [x - 8, y - 8, x + 8, y + 8];
  const w = labelW(p.label); return [x - w / 2, y - PIN_GAP - PIN_H, x + w / 2, y];
}
function labelBox(p, [side, sh], z) {
  const [x, y] = worldPx(p.lat, p.lon, z), w = labelW(p.label), h = PIN_H, g = PIN_GAP;
  const l = sh === "r" ? x - SH_TAIL : sh === "l" ? x + SH_TAIL - w : x - w / 2;
  return side === "up" ? [l, y - g - h, l + w, y - g] : side === "down" ? [l, y + g, l + w, y + g + h]
    : side === "right" ? [x + g, y - h / 2, x + g + w, y + h / 2] : [x - g - w, y - h / 2, x - g, y + h / 2];
}
function placePass(list, v) {
  const pp = list.find(p => p.next), z = v.zoom; if (!pp) return;
  // What the map shows (its view is asked for 5% wider), less the search field, the mini pass and the buttons over it.
  const [x1, y1] = worldPx(v.n, v.w, z), [x2, y2] = worldPx(v.s, v.e, z), cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, hw = (x2 - x1) / 2.2, hh = (y2 - y1) / 2.2, fp = fitPadding();
  const shown = [cx - hw + fp.left, cy - hh + fp.top, cx + hw - fp.right, cy + hh - fp.bottom], area = b => (b[2] - b[0]) * (b[3] - b[1]);
  const me = mine() && ORIGINS[S.origin], mp = me && worldPx(me[0], me[1], z), meBox = mp && [mp[0] - 10, mp[1] - 10, mp[0] + 10, mp[1] + 10];
  const pins = list.filter(p => p !== pp && !p.n).map(p => markerBox(p, z)), circles = list.filter(p => p.n);
  const cost = b => (meBox ? overlap(b, meBox) * 100 : 0) + (area(b) - overlap(b, shown)) * 10 + pins.reduce((a, o) => a + overlap(b, o) * 10, 0) + circles.reduce((a, p) => a + overlap(b, markerBox(p, z)), 0);
  let best = PLACES[0], low = Infinity;
  for (const place of PLACES) { const c = cost(labelBox(pp, place, z)); if (c < low) { low = c; best = place; } if (!c) break; }
  [pp.side, pp.sh] = best;
  // A number circle under the label, or under the visitor's dot, takes the shortest way out (the box grown by its
  // radius and a margin).
  const label = labelBox(pp, best, z);
  for (const p of circles) {
    const [x0, y0] = worldPx(p.lat, p.lon, z), m = clusterSize(p.n) / 2 + 4;
    let x = x0, y = y0;
    for (const [l, t, r, b] of meBox ? [label, meBox] : [label]) {
      if (x <= l - m || x >= r + m || y <= t - m || y >= b + m) continue;
      [x, y] = [[l - m, y], [r + m, y], [x, t - m], [x, b + m]].sort((a, c) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(c[0] - x, c[1] - y))[0];
    }
    if (x !== x0 || y !== y0) { [p.lat, p.lon] = unworld(x, y, z); p.key += `:${Math.round(x - x0)},${Math.round(y - y0)}`; }
  }
}
function updateMarkers() {
  markerJob = null;
  if (!MapView.ready()) return;
  const v = MapView.view(), inView = [], selId = S.sel || S.pick, nid = isToday() && mine() ? passId() : null;
  for (const r of mapRows) { const c = r.c; if (c.lat >= v.s && c.lat <= v.n && c.lon >= v.w && c.lon <= v.e) inView.push(r); }
  const dot = v.zoom < LABEL_ZOOM;
  // The pass's church is labelled with its time and name ("18:00 Mátyás-templom"), in amber — only from the visitor's
  // own position: measured from a town's default point it would always be the same church, amber for everyone.
  const pass = nid ? departures().pass : null;
  const one = (r, sel) => { const isNext = r.c.id === nid, n = isNext ? { t: showT(pass.i.t), k: pass.i.k, cls: "mass" } : nextOf(r.di);
    return { key: r.c.id, c: r.c, lat: r.c.lat, lon: r.c.lon, cls: n.cls, label: (sel || isNext) && n.k ? n.t + " " + shortName(r.c.name) : n.t, dot: dot && !sel && !isNext, sel, next: isNext && !!n.k }; };
  const list = [];
  if (v.zoom >= SHOW_ALL_ZOOM) for (const r of inView) list.push(one(r, selId === r.c.id));
  else {
    // Grid clustering in screen pixels: churches in the same CLUSTER_PX cell become one numbered marker.
    // The selected and the pass's church always keep their own marker.
    const cells = new Map(), z = v.zoom;
    for (const r of inView) {
      if (selId === r.c.id || nid === r.c.id) { list.push(one(r, selId === r.c.id)); continue; }
      const [x, y] = worldPx(r.c.lat, r.c.lon, z), k = Math.floor(x / CLUSTER_PX) + ":" + Math.floor(y / CLUSTER_PX);
      const g = cells.get(k); if (g) g.push(r); else cells.set(k, [r]);
    }
    // Neighbouring cells can put two markers on top of each other; merge any pair whose circles would touch
    // (biggest first, so small groups fold into big ones).
    const groups = [...cells].map(([k, g]) => { const [x, y] = worldPx(g.reduce((a, r) => a + r.c.lat, 0) / g.length, g.reduce((a, r) => a + r.c.lon, 0) / g.length, z); return { k, g, x, y }; })
      .sort((a, b) => b.g.length - a.g.length), kept = [];
    for (const q of groups) {
      const t = kept.find(o => Math.hypot(o.x - q.x, o.y - q.y) < (clusterSize(o.g.length) + clusterSize(q.g.length)) / 2 + 16);
      if (!t) { kept.push(q); continue; }
      const n = t.g.length + q.g.length; t.x = (t.x * t.g.length + q.x * q.g.length) / n; t.y = (t.y * t.g.length + q.y * q.g.length) / n; t.g = t.g.concat(q.g);
    }
    for (const { k, g } of kept) {
      if (g.length === 1) { list.push(one(g[0], false)); continue; }
      let la = 0, lo = 0, s = 90, w = 180, n = -90, e = -180;
      for (const r of g) { const c = r.c; la += c.lat; lo += c.lon; s = Math.min(s, c.lat); n = Math.max(n, c.lat); w = Math.min(w, c.lon); e = Math.max(e, c.lon); }
      list.push({ key: `g${z}:${k}`, n: g.length, lat: la / g.length, lon: lo / g.length, b: { s, w, n, e }, cls: "on", label: "", dot: false, sel: false, next: false });
    }
  }
  if (selId && !list.some(p => p.sel)) { const c = BY_ID.get(selId); if (c) list.push(one({ c, di: dayInfoCached(c, dayContext(selDate())) }, true)); }
  placePass(list, v);
  MapView.draw(list);
}

/* ---------- Boot ---------- */
// The column remembers where each list was scrolled; a church page opens at its top.
let lastKey = null; const scrollMem = {};
function render() {
  setView();
  const key = S.sel ? "c" + S.sel : S.sub || S.tab, top = col.scrollTop;
  const rows = S.loading || S.error ? [] : filtered();
  if (S.sel) renderDetail(); else if (S.sub === "presets") renderPresets(); else if (S.tab === "saved") renderSaved(); else if (S.tab === "list") renderSearch(rows); else if (S.tab === "map") renderMapList(rows); else renderMost();
  renderMapCard();
  $("#map-search-text").textContent = S.q.trim() || "Templom vagy település";
  drawMarkers(rows);
  if (key !== lastKey) { if (lastKey) scrollMem[lastKey] = top; col.scrollTop = S.sel ? 0 : scrollMem[key] || 0; lastKey = key; }
  else col.scrollTop = top;
}
$("#notice").innerHTML = LIVE
  ? `<b>Fejlesztés alatt.</b> Az időpontokat a plébániák és a hívek töltik fel, így sok templomnál még hiányoznak. Indulás előtt ellenőrizd a plébánián. ${OSM_DATA_CREDIT}.`
  : `<b>Bemutató.</b> A templomok valósak, de a mise-, gyóntatási és nyitvatartási időpontok kitalált mintaadatok. Indulás előtt mindig ellenőrizd a plébánián.`;
// The mini pass's height, for the map's controls, the toasts and the offline note above it on the map.
(function measure() {
  const set = () => app.style.setProperty("--mapcard-h", Math.round($("#mapcard").offsetHeight) + "px");
  set(); if (window.ResizeObserver) new ResizeObserver(set).observe($("#mapcard"));
})();
const typing = () => document.activeElement?.matches("input,textarea,select");
function boot() {
  if (!LIVE) { setChurches(SAMPLE_CHURCHES.map(fromSample)); S.loading = false; render(); return; }
  fetchReadings();
  const cached = readCache();
  if (cached) { try { setChurches(JSON.parse(cached).map(fromDb)); S.loading = false; } catch (e) { } }
  render();
  // Refresh in the background; only re-render if something actually changed.
  fetchLive().then(text => {
    if (text === cached) return;
    setChurches(JSON.parse(text).map(fromDb)); writeCache(text);
    S.loading = false; S.error = "";
    if (!typing()) render();
    openDeepLink();
  }).catch(e => {
    if (!S.loading) return; // the cached list stays
    S.loading = false;
    // No connection (fetch's TypeError) and nothing saved on this device yet: say so instead of a server error.
    S.error = e instanceof TypeError || !navigator.onLine ? NO_DATA : "Nem sikerült betölteni a templomokat. Frissítsd az oldalt egy kicsit később.";
    if (S.error !== NO_DATA) Track.once("error", "data");
    render();
  });
}
// A link like ./#t=123 (e.g. from the parish page) opens that church once the data is there.
let deepLink = +((location.hash.match(/t=(\d+)/) || [])[1] || 0);
const openDeepLink = () => {
  if (deepLink && BY_ID.has(deepLink)) { const id = deepLink; deepLink = 0; select(id); }
  // #gyors and #k=… once the churches are there (a language search needs them to find its day).
  if (routeLink && !S.loading && CHURCHES.length) { const h = routeLink; routeLink = ""; route(h, { animate: false }); }
};
let routeLink = /^#(gyors$|k=)/.test(location.hash) ? location.hash : "";
render(); boot(); openDeepLink();
// Every minute the board moves on: rows that passed leave, the rest rerank (FLIP), changed statuses flash.
setInterval(() => { if (LIVE && readDay !== ymd(now())) fetchReadings(); if (!S.loading && !typing()) render(); }, 60000);

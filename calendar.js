"use strict";
/* Liturgical calendar helpers for Hungary, shared by the public site and the admin panel.
   Dates are plain local calendar dates (no time-of-day). */
(function (root) {
  const D = (y, m, d) => new Date(y, m - 1, d);
  const addDays = (date, n) => { const x = new Date(date.getFullYear(), date.getMonth(), date.getDate()); x.setDate(x.getDate() + n); return x; };
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");

  // Easter Sunday (Gregorian), anonymous algorithm.
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
      g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
      l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), month = Math.floor((h + l - 7 * m + 114) / 31),
      day = ((h + l - 7 * m + 114) % 31) + 1;
    return D(y, month, day);
  }
  // First Sunday of Advent: the fourth Sunday before Christmas (27 Nov – 3 Dec).
  function adventStart(y) { const xmas = D(y, 12, 25), dow = xmas.getDay(); return addDays(xmas, -((dow === 0 ? 7 : dow) + 21)); }
  // Christmas time: 25 Dec – the Baptism of the Lord (the Sunday after 6 Jan; Epiphany stays on 6 Jan in Hungary).
  function baptism(y) { const e = D(y, 1, 6); return addDays(e, 7 - e.getDay()); }
  function inChristmas(date) { const y = date.getFullYear(), d = D(y, date.getMonth() + 1, date.getDate()); return d >= D(y, 12, 25) || d <= baptism(y); }
  function inAdvent(date) { const s = adventStart(date.getFullYear()), e = D(date.getFullYear(), 12, 24); return date >= s && date <= e; }

  // Summer time (EU rule, used in Hungary): from the last Sunday of March to the day before the last Sunday of October.
  const lastSunday = (y, m) => { const d = D(y, m + 1, 0); return addDays(d, -d.getDay()); };
  function isSummerTime(date) { const y = date.getFullYear(); const d = D(y, date.getMonth() + 1, date.getDate()); return d >= lastSunday(y, 3) && d < lastSunday(y, 10); }
  function nextClockChange(date) {
    const y = date.getFullYear(), d = D(y, date.getMonth() + 1, date.getDate());
    for (const c of [lastSunday(y, 3), lastSunday(y, 10), lastSunday(y + 1, 3)]) if (c > d) return c;
  }

  // Feasts editors can give a special schedule. Ascension and Corpus Christi are celebrated on Sunday in Hungary.
  // `en`: the feast's English name (the public app in English; the portal and admin use `name`).
  const FEASTS = [
    { key: "jan1", name: "Újév – Szűz Mária, Isten Anyja", en: "New Year – Mary, Mother of God", date: y => D(y, 1, 1), ob: 1, pub: 1 },
    { key: "jan6", name: "Vízkereszt", en: "Epiphany", date: y => D(y, 1, 6), ob: 1 },
    { key: "feb2", name: "Gyertyaszentelő Boldogasszony", en: "Presentation of the Lord (Candlemas)", date: y => D(y, 2, 2) },
    { key: "ash_wed", name: "Hamvazószerda", en: "Ash Wednesday", date: y => addDays(easter(y), -46) },
    { key: "mar15", name: "Március 15. – nemzeti ünnep", en: "15 March – national holiday", date: y => D(y, 3, 15), pub: 1 },
    { key: "mar25", name: "Gyümölcsoltó Boldogasszony", en: "Annunciation of the Lord", date: y => D(y, 3, 25) },
    { key: "palm_sun", name: "Virágvasárnap", en: "Palm Sunday", date: y => addDays(easter(y), -7) },
    { key: "holy_thu", name: "Nagycsütörtök", en: "Holy Thursday", date: y => addDays(easter(y), -3) },
    { key: "good_fri", name: "Nagypéntek", en: "Good Friday", date: y => addDays(easter(y), -2), pub: 1 },
    { key: "holy_sat", name: "Nagyszombat – húsvéti vigília", en: "Holy Saturday – Easter Vigil", date: y => addDays(easter(y), -1) },
    { key: "easter", name: "Húsvétvasárnap", en: "Easter Sunday", date: y => easter(y), pub: 1 },
    { key: "easter_mon", name: "Húsvéthétfő", en: "Easter Monday", date: y => addDays(easter(y), 1), pub: 1 },
    { key: "may1", name: "Május 1. – Szent József, a munkás", en: "1 May – St Joseph the Worker", date: y => D(y, 5, 1), pub: 1 },
    { key: "ascension", name: "Urunk mennybemenetele", en: "Ascension of the Lord", date: y => addDays(easter(y), 42) },
    { key: "pentecost", name: "Pünkösdvasárnap", en: "Pentecost Sunday", date: y => addDays(easter(y), 49), pub: 1 },
    { key: "pentecost_mon", name: "Pünkösdhétfő", en: "Pentecost Monday", date: y => addDays(easter(y), 50), pub: 1 },
    { key: "corpus", name: "Úrnapja", en: "Corpus Christi", date: y => addDays(easter(y), 63) },
    { key: "jun29", name: "Szent Péter és Pál apostolok", en: "Saints Peter and Paul, Apostles", date: y => D(y, 6, 29) },
    { key: "aug15", name: "Nagyboldogasszony", en: "Assumption of Mary", date: y => D(y, 8, 15), ob: 1 },
    { key: "aug20", name: "Szent István király", en: "St Stephen, King of Hungary", date: y => D(y, 8, 20), pub: 1 },
    { key: "oct23", name: "Október 23. – nemzeti ünnep", en: "23 October – national holiday", date: y => D(y, 10, 23), pub: 1 },
    { key: "nov1", name: "Mindenszentek", en: "All Saints", date: y => D(y, 11, 1), ob: 1, pub: 1 },
    { key: "nov2", name: "Halottak napja", en: "All Souls' Day", date: y => D(y, 11, 2) },
    { key: "christ_king", name: "Krisztus Király", en: "Christ the King", date: y => addDays(adventStart(y), -7) },
    { key: "dec8", name: "Szeplőtelen fogantatás", en: "Immaculate Conception", date: y => D(y, 12, 8) },
    { key: "dec24", name: "Szenteste – éjféli mise", en: "Christmas Eve – Midnight Mass", date: y => D(y, 12, 24), pub: 1 },
    { key: "dec25", name: "Karácsony", en: "Christmas Day", date: y => D(y, 12, 25), ob: 1, pub: 1 },
    { key: "dec26", name: "Karácsony másnapja", en: "Second day of Christmas", date: y => D(y, 12, 26), pub: 1 },
    { key: "dec31", name: "Év végi hálaadás", en: "Year-end thanksgiving", date: y => D(y, 12, 31) },
  ];
  // Groups: one schedule row or "Sunday order" for all of them. ob = holy day of obligation in Hungary (besides Sundays),
  // pub = public holiday (munkaszüneti nap). Sundays themselves are not counted.
  const FEAST_GROUPS = [
    { key: "holyday", name: "Parancsolt ünnepeken", en: "On holy days of obligation", test: f => f.ob },
    { key: "public", name: "Munkaszüneti napokon", en: "On public holidays", test: f => f.pub },
  ];
  const FEAST_BY_KEY = Object.fromEntries([...FEASTS, ...FEAST_GROUPS].map(f => [f.key, f]));
  // Feasts on a date: the specific ones, then the groups they belong to (a group never on a Sunday).
  const feastsOn = date => {
    const fs = FEASTS.filter(f => sameDay(f.date(date.getFullYear()), date));
    const groups = date.getDay() === 0 ? [] : FEAST_GROUPS.filter(g => fs.some(g.test)).map(g => g.key);
    return [...fs.map(f => f.key), ...groups];
  };
  const isGroup = key => FEAST_GROUPS.some(g => g.key === key);
  // Ünnepnap for "ünnepnapokon elmarad": a holy day of obligation or a public holiday that is not a Sunday.
  const isHoliday = date => feastsOn(date).some(isGroup);
  // Next occurrence of a feast (or of any feast in a group) on or after `from`.
  function nextFeastDate(key, from) {
    const f = FEAST_BY_KEY[key]; if (!f) return null;
    const d0 = D(from.getFullYear(), from.getMonth() + 1, from.getDate());
    if (isGroup(key)) return nextDate(d0, d => feastsOn(d).includes(key));
    const a = f.date(from.getFullYear()); return a >= d0 ? a : f.date(from.getFullYear() + 1);
  }

  // A church's own feasts (churches.own_feasts: [{key: "own_1", name: "Szent Anna búcsú", md: "07-26"}], its búcsú,
  // its patron saint): the same date every year. Their keys work like the built-in feasts' keys (feast_sunday, services.feast).
  // 02-29 is held only in leap years: in other years that feast has no day (it does not move to 28 Feb or 1 Mar).
  const MONTHS = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];
  const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const OWN_FEASTS_MAX = 10;
  const isOwnKey = key => /^own_[0-9]{1,3}$/.test(key || "");
  const mdOk = md => { const m = /^(\d\d)-(\d\d)$/.exec(md || ""); return !!m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= MONTH_DAYS[m[1] - 1]; };
  const ownFeastsOn = (own, date) => Array.isArray(own) ? own.filter(f => f && f.md === mdOf(date)) : [];
  // Next day of an own feast on or after `from` (a leap day can be up to 8 years away).
  function nextOwnFeastDate(md, from) {
    if (!mdOk(md)) return null;
    const [m, d] = md.split("-").map(Number), d0 = D(from.getFullYear(), from.getMonth() + 1, from.getDate());
    for (let y = d0.getFullYear(); y <= d0.getFullYear() + 8; y++) { const x = D(y, m, d); if (x.getMonth() === m - 1 && x >= d0) return x; }
    return null;
  }
  // The first key not used yet: own_1, own_2…
  const newOwnKey = own => { for (let n = 1; ; n++) if (!(own || []).some(f => f.key === "own_" + n)) return "own_" + n; };

  // `valid` = "MM-DD/MM-DD[,…]" (ranges may wrap the new year): is the date inside?
  const mdOf = d => String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  function inValid(date, valid) {
    if (!valid) return true;
    const x = mdOf(date);
    return valid.split(",").some(r => { const [a, b] = r.split("/"); return a <= b ? x >= a && x <= b : x >= a || x <= b; });
  }
  // `weeks` = [1..5, -1 = last]: is this date's weekday that week of its month?
  function weekOk(date, weeks) {
    if (!weeks || !weeks.length) return true;
    const d = date.getDate(), n = Math.ceil(d / 7), dim = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    return weeks.includes(n) || (weeks.includes(-1) && d + 7 > dim);
  }
  // Every n-th week, counted from a date it happens on (`anchor`, "YYYY-MM-DD").
  function everyOk(date, every, anchor) {
    if (!every || every < 2 || !anchor) return true;
    const [y, m, d] = anchor.split("-").map(Number);
    const days = Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(y, m - 1, d)) / 864e5);
    return ((Math.floor(days / 7) % every) + every) % every === 0;
  }
  // Next date on or after `from` (up to a year) for which test(date) holds.
  function nextDate(from, test) { for (let i = 0; i < 370; i++) { const d = addDays(from, i); if (test(d)) return d; } return null; }

  // Seasons a schedule row can belong to. Summer/winter follow the clock change; the church year's seasons move
  // with Easter and Advent; school year / summer holiday and autumn/spring use default dates unless a row gives its own range.
  // `en`: the English name and adjective (the public app in English; the portal and admin use the Hungarian ones).
  const between = (d, a, b) => { const x = D(d.getFullYear(), d.getMonth() + 1, d.getDate()); return x >= a && x <= b; };
  const PERIOD_INFO = {
    all:        { name: "egész évben", adj: "", en: { name: "all year", adj: "" } },
    summer:     { name: "nyári időszámítás idején", adj: "nyári időszámítás", en: { name: "during summer time", adj: "summer time" }, test: d => isSummerTime(d) },
    winter:     { name: "téli időszámítás idején", adj: "téli időszámítás", en: { name: "during winter time", adj: "winter time" }, test: d => !isSummerTime(d) },
    summer_months: { name: "nyáron (jún.–aug.)", adj: "nyári", en: { name: "in summer (Jun–Aug)", adj: "summer" }, range: "06-01/08-31" },
    winter_months: { name: "télen (dec.–febr.)", adj: "téli", en: { name: "in winter (Dec–Feb)", adj: "winter" }, range: "12-01/02-29" },
    autumn:     { name: "ősszel", adj: "őszi", en: { name: "in autumn", adj: "autumn" }, range: "09-01/10-31" },
    spring:     { name: "tavasszal", adj: "tavaszi", en: { name: "in spring", adj: "spring" }, range: "03-01/04-30" },
    advent:     { name: "adventben", adj: "adventi", en: { name: "in Advent", adj: "Advent" }, test: d => inAdvent(d) },
    christmas:  { name: "karácsonyi időben", adj: "karácsonyi", en: { name: "at Christmas time", adj: "Christmas" }, test: d => inChristmas(d) },
    lent:       { name: "nagyböjtben", adj: "nagyböjti", en: { name: "in Lent", adj: "Lent" }, test: d => { const e = easter(d.getFullYear()); return between(d, addDays(e, -46), addDays(e, -1)); } },
    eastertide: { name: "húsvéti időben", adj: "húsvéti", en: { name: "in Eastertide", adj: "Easter" }, test: d => { const e = easter(d.getFullYear()); return between(d, e, addDays(e, 49)); } },
    school:     { name: "tanévben", adj: "tanévi", en: { name: "during the school year", adj: "school-year" }, range: "09-01/06-15" },
    holiday:    { name: "nyári szünetben", adj: "nyári szüneti", en: { name: "in the summer holidays", adj: "summer-holiday" }, range: "06-16/08-31" },
  };
  // Does a row with this period (and optional own date range) apply on this date?
  function inPeriod(date, period, valid) {
    if (valid) return inValid(date, valid);
    const p = PERIOD_INFO[period] || PERIOD_INFO.all;
    return p.test ? p.test(date) : p.range ? inValid(date, p.range) : true;
  }

  // What a Mass is like. Languages are "lang:<code>".
  const TAGS = {
    family: "családos", student: "diákmise", youth: "ifjúsági", university: "egyetemista", guitar: "gitáros", organ: "orgonás",
    choir: "kórussal", silent: "csendes", vigil: "előesti", word: "igeliturgia is lehet", confession: "közben gyóntatás",
    traditional: "régi rítusú", irregular: "változhat", solemn: "ünnepi",
  };
  const LANGS = { hu: "magyar", de: "német", en: "angol", la: "latin", sk: "szlovák", hr: "horvát", ro: "román", pl: "lengyel", it: "olasz", fr: "francia",
    es: "spanyol", uk: "ukrán", ru: "orosz", el: "görög", cu: "ószláv", rue: "ruszin", sl: "szlovén", pt: "portugál", tl: "tagalog", rom: "cigány", cs: "cseh", sr: "szerb" };
  // In English (the public app's English UI): "in German", "with guitar"… `lang` must be exactly "en" (callers that
  // pass tagLabel to .map() hand it an index there, which keeps it Hungarian).
  const TAGS_EN = {
    family: "for families", student: "for students", youth: "for young people", university: "for university students", guitar: "with guitar",
    organ: "with organ", choir: "with choir", silent: "quiet", vigil: "vigil", word: "may be a Liturgy of the Word",
    confession: "confession during Mass", traditional: "traditional rite", irregular: "may change", solemn: "solemn",
  };
  const LANGS_EN = { hu: "Hungarian", de: "German", en: "English", la: "Latin", sk: "Slovak", hr: "Croatian", ro: "Romanian", pl: "Polish", it: "Italian",
    fr: "French", es: "Spanish", uk: "Ukrainian", ru: "Russian", el: "Greek", cu: "Church Slavonic", rue: "Rusyn", sl: "Slovene", pt: "Portuguese",
    tl: "Tagalog", rom: "Romani", cs: "Czech", sr: "Serbian" };
  const tagLabel = (t, lang) => lang === "en"
    ? t.startsWith("lang:") ? "in " + (LANGS_EN[t.slice(5)] || t.slice(5)) : TAGS_EN[t] || t
    : t.startsWith("lang:") ? (LANGS[t.slice(5)] || t.slice(5)) + " nyelvű" : TAGS[t] || t;

  root.LitCal = { inValid, weekOk, everyOk, nextDate, mdOf, easter, adventStart, inAdvent, isSummerTime, nextClockChange, FEASTS, FEAST_GROUPS, FEAST_BY_KEY, feastsOn, isHoliday, isGroup, nextFeastDate, inChristmas, ymd, addDays,
    PERIOD_INFO, inPeriod, TAGS, LANGS, TAGS_EN, LANGS_EN, tagLabel,
    MONTHS, MONTH_DAYS, OWN_FEASTS_MAX, isOwnKey, mdOk, ownFeastsOn, nextOwnFeastDate, newOwnKey };
})(typeof window !== "undefined" ? window : globalThis);

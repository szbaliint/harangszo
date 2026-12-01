"use strict";
/* The language of the public pages (index.html, rolunk.html, jogi.html): Hungarian or English. Loaded in <head>, before
   anything is drawn, so a page never flashes in the other language.
   The choice: ?lang=hu|en in the address (a shared link; it also becomes the saved choice), else the visitor's saved
   choice (localStorage harangszo.lang, set by a "HU · EN" switch), else the browser's language: Hungarian for a
   Hungarian browser, English for any other. It sets <html lang>; CSS shows the [data-l] blocks of that language (the
   reading pages) and app.js draws the app with its T dictionary.
   A switch is a pair of links, <a href="?lang=en" data-setlang="en">EN</a>: without script they open the page in that
   language; with it the page changes in place, the current one gets aria-current, and "langchange" fires on window.
   The parish portal and admin stay Hungarian and do not load this. */
(function (w) {
  const KEY = "harangszo.lang", LANGS = ["hu", "en"], doc = w.document, root = doc.documentElement;
  const saved = () => { try { return w.localStorage.getItem(KEY); } catch (e) { return null; } };
  const save = l => { try { w.localStorage.setItem(KEY, l); } catch (e) { } };
  const param = () => { try { return new URLSearchParams(w.location.search).get("lang"); } catch (e) { return null; } };
  const browser = () => /^hu(-|$)/i.test(w.navigator.language || "") ? "hu" : "en";
  let lang = (() => {
    const p = param(); if (LANGS.includes(p)) { save(p); return p; }
    const s = saved(); return LANGS.includes(s) ? s : browser();
  })();

  // <title data-en="…">: the page's English title (the Hungarian one is the element's own text).
  const title = () => {
    const t = doc.querySelector("title[data-en]"); if (!t) return;
    if (!t.dataset.hu) t.dataset.hu = t.textContent;
    doc.title = lang === "en" ? t.dataset.en : t.dataset.hu;
  };
  // The switches: the current language is marked (aria-current), the other is a link to it.
  const marks = () => doc.querySelectorAll("[data-setlang]").forEach(a => {
    if (a.dataset.setlang === lang) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
  });
  const apply = () => { root.lang = lang; title(); marks(); };
  apply();
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", apply);

  function set(l) {
    if (!LANGS.includes(l) || l === lang) return;
    lang = l; save(l); apply();
    // A ?lang= in the address follows the choice, so a reload keeps it.
    if (param()) try { const u = new URL(w.location.href); u.searchParams.set("lang", l); w.history.replaceState(w.history.state, "", u); } catch (e) { }
    w.dispatchEvent(new CustomEvent("langchange", { detail: l }));
  }
  doc.addEventListener("click", e => {
    const a = e.target.closest && e.target.closest("a[data-setlang]");
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); set(a.dataset.setlang);
  });
  w.Lang = { get: () => lang, set };
})(window);

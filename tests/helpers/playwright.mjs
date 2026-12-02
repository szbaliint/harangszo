// Playwright is installed globally (no project dependencies). Resolve it locally first, then from `npm root -g`.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import path from "node:path";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); }
catch (_) { pw = require(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright")); }

export const { devices } = pw;
// The public pages speak the browser's language (lang.js: Hungarian for a Hungarian browser, English for any other),
// and Playwright's browser is en-US. So a context or page is a Hungarian browser unless the test names another locale.
export const chromium = {
  name: () => pw.chromium.name(),
  async launch(...args) {
    const browser = await pw.chromium.launch(...args);
    const newContext = browser.newContext.bind(browser), newPage = browser.newPage.bind(browser);
    browser.newContext = (o = {}) => newContext({ locale: "hu-HU", ...o });
    browser.newPage = (o = {}) => newPage({ locale: "hu-HU", ...o });
    return browser;
  },
};

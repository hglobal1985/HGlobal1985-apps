import { createRequire } from "node:module"; import { readFileSync } from "node:fs";
export const { chromium } = createRequire("/home/user/HGlobal1985-apps/apps/app/tests/live/lib.mjs")("playwright");
export const IDS = ["nya", "nyb", "nyc", "cna", "cnb", "cnc"]; export const base = (id) => `http://localhost:${8971 + IDS.indexOf(id)}`;
const js = ["lib.js", "s1.js", "s2.js"].map((f) => readFileSync(f, "utf8")).join("\n");
const fonts = readFileSync("fonts.css", "utf8").replaceAll("url(f/", "url(/__f/");
export async function wear(b, id) { const c = await b.newContext({ serviceWorkers: "block" }); const p = await c.newPage(); await p.goto(`${base(id)}/dev/login?as=super&back=/me`); const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); const s = await p.evaluate(async (change) => (await fetch("/api/v3/admin/settings/festivals", { method: "PUT", headers: { "content-type": "application/json", "x-hg": "1" }, body: JSON.stringify({ change }) })).status, { list: [{ id: "look", title: "試穿", skin: id, on: true, when: { how: "once", from: day(-2), to: day(2) } }] }); await c.close(); if (s !== 200) throw new Error("排不上 " + s); await new Promise((r) => setTimeout(r, 6000)); }
export async function phone(b, id, slow = 1) {
  const c = await b.newContext({ permissions: ["notifications"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "zh-TW", serviceWorkers: "block" }); const p = await c.newPage();
  await p.route("**/__f/*", (r) => r.fulfill({ body: readFileSync("f/" + r.request().url().split("/").pop()), contentType: "font/ttf" }));
  await p.route(/ytimg\.com/, (r) => { const n = [...r.request().url()].reduce((a, c) => a + c.charCodeAt(0), 0) % 4; return r.fulfill({ body: readFileSync(`f/demo${n}.jpg`), contentType: "image/jpeg" }); });
  await p.route(/youtube-nocookie|youtube\.com|googleapis|google\.com/, (r) => r.abort());
  p.on("pageerror", (e) => console.log(id, "錯", e.message.slice(0, 160)));
  await p.addInitScript({ content: `(() => { ${js}\n const F = ${JSON.stringify(fonts)}; const go = () => { const s = document.createElement("style"); s.textContent = F; document.head.append(s); [["Serif9","新"],["Serif7","新"],["Round9","新"],["Round7","新"],["Baloo7","2"],["Cinzel6","2"],["Brush","春福吉"]].forEach(([f, x]) => document.fonts.load("20px " + f, x)); }; document.head ? go() : document.addEventListener("DOMContentLoaded", go); })()` });
  await p.addInitScript(() => { try { Object.defineProperty(Notification, "permission", { get: () => "granted" }); } catch {} const s = document.createElement("style"); s.textContent = ".ld,[data-hint]{}"; });
  if (slow > 1) await p.addInitScript((S) => { const P = performance, n0 = P.now.bind(P), r = window.requestAnimationFrame.bind(window), st = window.setTimeout.bind(window), si = window.setInterval.bind(window); P.now = () => n0() / S; window.requestAnimationFrame = (f) => r((t) => f(t / S)); window.setTimeout = (f, d = 0, ...a) => st(f, d * S, ...a); window.setInterval = (f, d = 0, ...a) => si(f, d * S, ...a); document.addEventListener("play", (e) => (e.target.playbackRate = 1 / S), true); }, slow);
  return p;
}

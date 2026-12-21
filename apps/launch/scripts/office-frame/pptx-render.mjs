/* global document, DOMParser */
// 寰宇行動大學：自己寫的簡報（.pptx）顯示程式（杜杜龍 2026-12-17：外掛套件遇到大檔會卡死，改成自己寫）。
// 只用 jszip 解壓縮；一頁一頁畫、每頁之間讓出執行緒，所以不會卡死；任何一頁出錯只影響那一頁。
// 畫得出來的：背景（純色／漸層／圖片）、圖片、文字方塊（大小、粗斜體、顏色、對齊、項目符號）、基本圖形、線條、群組、表格、版面與母片上的圖文。
// 畫不出來的（直接略過）：圖表、SmartArt、影片聲音、動畫與轉場特效、藝術字效果。
import JSZip from "jszip";

const EMU = 9525; // 一個像素＝9525 EMU
const PT = 96 / 72; // 一點＝幾像素
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", webp: "image/webp", svg: "image/svg+xml" };
const FONT_FALLBACK = '"Noto Sans TC","PingFang TC","Microsoft JhengHei","Heiti TC",system-ui,sans-serif';

// ---------- 讀 XML 的小工具（只看標籤名稱，不管命名空間） ----------
const kids = (el, name) => (el ? [...el.children].filter((c) => !name || c.localName === name) : []);
const kid = (el, ...path) => {
  let cur = el;
  for (const name of path) {
    if (!cur) return null;
    cur = [...cur.children].find((c) => c.localName === name) ?? null;
  }
  return cur;
};
const num = (el, attr, fallback = 0) => {
  const v = el?.getAttribute(attr);
  const n = v == null ? NaN : Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const relAttr = (el, name) => el?.getAttribute(`r:${name}`) ?? [...(el?.attributes ?? [])].find((a) => a.localName === name && a.name !== name)?.value ?? null;
const dirOf = (p) => p.slice(0, p.lastIndexOf("/") + 1);
/** 把「相對於某個檔案」的路徑換成壓縮檔裡的完整路徑。 */
function resolve(base, target) {
  if (target.startsWith("/")) return target.slice(1);
  const out = dirOf(base).split("/").filter(Boolean);
  for (const seg of target.split("/")) {
    if (seg === "..") out.pop();
    else if (seg !== "." && seg) out.push(seg);
  }
  return out.join("/");
}

// ---------- 顏色 ----------
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const hexRgb = (h) => [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
const PRESET = { black: "000000", white: "FFFFFF", red: "FF0000", green: "008000", blue: "0000FF", yellow: "FFFF00", gray: "808080", grey: "808080", orange: "FFA500", purple: "800080" };

class Deck {
  constructor(zip) {
    this.zip = zip;
    this.xmlCache = new Map();
    this.relCache = new Map();
    this.urlCache = new Map();
    this.urls = [];
  }
  async xml(path) {
    if (this.xmlCache.has(path)) return this.xmlCache.get(path);
    const f = this.zip.file(path);
    const doc = f ? new DOMParser().parseFromString(await f.async("string"), "application/xml") : null;
    const root = doc && !doc.getElementsByTagName("parsererror").length ? doc.documentElement : null;
    this.xmlCache.set(path, root);
    return root;
  }
  /** 某個檔案的關聯表：編號 → { target, type, external }。 */
  async rels(path) {
    if (this.relCache.has(path)) return this.relCache.get(path);
    const map = new Map();
    const root = await this.xml(`${dirOf(path)}_rels/${path.slice(path.lastIndexOf("/") + 1)}.rels`);
    for (const r of kids(root, "Relationship")) {
      const external = r.getAttribute("TargetMode") === "External";
      const target = r.getAttribute("Target") ?? "";
      map.set(r.getAttribute("Id"), { target: external ? target : resolve(path, target), type: (r.getAttribute("Type") ?? "").split("/").pop(), external });
    }
    this.relCache.set(path, map);
    return map;
  }
  /** 壓縮檔裡的圖片 → 可以顯示的網址（瀏覽器看不懂的格式、空檔案＝null）。 */
  async image(path) {
    if (this.urlCache.has(path)) return this.urlCache.get(path);
    let url = null;
    const mime = MIME[(path.split(".").pop() ?? "").toLowerCase()];
    const f = mime ? this.zip.file(path) : null;
    if (f) {
      const bytes = await f.async("uint8array");
      if (bytes.length > 0) {
        url = URL.createObjectURL(new Blob([bytes], { type: mime }));
        this.urls.push(url);
      }
    }
    this.urlCache.set(path, url);
    return url;
  }
  free() {
    for (const u of this.urls) URL.revokeObjectURL(u);
    this.urls = [];
    this.urlCache.clear();
  }
}

/** 一頁的佈景：主題色、色彩對應、主題字型。 */
function themeOf(themeRoot, masterRoot) {
  const colors = {};
  for (const c of kids(kid(themeRoot, "themeElements", "clrScheme"))) {
    const v = kid(c, "srgbClr")?.getAttribute("val") ?? kid(c, "sysClr")?.getAttribute("lastClr");
    if (v) colors[c.localName] = v;
  }
  const map = { bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2" };
  const cm = kid(masterRoot, "clrMap");
  if (cm) for (const a of cm.attributes) map[a.name] = a.value;
  const fs = kid(themeRoot, "themeElements", "fontScheme");
  const face = (which, tag) => kid(fs, which, tag)?.getAttribute("typeface") || "";
  return { colors, map, fonts: { "+mj-lt": face("majorFont", "latin"), "+mn-lt": face("minorFont", "latin"), "+mj-ea": face("majorFont", "ea"), "+mn-ea": face("minorFont", "ea") } };
}

/** 讀顏色元素（solidFill 裡面那種）→ CSS 顏色。phClr＝圖形樣式指定的顏色。 */
function colorOf(holder, th, phClr) {
  const el = kids(holder).find((c) => /Clr$/.test(c.localName));
  if (!el) return null;
  let hex = null;
  if (el.localName === "srgbClr") hex = el.getAttribute("val");
  else if (el.localName === "sysClr") hex = el.getAttribute("lastClr") ?? "000000";
  else if (el.localName === "prstClr") hex = PRESET[el.getAttribute("val")] ?? "000000";
  else if (el.localName === "schemeClr") {
    const v = el.getAttribute("val");
    if (v === "phClr") {
      if (!phClr) return null;
      const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(phClr);
      hex = m ? [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("") : null;
    } else hex = th.colors[th.map[v] ?? v] ?? null;
  }
  if (!hex) return null;
  let [r, g, b] = hexRgb(hex);
  let alpha = 1;
  for (const mod of kids(el)) {
    const v = num(mod, "val", 100000) / 100000;
    const each = (fn) => ([r, g, b] = [r, g, b].map((x) => clamp(Math.round(fn(x)), 0, 255)));
    if (mod.localName === "lumMod" || mod.localName === "shade") each((x) => x * v);
    else if (mod.localName === "lumOff") each((x) => x + 255 * v);
    else if (mod.localName === "tint") each((x) => x * v + 255 * (1 - v));
    else if (mod.localName === "alpha") alpha = v;
  }
  return alpha < 1 ? `rgba(${r},${g},${b},${Math.round(alpha * 100) / 100})` : `rgb(${r},${g},${b})`;
}

/** 填滿（純色／漸層）→ CSS background；圖片填滿另外處理。沒有或「無填滿」＝null。 */
function fillCss(pr, th, phClr) {
  if (!pr || kid(pr, "noFill")) return null;
  const solid = kid(pr, "solidFill");
  if (solid) return colorOf(solid, th, phClr);
  const grad = kid(pr, "gradFill");
  if (grad) {
    const stops = kids(kid(grad, "gsLst"), "gs").map((g) => `${colorOf(g, th, phClr) ?? "#888"} ${Math.round(num(g, "pos") / 1000)}%`);
    if (!stops.length) return null;
    const ang = num(kid(grad, "lin"), "ang", 5400000) / 60000 + 90;
    return stops.length === 1 ? stops[0].split(" ")[0] : `linear-gradient(${ang}deg,${stops.join(",")})`;
  }
  return null;
}

// ---------- 位置 ----------
/** 群組的座標換算：把子圖形的位置換成投影片上的位置。 */
const IDENT = { x: (v) => v, y: (v) => v, sx: 1, sy: 1 };
function groupMap(parent, xfrm) {
  const off = kid(xfrm, "off");
  const ext = kid(xfrm, "ext");
  const chOff = kid(xfrm, "chOff") ?? off;
  const chExt = kid(xfrm, "chExt") ?? ext;
  const sx = (num(ext, "cx") / (num(chExt, "cx") || 1)) * parent.sx || parent.sx;
  const sy = (num(ext, "cy") / (num(chExt, "cy") || 1)) * parent.sy || parent.sy;
  const ox = parent.x(num(off, "x"));
  const oy = parent.y(num(off, "y"));
  return { x: (v) => ox + (v - num(chOff, "x")) * sx, y: (v) => oy + (v - num(chOff, "y")) * sy, sx, sy };
}
function boxOf(xfrm, map) {
  const off = kid(xfrm, "off");
  const ext = kid(xfrm, "ext");
  if (!off || !ext) return null;
  return { x: map.x(num(off, "x")) / EMU, y: map.y(num(off, "y")) / EMU, w: (num(ext, "cx") * map.sx) / EMU, h: (num(ext, "cy") * map.sy) / EMU, rot: num(xfrm, "rot") / 60000, flipH: xfrm.getAttribute("flipH") === "1", flipV: xfrm.getAttribute("flipV") === "1" };
}
function place(el, b) {
  const s = el.style;
  s.position = "absolute";
  s.left = `${b.x}px`;
  s.top = `${b.y}px`;
  s.width = `${Math.max(0, b.w)}px`;
  s.height = `${Math.max(0, b.h)}px`;
  if (b.rot) s.transform = `rotate(${b.rot}deg)`;
}
const div = (css) => {
  const d = document.createElement("div");
  if (css) d.style.cssText = css;
  return d;
};

// ---------- 佔位符（標題、內文…）往版面、母片找 ----------
const phOf = (sp) => kid(sp, "nvSpPr", "nvPr", "ph") ?? kid(sp, "nvPicPr", "nvPr", "ph") ?? kid(sp, "nvGraphicFramePr", "nvPr", "ph");
const phKind = (t) => (t === "ctrTitle" || t === "title" ? "title" : t === "dt" || t === "ftr" || t === "sldNum" ? t : "body");
function findPh(root, ph, strict) {
  if (!root || !ph) return null;
  const type = ph.getAttribute("type") ?? "body";
  const idx = ph.getAttribute("idx");
  const all = kids(kid(root, "cSld", "spTree"), "sp").filter((s) => phOf(s));
  const sameIdx = idx != null ? all.find((s) => phOf(s).getAttribute("idx") === idx) : null;
  if (sameIdx && (!strict || phKind(phOf(sameIdx).getAttribute("type") ?? "body") === phKind(type))) return sameIdx;
  const sameType = all.find((s) => (phOf(s).getAttribute("type") ?? "body") === type);
  if (sameType) return sameType;
  return strict ? (all.find((s) => phKind(phOf(s).getAttribute("type") ?? "body") === phKind(type)) ?? null) : null;
}

// ---------- 文字 ----------
/** 從最近到最遠依序找某一層的段落設定（lvlNpPr）。 */
function levelChain(ctx, sp, lvl) {
  const tag = `lvl${lvl + 1}pPr`;
  const out = [];
  const push = (el) => el && out.push(el);
  push(kid(sp, "txBody", "lstStyle", tag));
  for (const p of ctx.inherit ?? []) push(kid(p, "txBody", "lstStyle", tag));
  const ts = kid(ctx.master, "txStyles");
  push(kid(ts, ctx.kind === "title" ? "titleStyle" : ctx.kind === "body" ? "bodyStyle" : "otherStyle", tag));
  if (ctx.kind !== "other") push(kid(ts, "otherStyle", tag));
  push(kid(ctx.presDefaults, tag));
  return out;
}
const firstAttr = (els, attr) => {
  for (const e of els) {
    const v = e?.getAttribute(attr);
    if (v != null) return v;
  }
  return null;
};
function fontFamily(rprs, th) {
  const pick = (tag) => {
    for (const r of rprs) {
      const f = kid(r, tag)?.getAttribute("typeface");
      if (f) return th.fonts[f] ?? (f.startsWith("+") ? "" : f);
    }
    return "";
  };
  const list = [pick("latin"), pick("ea")].filter(Boolean).map((f) => `"${f.replace(/["\\]/g, "")}"`);
  return [...list, FONT_FALLBACK].join(",");
}
const spacing = (el, fontPx) => {
  const pct = kid(el, "spcPct");
  if (pct) return (num(pct, "val") / 100000) * fontPx * 1.2;
  const pts = kid(el, "spcPts");
  return pts ? (num(pts, "val") / 100) * PT : 0;
};

/** 把一個文字方塊（txBody）畫進 box。ctx：{ th, master, kind, inherit, presDefaults, rels, styleColor, scaleDefault } */
function drawText(box, sp, txBody, ctx) {
  if (!txBody) return;
  const bodyPrs = [kid(txBody, "bodyPr"), ...(ctx.inherit ?? []).map((p) => kid(p, "txBody", "bodyPr"))].filter(Boolean);
  const ins = (a, d) => Number(firstAttr(bodyPrs, a) ?? d) / EMU;
  const anchor = firstAttr(bodyPrs, "anchor") ?? "t";
  const fit = bodyPrs.map((b) => kid(b, "normAutofit")).find(Boolean);
  const fontScale = num(fit, "fontScale", 100000) / 100000;
  const lineCut = num(fit, "lnSpcReduction", 0) / 100000;
  const nowrap = firstAttr(bodyPrs, "wrap") === "none";
  const s = box.style;
  s.display = "flex";
  s.flexDirection = "column";
  s.justifyContent = anchor === "ctr" ? "center" : anchor === "b" ? "flex-end" : "flex-start";
  s.boxSizing = "border-box";
  s.padding = `${ins("tIns", 45720)}px ${ins("rIns", 91440)}px ${ins("bIns", 45720)}px ${ins("lIns", 91440)}px`;
  let auto = 0;
  for (const p of kids(txBody, "p")) {
    const pPr = kid(p, "pPr");
    const lvl = clamp(num(pPr, "lvl", 0), 0, 8);
    const chain = [pPr, ...levelChain(ctx, sp, lvl)].filter(Boolean);
    const defR = chain.map((c) => (c === pPr ? null : kid(c, "defRPr"))).filter(Boolean);
    const baseSz = (Number(firstAttr(defR, "sz") ?? 1800) / 100) * PT * fontScale;
    const row = div("margin:0;min-height:1em;");
    const align = firstAttr(chain, "algn") ?? "l";
    row.style.textAlign = align === "ctr" ? "center" : align === "r" ? "right" : align === "just" ? "justify" : "left";
    if (nowrap) row.style.whiteSpace = "nowrap";
    else {
      row.style.whiteSpace = "pre-wrap";
      row.style.overflowWrap = "anywhere";
    }
    const lnSpc = chain.map((c) => kid(c, "lnSpc")).find(Boolean);
    const lnPct = kid(lnSpc, "spcPct");
    row.style.lineHeight = lnPct ? String(Math.max(0.6, (num(lnPct, "val") / 100000 - lineCut) * 1.2)) : kid(lnSpc, "spcPts") ? `${(num(kid(lnSpc, "spcPts"), "val") / 100) * PT}px` : String(1.2 * (1 - lineCut));
    const bef = chain.map((c) => kid(c, "spcBef")).find(Boolean);
    const aft = chain.map((c) => kid(c, "spcAft")).find(Boolean);
    if (bef) row.style.marginTop = `${spacing(bef, baseSz)}px`;
    if (aft) row.style.marginBottom = `${spacing(aft, baseSz)}px`;
    const marL = Number(firstAttr(chain, "marL") ?? 0) / EMU;
    const indent = Number(firstAttr(chain, "indent") ?? 0) / EMU;
    // 項目符號：最近的設定說了算（buNone＝不要）
    const buEl = chain.map((c) => kids(c).find((k) => k.localName === "buNone" || k.localName === "buChar" || k.localName === "buAutoNum")).find(Boolean);
    const runs = kids(p).filter((k) => k.localName === "r" || k.localName === "br" || k.localName === "fld");
    const hasText = runs.some((r) => r.localName !== "br" && (kid(r, "t")?.textContent ?? "") !== "");
    let bullet = "";
    if (buEl && hasText && buEl.localName === "buChar") bullet = buEl.getAttribute("char") ?? "•";
    else if (buEl && hasText && buEl.localName === "buAutoNum") bullet = `${++auto}.`;
    if (!buEl || buEl.localName !== "buAutoNum") auto = buEl?.localName === "buAutoNum" ? auto : 0;
    if (/^[\uF000-\uF0FF]$/.test(bullet) || bullet === "§" || bullet === "n" || bullet === "l" || bullet === "u" || bullet === "Ø" || bullet === "ü") bullet = "•"; // 符號字型的項目符號，手機上沒有那個字型，統一用圓點
    row.style.paddingLeft = `${Math.max(0, marL)}px`;
    if (bullet) {
      row.style.textIndent = `${Math.min(0, indent)}px`;
      const b = document.createElement("span");
      b.textContent = bullet;
      b.style.cssText = `display:inline-block;text-indent:0;min-width:${Math.max(0, -indent)}px;font-size:${baseSz}px;`;
      const buClr = chain.map((c) => kid(c, "buClr")).find(Boolean);
      const firstRun = kid(runs.find((r) => r.localName === "r"), "rPr");
      b.style.color = (buClr && colorOf(buClr, ctx.th)) || textColor(defR, ctx, firstRun) || "";
      row.append(b);
    } else if (indent > 0) row.style.textIndent = `${indent}px`;
    const styleRun = (el, rPr) => {
      const rprs = [rPr, ...defR].filter(Boolean);
      const sz = rPr?.getAttribute("sz") ? (Number(rPr.getAttribute("sz")) / 100) * PT * fontScale : baseSz;
      const st = el.style;
      st.fontSize = `${Math.round(sz * 100) / 100}px`;
      const on = (a) => {
        const v = firstAttr(rprs, a);
        return v === "1" || v === "true";
      };
      const spc = Number(firstAttr(rprs, "spc") ?? 0);
      if (spc) st.letterSpacing = `${Math.round((spc / 100) * PT * fontScale * 100) / 100}px`; // 字距（負數＝字靠緊；沒照做會多換行）
      if (on("b")) st.fontWeight = "700";
      if (on("i")) st.fontStyle = "italic";
      const u = firstAttr(rprs, "u");
      const strike = firstAttr(rprs, "strike");
      const deco = [u && u !== "none" ? "underline" : "", strike && strike !== "noStrike" ? "line-through" : ""].filter(Boolean).join(" ");
      if (deco) st.textDecoration = deco;
      const c = textColor(defR, ctx, rPr);
      if (c) st.color = c;
      st.fontFamily = fontFamily(rprs, ctx.th);
      const base = Number(rPr?.getAttribute("baseline") ?? 0);
      if (base) {
        st.verticalAlign = base > 0 ? "super" : "sub";
        st.fontSize = `${sz * 0.65}px`;
      }
      const cap = firstAttr(rprs, "cap");
      if (cap === "all") st.textTransform = "uppercase";
    };
    if (!runs.length) {
      const sp0 = document.createElement("span");
      styleRun(sp0, kid(p, "endParaRPr"));
      sp0.textContent = "\u200b";
      row.append(sp0);
    }
    for (const r of runs) {
      if (r.localName === "br") {
        row.append(document.createElement("br"));
        continue;
      }
      const rPr = kid(r, "rPr");
      const link = relAttr(kid(rPr, "hlinkClick"), "id");
      const href = link ? ctx.rels.get(link) : null;
      const safe = !!href?.external && /^https?:\/\//i.test(href.target); // 只留一般網址的連結
      const el = document.createElement(safe ? "a" : "span");
      if (safe) {
        el.setAttribute("href", href.target);
        el.setAttribute("target", "_blank");
        el.setAttribute("rel", "noopener noreferrer");
      }
      styleRun(el, rPr);
      el.textContent = kid(r, "t")?.textContent ?? "";
      row.append(el);
    }
    box.append(row);
  }
}
/** 文字顏色的優先順序：這段文字自己的設定 → 圖形樣式指定的顏色（例如藍底圖形的白字）→ 版面／母片的預設。 */
function textColor(rprs, ctx, own) {
  const of = (r) => {
    const f = kid(r, "solidFill");
    return (f && colorOf(f, ctx.th)) || null;
  };
  const mine = own ? of(own) : null;
  if (mine) return mine;
  if (ctx.styleColor) return ctx.styleColor;
  for (const r of rprs) {
    const c = of(r);
    if (c) return c;
  }
  return null;
}

// ---------- 各種圖形 ----------
function lineOf(spPr, style, th) {
  const ln = kid(spPr, "ln");
  if (ln && kid(ln, "noFill")) return null;
  const refClr = kid(style, "lnRef");
  const fromStyle = refClr && num(refClr, "idx") > 0 ? colorOf(refClr, th) : null;
  const own = ln ? kid(ln, "solidFill") : null;
  const color = (own && colorOf(own, th, fromStyle)) || fromStyle;
  if (!color) return null;
  const w = Math.max(1, num(ln, "w", 9525) / EMU);
  const dash = kid(ln, "prstDash")?.getAttribute("val");
  return { color, w, style: dash && dash !== "solid" ? (dash.includes("dot") && !dash.includes("ash") ? "dotted" : "dashed") : "solid" };
}
const SVG = "http://www.w3.org/2000/svg";
function drawLine(b, line) {
  const svg = document.createElementNS(SVG, "svg");
  const pad = line.w;
  svg.setAttribute("width", String(b.w + pad * 2));
  svg.setAttribute("height", String(b.h + pad * 2));
  svg.style.cssText = `position:absolute;left:${b.x - pad}px;top:${b.y - pad}px;overflow:visible;pointer-events:none;${b.rot ? `transform:rotate(${b.rot}deg);` : ""}`;
  const l = document.createElementNS(SVG, "line");
  const [x1, x2] = b.flipH ? [b.w, 0] : [0, b.w];
  const [y1, y2] = b.flipV ? [b.h, 0] : [0, b.h];
  l.setAttribute("x1", String(x1 + pad));
  l.setAttribute("y1", String(y1 + pad));
  l.setAttribute("x2", String(x2 + pad));
  l.setAttribute("y2", String(y2 + pad));
  l.setAttribute("stroke", line.color);
  l.setAttribute("stroke-width", String(line.w));
  if (line.style !== "solid") l.setAttribute("stroke-dasharray", line.style === "dotted" ? `${line.w} ${line.w * 2}` : `${line.w * 4} ${line.w * 3}`);
  svg.append(l);
  return svg;
}

/**
 * 圓角類圖形的圓角大小（CSS border-radius；不用圓角就回傳 ""）。
 * 杜杜龍 2026-12-18「移除圓角矩形的每一頁的外框…直接呈現一般正常的矩形框」：
 * 1. 蓋滿整頁（寬高都佔投影片九成以上）的圖或框＝每一頁的外框，一律畫成直角。
 * 2. 其他圓角圖形照檔案裡設定的圓角大小（adj）畫；以前不管檔案怎麼設都畫成很圓（短邊的 16.67%）。
 * others＝名稱裡有 round 但不在下面清單的圖形（例如圓角對話框）要不要也給預設圓角。
 */
function roundCss(spPr, geom, b, host, others) {
  if (!geom || !/round/i.test(geom)) return "";
  const W = parseFloat(host?.style?.width) || 0;
  const H = parseFloat(host?.style?.height) || 0;
  if (W && H && b.w >= W * 0.9 && b.h >= H * 0.9) return "";
  const gd = new Map(kids(kid(spPr, "prstGeom", "avLst"), "gd").map((g) => [g.getAttribute("name"), Number((g.getAttribute("fmla") ?? "").replace(/^val\s+/, ""))]));
  const side = Math.min(b.w, b.h);
  const adj = (name, dflt) => {
    const v = gd.get(name);
    return `${Math.round((clamp(Number.isFinite(v) ? v : dflt, 0, 50000) / 100000) * side * 100) / 100}px`;
  };
  // 四個值的順序：左上、右上、右下、左下
  if (geom === "roundRect") return adj("adj", 16667);
  if (geom === "round1Rect") return `0 ${adj("adj", 16667)} 0 0`;
  if (geom === "round2SameRect") return `${adj("adj1", 16667)} ${adj("adj1", 16667)} ${adj("adj2", 0)} ${adj("adj2", 0)}`;
  if (geom === "round2DiagRect") return `${adj("adj1", 16667)} ${adj("adj2", 0)} ${adj("adj1", 16667)} ${adj("adj2", 0)}`;
  if (geom === "snipRoundRect") return `${adj("adj1", 16667)} 0 0 0`;
  return others ? `${side * 0.1667}px` : "";
}

async function drawPic(deck, host, pic, map, rels, inheritBox) {
  const b = boxOf(kid(pic, "spPr", "xfrm"), map) ?? inheritBox;
  if (!b) return;
  const blipFill = kid(pic, "blipFill");
  const id = relAttr(kid(blipFill, "blip"), "embed");
  const rel = id ? rels.get(id) : null;
  const url = rel && !rel.external ? await deck.image(rel.target) : null;
  if (!url) return;
  const wrap = div("overflow:hidden;");
  place(wrap, b);
  const geom = kid(pic, "spPr", "prstGeom")?.getAttribute("prst");
  if (geom === "ellipse") wrap.style.borderRadius = "50%";
  else wrap.style.borderRadius = roundCss(kid(pic, "spPr"), geom, b, host, false);
  const img = document.createElement("img");
  img.src = url;
  img.alt = "";
  img.loading = "lazy";
  img.decoding = "async";
  img.draggable = false;
  const sr = kid(blipFill, "srcRect");
  const l = num(sr, "l") / 100000;
  const t = num(sr, "t") / 100000;
  const r = num(sr, "r") / 100000;
  const bt = num(sr, "b") / 100000;
  const kw = 1 - l - r > 0.01 ? 1 - l - r : 1;
  const kh = 1 - t - bt > 0.01 ? 1 - t - bt : 1;
  img.style.cssText = `position:absolute;left:${(-l / kw) * b.w}px;top:${(-t / kh) * b.h}px;width:${b.w / kw}px;height:${b.h / kh}px;display:block;${b.flipH || b.flipV ? `transform:scale(${b.flipH ? -1 : 1},${b.flipV ? -1 : 1});` : ""}`;
  wrap.append(img);
  host.append(wrap);
}

async function drawShape(deck, host, sp, map, ctx, layer) {
  const ph = phOf(sp);
  // 版面／母片上的佔位符只是「範本提示」，不畫；投影片自己的才畫。
  if (ph && layer !== "slide") return;
  const inherit = ph ? [findPh(ctx.layout, ph, false), findPh(ctx.master, ph, true)].filter(Boolean) : [];
  const spPr = kid(sp, "spPr");
  let b = boxOf(kid(spPr, "xfrm"), map);
  for (const p of inherit) b = b ?? boxOf(kid(p, "spPr", "xfrm"), IDENT);
  if (!b) return;
  const style = kid(sp, "style");
  const geom = kid(spPr, "prstGeom")?.getAttribute("prst") ?? "rect";
  const line = lineOf(spPr, style, ctx.th);
  if (sp.localName === "cxnSp" || geom === "line" || /Connector/.test(geom)) {
    if (line) host.append(drawLine(b, line));
    return;
  }
  const el = div("");
  place(el, b);
  const fillRef = kid(style, "fillRef");
  const styleFill = fillRef && num(fillRef, "idx") > 0 ? colorOf(fillRef, ctx.th) : null;
  const hasOwnFill = spPr && kids(spPr).some((k) => /Fill$/.test(k.localName));
  let bg = hasOwnFill ? fillCss(spPr, ctx.th, styleFill) : null;
  if (!hasOwnFill) for (const p of inherit) bg = bg ?? fillCss(kid(p, "spPr"), ctx.th);
  if (!hasOwnFill && !bg && !ph) bg = styleFill;
  if (bg) el.style.background = bg;
  const blip = kid(spPr, "blipFill", "blip");
  if (blip) {
    const rel = ctx.rels.get(relAttr(blip, "embed"));
    const url = rel && !rel.external ? await deck.image(rel.target) : null;
    if (url) el.style.background = `url("${url}") center/100% 100% no-repeat`;
  }
  if (line) el.style.border = `${line.w}px ${line.style} ${line.color}`;
  if (geom === "ellipse") el.style.borderRadius = "50%";
  else el.style.borderRadius = roundCss(spPr, geom, b, host, true);
  const type = ph?.getAttribute("type") ?? (ph ? "body" : null);
  const kind = !ph ? "other" : phKind(type) === "title" ? "title" : phKind(type) === "body" ? "body" : "other";
  const fontRef = kid(style, "fontRef");
  drawText(el, sp, kid(sp, "txBody"), { ...ctx, kind, inherit, styleColor: fontRef ? colorOf(fontRef, ctx.th) : null });
  host.append(el);
}

function drawTable(host, frame, tbl, map, ctx) {
  const b = boxOf(kid(frame, "xfrm"), map);
  if (!b) return;
  const cols = kids(kid(tbl, "tblGrid"), "gridCol").map((c) => num(c, "w") / EMU);
  const total = cols.reduce((a, c) => a + c, 0) || 1;
  const k = b.w / total;
  const table = document.createElement("table");
  table.style.cssText = `position:absolute;left:${b.x}px;top:${b.y}px;width:${b.w}px;border-collapse:collapse;table-layout:fixed;`;
  const cg = document.createElement("colgroup");
  for (const w of cols) {
    const c = document.createElement("col");
    c.style.width = `${w * k}px`;
    cg.append(c);
  }
  table.append(cg);
  const tblPr = kid(tbl, "tblPr");
  const firstRow = tblPr?.getAttribute("firstRow") === "1";
  const band = tblPr?.getAttribute("bandRow") === "1";
  const accent = ctx.th.colors.accent1 ? `#${ctx.th.colors.accent1}` : "#4472c4";
  kids(tbl, "tr").forEach((tr, ri) => {
    const row = document.createElement("tr");
    row.style.height = `${(num(tr, "h") / EMU) * map.sy}px`;
    for (const tc of kids(tr, "tc")) {
      if (tc.getAttribute("hMerge") === "1" || tc.getAttribute("vMerge") === "1") continue;
      const td = document.createElement("td");
      const gs = num(tc, "gridSpan", 1);
      const rs = num(tc, "rowSpan", 1);
      if (gs > 1) td.colSpan = gs;
      if (rs > 1) td.rowSpan = rs;
      const tcPr = kid(tc, "tcPr");
      const own = fillCss(tcPr, ctx.th);
      const head = firstRow && ri === 0;
      td.style.cssText = `border:1px solid ${head && !own ? accent : "#bfc4c9"};padding:0;vertical-align:${tcPr?.getAttribute("anchor") === "ctr" ? "middle" : tcPr?.getAttribute("anchor") === "b" ? "bottom" : "top"};background:${own ?? (head ? accent : band && ri % 2 === (firstRow ? 1 : 0) ? "#eef1f5" : "#fff")};`;
      for (const [side, tag] of [["Left", "lnL"], ["Right", "lnR"], ["Top", "lnT"], ["Bottom", "lnB"]]) {
        const ln = kid(tcPr, tag);
        if (!ln) continue;
        if (kid(ln, "noFill")) td.style[`border${side}`] = "0";
        else {
          const c = kid(ln, "solidFill") && colorOf(kid(ln, "solidFill"), ctx.th);
          if (c) td.style[`border${side}`] = `${Math.max(1, num(ln, "w", 12700) / EMU)}px solid ${c}`;
        }
      }
      const inner = div("");
      drawText(inner, tc, kid(tc, "txBody"), { ...ctx, kind: "other", inherit: [], styleColor: head && !own ? "#fff" : "#000", tableCell: true });
      if (head && !own) inner.style.fontWeight = "700";
      td.append(inner);
      row.append(td);
    }
    table.append(row);
  });
  host.append(table);
}

async function drawTree(deck, host, tree, map, ctx, layer) {
  for (const el of kids(tree)) {
    try {
      const n = el.localName;
      if (n === "sp" || n === "cxnSp") await drawShape(deck, host, el, map, ctx, layer);
      else if (n === "pic") {
        const ph = phOf(el);
        if (ph && layer !== "slide") continue;
        const lay = ph ? (findPh(ctx.layout, ph, false) ?? findPh(ctx.master, ph, true)) : null;
        await drawPic(deck, host, el, map, ctx.rels, lay ? boxOf(kid(lay, "spPr", "xfrm"), IDENT) : null);
      } else if (n === "grpSp") {
        const x = kid(el, "grpSpPr", "xfrm");
        await drawTree(deck, host, el, x ? groupMap(map, x) : map, ctx, layer);
      } else if (n === "graphicFrame") {
        if (phOf(el) && layer !== "slide") continue;
        const tbl = kid(el, "graphic", "graphicData", "tbl");
        if (tbl) drawTable(host, el, tbl, map, ctx);
      } else if (n === "AlternateContent") {
        // 新版功能的相容寫法：用備用的那一份（通常是一張圖）
        const fb = kid(el, "Fallback") ?? kid(el, "Choice");
        if (fb) await drawTree(deck, host, fb, map, ctx, layer);
      }
    } catch {
      /* 單一圖形畫不出來就略過，不影響這一頁其他內容 */
    }
  }
}

async function background(deck, el, roots, th) {
  for (const { root, rels } of roots) {
    const bg = kid(root, "cSld", "bg");
    if (!bg) continue;
    const pr = kid(bg, "bgPr");
    const blip = kid(pr, "blipFill", "blip");
    if (blip) {
      const rel = rels.get(relAttr(blip, "embed"));
      const url = rel && !rel.external ? await deck.image(rel.target) : null;
      if (url) {
        el.style.background = `#fff url("${url}") center/100% 100% no-repeat`;
        return;
      }
    }
    const css = pr ? fillCss(pr, th) : colorOf(kid(bg, "bgRef"), th);
    if (css) {
      el.style.background = css;
      return;
    }
  }
  el.style.background = "#fff";
}

const tick = () => new Promise((r) => setTimeout(r, 0));

/**
 * 把簡報畫進 root。onProgress(第幾頁, 共幾頁)；onFirst()＝第一頁畫好了（外面可以先把「正在排版」收起來）。
 * limit＝最多畫幾頁（小預覽只畫前幾頁）。回傳 { pages, free }；整份讀不了會丟出中文錯誤。
 */
export async function renderPptx(buf, root, { limit = Infinity, onProgress, onFirst } = {}) {
  let zip;
  try {
    zip = await JSZip.loadAsync(buf);
  } catch {
    throw Error("這份簡報的檔案內容讀不出來");
  }
  const deck = new Deck(zip);
  const pres = await deck.xml("ppt/presentation.xml");
  if (!pres) throw Error("這不是可以顯示的簡報檔");
  const presRels = await deck.rels("ppt/presentation.xml");
  const sz = kid(pres, "sldSz");
  const W = num(sz, "cx", 12192000) / EMU;
  const H = num(sz, "cy", 6858000) / EMU;
  const paths = kids(kid(pres, "sldIdLst"), "sldId").map((s) => presRels.get(relAttr(s, "id"))?.target).filter(Boolean);
  if (!paths.length) throw Error("這份簡報裡沒有投影片");
  const presDefaults = kid(pres, "defaultTextStyle");
  const count = Math.min(paths.length, limit);
  const wrap = div(`width:${W}px;padding:8px;box-sizing:content-box;`);
  wrap.className = "hg-pptx";
  root.append(wrap);
  let ok = 0;
  for (let i = 0; i < count; i++) {
    onProgress?.(i + 1, count);
    const page = div(`position:relative;width:${W}px;height:${H}px;overflow:hidden;background:#fff;margin:0 0 8px;box-shadow:0 1px 4px rgba(0,0,0,.25);color:#000;font-family:${FONT_FALLBACK};contain:layout paint;content-visibility:auto;contain-intrinsic-size:${W}px ${H}px;`);
    wrap.append(page);
    try {
      const path = paths[i];
      const slide = await deck.xml(path);
      if (!slide) throw Error("讀不到這一頁");
      const rels = await deck.rels(path);
      const layoutPath = [...rels.values()].find((r) => r.type === "slideLayout")?.target;
      const layout = layoutPath ? await deck.xml(layoutPath) : null;
      const layoutRels = layoutPath ? await deck.rels(layoutPath) : new Map();
      const masterPath = [...layoutRels.values()].find((r) => r.type === "slideMaster")?.target;
      const master = masterPath ? await deck.xml(masterPath) : null;
      const masterRels = masterPath ? await deck.rels(masterPath) : new Map();
      const themePath = [...masterRels.values()].find((r) => r.type === "theme")?.target;
      const th = themeOf(themePath ? await deck.xml(themePath) : null, master);
      // 版面／投影片可以各自覆蓋色彩對應
      for (const r of [layout, slide]) {
        const ov = kid(r, "clrMapOvr", "overrideClrMapping");
        if (ov) for (const a of ov.attributes) th.map[a.name] = a.value;
      }
      const base = { th, master, layout, presDefaults };
      await background(deck, page, [{ root: slide, rels }, { root: layout, rels: layoutRels }, { root: master, rels: masterRels }], th);
      const showMaster = slide.getAttribute("showMasterSp") !== "0";
      if (master && showMaster && layout?.getAttribute("showMasterSp") !== "0") await drawTree(deck, page, kid(master, "cSld", "spTree"), IDENT, { ...base, rels: masterRels }, "master");
      if (layout && showMaster) await drawTree(deck, page, kid(layout, "cSld", "spTree"), IDENT, { ...base, rels: layoutRels }, "layout");
      await drawTree(deck, page, kid(slide, "cSld", "spTree"), IDENT, { ...base, rels }, "slide");
      ok++;
    } catch {
      page.textContent = "";
      const note = div(`position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#5b6560;font-size:${Math.round(W / 28)}px;`);
      note.textContent = `第 ${i + 1} 頁無法顯示`;
      page.append(note);
    }
    if (i === 0) onFirst?.();
    await tick(); // 每畫完一頁讓出執行緒，畫面才不會卡住
  }
  if (!ok) throw Error("這份簡報的每一頁都畫不出來");
  return { pages: paths.length, shown: count, free: () => deck.free() };
}

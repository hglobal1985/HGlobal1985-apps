/**
 * 舊網站算「縮圖設定的簽名」的方法，原樣抄自舊程式（標籤 old-site-final：apps/launch 的 ui-config.ts、core/course-admin.ts）。
 * 欄位的順序、預設值都不可以動：差一個字，簽名就不一樣，搬過來的四千多張縮圖會全部認不得。
 * 舊程式還在的時候 domains/media.mjs 直接用舊的；收起來以後（tools/move/retire.mjs）改用這一份。
 */
const DEFAULTS = {
  enabled: false, widths: [320, 480, 640], height: 0, fit: "scale-down", gravity: "auto", format: "auto", quality: 70, qualityLevel: "", anim: true, metadata: "none", rotate: 0, flip: "",
  blur: 0, sharpen: 0, brightness: 1, contrast: 1, gamma: 1, saturation: 1, background: "", trim: 0, borderWidth: 0, borderColor: "#ffffff", quota: { monthly: 5000, edmPct: 90, albumPct: 70 },
};
const WIDTHS = [240, 320, 480, 640, 800, 960, 1280, 1600];
const pick = (v, allowed, def) => (allowed.includes(v) ? v : def);
const hex = (v, def) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : def);
const n = (v, def, min, max) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
const whole = (...a) => Math.round(n(...a));
const object = (v) => (v && typeof v === "object" ? v : {});

export function normalizeThumb(raw) {
  const d = DEFAULTS;
  const r = object(raw);
  const q = object(r.quota);
  const widths = Array.isArray(r.widths) ? [...new Set(r.widths.filter((x) => WIDTHS.includes(x)))].sort((a, b) => a - b) : d.widths;
  return {
    enabled: r.enabled === true,
    widths: widths.length ? widths : d.widths,
    height: n(r.height, d.height, 0, 3),
    fit: pick(r.fit, ["scale-down", "contain", "cover", "crop", "pad", "squeeze"], d.fit),
    gravity: pick(r.gravity, ["auto", "center", "face", "left", "right", "top", "bottom"], d.gravity),
    format: pick(r.format, ["auto", "avif", "webp", "jpeg", "png"], d.format),
    quality: whole(r.quality, d.quality, 1, 100),
    qualityLevel: pick(r.qualityLevel, ["", "high", "medium-high", "medium-low", "low"], d.qualityLevel),
    anim: r.anim === undefined ? d.anim : r.anim === true,
    metadata: pick(r.metadata, ["none", "keep", "copyright"], d.metadata),
    rotate: pick(r.rotate, [0, 90, 180, 270], d.rotate),
    flip: pick(r.flip, ["", "h", "v", "hv"], d.flip),
    blur: n(r.blur, d.blur, 0, 250),
    sharpen: n(r.sharpen, d.sharpen, 0, 10),
    brightness: n(r.brightness, d.brightness, 0, 4),
    contrast: n(r.contrast, d.contrast, 0, 4),
    gamma: n(r.gamma, d.gamma, 0.1, 4),
    saturation: n(r.saturation, d.saturation, 0, 4),
    background: r.background === "" || r.background === undefined ? "" : hex(r.background, ""),
    trim: whole(r.trim, d.trim, 0, 500),
    borderWidth: whole(r.borderWidth, d.borderWidth, 0, 50),
    borderColor: hex(r.borderColor, d.borderColor),
    quota: { monthly: whole(q.monthly, d.quota.monthly, 100, 1_000_000), edmPct: whole(q.edmPct, d.quota.edmPct, 0, 100), albumPct: whole(q.albumPct, d.quota.albumPct, 0, 100) },
  };
}
export const thumbFormat = (f) => (f === "auto" ? "jpeg" : f);
export function thumbSig(t) {
  let h = 5381;
  for (const ch of JSON.stringify({ ...t, enabled: undefined, avif: undefined })) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return h.toString(36);
}

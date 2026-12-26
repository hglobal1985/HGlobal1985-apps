/** 把舊式模組包成新式的兩支小函式。換頁套件的每個檔都自己帶一份一樣的，打包時改成共用這一份（scripts/one-copy.cjs）。 */
const seen = new WeakMap();
export const one = (x) => (x && x.__esModule ? x : { default: x });
export const all = (x, fresh) => {
  if (!fresh && x && x.__esModule) return x;
  if (x === null || (typeof x !== "object" && typeof x !== "function")) return { default: x };
  if (!fresh && seen.has(x)) return seen.get(x);
  const out = { __proto__: null };
  for (const k in x) {
    if (k === "default" || !Object.prototype.hasOwnProperty.call(x, k)) continue;
    const d = Object.getOwnPropertyDescriptor(x, k);
    if (d && (d.get || d.set)) Object.defineProperty(out, k, d);
    else out[k] = x[k];
  }
  out.default = x;
  if (!fresh) seen.set(x, out);
  return out;
};

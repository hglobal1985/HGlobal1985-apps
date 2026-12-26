/** 看 MP4 的開頭：是不是真的影片、播放資訊在不在最前面（在後面的話，手機要把整支抓完才播得出來）。純計算。 */

/** 走過最外層的每一盒；只看得到開頭也沒關係。 */
function boxes(b: Uint8Array): string[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: string[] = [];
  for (let at = 0; at + 8 <= b.length && out.length < 20; ) {
    const n = v.getUint32(at);
    out.push(String.fromCharCode(...b.subarray(at + 4, at + 8)));
    const size = n === 1 && at + 16 <= b.length ? Number(v.getBigUint64(at + 8)) : n;
    if (size < 8) break;
    at += size;
  }
  return out;
}
export type Mp4Check = "ok" | "not_mp4" | "slow";
export function checkMp4(b: Uint8Array): Mp4Check {
  const all = boxes(b);
  if (all[0] !== "ftyp" || !all.includes("moov")) return all[0] === "ftyp" && all.includes("mdat") ? "slow" : "not_mp4";
  const data = all.indexOf("mdat");
  return data >= 0 && data < all.indexOf("moov") ? "slow" : "ok";
}

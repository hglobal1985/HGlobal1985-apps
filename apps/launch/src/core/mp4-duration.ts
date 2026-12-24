/**
 * 從 MP4／MOV／M4A 檔案讀出長度（秒）、畫面大小、拍攝日期，只讀檔頭的一小段，不必下載整個檔案（杜杜龍 2026-12-16 長度；2026-12-20 加畫面大小與拍攝日期）。
 * 做法：一格一格跳過最外層的區塊找到 moov，再在 moov 裡找 mvhd（裡面記著「時間刻度」和「總長度」）。
 */
import type { Env } from "../d1.ts";
import { pausedNow } from "./guard.ts";

type Read = (offset: number, length: number) => Promise<Uint8Array>;
const u32 = (b: Uint8Array, i: number) => ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
const tag = (b: Uint8Array, i: number) => String.fromCharCode(b[i]!, b[i + 1]!, b[i + 2]!, b[i + 3]!);
const MOOV_MAX = 4 * 1024 * 1024;

/** 影片目錄裡讀得到的資訊（讀不到的欄位是 0／null）。 */
export type Mp4Info = { sec: number; width: number; height: number; /** 拍攝（建立）日期，台灣時間 YYYY-MM-DD。 */ takenAt: string | null };
const EMPTY: Mp4Info = { sec: 0, width: 0, height: 0, takenAt: null };
/** MP4 的時間從 1904-01-01 起算。 */
const MP4_EPOCH = 2082844800;

/** 在 [from, to) 裡列出叫 name 的區塊內容範圍。 */
function kids(b: Uint8Array, from: number, to: number, name: string): [number, number][] {
  const out: [number, number][] = [];
  for (let p = from; p + 8 <= to; ) {
    const l = u32(b, p);
    if (l < 8) break;
    if (tag(b, p + 4) === name) out.push([p + 8, Math.min(to, p + l)]);
    p += l;
  }
  return out;
}

/** 找到影片目錄（moov）並讀出來：一格一格跳過最外層的區塊，不下載整支影片。找不到回 null。 */
async function readMoov(read: Read, size: number): Promise<Uint8Array | null> {
  let pos = 0;
  for (let hop = 0; hop < 64 && pos + 8 <= size; hop++) {
    const h = await read(pos, 16);
    if (h.length < 8) return null;
    let len = u32(h, 0);
    let head = 8;
    if (len === 1) {
      if (h.length < 16) return null;
      len = u32(h, 8) * 2 ** 32 + u32(h, 12);
      head = 16;
    } else if (len === 0) len = size - pos;
    if (len < head) return null;
    if (tag(h, 4) === "moov") return read(pos + head, Math.min(len - head, MOOV_MAX));
    pos += len;
  }
  return null;
}

/**
 * 從 MP4／MOV／M4A 讀出長度、畫面大小（手機直拍的旋轉也算進去）、拍攝日期（杜杜龍 2026-12-20「影片資訊自動補齊」）。
 * 只讀檔頭到 moov 的幾小段，不下載整支影片。讀不出來（不是這類檔案、檔案壞掉）回全部 0。
 */
export async function mp4Info(read: Read, size: number): Promise<Mp4Info> {
  const b = await readMoov(read, size);
  if (!b) return EMPTY;
  const info: Mp4Info = { ...EMPTY };
  const mv = kids(b, 0, b.length, "mvhd")[0];
  if (mv) {
    const p = mv[0];
    const v = b[p]!;
    const made = v === 1 ? u32(b, p + 4) * 2 ** 32 + u32(b, p + 8) : u32(b, p + 4);
    const [scale, dur] = v === 1 ? [u32(b, p + 20), u32(b, p + 24) * 2 ** 32 + u32(b, p + 28)] : [u32(b, p + 12), u32(b, p + 16)];
    const sec = scale > 0 ? dur / scale : 0;
    if (sec > 0 && sec < 48 * 3600) info.sec = Math.max(1, Math.round(sec));
    const unix = made - MP4_EPOCH;
    // 2000 年以前的當成沒填（很多轉檔軟體寫 0）；未來的日期也不信。
    if (unix > 946684800 && unix * 1000 < Date.now() + 86400000) info.takenAt = new Date(unix * 1000 + 8 * 3600000).toISOString().slice(0, 10);
  }
  for (const trak of kids(b, 0, b.length, "trak")) {
    const mdia = kids(b, trak[0], trak[1], "mdia")[0];
    const hdlr = mdia && kids(b, mdia[0], mdia[1], "hdlr")[0];
    if (!hdlr || tag(b, hdlr[0] + 8) !== "vide") continue;
    const tk = kids(b, trak[0], trak[1], "tkhd")[0];
    if (!tk) continue;
    const v1 = b[tk[0]] === 1;
    const m = tk[0] + (v1 ? 52 : 40); // 旋轉矩陣
    const at = m + 36; // 寬、高（16.16 定點數）
    if (at + 8 > tk[1]) continue;
    let w = Math.round(u32(b, at) / 65536);
    let hgt = Math.round(u32(b, at + 4) / 65536);
    if (u32(b, m) === 0 && u32(b, m + 4) !== 0) [w, hgt] = [hgt, w]; // 轉了 90／270 度（手機直拍）
    if (w > 0 && hgt > 0 && w < 20000 && hgt < 20000) ((info.width = w), (info.height = hgt));
    break;
  }
  return info;
}

/** 影片、聲音的格式（檔案頁「資訊」分頁用，杜杜龍 2026-12-22）；讀不到的欄位不會有。 */
export type Mp4Format = { fps?: number; video?: string; audio?: string; channels?: number; sampleRate?: number };
const CODEC: Record<string, string> = { avc1: "H.264", avc3: "H.264", hvc1: "H.265（HEVC）", hev1: "H.265（HEVC）", dvh1: "H.265（杜比視界）", dvhe: "H.265（杜比視界）", av01: "AV1", vp09: "VP9", vp08: "VP8", mp4v: "MPEG-4", mp4a: "AAC", "ac-3": "AC-3", "ec-3": "E-AC-3", alac: "ALAC（無損）", Opus: "Opus", fLaC: "FLAC（無損）", sowt: "PCM（未壓縮）", lpcm: "PCM（未壓縮）", twos: "PCM（未壓縮）", ".mp3": "MP3" };

/** 每秒幾張、影像與聲音的編碼、聲道、取樣率。只讀影片目錄。 */
export async function mp4Format(read: Read, size: number): Promise<Mp4Format> {
  const b = await readMoov(read, size);
  const out: Mp4Format = {};
  if (!b) return out;
  const one = (r: [number, number] | undefined, name: string) => (r ? kids(b, r[0], r[1], name)[0] : undefined);
  for (const trak of kids(b, 0, b.length, "trak")) {
    const mdia = one(trak, "mdia");
    const hdlr = one(mdia, "hdlr");
    const stbl = one(one(mdia, "minf"), "stbl");
    const stsd = one(stbl, "stsd");
    if (!hdlr || !stsd || stsd[0] + 16 > b.length) continue;
    const kind = tag(b, hdlr[0] + 8);
    const e = stsd[0] + 8; // 第一種格式的開頭（長度 4、名稱 4）
    const name = tag(b, e + 4);
    if (kind === "vide" && !out.video) {
      if (CODEC[name]) out.video = CODEC[name];
      const mdhd = one(mdia, "mdhd");
      const stts = one(stbl, "stts");
      if (mdhd && stts) {
        const v1 = b[mdhd[0]] === 1;
        const scale = u32(b, mdhd[0] + (v1 ? 20 : 12));
        const n = Math.min(u32(b, stts[0] + 4), Math.floor((stts[1] - stts[0] - 8) / 8));
        let frames = 0;
        let ticks = 0;
        for (let i = 0; i < n; i++) {
          const c = u32(b, stts[0] + 8 + i * 8);
          frames += c;
          ticks += c * u32(b, stts[0] + 12 + i * 8);
        }
        const fps = ticks > 0 && frames > 1 ? (frames * scale) / ticks : 0;
        if (fps >= 1 && fps <= 480) out.fps = Math.round(fps * 100) / 100;
      }
    } else if (kind === "soun" && !out.audio && e + 36 <= b.length) {
      if (CODEC[name]) out.audio = CODEC[name];
      const ch = (b[e + 24]! << 8) | b[e + 25]!;
      const rate = (b[e + 32]! << 8) | b[e + 33]!; // 16.16 定點數的整數部分
      if (ch >= 1 && ch <= 32) out.channels = ch;
      if (rate >= 8000) out.sampleRate = rate;
    }
  }
  return out;
}

/** 只要長度（讀不出來回 0）。 */
export const mp4Duration = async (read: Read, size: number) => (await mp4Info(read, size)).sec;

/**
 * 排程：替儲存櫃、檔案下載的影片與音檔補上長度、畫面大小、拍攝日期（每輪最多 limit 個，新的先做）。
 * 讀過的記 meta_chk＝1，讀不出來的不會一直重試；只補空著的欄位，不蓋掉已經有的。全部補完就沒有工作。
 */
export async function backfillLockerDurations(env: Env, limit = 20): Promise<number> {
  const bucket = env.MEDIA;
  if (!bucket) return 0;
  const db = env.DB;
  const { results } = await db
    .prepare("SELECT id, r2_key, bytes FROM locker_items WHERE meta_chk = 0 AND r2_key IS NOT NULL AND (duration_sec = 0 OR (kind = 'video' AND (width = 0 OR taken_at IS NULL))) AND (kind = 'video' OR (kind = 'file' AND mime LIKE 'audio/%')) ORDER BY created_at DESC LIMIT ?")
    .bind(limit)
    .all<{ id: string; r2_key: string; bytes: number }>();
  let done = 0;
  for (const r of results) {
    if (await pausedNow()) break;
    let info = EMPTY;
    try {
      const read: Read = async (offset, length) => {
        const o = await bucket.get(r.r2_key, { range: { offset, length } });
        return o ? new Uint8Array(await new Response(o.body).arrayBuffer()) : new Uint8Array();
      };
      info = await mp4Info(read, r.bytes);
    } catch (e) {
      console.log("locker_meta_failed", r.id, e instanceof Error ? e.message : String(e));
    }
    await db
      .prepare("UPDATE locker_items SET meta_chk = 1, duration_sec = CASE WHEN duration_sec = 0 THEN ?2 ELSE duration_sec END, width = CASE WHEN width = 0 AND ?3 > 0 THEN ?3 ELSE width END, height = CASE WHEN height = 0 AND ?3 > 0 THEN ?4 ELSE height END, taken_at = COALESCE(taken_at, ?5) WHERE id = ?1")
      .bind(r.id, info.sec, info.width, info.height, info.takenAt)
      .run();
    if (info.sec || info.width || info.takenAt) done++;
  }
  return done;
}

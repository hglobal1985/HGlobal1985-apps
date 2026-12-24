/**
 * 從手機裡的影片檔（MP4／MOV／M4A）只取出聲音（杜杜龍 2026-12-17：YouTube 影片要轉 AI 逐字稿，但影片檔不在我們的系統，
 * 所以請上傳者選原始影片，在手機上只把聲音取出來上傳；8 分鐘大約 8MB，不用上傳整支影片）。
 * 做法：不解碼、不重新壓縮，直接照檔案裡的索引把 AAC 聲音一格一格讀出來，每格前面加 7 個位元組的標頭（ADTS），
 * 每 partSec 秒切成一段。只讀索引和聲音的部分，幾 GB 的影片也不會把整個檔案讀進記憶體。
 * 純計算、不碰畫面，網頁與測試共用。
 */
import { mp3Parts } from "../contract/transcribe.ts";

export type ByteReader = (offset: number, length: number) => Promise<Uint8Array>;
export class AudioExtractError extends Error {}

const u32 = (b: Uint8Array, i: number) => ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
const u64 = (b: Uint8Array, i: number) => u32(b, i) * 2 ** 32 + u32(b, i + 4);
const tag = (b: Uint8Array, i: number) => String.fromCharCode(b[i]!, b[i + 1]!, b[i + 2]!, b[i + 3]!);
const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
const MOOV_MAX = 96 * 1024 * 1024;
/** 分段式影片一次讀多少暫存。 */
const FRAG_PEEK = 256 * 1024;

/** 在 [from, to) 裡找第一個叫 name 的區塊，回傳內容的範圍。 */
function child(b: Uint8Array, from: number, to: number, name: string): [number, number] | null {
  for (let p = from; p + 8 <= to; ) {
    let len = u32(b, p);
    let head = 8;
    if (len === 1) (len = u64(b, p + 8)), (head = 16);
    else if (len === 0) len = to - p;
    if (len < head) return null;
    if (tag(b, p + 4) === name) return [p + head, Math.min(to, p + len)];
    p += len;
  }
  return null;
}
function children(b: Uint8Array, from: number, to: number, name: string): [number, number][] {
  const out: [number, number][] = [];
  for (let p = from; p + 8 <= to; ) {
    const len = u32(b, p);
    if (len < 8) break;
    if (tag(b, p + 4) === name) out.push([p + 8, Math.min(to, p + len)]);
    p += len;
  }
  return out;
}
const path = (b: Uint8Array, r: [number, number], ...names: string[]): [number, number] | null => names.reduce<[number, number] | null>((x, n) => (x ? child(b, x[0], x[1], n) : null), r);

/** 分段式 MP4：把每個 moof 區塊裡這條聲音軌的每一格位置讀出來。 */
async function readFragments(read: ByteReader, size: number, moov: Uint8Array, trackId: number): Promise<{ offset: number; size: number }[]> {
  // 每格大小的預設值（moov › mvex › trex）
  let trexSize = 0;
  const mvex = child(moov, 0, moov.length, "mvex");
  if (mvex) for (const x of children(moov, mvex[0], mvex[1], "trex")) if (u32(moov, x[0] + 4) === trackId) trexSize = u32(moov, x[0] + 16);
  const frames: { offset: number; size: number }[] = [];
  // 分段式影片一段就有一個 moof＋一個 mdat，一小時的影片有上千段（杜杜龍 2026-12-20「分段快速讀取」）：
  // 以前每段讀兩、三次（區塊標頭、moof），現在一次讀 256KB 暫存起來，moof 和下一個 mdat 的標頭通常在同一塊裡，讀取次數少一半以上。
  let buf: Uint8Array = new Uint8Array();
  let bufAt = 0;
  const get = async (at: number, len: number) => {
    if (at >= bufAt && at + len <= bufAt + buf.length) return buf.subarray(at - bufAt, at - bufAt + len);
    buf = await read(at, Math.min(size - at, Math.max(len, FRAG_PEEK)));
    bufAt = at;
    return buf.subarray(0, Math.min(len, buf.length));
  };
  for (let pos = 0, hop = 0; hop < 20000 && pos + 8 <= size; hop++) {
    const h = await get(pos, 16);
    if (h.length < 8) break;
    let len = u32(h, 0);
    if (len === 1) len = u64(h, 8);
    else if (len === 0) len = size - pos;
    if (len < 8) break;
    if (tag(h, 4) === "moof" && len <= MOOV_MAX) {
      const m = await get(pos, len);
      for (const traf of children(m, 8, m.length, "traf")) {
        const tfhd = child(m, traf[0], traf[1], "tfhd");
        if (!tfhd) continue;
        const flags = u32(m, tfhd[0]) & 0xffffff;
        if (trackId && u32(m, tfhd[0] + 4) !== trackId) continue;
        let p = tfhd[0] + 8;
        let base = pos;
        if (flags & 0x1) (base = u64(m, p)), (p += 8);
        if (flags & 0x2) p += 4;
        if (flags & 0x8) p += 4;
        const defSize = flags & 0x10 ? u32(m, p) : trexSize;
        let next: number | null = null;
        for (const trun of children(m, traf[0], traf[1], "trun")) {
          const tf = u32(m, trun[0]) & 0xffffff;
          const n = u32(m, trun[0] + 4);
          let q = trun[0] + 8;
          let off: number = tf & 0x1 ? base + (u32(m, q) | 0) : (next ?? base);
          if (tf & 0x1) q += 4;
          if (tf & 0x4) q += 4;
          for (let i = 0; i < n && q <= trun[1]; i++) {
            if (tf & 0x100) q += 4;
            const z = tf & 0x200 ? u32(m, q) : defSize;
            if (tf & 0x200) q += 4;
            if (tf & 0x400) q += 4;
            if (tf & 0x800) q += 4;
            if (z > 0) frames.push({ offset: off, size: z });
            off += z;
          }
          next = off;
        }
      }
    }
    pos += len;
  }
  return frames;
}

export type AudioTrack = { rate: number; channels: number; profile: number; /** 每一格聲音在檔案裡的位置與大小。 */ frames: { offset: number; size: number }[] };

/** 讀檔案索引，找出 AAC 聲音軌。找不到或不是 AAC 就丟 AudioExtractError（訊息可以直接給使用者看）。 */
export async function readAudioTrack(read: ByteReader, size: number): Promise<AudioTrack> {
  let moov: Uint8Array | null = null;
  for (let pos = 0, hop = 0; hop < 200 && pos + 8 <= size; hop++) {
    const h = await read(pos, 16);
    if (h.length < 8) break;
    let len = u32(h, 0);
    let head = 8;
    if (len === 1) (len = u64(h, 8)), (head = 16);
    else if (len === 0) len = size - pos;
    if (len < head) break;
    if (tag(h, 4) === "moov") {
      if (len > MOOV_MAX) throw new AudioExtractError("這支影片太長，沒辦法在手機上取出聲音");
      moov = await read(pos + head, len - head);
      break;
    }
    pos += len;
  }
  if (!moov) throw new AudioExtractError("讀不懂這個檔案，請選 MP4、MOV 或 M4A 的原始影片");
  const b = moov;
  for (const trak of children(b, 0, b.length, "trak")) {
    const hdlr = path(b, trak, "mdia", "hdlr");
    if (!hdlr || tag(b, hdlr[0] + 8) !== "soun") continue;
    const stbl = path(b, trak, "mdia", "minf", "stbl");
    const stsd = stbl && child(b, stbl[0], stbl[1], "stsd");
    if (!stbl || !stsd) continue;
    const entry = stsd[0] + 8; // 版本(4)＋筆數(4) 之後是第一筆
    if (tag(b, entry + 4) !== "mp4a") throw new AudioExtractError("這支影片的聲音格式不是 AAC，沒辦法直接取出聲音");
    // mp4a 內容：固定 28 個位元組的欄位之後才是 esds（QuickTime 第 1、2 版的欄位比較長）
    const ver = (b[entry + 16]! << 8) | b[entry + 17]!;
    const kids = entry + 8 + 28 + (ver === 1 ? 16 : ver === 2 ? 36 : 0);
    let esds = child(b, kids, entry + u32(b, entry), "esds");
    if (!esds) {
      const wave = child(b, kids, entry + u32(b, entry), "wave");
      esds = wave && child(b, wave[0], wave[1], "esds");
    }
    if (!esds) throw new AudioExtractError("讀不到這支影片的聲音設定");
    // 在 esds 裡找解碼設定（標記 0x05）：前 5 個位元＝種類、接著 4 個位元＝取樣率代號、再 4 個位元＝聲道數
    let cfg = -1;
    for (let p = esds[0] + 4; p < esds[1] - 2; p++) {
      if (b[p] !== 0x05) continue;
      let q = p + 1;
      while (q < esds[1] && b[q]! & 0x80) q++;
      if (q + 2 < esds[1] && b[q]! >= 2) {
        cfg = q + 1;
        break;
      }
    }
    if (cfg < 0) throw new AudioExtractError("讀不到這支影片的聲音設定");
    const type = b[cfg]! >> 3;
    const freq = ((b[cfg]! & 7) << 1) | (b[cfg + 1]! >> 7);
    const channels = (b[cfg + 1]! >> 3) & 15;
    if (type < 1 || type > 4 || freq >= RATES.length || channels < 1 || channels > 7) throw new AudioExtractError("這支影片的聲音格式比較特殊，沒辦法直接取出聲音");
    const stsz = child(b, stbl[0], stbl[1], "stsz");
    const stsc = child(b, stbl[0], stbl[1], "stsc");
    const stco = child(b, stbl[0], stbl[1], "stco");
    const co64 = child(b, stbl[0], stbl[1], "co64");
    if (!stsz || !stsc || !(stco || co64)) throw new AudioExtractError("這支影片的索引不完整，沒辦法取出聲音");
    const fixed = u32(b, stsz[0] + 4);
    const count = u32(b, stsz[0] + 8);
    const sizeOf = (i: number) => fixed || u32(b, stsz[0] + 12 + 4 * i);
    const chunks = u32(b, (stco ?? co64)![0] + 4);
    const chunkAt = (i: number) => (stco ? u32(b, stco[0] + 8 + 4 * i) : u64(b, co64![0] + 8 + 8 * i));
    const runs = u32(b, stsc[0] + 4);
    let frames: { offset: number; size: number }[] = [];
    for (let r = 0, s = 0; r < runs && s < count; r++) {
      const first = u32(b, stsc[0] + 8 + 12 * r) - 1;
      const per = u32(b, stsc[0] + 12 + 12 * r);
      const nextFirst = r + 1 < runs ? u32(b, stsc[0] + 8 + 12 * (r + 1)) - 1 : chunks;
      for (let c = first; c < nextFirst && c < chunks && s < count; c++) {
        let off = chunkAt(c);
        for (let k = 0; k < per && s < count; k++, s++) {
          const z = sizeOf(s);
          frames.push({ offset: off, size: z });
          off += z;
        }
      }
    }
    // 分段式的 MP4（YouTube 原始的 M4A 常是這種）：索引是空的，聲音的位置寫在後面一個一個的 moof 區塊裡
    if (!frames.length) {
      const tkhd = child(b, trak[0], trak[1], "tkhd");
      const trackId = tkhd ? u32(b, tkhd[0] + (b[tkhd[0]] === 1 ? 20 : 12)) : 0;
      // 直接換成讀到的清單，不可以用 push(...清單)：幾小時的聲音有幾十萬格，一次塞進去會超過程式上限（杜杜龍 2026-12-24，5.5 小時的影片轉不出來）
      frames = await readFragments(read, size, b, trackId);
    }
    if (!frames.length) throw new AudioExtractError("這支影片沒有聲音");
    return { rate: RATES[freq]!, channels, profile: type - 1, frames };
  }
  throw new AudioExtractError("這支影片沒有聲音");
}

/** 一格聲音前面的 7 個位元組標頭（ADTS）。 */
function adtsHeader(t: AudioTrack, frameSize: number): Uint8Array {
  const len = frameSize + 7;
  const f = RATES.indexOf(t.rate);
  return new Uint8Array([0xff, 0xf1, (t.profile << 6) | (f << 2) | (t.channels >> 2), ((t.channels & 3) << 6) | (len >> 11), (len >> 3) & 0xff, ((len & 7) << 5) | 0x1f, 0xfc]);
}

/** 總長度（秒）與會切成幾段。 */
export const audioPlan = (t: AudioTrack, partSec = 60) => {
  const per = Math.max(1, Math.round((partSec * t.rate) / 1024));
  return { seconds: (t.frames.length * 1024) / t.rate, framesPerPart: per, parts: Math.ceil(t.frames.length / per) };
};

/** 取出第 index 段的聲音（ADTS 格式，可以直接給 AI 聽）。相鄰的聲音格合併成一次讀取。 */
export async function extractAudioPart(read: ByteReader, t: AudioTrack, index: number, partSec = 60): Promise<Uint8Array> {
  const { framesPerPart } = audioPlan(t, partSec);
  const list = t.frames.slice(index * framesPerPart, (index + 1) * framesPerPart);
  const out = new Uint8Array(list.reduce((n, f) => n + f.size + 7, 0));
  let w = 0;
  for (let i = 0; i < list.length; ) {
    let j = i;
    let end = list[i]!.offset + list[i]!.size;
    while (j + 1 < list.length && list[j + 1]!.offset === end && end - list[i]!.offset < 4 * 1024 * 1024) (j++, (end += list[j]!.size));
    const buf = await read(list[i]!.offset, end - list[i]!.offset);
    if (buf.length < end - list[i]!.offset) throw new AudioExtractError("讀檔案時中斷了，請再試一次");
    let p = 0;
    for (let k = i; k <= j; k++) {
      const z = list[k]!.size;
      out.set(adtsHeader(t, z), w);
      out.set(buf.subarray(p, p + z), w + 7);
      w += z + 7;
      p += z;
    }
    i = j + 1;
  }
  return out;
}

// ---------- MP3（杜杜龍 2026-12-17 加上 mp3 支援） ----------
/** 打開一個影片或聲音檔，準備一段一段取出聲音：先當成 MP4／MOV／M4A（AAC），不是的話當成 MP3。 */
export async function openAudio(read: ByteReader, size: number, partSec = 60): Promise<{ parts: number; part: (i: number) => Promise<Uint8Array> }> {
  try {
    const track = await readAudioTrack(read, size);
    return { parts: audioPlan(track, partSec).parts, part: (i) => extractAudioPart(read, track, i, partSec) };
  } catch (e) {
    const mp3 = await mp3Parts(read, size, partSec).catch(() => null);
    if (!mp3) throw e instanceof AudioExtractError ? new AudioExtractError(e.message.replace("MP4、MOV 或 M4A 的原始影片", "MP4、MOV 的影片，或 M4A、MP3 的聲音檔")) : e;
    return { parts: mp3.length, part: (i) => read(mp3[i]!.offset, mp3[i]!.length) };
  }
}

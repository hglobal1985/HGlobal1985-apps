/**
 * 斷句：逐字稿和字幕只有這一套。
 * 【永久規則】不可以用固定字數切，只看講話的停頓和完整的句子：
 * - 聽寫回來有每個字的時間 → whisperCues（標點、停頓）；
 * - 只有文字 → splitSentences（句號問號一定切，逗號要這一句夠長才切）；
 * - 改過的文字放回原本的時間軸 → retimeCues（逐字比對，刪掉幾句，其他句子的時間不會跑掉）。
 * maxChars 是「一句太長時要不要在逗號或停頓分開」，不是切點。
 */

/** 一句：開始秒、結束秒、文字（秒數從這一分鐘的開頭算）。 */
export type Cut = [from: number, to: number, text: string];

/** 一句快超過字數時，往後多看幾個字，找得到標點或停頓就切在那裡。 */
export const CC_OVER = 5;
/**
 * 聽寫回來的每個字的時間 → 一句一句：句號問號一定切；逗號、或停頓 0.45 秒以上，夠長（五個字）就切；
 * 都沒有而快超過字數，退回這一句裡停頓最長的地方切。沒有每個字的時間就用它自己分的段。
 */
export function whisperCues(out: unknown, maxChars = 18): Cut[] {
  const segs = ((out as { segments?: unknown })?.segments ?? []) as { start?: number; end?: number; text?: string; words?: { word?: string; start?: number; end?: number }[] }[];
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const cues: Cut[] = [];
  if (!Array.isArray(segs)) return cues;
  type W = { word: string; start: number; end: number };
  let run: W[] = [];
  const END = /[。！？!?]$/;
  const SOFT = /[，、；：,;:]$/;
  const emit = (ws: W[]) => {
    const text = ws.map((w) => w.word).join("").trim().replace(/^[，。、！？,.!?\s]+/, "");
    if (text && ws.length) cues.push([r2(ws[0]!.start), r2(Math.max(ws[ws.length - 1]!.end, ws[0]!.start + 0.3)), text]);
  };
  const cut = () => {
    let i = 0;
    while (i < run.length) {
      let len = 0;
      let pick = -1; // 在第幾個字後面切
      let softAt = -1;
      let gapAt = -1;
      let gapBest = 0.2;
      let anyAt = -1; // 沒有明顯停頓時的備案：這一帶「相對最長」的小停頓
      let anyBest = 0.02;
      let j = i;
      for (; j < run.length; j++) {
        const w = run[j]!;
        const word = w.word.trim();
        len += word.length;
        if (len > maxChars + CC_OVER && j > i) break;
        const gap = j + 1 < run.length ? run[j + 1]!.start - w.end : 0;
        if (END.test(word) && len >= 2) {
          pick = j;
          break;
        }
        if (len >= 5 && (SOFT.test(word) || gap >= 0.45)) {
          softAt = j;
          if (len >= maxChars * 0.5) break; // 夠長了，就在這個逗號／停頓切
        }
        if (len >= maxChars * 0.4 && len <= maxChars && gap > gapBest) (gapBest = gap), (gapAt = j);
        if (len >= maxChars * 0.3 && gap > anyBest) (anyBest = gap), (anyAt = j);
      }
      if (pick < 0) {
        if (j >= run.length && len <= maxChars + CC_OVER) pick = run.length - 1; // 剩下的整句放得下
        else if (softAt >= 0) pick = softAt;
        else if (gapAt >= 0) pick = gapAt;
        else if (anyAt >= 0) pick = anyAt; // 沒有明顯停頓：切在這一帶相對最長的小停頓，不可以湊滿字數就切
        else {
          // 連一點點停頓都沒有（很少見）：把剩下的字平均分成幾句，不是「湊滿上限再切」
          let rest = 0;
          for (let k = i; k < run.length; k++) rest += run[k]!.word.trim().length;
          const want = Math.ceil(rest / Math.ceil(rest / maxChars));
          let l2 = 0;
          pick = i;
          for (let k = i; k < run.length; k++) {
            l2 += run[k]!.word.trim().length;
            pick = k;
            if (l2 >= want) break;
          }
        }
      }
      emit(run.slice(i, pick + 1));
      i = pick + 1;
    }
    run = [];
  };
  for (const sg of segs) {
    const words = (Array.isArray(sg.words) ? sg.words.filter((w) => typeof w.word === "string" && typeof w.start === "number" && typeof w.end === "number") : []) as W[];
    if (!words.length) {
      cut();
      const text = (sg.text ?? "").trim();
      if (text && typeof sg.start === "number" && typeof sg.end === "number") cues.push([r2(sg.start), r2(sg.end), text]);
      continue;
    }
    run.push(...words); // 跨段落接起來一起切（Whisper 的段落邊界常常不在句子結尾）
  }
  cut();
  return cues;
}

/** 只有文字時切成完整的句子。 */
export function splitSentences(text: string, maxChars = 18): string[] {
  const max = Math.max(6, maxChars || 18);
  const out: string[] = [];
  for (const para of text.split(/\n+/)) {
    const flat = para.trim();
    if (!flat) continue;
    const bits = flat.match(/[^。！？!?…，,；;、：:]+[。！？!?…，,；;、：:」』）)]*/g) ?? [flat];
    let cur = "";
    const push = () => {
      if (!cur) return;
      // 一整句沒有任何標點又太長：平均分成幾句（不是湊滿上限再切）
      if (cur.length > max + CC_OVER) {
        const n = Math.ceil(cur.length / max);
        for (let k = 0; k < n; k++) out.push(cur.slice(Math.round((k * cur.length) / n), Math.round(((k + 1) * cur.length) / n)));
      } else out.push(cur);
      cur = "";
    };
    for (const b of bits) {
      if (cur && cur.length >= 5 && cur.length + b.length > max) push();
      cur += b;
      if (/[。！？!?…][」』）)]*$/.test(cur)) push();
    }
    push();
  }
  return out;
}

/**
 * 把改過的文字放回原本的時間軸：原本每一句有起訖秒數，等於知道每個字大約在第幾秒；新的字依序對到原本的字，就知道每一句在第幾秒。
 * 刪掉的句子那段時間空著，沒動的句子時間不變。自己新加的話排在前後兩句中間；整段重寫（幾乎對不上）才照位置比例算。
 */
export function retimeCues(old: Cut[], text: string, maxChars: number): Cut[] {
  const lines = splitSentences(text, maxChars);
  const all = lines.reduce((n, l) => n + l.length, 0);
  if (!old.length || !all) return [];
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const clean = (l: string) => l.trim();
  const skip = /[\s\p{P}\p{S}]/u;
  // 原本字幕的每一個字（不含空白標點）和它的起訖秒數
  const oc: string[] = [];
  const os: number[] = [];
  const oe: number[] = [];
  for (const [s, e, t] of old) {
    const chars = [...t].filter((ch) => !skip.test(ch));
    chars.forEach((ch, i) => {
      oc.push(ch.toLowerCase());
      os.push(s + ((e - s) * i) / chars.length);
      oe.push(s + ((e - s) * (i + 1)) / chars.length);
    });
  }
  // 新文字的每一個字，和它屬於第幾句
  const nc: string[] = [];
  const nl: number[] = [];
  lines.forEach((l, li) => {
    for (const ch of l) if (!skip.test(ch)) (nc.push(ch.toLowerCase()), nl.push(li));
  });
  const N = nc.length;
  const M = oc.length;
  const first = new Array<number>(lines.length).fill(-1);
  const last = new Array<number>(lines.length).fill(-1);
  let matched = 0;
  if (N && M && N * M <= 16_000_000) {
    // 最長共同子序列：新文字的字依序對到原本的字
    const W = M + 1;
    const dp = new Uint16Array((N + 1) * W);
    for (let i = N - 1; i >= 0; i--) for (let j = M - 1; j >= 0; j--) dp[i * W + j] = nc[i] === oc[j] ? dp[(i + 1) * W + j + 1]! + 1 : Math.max(dp[(i + 1) * W + j]!, dp[i * W + j + 1]!);
    let i = 0;
    let j = 0;
    while (i < N && j < M) {
      if (nc[i] === oc[j]) {
        const li = nl[i]!;
        if (first[li]! < 0) first[li] = j;
        last[li] = j;
        matched++;
        i++;
        j++;
      } else if (dp[(i + 1) * W + j]! >= dp[i * W + j + 1]!) i++;
      else j++;
    }
  }
  if (matched < Math.max(1, N * 0.3)) {
    // 幾乎對不上（整段重寫）：照位置比例換算
    const total = old.reduce((n, c) => n + Math.max(1, c[2].length), 0);
    const timeAt = (frac: number) => {
      let pos = Math.min(1, Math.max(0, frac)) * total;
      for (const [s, e, t] of old) {
        const len = Math.max(1, t.length);
        if (pos <= len) return s + (pos / len) * (e - s);
        pos -= len;
      }
      return old[old.length - 1]![1];
    };
    let at = 0;
    return lines
      .map((l) => {
        const a = at / all;
        at += l.length;
        return [r2(timeAt(a)), r2(timeAt(at / all)), clean(l)] as Cut;
      })
      .filter((c) => c[2]);
  }
  const begin = old[0]![0];
  const end = old[old.length - 1]![1];
  const out: Cut[] = [];
  let prevEnd = begin;
  for (let li = 0; li < lines.length; li++) {
    let s: number;
    let e: number;
    if (first[li]! >= 0) {
      s = Math.max(prevEnd, os[first[li]!]!);
      e = Math.max(s, oe[last[li]!]!);
    } else {
      // 這一句對不到原本的字：放在前一句結束到下一句對得到的開始之間（連續幾句都對不到就平分）
      let k = li + 1;
      while (k < lines.length && first[k]! < 0) k++;
      const nextStart = k < lines.length ? Math.max(prevEnd, os[first[k]!]!) : Math.max(prevEnd, end);
      s = prevEnd;
      e = prevEnd + (nextStart - prevEnd) / (k - li);
    }
    prevEnd = e;
    const t = clean(lines[li]!);
    if (t) out.push([r2(s), r2(e), t]);
  }
  return out;
}

/**
 * 減少 AI 自己編出來的字（幾乎每個音檔都有幾句沒講過的話、同一句一直重複）：先偵測哪裡有人聲、
 * 不拿前一句當提示、超過兩秒的安靜不硬湊文字。只有 large-v3-turbo 收這幾個參數。
 */
export function whisperGuardOpts(model: string): Record<string, unknown> {
  return /large-v3-turbo/.test(model) ? { vad_filter: true, condition_on_previous_text: false, hallucination_silence_threshold: 2 } : {};
}

/** 安靜或雜音時最常被編出來的句子（影片網站的片尾字幕）。 */
const STOCK_HALLUCINATION = /(字幕由|字幕提供|字幕製作|Amara|請不吝|點[贊讚]訂閱|訂閱轉發|打賞支持|明鏡與點點|獨播劇場)/i;
const norm = (s: string) => s.replace(/[\s，。、！？；：,.!?;:「」『』“”"'（）()…-]/g, "");

/** 聽寫回來再過濾一次：AI 自己也覺得沒人講話的、和上一句一模一樣的、照抄提示的、片尾字幕那種句子都拿掉。 */
export function dropWhisperHallucinations<T>(out: T, prompt = ""): T {
  type Seg = { text?: string; no_speech_prob?: number; avg_logprob?: number; compression_ratio?: number };
  const o = out as { text?: string; segments?: Seg[] } | null;
  const segs = o?.segments;
  if (!o || !Array.isArray(segs) || !segs.length) return out;
  const p = norm(prompt);
  const keep: Seg[] = [];
  let last = "";
  for (const s of segs) {
    const t = norm(s.text ?? "");
    if (!t) continue;
    const silent = (s.no_speech_prob ?? 0) > 0.6 && (s.avg_logprob ?? 0) < -0.8;
    const loop = (s.compression_ratio ?? 0) > 2.4;
    const repeat = t.length >= 4 && t === last;
    const echo = t.length >= 6 && p.includes(t);
    if (silent || loop || repeat || echo || STOCK_HALLUCINATION.test(s.text ?? "")) continue;
    keep.push(s);
    last = t;
  }
  if (keep.length === segs.length) return out;
  return { ...o, segments: keep, text: keep.map((s) => (s.text ?? "").trim()).join("") } as T;
}

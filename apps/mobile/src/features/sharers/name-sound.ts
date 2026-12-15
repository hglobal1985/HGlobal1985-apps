import { useEffect, useState } from "react";
import { useApi } from "@/state/session";

/**
 * 人名讀音比對（杜杜龍 2026-12-10：人名打錯字、同音字也要找得到）。人物清單、分享者綁定頁共用；
 * 伺服器的 @ 標記與上台者建議用 phonetic-search.ts 的 nameSoundMatch，規則相同：
 * 讀音已在伺服器做近音正規化（ㄓㄗ、ㄔㄘ、ㄕㄙ、ㄣㄥ不分，不分聲調）。〔2026-12-15 起人名一律用下面的 soundsHit（整個名字同音，或 3 字以上錯 1 字）〕
 */
/** 搜尋文字的讀音：至少兩個中文字、停止打字 0.3 秒才向伺服器問（GET /people/sound）；不符合條件或還沒回來＝空陣列。 */
export function useQuerySound(query: string, enabled = true): string[] {
  const zh = query.replace(/\s+/g, "");
  const [soundQ, setSoundQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSoundQ(enabled && (zh.match(/[㐀-鿿]/g) ?? []).length >= 2 ? zh : ""), 300);
    return () => clearTimeout(t);
  }, [zh, enabled]);
  const sound = useApi<{ syl: string[] }>(soundQ ? `/people/sound?q=${encodeURIComponent(soundQ)}` : null);
  return soundQ && soundQ === zh ? (sound.data?.syl ?? []) : [];
}

/**
 * 這個人是不是「同音字或錯字」（全站人名關聯規則，杜杜龍 2026-12-15；伺服器 phonetic-search.ts 的 nameRelated／nameTypoMatch 是同一份）：
 * ① 同音字＝整個名字字數相同、每個音節都一樣（sounds 是名字各種寫法的讀音）；② 錯字＝3 個字以上、只有 1 個字不一樣（names 是名字各種寫法）。
 * 讀音相近但不相關的（陳怡傑→陳宜觀）、只有一部分讀音像的，一律不算。
 */
export function soundsHit(sounds: string[] | undefined, q: string[], query = "", names: string[] = []): boolean {
  // 整個名字同音，或打到一半的同音字（連續幾個字讀音都一樣，例：陳太→陳泰榮；杜杜龍 2026-12-15）
  if (q.length >= 2 && (sounds ?? []).some((s) => { const x = s.split(" "); for (let i = 0; i + q.length <= x.length; i++) if (q.every((y, j) => y === x[i + j])) return true; return false; })) return true;
  const zh = (t: string) => { const v = t.normalize("NFKC").replace(/\s+/g, ""); return /^[\u3400-\u9fff]+$/.test(v) ? [...v] : null; };
  const a = zh(query);
  if (!a || a.length < 3) return false;
  return names.some((n) => { const b = zh(n); return !!b && b.length === a.length && a.reduce((k, ch, i) => k + (ch === b[i] ? 0 : 1), 0) === 1; });
}

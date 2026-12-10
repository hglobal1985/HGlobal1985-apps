import { useEffect, useState } from "react";
import { useApi } from "@/state/session";

/**
 * 人名讀音比對（杜杜龍 2026-12-10：人名打錯字、同音字也要找得到）。人物清單、分享者綁定頁共用；
 * 伺服器的 @ 標記與上台者建議用 phonetic-search.ts 的 nameSoundMatch，規則相同：
 * 讀音已在伺服器做近音正規化（ㄓㄗ、ㄔㄘ、ㄕㄙ、ㄣㄥ不分，不分聲調）；2 個字要完全相同，3 個字以上可以差 1 個字。
 */
export function soundMatch(s: string[], q: string[]): boolean {
  const m = q.length;
  if (m < 2) return false;
  const k = m >= 3 ? 1 : 0;
  let prev = Array.from({ length: m + 1 }, (_, i) => i);
  for (const ch of s) {
    const cur = [0];
    for (let i = 1; i <= m; i++) cur[i] = Math.min(prev[i]! + 1, cur[i - 1]! + 1, prev[i - 1]! + (q[i - 1] === ch ? 0 : 1));
    if (cur[m]! <= k) return true;
    prev = cur;
  }
  return false;
}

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

/** 這個人（讀音清單，每筆是空白隔開的音節）有沒有符合查詢的讀音。 */
export const soundsHit = (sounds: string[] | undefined, q: string[]) => !!q.length && (sounds ?? []).some((s) => soundMatch(s.split(" "), q));

/** 和現在比：伺服器一次比一份檔案，這裡同時問三份、把結果加起來。關掉面板就停。 */
import { useEffect, useState } from "react";
import { api, errorText, withQuery } from "@kit/data";
import type { BackupDiff } from "@shared/backup.ts";

export type DiffSum = { done: number; files: number; n: number; missing: number; changed: number; examples: BackupDiff["examples"]; error: string };
const EMPTY: DiffSum = { done: 0, files: 0, n: 0, missing: 0, changed: 0, examples: [], error: "" };

export function useDiff(path: string, part: string, only: string): { sum: DiffSum; ready: boolean } {
  const [got, setGot] = useState<{ key: string; sum: DiffSum }>({ key: "", sum: EMPTY });
  const key = `${path}|${part}|${only}`;
  useEffect(() => {
    let on = true;
    let sum = EMPTY;
    const one = async (at: number): Promise<void> => {
      const d = await api<BackupDiff>("GET", withQuery(`${path}/diff`, { part, only: only || undefined, at }));
      sum = { ...sum, done: sum.done + 1, files: d.files, n: sum.n + d.n, missing: sum.missing + d.missing, changed: sum.changed + d.changed, examples: [...sum.examples, ...d.examples].slice(0, 60) };
      if (on) setGot({ key, sum });
    };
    const all = async () => {
      await one(0);
      let next = 1;
      const lane = async () => {
        while (on && next < sum.files) await one(next++);
      };
      await Promise.all([lane(), lane(), lane()]);
    };
    all().catch((e: unknown) => on && setGot({ key, sum: { ...sum, error: errorText(e) } }));
    return () => void (on = false);
  }, [path, part, only, key]);
  const sum = got.key === key ? got.sum : EMPTY;
  return { sum, ready: sum.done > 0 && sum.done >= sum.files };
}

/**
 * 設定頁的草稿：改了先放在畫面上，按「發布」才生效；沒發布就離開會先問；發布以後五秒內可以復原。
 *   const s = useDraft({ path, from: data && { value, ver }, send: (v, ver) => api("PUT", path, { …v, ver }) });
 * from 請用 useMemo 包起來。伺服器那邊換了新的一版（復原、別人改過）會自動換上；改到一半的不會被蓋掉。
 */
import { useEffect, useMemo, useState } from "react";
import { errorText, refresh } from "@kit/data";
import { useUnsaved } from "@kit/layers";
import { flashText, undoBar, type UndoInfo } from "@kit/ui";

export type Saved<V> = { ver: V; undo?: UndoInfo | null };
export type Draft<T> = {
  /** 畫面上的（還沒發布的）；還沒讀到＝undefined。 */
  value: T | undefined;
  /** 現在正在用的。 */
  live: T | undefined;
  set: (next: T | ((old: T) => T)) => void;
  dirty: boolean;
  saving: boolean;
  error: string | null;
  save: () => Promise<boolean>;
  drop: () => void;
};
export function useDraft<T, V>({ path, from, send }: { path: string; from: { value: T; ver: V } | undefined; send: (value: T, ver: V) => Promise<Saved<V>> }): Draft<T> {
  const [base, setBase] = useState(from);
  const [value, setValue] = useState(from?.value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = useMemo(() => JSON.stringify(base?.value), [base]);
  const dirty = useMemo(() => value !== undefined && value !== base?.value && JSON.stringify(value) !== live, [value, base, live]);
  const ver = JSON.stringify(from?.ver);
  useEffect(() => {
    if (!from || dirty) return;
    setBase(from);
    setValue(from.value);
    // 只在版本真的不一樣時換；背後重抓到同一版不用動畫面。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ver]);
  const drop = () => {
    setValue(base?.value);
    setError(null);
  };
  const save = async () => {
    if (!base || value === undefined) return false;
    setSaving(true);
    setError(null);
    try {
      const r = await send(value, base.ver);
      setBase({ value, ver: r.ver });
      if (r.undo) undoBar(r.undo, () => refresh(path));
      else flashText("已發布");
      void refresh(path);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setSaving(false);
    }
  };
  useUnsaved(dirty, { save, discard: drop });
  return { value, live: base?.value, set: setValue as Draft<T>["set"], dirty, saving, error, save, drop };
}

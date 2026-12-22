/**
 * 短影音推薦後台：資料、草稿、儲存（杜杜龍 2026-12-22，規則見 docs/rules/reels-recommend.md）。
 * 樣式（skins/*）只負責長相；所有資料與動作都在這裡，換樣式不會掉草稿。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { allGroups, api, groupOf, planOf, REC_COLORS, REC_OTHER, REC_WHO, setWant, tagKind, tagName, type KwProgress, type RecDoc, type RecGroup, type RecLogRow, type RecPlan, type RecStudio, type RecVideoRow, type RecWant, type RecWho } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { flashText } from "@/ui/flash-notice";

export function useStudio() {
  const { member } = useSession();
  const can = canUseSuperPage(member, "admin/reels-rec");
  const res = useApi<RecStudio>(can ? "/admin/reels-rec" : null);
  const [saved, setSaved] = useState<RecDoc | null>(null);
  const [doc, setDraft] = useState<RecDoc | null>(null);
  const [log, setLog] = useState<RecLogRow[]>([]);
  const [kw, setKw] = useState<KwProgress | null>(null);
  const [who, setWho] = useState<RecWho>("non");
  const [saving, setSaving] = useState(false);
  const past = useRef<RecDoc[]>([]);
  const live = useRef<{ doc: RecDoc | null; saved: RecDoc | null }>({ doc: null, saved: null });
  live.current = { doc, saved };

  useEffect(() => {
    if (!res.data) return;
    // 重新抓資料時（例如關鍵字改了），還沒存的草稿要留著。
    const clean = !live.current.doc || JSON.stringify(live.current.doc) === JSON.stringify(live.current.saved);
    setSaved(res.data.doc);
    if (clean) setDraft(res.data.doc);
    setLog(res.data.log);
    setKw(res.data.kw);
  }, [res.data]);

  const videos: RecVideoRow[] = useMemo(() => res.data?.videos ?? [], [res.data]);
  const tags = useMemo(() => res.data?.tags ?? [], [res.data]);
  const labels = useMemo(() => new Map(tags.map((t) => [t.key, t.label])), [tags]);
  const label = useCallback((t: string) => (t === "brand:*" ? "所有品牌" : (labels.get(t) ?? (tagKind(t) === "brand" ? "（已停用的品牌）" : tagName(t)))), [labels]);
  const plans = useMemo(() => (doc ? (Object.fromEntries(REC_WHO.map((w) => [w.key, planOf(doc, w.key, videos)])) as Record<RecWho, RecPlan>) : null), [doc, videos]);
  const dirty = !!doc && !!saved && JSON.stringify(doc) !== JSON.stringify(saved);

  /** 改草稿（記住上一步，可以按「復原」）。 */
  const change = useCallback((next: RecDoc | ((d: RecDoc) => RecDoc)) => {
    const cur = live.current.doc;
    if (!cur) return;
    const to = typeof next === "function" ? next(cur) : next;
    if (JSON.stringify(to) === JSON.stringify(cur)) return;
    past.current = [...past.current.slice(-39), cur];
    live.current.doc = to;
    setDraft(to);
  }, []);
  const undo = () => {
    const last = past.current.pop();
    if (last) setDraft(last);
  };
  const save = async (): Promise<boolean> => {
    if (!doc || saving) return false;
    setSaving(true);
    try {
      const r = await api<{ doc: RecDoc; log: RecLogRow[] }>("PUT", "/admin/reels-rec", { doc });
      setSaved(r.doc);
      setDraft(r.doc);
      setLog(r.log);
      past.current = [];
      flashText("已儲存，下一次打開短影音就照新的");
      return true;
    } catch (e) {
      flashText((e as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => {
    past.current = [];
    setDraft(saved);
  };
  useUnsavedPrompt({ dirty, save, discard });

  const restore = async (id: number) => {
    const r = await api<{ doc: RecDoc; log: RecLogRow[] }>("POST", "/admin/reels-rec/restore", { id });
    setSaved(r.doc);
    setDraft(r.doc);
    setLog(r.log);
    past.current = [];
    flashText("已經回到那時候的設定");
  };

  const want = (id: string, w: RecWant | null, at: RecWho = who) => change((d) => setWant(d, at, id, w));
  /** 把幾個標籤合成新的一色（排最前面：越具體的越優先）。回傳新的編號。 */
  const addGroup = (keys: string[], name?: string): string | null => {
    const d = live.current.doc;
    if (!d || !keys.length) return null;
    let i = 1;
    while (d.groups.some((g) => g.id === `u${i}`)) i++;
    const id = `u${i}`;
    const color = REC_COLORS.find((x) => !d.groups.some((g) => g.color === x)) ?? REC_COLORS[d.groups.length % REC_COLORS.length]!;
    change({ ...d, groups: [{ id, name: (name?.trim() || keys.map(label).join("・")).slice(0, 20), color, tags: keys }, ...d.groups] });
    return id;
  };
  const editGroup = (id: string, patch: Partial<RecGroup>) => change((d) => ({ ...d, groups: d.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
  const removeGroup = (id: string) =>
    change((d) => ({ groups: d.groups.filter((g) => g.id !== id), set: Object.fromEntries(REC_WHO.map((w) => [w.key, Object.fromEntries(Object.entries(d.set[w.key]).filter(([k]) => k !== id))])) as RecDoc["set"] }));
  const moveGroup = (id: string, by: -1 | 1) =>
    change((d) => {
      const g = [...d.groups];
      const i = g.findIndex((x) => x.id === id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= g.length) return d;
      [g[i], g[j]] = [g[j]!, g[i]!];
      return { ...d, groups: g };
    });
  /** 一次整理：全部平常、每一色一樣多、照抄另一種身分。 */
  const allNormal = () => change((d) => ({ ...d, set: { ...d.set, [who]: {} } }));
  const copyFrom = (from: RecWho) => change((d) => ({ ...d, set: { ...d.set, [who]: { ...d.set[from] } } }));
  const evenOut = () =>
    change((d) => {
      const ids = planOf({ ...d, set: { ...d.set, [who]: {} } }, who, videos).rows.filter((r) => r.videos > 0).map((r) => r.group.id);
      const each = Math.floor(100 / ids.length);
      return { ...d, set: { ...d.set, [who]: Object.fromEntries(ids.map((id, i) => [id, { n: each + (i < 100 - each * ids.length ? 1 : 0) }])) } };
    });

  const groups = doc ? allGroups(doc) : [];
  const groupById = (id: string): RecGroup => groups.find((g) => g.id === id) ?? REC_OTHER;
  const groupOfTags = (t: string[]): RecGroup => (doc ? groupOf(doc, t) : REC_OTHER);
  return { can, member, loading: res.loading && !res.data, error: res.data ? null : res.error, reload: res.reload, doc, change, undo, canUndo: past.current.length > 0, who, setWho, videos, tags, label, plans, people: res.data?.people ?? null, kw, setKw, log, dirty, saving, save, discard, restore, want, addGroup, editGroup, removeGroup, moveGroup, allNormal, evenOut, copyFrom, groups, groupById, groupOfTags };
}
export type Studio = ReturnType<typeof useStudio> & { doc: RecDoc; plans: Record<RecWho, RecPlan> };

/** 「今天 18:40」「12/21 09:05」（使用者當地時間）。 */
export function whenText(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const day = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const now = new Date();
  return day(d) === day(now) ? `今天 ${hm}` : day(d) === day(new Date(now.getTime() - 86400_000)) ? `昨天 ${hm}` : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}
export const secText = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

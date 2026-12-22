import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { api, REEL_TUNE_LEVELS, type ReelTuneNode, type ReelTuneSet } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Card, EmptyState, LoadingView, NoticeBox, Screen, SegmentTabs, SettingsFooter } from "@/ui";

type Tree = { tree: ReelTuneNode[] };
const idOf = (n: Pick<ReelTuneNode, "scope" | "key">) => `${n.scope}|${n.key}`;
const SCOPE_NAME: Record<ReelTuneNode["scope"], string> = { zone: "專區", series: "系列", course: "課程", block: "區塊" };
const LEVEL_OPTS = REEL_TUNE_LEVELS.map((l) => ({ key: String(l.w), label: l.label }));

/** 把樹攤平成「目前設定」：scope|key → 倍數（只有設定過的）。 */
function ownOf(tree: ReelTuneNode[]): Map<string, number> {
  const out = new Map<string, number>();
  const walk = (ns: ReelTuneNode[]) => ns.forEach((n) => (n.w != null && out.set(idOf(n), n.w), n.children && walk(n.children)));
  walk(tree);
  return out;
}
const sameMap = (a: Map<string, number>, b: Map<string, number>) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
/** 這個節點或底下有沒有符合搜尋字的。 */
const hit = (n: ReelTuneNode, q: string): boolean => !q || n.title.toLowerCase().includes(q) || !!n.children?.some((c) => hit(c, q));

/**
 * 設定 › 全站設定 › 短影音播放頻率（杜杜龍 2026-12-22，規則見 docs/rules/reels-home.md「播放頻率」）：
 * 四大專區 → 系列 → 課程／清單卡 → 區塊，每一層都可以調「不出現／較少／一般／較多／很多」。
 * 一支影片出現的機會＝四層倍數相乘（沒設定＝一般＝照上一層）。整頁一個儲存鈕，離開前有未存的修改會先問。
 */
export default function ReelsTuneScreen() {
  const { member } = useSession();
  const { c } = useTheme();
  const can = canUseSuperPage(member, "admin/reels-tune");
  const res = useApi<Tree>(can ? "/admin/reels-tune" : null);
  const [tree, setTree] = useState<ReelTuneNode[] | null>(null);
  useEffect(() => void (res.data && setTree(res.data.tree)), [res.data]);
  const saved = useMemo(() => ownOf(tree ?? []), [tree]);
  const [draft, setDraft] = useState<Map<string, number>>(new Map());
  useEffect(() => setDraft(new Map(saved)), [saved]);
  const dirty = !sameMap(draft, saved);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const save = async (): Promise<boolean> => {
    setSaving(true);
    setMsg(null);
    try {
      const weights: ReelTuneSet[] = [...draft].map(([k, w]) => {
        const [scope, ...rest] = k.split("|");
        return { scope: scope as ReelTuneSet["scope"], key: rest.join("|"), w };
      });
      const r = await api<Tree>("PUT", "/admin/reels-tune", { weights });
      setTree(r.tree);
      setMsg({ tone: "success", text: "已儲存，下一次打開短影音就照新的頻率。佔比已重新計算。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => setDraft(new Map(saved));
  useUnsavedPrompt({ dirty, save, discard });
  if (!can)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" />
      </Screen>
    );
  if (!tree) return <LoadingView />;
  const query = q.trim().toLowerCase();
  const setW = (n: ReelTuneNode, w: number) =>
    setDraft((m) => {
      const x = new Map(m);
      if (w === 1) x.delete(idOf(n));
      else x.set(idOf(n), w);
      return x;
    });
  const row = (n: ReelTuneNode, depth: number, parentOff: boolean): React.ReactNode => {
    if (!hit(n, query)) return null;
    const id = idOf(n);
    const w = draft.get(id) ?? 1;
    const off = parentOff || w === 0;
    const kids = n.children?.length ? n.children : null;
    const expanded = !!kids && (open.has(id) || (!!query && kids.some((k) => hit(k, query))));
    const changed = (saved.get(id) ?? 1) !== w;
    return (
      <View key={id} style={{ gap: space.xs, marginLeft: depth ? space.md : 0, paddingLeft: depth ? space.sm : 0, borderLeftWidth: depth ? 2 : 0, borderLeftColor: c.border }}>
        <Pressable
          accessibilityRole={kids ? "button" : undefined}
          accessibilityState={kids ? { expanded } : undefined}
          accessibilityLabel={kids ? `${expanded ? "收合" : "展開"}${n.title}` : n.title}
          onPress={kids ? () => setOpen((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set(s).add(id))) : undefined}
          style={{ flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: minTouch }}
        >
          <Ionicons name={kids ? (expanded ? "chevron-down" : "chevron-forward") : "ellipse-outline"} size={kids ? 18 : 8} color={c.textMuted} style={{ width: 18, textAlign: "center" }} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText numberOfLines={2} style={{ fontWeight: depth < 2 ? "800" : "600", opacity: off ? 0.5 : 1 }}>
              {n.title}
            </AppText>
            <AppText variant="caption" tone="muted">
              {`${SCOPE_NAME[n.scope]}・${n.count} 支影片・約佔 ${off ? 0 : n.share}%${changed ? "（未儲存）" : ""}`}
            </AppText>
          </View>
        </Pressable>
        <SegmentTabs options={LEVEL_OPTS} value={String(w)} onChange={(k) => setW(n, Number(k))} />
        {expanded ? <View style={{ gap: space.sm }}>{kids!.map((k) => row(k, depth + 1, off))}</View> : null}
      </View>
    );
  };
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
      <NoticeBox text="調整每個專區、系列、課程、區塊在短影音出現的多寡。一支影片的機會＝四層倍數相乘（較少＝一半、較多＝兩倍、很多＝三倍；沒調＝一般，照上一層）。「不出現」＝底下全部都不出現。專區的倍數也決定四大專區輪流時各輪到幾次。佔比是依目前設定的預估（同一門課、同一個系列連續出現的上限另在「首頁短影音設定」調整）。" />
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, paddingHorizontal: space.sm, backgroundColor: c.surface, minHeight: minTouch }}>
        <Ionicons name="search" size={18} color={c.textMuted} />
        <TextInput {...NO_AUTOFILL} value={q} onChangeText={setQ} placeholder="搜尋專區、系列、課程或區塊" placeholderTextColor={c.textMuted} accessibilityLabel="搜尋" style={[type.body, { flex: 1, color: c.text, minHeight: minTouch }]} />
        {q ? (
          <Pressable accessibilityRole="button" accessibilityLabel="清除搜尋" onPress={() => setQ("")} hitSlop={8}>
            <Ionicons name="close-circle" size={20} color={c.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {tree.map((z) => (
        <Card key={idOf(z)}>{row(z, 0, false)}</Card>
      ))}
    </Screen>
  );
}

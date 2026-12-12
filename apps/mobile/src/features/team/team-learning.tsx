import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { router } from "expo-router";
import { api, type AssistMe, type TeamLearning, type TeamLearningRow } from "@/api/client";
import { scopeText } from "@/features/assist/assist-parts";
import { centerTitle } from "@/features/format";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, Icon, LoadingLadybug, NoticeBox, SegmentTabs, Select } from "@/ui";

/**
 * 團隊學習看板（杜杜龍 2026-12-12）：我負責的夥伴有沒有在學。
 * 名單與「誰看得到誰」跟「我負責的會員」完全一樣（由會員中心判斷）；學習狀況是行動大學自己的紀錄。名單只在這個畫面，不保存。
 * 手機優先：一位夥伴一列（姓名、獎銜・中心、最近學習、30 天內幾堂、總共幾堂），點一列進他的個人頁。
 */
/** 沒有權限看團隊時的說明（「我」頁的格子與這裡共用）。 */
export const TEAM_LOCK_REASON = "獎銜白金以上的領導人會自動看到自己的團隊（夥伴的上手白金、上手鑽石或會後會小組白金領導人填的是你）；中心審核員與被指定的協助窗口會看到自己負責的會員。你目前不在這些身分裡，所以還不能使用。";
type Tab = "all" | "active" | "quiet" | "none";
const PAGE = 100;
const DAY = 86400_000;
const daysAgo = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / DAY)) : null);
const lastText = (iso: string | null) => {
  const d = daysAgo(iso);
  return d === null ? "還沒開始學習" : d === 0 ? "今天有學習" : d === 1 ? "昨天有學習" : `${d} 天前學習`;
};

/** 放在「我 › 我的團隊」那一格裡（杜杜龍 2026-12-12：從設定頁搬到「我」頁）。沒有權限的說明由「我」頁的格子統一顯示。 */
export function TeamLearningBody() {
  const { c } = useTheme();
  const me = useApi<AssistMe>("/assist/me");
  const [scope, setScope] = useState("");
  const [rows, setRows] = useState<TeamLearningRow[] | null>(null);
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(false);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const seq = useRef(0);
  const scopes = me.data?.scopes ?? [];

  const load = async () => {
    const id = ++seq.current;
    setLoading(true);
    setError(null);
    const sp = new URLSearchParams();
    const sc = scopes[Number(scope) - 1];
    if (scope && sc) {
      sp.set("scope_type", sc.type);
      sp.set("scope_value", sc.value);
    }
    try {
      // 兩種來源（串接指令 2026-12-12.1）：協助窗口負責的會員＋白金以上自己的團隊；同一位會員只列一次。選了窗口範圍時只看那個範圍。
      const sources = [me.data?.isHelper ? "assist" : "", me.data?.isLeader && !scope ? "team" : ""].filter(Boolean);
      let all: TeamLearningRow[] = [];
      const seen = new Set<string>();
      for (const src of sources) {
        // 伺服器每次最多回 1000 位，next 有值就接著讀；讀到的先顯示。
        const qs = new URLSearchParams(src === "assist" ? sp : undefined);
        if (src === "team") qs.set("src", "team");
        let next: string | null = "";
        for (let i = 0; next !== null && i < 500; i++) {
          if (next) qs.set("cursor", next);
          const r: TeamLearning = await api<TeamLearning>("GET", `/assist/team-learning?${qs}`);
          if (id !== seq.current) return;
          all = [...all, ...r.members.filter((m) => !seen.has(m.memberId) && (seen.add(m.memberId), true))];
          next = r.next;
          setDays(r.recentDays);
          setRows(all);
          setMore(!!next || src !== sources[sources.length - 1]);
        }
      }
      if (!sources.length) setRows([]);
    } catch (e) {
      if (id === seq.current) setError((e as Error).message);
    } finally {
      if (id === seq.current) (setLoading(false), setMore(false));
    }
  };
  useEffect(() => {
    if (me.data?.isHelper || me.data?.isLeader) void load();
  }, [me.data?.isHelper, me.data?.isLeader, scope]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setShown(PAGE), [tab, q, scope]);

  const all = rows ?? [];
  const kind = (m: TeamLearningRow): Exclude<Tab, "all"> => (m.last === null ? "none" : m.recent > 0 ? "active" : "quiet");
  const count = useMemo(() => ({ all: all.length, active: all.filter((m) => kind(m) === "active").length, quiet: all.filter((m) => kind(m) === "quiet").length, none: all.filter((m) => kind(m) === "none").length }), [all]);
  const list = useMemo(() => {
    const needle = q.trim();
    const hit = all.filter((m) => (tab === "all" || kind(m) === tab) && (!needle || m.name.includes(needle)));
    // 最近有學習的排前面；「很久沒學習」分頁反過來，最久沒學的排最前面（最需要關心）。
    const t = (m: TeamLearningRow) => (m.last ? Date.parse(m.last) : 0);
    return hit.sort((a, b) => (tab === "quiet" ? t(a) - t(b) : t(b) - t(a)) || a.name.localeCompare(b.name, "zh-Hant"));
  }, [all, tab, q]);

  if (me.loading && !me.data) return <LoadingLadybug />;
  if (!me.data?.isHelper && !me.data?.isLeader)
    return <EmptyState icon="lock-closed-outline" title="你目前沒有可以查看的夥伴" body={TEAM_LOCK_REASON} />;

  const tabs: { key: Tab; label: string }[] = [
    { key: "all", label: `全部 ${count.all}` },
    { key: "active", label: `有在學 ${count.active}` },
    { key: "quiet", label: `久沒學 ${count.quiet}` },
    { key: "none", label: `沒開始 ${count.none}` },
  ];
  const tone = (m: TeamLearningRow) => (kind(m) === "active" ? c.accentText : kind(m) === "quiet" ? c.danger : c.textMuted);
  return (
    <View style={{ gap: space.md }}>
      <NoticeBox text={`這裡列出你的團隊與你負責的夥伴在行動大學的學習狀況。「有在學」＝最近 ${days} 天內有完成教材；「久沒學」＝學過，但超過 ${days} 天沒有新的進度。點一位夥伴可以看他的個人頁。`} />
      {me.data.isHelper && !me.data.all && scopes.length > 1 ? <Select label="範圍" value={scope} options={[{ key: "", label: "全部範圍" }, ...scopes.map((s, i) => ({ key: String(i + 1), label: scopeText(s) }))]} onChange={setScope} /> : null}
      <View style={[styles.search, { borderColor: c.border, backgroundColor: c.surface }]}>
        <Icon name="search" size={20} color={c.textMuted} />
        <TextInput value={q} onChangeText={setQ} returnKeyType="search" placeholder="搜尋姓名" placeholderTextColor={c.textMuted} autoCorrect={false} maxLength={30} accessibilityLabel="搜尋夥伴姓名" style={[type.body, { flex: 1, color: c.text, outlineStyle: "none" } as never]} />
      </View>
      <SegmentTabs options={tabs} value={tab} onChange={setTab} />
      {error ? <NoticeBox tone="warning" text={error} /> : null}
      {loading && !rows ? <LoadingLadybug /> : null}
      {more ? <AppText variant="caption" tone="muted">已讀取 {all.length} 位，還在讀取其餘夥伴…</AppText> : null}
      {rows && !list.length ? <EmptyState icon="people-outline" title={q.trim() ? `找不到「${q.trim()}」` : "這一類目前沒有夥伴"} /> : null}
      {list.length ? (
        <Card style={{ paddingVertical: 0 }}>
          {list.slice(0, shown).map((m, i) => (
            <Pressable key={m.memberId} accessibilityRole="button" accessibilityLabel={`${m.name}，${lastText(m.last)}，看他的個人頁`} onPress={() => router.push(`/people?sub=${encodeURIComponent(m.memberId)}` as never)} style={({ pressed }) => [styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }, pressed && { opacity: 0.7 }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText numberOfLines={1} style={{ fontWeight: "800" }}>{m.name || "（未填姓名）"}</AppText>
                <AppText variant="caption" tone="muted" numberOfLines={1}>{[m.rankLabel, m.center ? centerTitle(m.center) : ""].filter(Boolean).join("・") || "—"}</AppText>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <AppText variant="callout" style={{ fontWeight: "800", color: tone(m) }}>{lastText(m.last)}</AppText>
                <AppText variant="caption" tone="muted">{m.last ? `${days} 天內 ${m.recent} 堂・共 ${m.lessons} 堂／${m.courses} 門課` : "尚無學習紀錄"}</AppText>
              </View>
              <Icon name="chevron-forward" size={18} color={c.textMuted} />
            </Pressable>
          ))}
        </Card>
      ) : null}
      {list.length > shown ? <Button variant="secondary" label={`再顯示 ${Math.min(PAGE, list.length - shown)} 位（共 ${list.length} 位）`} onPress={() => setShown((n) => n + PAGE)} fullWidth /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 60, paddingVertical: space.sm },
});

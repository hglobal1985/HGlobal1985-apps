import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api, type AssistMe, type AssistMember, type AssistMembersPage } from "@/api/client";
import { AssistMemberSheet, joinedText, scopeText } from "@/features/assist/assist-parts";
import { PersonLine } from "@/features/people/person-line";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, EmptyState, Icon, LoadingLadybug, LoadingView, NoticeBox, Screen, Select } from "@/ui";
import { SegmentTabs } from "@/ui/segment-tabs";

type Order = "newest" | "oldest";

/**
 * 我負責的會員（會員資料協助窗口，杜杜龍 2026-12-08；中央串接指令 2026-12-09.1，三、17、第 56 項）：
 * 中心審核員自動負責自己中心的會員，超級管理員另可指定中心、上手鑽石、上手白金、會後會小組白金領導人或個別會員。
 * 清單依加入會員中心的時間排序（最新在上），可搜尋姓名、只看某個範圍；點一位會員看資料、協助修改（直接生效、會員會收到通知）。
 * 名單與搜尋字只在這個畫面，不保存、不寫日誌；誰能看誰全由中央判斷。
 */
export default function AssistMembersScreen() {
  const { c } = useTheme();
  const me = useApi<AssistMe>("/assist/me");
  const [scope, setScope] = useState("");
  const [order, setOrder] = useState<Order>("newest");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<AssistMember[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<AssistMember | null>(null);
  const seq = useRef(0);
  const scopes = me.data?.scopes ?? [];

  const load = async (cursor: string | null) => {
    const id = ++seq.current;
    setLoading(true);
    setError(null);
    const sp = new URLSearchParams({ order });
    if (q.trim()) sp.set("q", q.trim().slice(0, 30));
    if (cursor) sp.set("cursor", cursor);
    const sc = scopes[Number(scope) - 1];
    if (scope && sc) {
      sp.set("scope_type", sc.type);
      sp.set("scope_value", sc.value);
    }
    try {
      const r = await api<AssistMembersPage>("GET", `/assist/members?${sp}`);
      if (id !== seq.current) return;
      setItems((cur) => (cursor ? [...cur, ...r.members] : r.members));
      setNext(r.next);
    } catch (e) {
      if (id === seq.current) setError((e as Error).message);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  };
  // 一打開就列出（最新加入在上）；改搜尋字、範圍、排序時停手 0.4 秒自動重查。
  useEffect(() => {
    if (!me.data?.isHelper) return;
    const t = setTimeout(() => void load(null), q.trim() ? 400 : 0);
    return () => clearTimeout(t);
  }, [me.data?.isHelper, scope, order, q]); // eslint-disable-line react-hooks/exhaustive-deps

  if (me.loading && !me.data) return <LoadingView />;
  if (!me.data?.isHelper)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="你目前不是協助窗口" body="中心審核員會自動負責自己中心的會員；其他範圍由超級管理員指定。" />
      </Screen>
    );

  return (
    <Screen header={false}>
      <AppText variant="callout" tone="muted">
        {me.data.all ? "你可以協助全部會員查看與修改基本資料。" : "你負責範圍內的會員。點一位會員可以看資料、協助修改；修改後直接生效，會員會收到通知。"}
      </AppText>
      {!me.data.all && scopes.length ? (
        <Select label="範圍" value={scope} options={[{ key: "", label: "全部範圍" }, ...scopes.map((s, i) => ({ key: String(i + 1), label: `${scopeText(s)}${s.source === "auto" ? "（審核員自動）" : ""}` }))]} onChange={setScope} />
      ) : null}
      <View style={[styles.search, { borderColor: c.border, backgroundColor: c.surface }]}>
        <Icon name="search" size={20} color={c.textMuted} />
        <TextInput value={q} onChangeText={setQ} returnKeyType="search" placeholder="搜尋姓名（1 個字也可以）" placeholderTextColor={c.textMuted} autoCorrect={false} maxLength={30} accessibilityLabel="搜尋會員姓名" style={[type.body, { flex: 1, color: c.text, minHeight: minTouch }]} />
      </View>
      <SegmentTabs value={order} onChange={setOrder} options={[{ key: "newest", label: "最新加入在上" }, { key: "oldest", label: "最早加入在上" }]} />
      {error ? <NoticeBox tone="danger" text={error} /> : null}
      {items.map((m) => (
        <Pressable key={m.memberId} accessibilityRole="button" accessibilityLabel={`查看${m.legalName || m.name || "這位會員"}的資料`} onPress={() => setOpen(m)} style={[styles.row, { borderColor: c.border, backgroundColor: c.surface }]}>
          <PersonLine
            name={m.name}
            legalName={m.legalName}
            avatarUrl={m.avatarUrl}
            center={m.center}
            extra={<AppText variant="caption" tone="muted">{[m.rankLabel, m.joinedAt ? `${joinedText(m.joinedAt)} 加入` : ""].filter(Boolean).join("・")}</AppText>}
          />
          <Icon name="chevron-forward" size={20} color={c.textMuted} />
        </Pressable>
      ))}
      {loading ? <LoadingLadybug /> : null}
      {!loading && !items.length && !error ? <EmptyState icon="people-outline" title={q.trim() ? "找不到符合的會員" : "目前沒有負責的會員"} /> : null}
      {next && !loading ? <Button variant="secondary" label="載入更多" onPress={() => void load(next)} fullWidth /> : null}
      {open ? <AssistMemberSheet member={open} onClose={() => setOpen(null)} onChanged={() => void load(null)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 64, padding: space.md, borderWidth: 1, borderRadius: radius.md },
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
});

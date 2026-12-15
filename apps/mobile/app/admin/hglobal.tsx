import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api, type HglobalListResponse, type HglobalMemberRow } from "@/api/client";
import { dateTime } from "@/features/format";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, LoadingView, Pill, Screen, SegmentTabs } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/**
 * 設定 › 寰宇判斷名單（杜杜龍 2026-12-16，只有超級管理員）：會員中心回答的「是不是寰宇」逐位列出（非寰宇／資料不足／寰宇），
 * 以及相簿「人物封面照」被放進「非寰宇」資料夾的人；「立刻重查」＝整批向會員中心重查。規則見 docs/rules/covers-media.md。
 */
type Tab = "album" | "no" | "unknown" | "yes";
const IDENTITY: Record<string, string> = { business: "安麗事業經營者", consumer: "安麗會員消費者", non_amway: "非安麗會員" };

export default function AdminHglobalScreen() {
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/hglobal");
  const { data: loaded, error, reload } = useApi<HglobalListResponse>(ok ? "/admin/hglobal" : null);
  const [fresh, setFresh] = useState<HglobalListResponse | null>(null);
  const [tab, setTab] = useState<Tab>("album");
  const [busy, setBusy] = useState(false);
  const data = fresh ?? loaded;
  if (!ok) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用" /></Screen>;
  if (!data) return <Screen header={false}>{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />}</Screen>;
  const by = (v: boolean | null) => data.members.filter((m) => m.hglobal === v);
  const lists = { no: by(false), unknown: by(null), yes: by(true) };
  const refresh = async () => {
    setBusy(true);
    try {
      setFresh(await api<HglobalListResponse>("POST", "/admin/hglobal/refresh", {}));
      flashText("已重查完成");
    } catch (e) {
      flashText(e instanceof Error ? e.message : "重查失敗，請稍後再試");
    } finally {
      setBusy(false);
    }
  };
  const open = (sub: string) => router.push({ pathname: "/people", params: { sub } });
  const row = (m: HglobalMemberRow) => (
    <Card key={m.memberSub}>
      <View style={{ flexDirection: "row", gap: space.sm, alignItems: "center", flexWrap: "wrap" }}>
        <AppText variant="headline" style={{ flexShrink: 1 }} numberOfLines={1}>{m.name || "（查不到名字）"}</AppText>
        {m.inAlbum ? <Pill label="有人物封面照" tone="success" /> : null}
      </View>
      <AppText variant="caption" tone="muted">
        身份：{m.identity ? (IDENTITY[m.identity] ?? m.identity) : "（沒有資料）"}・最後查詢 {dateTime(m.checkedAt)}
        {m.sharerNames.length ? `・上台名字：${m.sharerNames.join("、")}` : ""}
      </AppText>
      <View style={{ flexDirection: "row" }}>
        <Button variant="ghost" label="看這位會員" icon="person-outline" onPress={() => open(m.memberSub)} />
      </View>
    </Card>
  );
  return (
    <Screen header={false}>
      <AppText variant="caption" tone="muted">
        「是不是寰宇」由會員中心依身份、中心、系統直接回答，每天凌晨 3 點自動重查，會員改資料時也會立刻重查。
        {data.initial ? `上線時整批查了 ${data.initial.total} 位（${data.initial.saved} 位有結果）。` : ""}
      </AppText>
      <Button label={busy ? "重查中…" : "立刻重查全部會員"} icon="refresh-outline" disabled={busy} onPress={refresh} />
      <SegmentTabs<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { key: "album", label: `相簿非寰宇 ${data.albumNonHg.length}` },
          { key: "no", label: `非寰宇 ${lists.no.length}` },
          { key: "unknown", label: `資料不足 ${lists.unknown.length}` },
          { key: "yes", label: `寰宇 ${lists.yes.length}` },
        ]}
      />
      {tab === "album" ? (
        <>
          <AppText variant="caption" tone="muted">相簿「人物封面照 › 非寰宇」資料夾裡的人（有人物照的上台者，只有超級管理員看得到）。{data.albumAt ? `名單更新於 ${dateTime(data.albumAt)}，伺服器每 10 分鐘自動重算。` : ""}</AppText>
          {!data.albumNonHg.length ? <EmptyState icon="images-outline" title="非寰宇資料夾目前是空的" /> : null}
          {data.albumNonHg.map((p) => (
            <Card key={p.key}>
              <View style={{ flexDirection: "row", gap: space.sm, alignItems: "center" }}>
                <AppText variant="headline" style={{ flexShrink: 1 }} numberOfLines={1}>{p.name}</AppText>
                <Pill label={p.member ? "已綁定會員" : "人名簿（非會員）"} tone={p.member ? "success" : "warning"} />
              </View>
            </Card>
          ))}
        </>
      ) : (
        <>
          <AppText variant="caption" tone="muted">
            {tab === "no" ? "會員中心回答「確定不是寰宇」的會員。" : tab === "unknown" ? "資料不足（例如中心或系統還沒填、填「不知道」），會照常列在人物封面照。" : "會員中心回答是寰宇的會員。"}
          </AppText>
          {!lists[tab].length ? <EmptyState icon="people-outline" title="沒有會員" /> : null}
          {lists[tab].map(row)}
        </>
      )}
    </Screen>
  );
}

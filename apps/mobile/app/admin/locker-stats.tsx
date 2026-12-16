import { router } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { api, LOCKER_KIND_LABEL, LOCKER_KINDS, LOCKER_NAME, type LockerStats } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { Stepper } from "@/ui/stepper";
import { bytesText, dateOnly, lockerHref } from "@/features/locker/locker-util";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Card, Chips, EmptyState, ErrorView, Field, Icon, LoadingView, NoticeBox, Pill, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";

const WEBHOOK = "https://learn.hglobal1985.com/api/v2/line/webhook";

/**
 * 設定 › Line儲存櫃 › 會員空間統計（超級管理員，杜杜龍 2026-12-11）：每位會員的儲存櫃用了多少雲端空間、各類型幾個，
 * 點一列直接跳到那位會員的儲存櫃。最上面是整體狀態（總用量、LINE 官方帳號有沒有接好、還沒存好的訊息）。
 */
export default function LockerStatsScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/locker-stats");
  const { data, error, loading, reload } = useApi<LockerStats>(ok ? "/admin/locker/stats" : null);
  const [sort, setSort] = useState<"bytes" | "recent" | "name">("bytes");
  const [quota, setQuota] = useState<QuotaEdit | null>(null);
  if (!ok) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  if (error && !data) return <Screen header={false}><ErrorView message={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen header={false}>{loading ? <LoadingView /> : null}</Screen>;
  const rows = [...data.rows].sort((a, b) => (sort === "bytes" ? b.bytes - a.bytes : sort === "recent" ? (b.lastAt ?? "").localeCompare(a.lastAt ?? "") : a.ownerName.localeCompare(b.ownerName, "zh-Hant")));
  const top = Math.max(1, ...data.rows.map((r) => r.bytes));
  const copy = () => {
    if (Platform.OS === "web" && typeof navigator !== "undefined") void navigator.clipboard?.writeText(WEBHOOK).then(() => flashText("已複製收訊網址"), () => flashText("複製失敗，請手動選取"));
  };
  return (
    <Screen header={false}>
      <Card>
        <AppText variant="headline">整體狀態</AppText>
        <View style={{ flexDirection: "row", gap: space.sm }}>
          <Stat label="總使用空間" value={bytesText(data.totalBytes)} />
          <Stat label="儲存櫃" value={`${data.rows.length} 個`} />
          <Stat label="等待存檔" value={`${data.inbox.pending} 則`} />
        </View>
        {data.configured ? <NoticeBox tone="success" text="LINE 官方帳號已接好，正在收訊。" /> : <NoticeBox tone="warning" text="LINE 官方帳號的金鑰還沒放進 Cloudflare 後台，現在收不到 LINE 傳來的檔案。需要兩個機密變數：LINE_CHANNEL_SECRET、LINE_CHANNEL_ACCESS_TOKEN。" />}
        {data.inbox.fail ? <NoticeBox tone="warning" text={`最近 30 天有 ${data.inbox.fail} 則訊息沒有存成功（空間滿了、檔案太大，或 LINE 已經不保留）。`} /> : null}
        <AppText variant="caption" tone="muted">
          LINE 後台「Messaging API › Webhook 網址」要填：
        </AppText>
        <AppText variant="callout" selectable style={{ fontWeight: "700" }}>
          {WEBHOOK}
        </AppText>
        <Button variant="secondary" label="複製收訊網址" icon="copy-outline" onPress={copy} fullWidth />
      </Card>
      <Chips title="排序" value={sort} onChange={setSort} options={[{ key: "bytes", label: "空間大到小" }, { key: "recent", label: "最近上傳" }, { key: "name", label: "姓名" }]} />
      {rows.length ? null : <EmptyState icon="file-tray-outline" title={`還沒有人開通${LOCKER_NAME}`} body="符合資格的會員第一次打開「我 › Line儲存櫃」或用 LINE 傳東西時，就會自動建立。" />}
      {rows.map((r) => (
        <Pressable key={r.ownerSub} accessibilityRole="button" accessibilityLabel={`打開${r.ownerName}的儲存櫃，已用 ${bytesText(r.bytes)}`} onPress={() => router.push(lockerHref(r.ownerSub) as never)} style={({ pressed }) => [{ borderWidth: 1, borderColor: c.border, borderRadius: radius.md, backgroundColor: c.surface, padding: space.md, gap: space.xs }, pressed && { opacity: 0.85 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="headline" numberOfLines={1}>
                {r.ownerName}
              </AppText>
              <AppText variant="caption" tone="muted" numberOfLines={1}>
                {[r.centerLabel, r.lastAt ? `最近 ${dateOnly(r.lastAt)}` : "還沒有檔案"].filter(Boolean).join("・")}
              </AppText>
            </View>
            <AppText variant="headline" style={{ fontWeight: "800", color: c.accentText }}>
              {bytesText(r.bytes)}
            </AppText>
            <Icon name="chevron-forward" size={22} color={c.textMuted} />
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: c.surfaceMuted, overflow: "hidden" }}>
            <View style={{ width: `${Math.max(r.bytes ? 2 : 0, Math.round((r.bytes / top) * 100))}%`, height: "100%", backgroundColor: c.accent }} />
          </View>
          <AppText variant="callout" tone="muted">
            {LOCKER_KINDS.map((k) => `${LOCKER_KIND_LABEL[k]} ${r.counts[k]}`).join("・")}
            {r.saved ? `・壓縮已省 ${bytesText(r.saved)}` : ""}
          </AppText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.xs }}>
            {/* 容量上限與來源；點了可以針對這位會員開放特殊容量（杜杜龍 2026-12-12）。 */}
            <Pressable accessibilityRole="button" accessibilityLabel={`調整${r.ownerName}的容量上限`} onPress={() => setQuota({ sub: r.ownerSub, name: r.ownerName, gb: r.quotaGb ?? 0, special: r.quotaSource === "override", note: r.quotaNote ?? "" })} style={{ minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: c.accent, justifyContent: "center" }}>
              <AppText variant="caption" style={{ color: c.accentText, fontWeight: "800" }}>
                容量：{r.quotaSource === "none" ? "未開放（獎銜沒有對應一級）" : `${r.quotaGb ? `${r.quotaGb}GB` : "不限"}${r.quotaSource === "override" ? "（特殊指定）" : r.quotaSource === "tier" ? "（依獎銜）" : ""}`} ›
              </AppText>
            </Pressable>
            {r.lineBound ? null : <Pill label="還沒綁定 LINE" tone="warning" />}
            {r.members ? <Pill label={`協作者 ${r.members} 位`} /> : null}
          </View>
        </Pressable>
      ))}
      {quota ? <QuotaSheet q={quota} onClose={() => setQuota(null)} onSaved={() => (setQuota(null), reload())} /> : null}
    </Screen>
  );
}

type QuotaEdit = { sub: string; name: string; gb: number; special: boolean; note: string };
/** 針對一位會員開放特殊容量（優先於依獎銜分級）；「改回依獎銜」＝取消特殊指定。 */
function QuotaSheet({ q, onClose, onSaved }: { q: QuotaEdit; onClose: () => void; onSaved: () => void }) {
  const [gb, setGb] = useState(q.gb);
  const [note, setNote] = useState(q.note);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (body: { gb: number | null; note?: string }) => {
    setBusy(true);
    setError(null);
    try {
      await api("PUT", "/admin/locker/quota", { sub: q.sub, ...body });
      flashText(body.gb === null ? "已改回依獎銜分級" : "已設定特殊容量");
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditSheet title={`${q.name}的容量上限`} onClose={onClose} onSave={() => void send({ gb, note })} dirty={gb !== q.gb || note !== q.note} busy={busy} error={error}>
      <NoticeBox text={q.special ? "這位會員目前用的是特殊指定的容量。" : "這位會員目前依獎銜分級。設定後會改用你指定的容量，不再跟著獎銜變動。"} />
      <Stepper label="特殊容量" hint="0＝不限容量" value={gb} min={0} max={1000} step={1} unit="GB" zero="不限容量" onChange={setGb} />
      <Field label="備註（可不填）" value={note} onChange={(t) => setNote(t.slice(0, 100))} placeholder="例：講師資料多，特別開放" />
      {/* 沒有特殊指定時保持顯示、灰色（不能用的功能不隱藏）。 */}
      <Button variant="cancel" label="改回依獎銜分級" disabled={!q.special || busy} onPress={() => void send({ gb: null })} fullWidth />
    </EditSheet>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, minWidth: 0, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, paddingVertical: space.sm, alignItems: "center", gap: 2 }}>
      <AppText variant="headline" numberOfLines={1} style={{ fontWeight: "800" }}>
        {value}
      </AppText>
      <AppText variant="caption" tone="muted" numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

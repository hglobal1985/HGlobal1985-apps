import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { api } from "@/api/client";
import { CLOUD_NEAR, cloudPct, type CloudGroup, type CloudItem, type CloudMeter, type CloudUsage } from "../../../launch/src/contract/cloud-usage";
import { canUseSuperPage } from "@/features/perm/access";
import { axisDays, Columns, md } from "@/features/stats/columns";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, Icon, LoadingView, NoticeBox, Pill, Screen, type IconName } from "@/ui";

const GROUPS: { key: CloudGroup; title: string }[] = [
  { key: "host", title: "主機與網站" },
  { key: "ai", title: "AI" },
  { key: "store", title: "儲存" },
  { key: "other", title: "其他服務" },
];
/** 圖示寫在這裡（打包時只留畫面程式裡寫到的圖示）。 */
const ICONS: Record<string, IconName> = {
  host: "hardware-chip-outline", browser: "browsers-outline", site: "globe-outline", room: "chatbubbles-outline", queue: "list-outline",
  ai: "sparkles-outline", claude: "color-wand-outline", files: "folder-open-outline", data: "server-outline", cache: "flash-outline", thumb: "image-outline",
  email: "mail-outline", mux: "videocam-outline", yt: "logo-youtube",
};
const TWD = 32;
const usd = (n: number) => `US$${n.toFixed(2)}`;
const twd = (n: number) => `約 NT$${Math.round(n * TWD).toLocaleString("en-US")}`;
/** 大數字寫成「88.8 萬」「250 億」，比較好唸。 */
const big = (n: number): string => {
  const f = (x: number) => (Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 10) / 10).toLocaleString("en-US");
  return n >= 1e8 ? `${f(n / 1e8)} 億` : n >= 1e5 ? `${f(n / 1e4)} 萬` : n > 0 && n < 0.05 ? "不到 0.1" : f(n);
};
const amount = (m: CloudMeter) => `${big(m.used)}${m.limit === null ? "" : `／${big(m.limit)}`} ${m.unit}`;
const share = (m: CloudMeter) => (m.limit ? m.used / m.limit : 0);
/** 收合時代表這一項的那條額度：用得最兇的。 */
const topMeter = (i: CloudItem) => [...i.meters].sort((a, b) => share(b) - share(a))[0];

function Bar({ pct }: { pct: number }) {
  const { c } = useTheme();
  return (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: c.surfaceMuted, overflow: "hidden" }}>
      <View style={{ width: `${pct > 0 ? Math.max(1, Math.min(100, pct * 100)) : 0}%`, height: 8, borderRadius: 4, backgroundColor: pct >= 1 ? c.dangerFill : pct >= CLOUD_NEAR ? c.warning : c.accent }} />
    </View>
  );
}

/**
 * 設定 › 統計與容量 › 額度與空間 › 額度與花費（杜杜龍 2026-12-24）：全部雲端服務各用了多少、免費包含多少、這個帳單月多花多少。
 * 最上面是合計與每天多花的錢；下面每一項預設收起，看得到用了幾成，點開看細項、每天用量、主要用在哪裡、超過怎麼算錢。
 * 數字問 Cloudflare 的統計服務（晚幾分鐘），不自動更新，要看最新的按「重新讀取」。規則見 docs/rules/performance-ops.md「額度與花費」。
 */
export default function CloudUsageScreen() {
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/cloud-usage");
  const { data, error, loading, reload } = useApi<CloudUsage>(ok ? "/admin/cloud-usage" : null);
  const [fresh, setFresh] = useState<CloudUsage | null>(null);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  if (!ok) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  const v = fresh ?? data;
  if (!v) return <Screen header={false}>{loading ? <LoadingView /> : <ErrorView message={error ?? "讀取失敗"} onRetry={reload} />}</Screen>;
  const again = async () => {
    setBusy(true);
    setBad(null);
    try {
      setFresh(await api<CloudUsage>("GET", "/admin/cloud-usage?fresh=1"));
    } catch (e) {
      setBad((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // 每天多花的錢：各項加起來；點長條看那天花在哪裡
  const days = [...new Set(v.items.filter((i) => i.bill === "cloudflare").flatMap((i) => i.days.map((d) => d.day)))].sort();
  const daily = days.map((day) => {
    const by = v.items.map((i) => ({ t: i.title, u: i.days.find((d) => d.day === day)?.usd ?? 0 })).filter((x) => x.u >= 0.005).sort((a, b) => b.u - a.u);
    const sum = by.reduce((n, x) => n + x.u, 0);
    return { key: day, n: sum, tip: `${md(day)}：${sum ? `多花 ${usd(sum)}（${by.slice(0, 3).map((x) => `${x.t} ${x.u.toFixed(2)}`).join("、")}）` : "沒有多花錢"}` };
  });
  const missing = v.items.filter((i) => i.error).length;
  return (
    <Screen header={false}>
      <Card style={{ gap: space.sm }}>
        <AppText variant="callout" tone="muted">這個帳單月到現在，多花了大約</AppText>
        <AppText variant="display" style={{ fontWeight: "800" }}>{usd(v.usd)}</AppText>
        <AppText variant="headline">{twd(v.usd)}</AppText>
        <AppText variant="caption" tone="muted">
          {`${md(v.period.from)}～${md(v.period.to)}，今天是第 ${v.period.nth} 天（共 ${v.period.total} 天）。這是超過免費額度的部分，另外還有每月固定月租 ${usd(v.baseUsd)}。`}
        </AppText>
        {missing ? <NoticeBox tone="warning" text={`有 ${missing} 項讀不到，合計沒有算進去。`} /> : null}
        <Columns bare summary="每天多花多少（點一下長條看花在哪裡）" axis={axisDays(days)} data={daily} />
        <AppText variant="caption" tone="muted">照官方價目自己算的估計值，正式金額以 Cloudflare 帳單為準。讀取時間 {new Date(v.generatedAt).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })}（台灣時間）。</AppText>
        {bad ? <NoticeBox tone="danger" text={bad} /> : null}
        <Button label="重新讀取" icon="refresh-outline" variant="secondary" loading={busy} onPress={() => void again()} />
      </Card>
      {GROUPS.map((g) => (
        <View key={g.key} style={{ gap: space.sm }}>
          <AppText variant="headline">{g.title}</AppText>
          {v.items.filter((i) => i.group === g.key).map((i) => <Item key={i.key} i={i} open={open === i.key} onPress={() => setOpen(open === i.key ? null : i.key)} />)}
        </View>
      ))}
    </Screen>
  );
}

function Item({ i, open, onPress }: { i: CloudItem; open: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const top = topMeter(i);
  const pct = cloudPct(i);
  const state = i.error ? { label: "讀不到", tone: "neutral" as const } : i.usd >= 0.005 ? { label: `多花 ${usd(i.usd)}`, tone: "danger" as const } : pct >= CLOUD_NEAR ? { label: `用了 ${Math.round(pct * 100)}%`, tone: "warning" as const } : { label: "免費內", tone: "success" as const };
  return (
    <Card style={{ gap: space.sm }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${i.title}，${state.label}，點一下${open ? "收起" : "看細項"}`} onPress={onPress} style={{ gap: 6, minHeight: minTouch, justifyContent: "center" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          <Icon name={ICONS[i.key] ?? "cloud-outline"} size={22} color={c.accent} />
          <AppText variant="headline" style={{ flex: 1 }} numberOfLines={1}>{i.title}</AppText>
          <Pill label={state.label} tone={state.tone} />
          <Icon name={open ? "chevron-up" : "chevron-down"} size={18} color={c.textMuted} />
        </View>
        {top ? <Bar pct={share(top)} /> : null}
        {i.error ? <AppText variant="caption" style={{ color: c.danger }}>{i.error}</AppText> : top ? <AppText variant="caption" tone="muted">{top.label} {amount(top)}</AppText> : null}
        {i.live?.warn ? <AppText variant="caption" style={{ color: c.danger, fontWeight: "700" }}>{i.live.text}</AppText> : null}
      </Pressable>
      {open ? (
        <View style={{ gap: space.md, borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
          <AppText variant="callout">{i.what}</AppText>
          {i.live && !i.live.warn ? <AppText variant="callout" style={{ fontWeight: "700" }}>{i.live.text}</AppText> : null}
          {i.meters.map((m) => (
            <View key={m.label} style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: space.sm }}>
                <AppText variant="callout" style={{ flex: 1, fontWeight: "700" }}>{m.label}</AppText>
                <AppText variant="callout">{amount(m)}</AppText>
              </View>
              {m.limit ? <Bar pct={share(m)} /> : null}
              <AppText variant="caption" tone="muted">{m.over}{m.usd >= 0.005 ? `；目前多花 ${usd(m.usd)}` : ""}</AppText>
            </View>
          ))}
          {i.days.length > 1 ? (
            <Columns bare summary={`每天的${i.meters[0]?.label.replace(/^(今天|這個月|目前)(用掉的|產生的)?/, "") ?? "用量"}（${i.dayUnit}）`} axis={axisDays(i.days.map((d) => d.day))} data={i.days.map((d) => ({ key: d.day, n: d.n, tip: `${md(d.day)}：${big(d.n)} ${i.dayUnit}${d.usd >= 0.005 ? `，多花 ${usd(d.usd)}` : ""}` }))} />
          ) : null}
          {i.parts?.length ? (
            <View style={{ gap: 6 }}>
              <AppText variant="callout" style={{ fontWeight: "700" }}>主要用在哪裡</AppText>
              {i.parts.map((p) => (
                <View key={p.label} style={{ gap: 2 }}>
                  <View style={{ flexDirection: "row", gap: space.sm }}>
                    <AppText variant="caption" style={{ flex: 1 }}>{p.label}</AppText>
                    <AppText variant="caption" style={{ fontWeight: "700" }}>{big(p.n)} {i.partUnit}</AppText>
                  </View>
                  <View style={{ height: 6, borderRadius: 3, backgroundColor: c.surfaceMuted, overflow: "hidden" }}><View style={{ height: 6, borderRadius: 3, backgroundColor: c.accent, width: `${Math.max(1, (p.n / i.parts![0]!.n) * 100)}%` }} /></View>
                </View>
              ))}
            </View>
          ) : null}
          {i.note ? <AppText variant="caption" tone="muted">{i.note}</AppText> : null}
          <AppText variant="caption" tone="muted">重新計算：{i.cycle}。{i.bill === "cloudflare" ? "帳單上的名稱：" : "服務名稱："}{i.tech}</AppText>
          {i.link ? <Button label={i.link.label} icon="chevron-forward-outline" variant="secondary" onPress={() => router.push(i.link!.path as never)} /> : null}
        </View>
      ) : null}
    </Card>
  );
}

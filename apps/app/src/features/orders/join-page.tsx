/**
 * 報名頁（/course/:id/join）：看清楚內容、按一次就報名。
 * 邀請連結會帶 ?code=：直接用那一組，不用自己打。課程頁上的報名按鈕在 features/play/course/join.tsx。
 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Cover, PageHead, dayRange, useDayTag, useHeadRatio } from "@kit/content";
import { api, errorText, refresh, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useLayout, useTheme } from "@kit/theme";
import { Button, Card, ErrorView, Field, flashText, Icon, type IconName, Pill, Screen, SkeletonRows, Text, today, undoBar } from "@kit/ui";
import { useSession } from "@kit/session";
import type { CourseCard } from "@shared/content.ts";
import { priceText } from "@shared/text.ts";
import { hostLine } from "@shared/title-block.ts";
import { maskTitle } from "@shared/watch/mask.ts";
import { dayLine, placeLine } from "@shared/watch/when.ts";
import { type JoinPage as Page, type JoinResult, ORDER_LABEL } from "@shared/walk/order.ts";
import { cancelOrder } from "./mine.tsx";
import { TONE, TOUCHED } from "./say.ts";

export default function JoinPage() {
  const { id, code: given } = useLocalSearchParams<{ id: string; code?: string }>();
  const { state, viewer } = useSession();
  const { sp } = useTheme();
  const { width } = useLayout();
  const ratio = useHeadRatio();
  const tag = useDayTag();
  const { data: d, fail, loading, reload } = useApi<Page>(`/courses/${id}/join`, { fresh: 5 });
  const [code, setCode] = useState(given ?? "");
  const [busy, setBusy] = useState(false);
  if (!d)
    return (
      <Screen title="報名" up="/find" onRefresh={reload}>
        {loading ? <SkeletonRows count={3} picture /> : <ErrorView fail={fail!} onRetry={reload} />}
      </Screen>
    );
  const x = d.card;
  const text = code.trim();
  // 審核中的人後來拿到邀請碼，也可以再送一次，當下開通。
  const canCode = d.code && !!viewer && (d.can || d.order?.state === "pending");
  const send = async () => {
    if (!viewer) return go(`/gate?back=${encodeURIComponent(`/course/${id}/join${text ? `?code=${encodeURIComponent(text)}` : ""}`)}`);
    setBusy(true);
    try {
      const r = await api<JoinResult>("POST", "/orders", { course: x.id, ...(canCode && text ? { code: text } : {}) });
      await refresh(...TOUCHED);
      if (r.undo) undoBar(r.undo, () => refresh(...TOUCHED));
      else flashText("已經報名了");
      if (r.order.state === "ok") go(x.path, "replace");
    } catch (e) {
      flashText(errorText(e), "bad");
      await reload();
    } finally {
      setBusy(false);
    }
  };
  const mine = d.order && (d.order.state === "pending" || d.order.state === "ok") ? d.order : null;
  // 沒有繳費這件事：一律「免費報名」，有原價的只寫原價（杜杜龍 2026-12-13）。
  const label = state === "unknown" ? "正在認你是誰" : !viewer ? "登入後報名" : canCode && text ? "用邀請碼報名" : d.can ? "免費報名" : x.priceTba ? "尚未開放報名" : "目前不能報名";
  const sub = [x.price ? priceText(x.price) : "", d.review && !(canCode && text) ? "審核通過後開通" : ""].filter(Boolean).join("・");
  return (
    <Screen title="報名" up={x.path} onRefresh={reload}>
      <PageHead title={x.title} from={x.series ? { name: x.series.name, href: `/series/${x.series.id}` } : x.place ? { name: x.place.name, href: x.place.path } : null} when={dayLine(x)} host={hostLine(x.hosts.map((h) => h.name), placeLine(x))} cover={<Cover pic={x.pic} title={x.title} tint={x.tint} w={Math.min(width, 800)} ratio={ratio} when={tag(x.starts, x.ends)} eager />} />
      <Card gap={10}>
        <Facts x={x} review={d.review} />
      </Card>
      {mine ? (
        <Card gap={10}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
            <Pill label={ORDER_LABEL[mine.state]} tone={TONE[mine.state]} />
            <Text style={{ flex: 1 }}>{mine.state === "ok" ? "你已經報名了" : `由${mine.desk.join("、") || "總部"}審核，通過就會通知你`}</Text>
          </View>
          {mine.state === "ok" ? <Button fullWidth label={x.lessons ? "去看課" : "看課程內容"} icon="play" href={x.path} /> : null}
          <Button variant="cancel" fullWidth label="取消報名" loading={busy && !text} onPress={() => void cancelOrder(mine.id, setBusy)} />
        </Card>
      ) : null}
      {canCode ? <Field label={mine ? "拿到邀請碼了？輸入就馬上開通" : "邀請碼（沒有可以不填）"} value={code} onChange={setCode} placeholder="邀請你的人給的那一組" max={40} clearable /> : null}
      {(!mine || (canCode && text)) && !(viewer && !d.can && !canCode && x.gate.why !== "enroll" && !x.priceTba) ? (
        <View style={{ gap: sp(8) }}>
          <Button variant="register" fullWidth label={label} sub={sub || undefined} loading={busy} disabled={state === "unknown"} why={viewer && !d.can && !canCode ? d.text : undefined} onPress={() => void send()} />
          {state === "unknown" || (viewer && !d.can) ? null : (
            <Text variant="callout" tone="muted" center>
              {canCode && text ? "邀請碼對了，當下就開通" : d.text}
            </Text>
          )}
        </View>
      ) : null}
      {viewer && !mine && !d.can && !canCode && x.gate.why !== "enroll" && !x.priceTba ? (
        <Card>
          <Text center>{x.gate.why === "rank" ? maskTitle(x) : d.text}</Text>
        </Card>
      ) : null}
      {d.about ? (
        <Card gap={6}>
          <Text variant="headline">課程介紹</Text>
          <Text>{d.about}</Text>
        </Card>
      ) : null}
    </Screen>
  );
}
/** 時間、地點、誰講、費用、資格：一行一件事。 */
function Facts({ x, review }: { x: CourseCard; review: boolean }) {
  const rows: [IconName, string][] = [
    ["calendar-outline", dayRange(x.starts, x.ends, today())],
    ["location-outline", x.online ? "線上" : [...new Set([x.location, ...x.hosts.map((h) => h.name)].filter(Boolean))].join("・")],
    ["person-outline", x.who ? [x.who.name, x.who.rank].filter(Boolean).join(" ") : ""],
    ["pricetag-outline", x.priceTba ? "費用還沒公布" : priceText(x.price)],
    ["people-outline", x.inviteOnly ? "指定邀請" : x.rank ? `${x.rank.name}以上${x.presidentOk ? "，會長也可以" : ""}` : "所有會員都可以"],
    ["shield-checkmark-outline", review ? "送出後要等人審核" : ""],
  ];
  const { c, sp } = useTheme();
  return (
    <View style={{ gap: sp(8) }}>
      {rows.map(([icon, t]) =>
        t ? (
          <View key={icon} style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
            <Icon name={icon} size={20} color={c.accentText} />
            <Text style={{ flex: 1 }}>{t}</Text>
          </View>
        ) : null,
      )}
    </View>
  );
}

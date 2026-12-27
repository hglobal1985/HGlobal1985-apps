/** 群發（/chat/broadcast）：選給誰、寫內容、加附件、馬上發或預約。用自己、寰宇總部或中心的身分；現在不能用的身分照樣看得到，寫為什麼。 */
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi, withQuery } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, DateSelect, EmptyState, ErrorView, Field, flashText, FormBlock, Icon, IconButton, lazyPart, Loading, Screen, SegmentTabs, Select, SheetRow, Text, today } from "@kit/ui";
import { asOfUnit, BC_ANY, BC_FILTER_LABEL, BC_FILTERS, type BcAccess, type BcDraft, type BcFilter, type BcFilterKey, type BcOptions, type BcSender, CHAT_TEXT_MAX, noFilter, unitOfAs } from "@shared/chat.ts";
import { fileIcon } from "../../studio/pics.ts";
import { useLate } from "../late.ts";
import { bcSink, clearDraft, type Draft, draft, dropPart, edit, isBlank, openDraft, type Part, sendAs, sendAtOf } from "./draft.ts";
import { again, History } from "./history.tsx";
import { WhoSheet } from "./who-sheet.tsx";

const Plus = lazyPart(() => import("../plus"));
const TIMES = Array.from({ length: 24 * 4 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);

export default function BroadcastPage() {
  const { as } = useLocalSearchParams<{ as?: string }>();
  const { data, fail, reload } = useApi<BcAccess>("/chat/broadcast/access", { fresh: 60 });
  if (data) return <Desk can={data} first={as === "hq" || as?.startsWith("c-") ? (as as BcSender) : null} />;
  return (
    <Screen title="群發訊息" up="/chat">
      {fail ? <ErrorView fail={fail} onRetry={reload} /> : <Loading />}
    </Screen>
  );
}
/** 用這個身分現在為什麼不能發；可以就是空的。 */
function whyNot(can: BcAccess, sender: BcSender): string {
  if (sender === "me") return can.me.why;
  if (sender === "hq") return can.hq ? "" : "只有可以替寰宇總部群發的人能用這個身分。需要的話，請超級管理員在後台「溝通 › 聊天」打開你的「可以群發」。";
  return can.centers.some((x) => asOfUnit(x.id) === sender) ? "" : "只有這個中心有職務的人和小編可以用中心的身分群發。";
}
/** 三種身分切換；管好幾個中心的再選是哪一個。只有自己一種的不用選。 */
function Who({ can, sender }: { can: BcAccess; sender: BcSender }) {
  const unit = unitOfAs(sender);
  const kind = unit ? "center" : sender === "hq" ? "hq" : "me";
  const all = [...(can.hq || kind === "hq" ? [{ key: "hq" as const, label: "寰宇總部" }] : []), ...(can.centers.length ? [{ key: "center" as const, label: can.centers.length === 1 ? can.centers[0]!.name : "中心" }] : []), { key: "me" as const, label: "我自己" }];
  if (all.length < 2) return null;
  return (
    <FormBlock title="用誰的名義">
      <SegmentTabs value={kind} onChange={(k) => sendAs(k === "center" ? (asOfUnit(can.centers[0]!.id) as BcSender) : k)} options={all} />
      {unit && can.centers.length > 1 ? <Select label="哪一個中心" value={unit} options={can.centers.map((x) => ({ key: x.id, label: x.name }))} onChange={(id) => sendAs(asOfUnit(id) as BcSender)} /> : null}
    </FormBlock>
  );
}

const say = (o: BcOptions, k: BcFilterKey, ids: readonly string[]): string => (ids.includes(BC_ANY) ? "所有有職務的人" : ids.map((id) => o[k].find((x) => x.id === id)?.label ?? id).join("、"));
const some = (f: BcFilter): boolean => BC_FILTERS.some((k) => f[k].length);
function Desk({ can, first }: { can: BcAccess; first: BcSender | null }) {
  const { sp } = useTheme();
  // 從哪裡點進來就用哪個身分；右上角點進來的是自己，寫到一半的草稿留著原本選的。
  useEffect(() => {
    openDraft();
    if (first) sendAs(first);
    else if (isBlank(draft.get())) sendAs("me");
  }, [first]);
  const d = draft.use();
  const sender = d.sender ?? first ?? "me";
  const no = whyNot(can, sender);
  const center = can.centers.find((x) => asOfUnit(x.id) === sender);
  const hold = can.hold && !!center;
  const all = sender === "hq" ? "全體會員" : center ? `${center.name}的全部會員` : "你的好友、同中心、上線、下線";
  const { data: options } = useApi<BcOptions>(no ? null : withQuery("/chat/broadcast/options", { sender }), { fresh: 60 });
  const [which, setWhich] = useState<BcFilterKey | null>(null);
  const [plus, setPlus] = useState(false);
  const [busy, setBusy] = useState<"send" | "test" | null>(null);
  const n = useCount(no ? null : sender, d.filter);
  const waiting = d.parts.some((p) => p.up !== undefined);
  const bad = d.parts.some((p) => p.bad);
  const empty = !d.body.trim() && !d.parts.length;
  const past = !!d.day && Date.parse(sendAtOf(d)!) < Date.now();
  const why = sender === "me" && !can.me.left ? `今天的 ${can.me.perDay} 次已經用完了，明天就可以再發` : empty ? "先寫內容，或加一個附件" : waiting ? "附件還在傳，等一下就好" : bad ? "有附件沒傳成功，先拿掉再試" : past ? "預約的時間已經過了" : n === 0 ? "沒有符合條件的會員" : undefined;
  const body = (): BcDraft => ({ sender, body: d.body.trim(), parts: d.parts.map(({ kind, id, name }) => ({ kind, id, name })), filter: d.filter, sendAt: sendAtOf(d) });
  const send = async () => {
    setBusy("send");
    try {
      const { item } = await api<{ item: { total: number; state: string } }>("POST", "/chat/broadcast", body());
      clearDraft();
      flashText(item.state === "hold" ? "已經存好，正式上線後才會發" : item.state === "sched" ? "已經預約好了" : `已發給 ${item.total} 位`, "good");
      void again();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(null);
  };
  const test = async () => {
    setBusy("test");
    try {
      const { id } = await api<{ id: number }>("POST", "/chat/broadcast/test", body());
      go(`/chat/${id}`);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(null);
  };
  const filters = BC_FILTERS.filter((k) => !center || k !== "units");
  const log = <History sender={sender} title={sender === "hq" ? "寰宇總部發過的" : center ? `${center.name}發過的` : "我發過的"} hold={can.hold} />;
  if (no)
    return (
      <Screen title="群發訊息" up="/chat" width="read" onRefresh={again}>
        <Who can={can} sender={sender} />
        <EmptyState icon="megaphone-outline" title={sender === "me" ? "你現在還不能用自己的名義群發" : "你現在還不能用這個身分群發"} body={no} action={sender === "me" && can.centers.length ? <Button icon="business-outline" label={can.centers.length === 1 ? `改用${can.centers[0]!.name}發` : "改用中心發"} onPress={() => sendAs(asOfUnit(can.centers[0]!.id) as BcSender)} /> : undefined} />
        {sender === "me" && can.me.had ? log : null}
      </Screen>
    );
  return (
    <Screen
      title="群發訊息"
      up="/chat"
      width="read"
      onRefresh={again}
      footer={<Button fullWidth icon={hold ? "save-outline" : d.day ? "time-outline" : "send"} label={hold ? "先存著" : n === null ? "發送" : d.day ? `預約發給 ${n} 位` : `發給 ${n} 位`} sub={hold ? "預覽版不會真的發出去" : d.day ? `${d.day.slice(5).replace("-", "/")} ${d.time}` : undefined} disabled={!!why} why={why} loading={busy === "send"} onPress={() => void send()} />}
    >
      <Who can={can} sender={sender} />
      {hold ? <Text tone="warning">這裡是預覽版：中心廣播會先存在下面的紀錄，會員不會收到。正式上線後，到這裡按「發出」才會送出去。</Text> : null}
      {sender === "me" ? <Text tone="muted">{`用自己的名義一天最多 ${can.me.perDay} 次，今天還可以發 ${can.me.left} 次`}</Text> : null}
      <FormBlock title="給誰">
        <Text tone={some(d.filter) ? "default" : "muted"}>{some(d.filter) ? `從${all}裡面挑，每一類都要符合的人才會收到` : `${all}${options ? `（${options.all} 位）` : ""}；要縮小範圍就選下面的`}</Text>
        <View>
          {filters.map((k) => (
            <SheetRow key={k} icon={ICON[k]} title={BC_FILTER_LABEL[k]} subtitle={d.filter[k].length && options ? say(options, k, d.filter[k]) : "不限"} count={d.filter[k].length || undefined} chevron disabled={!options} why={options ? undefined : "讀取中，請再按一次"} onPress={() => setWhich(k)} />
          ))}
        </View>
        {some(d.filter) ? <Button size="small" variant="ghost" icon="refresh" label="不挑了，全部都發" onPress={() => edit({ filter: noFilter() })} /> : null}
      </FormBlock>
      <FormBlock title="內容">
        <Field value={d.body} onChange={(text) => edit({ body: text })} multiline rows={6} max={CHAT_TEXT_MAX} placeholder="要告訴大家什麼？" />
        {d.parts.map((p) => (
          <PartRow key={p.key} p={p} />
        ))}
        <Button variant="secondary" icon="add" label="加照片、檔案、名片" onPress={() => setPlus(true)} />
      </FormBlock>
      <FormBlock title="什麼時候發">
        <SegmentTabs value={d.day ? "later" : "now"} onChange={(k) => edit({ day: k === "now" ? null : (d.day ?? today()) })} options={[{ key: "now", label: "馬上發" }, { key: "later", label: "預約" }]} />
        {d.day ? <When d={d} /> : null}
      </FormBlock>
      <Button variant="secondary" icon="phone-portrait-outline" label="先發給自己看" sub="只有你收得到，不算在紀錄裡" loading={busy === "test"} disabled={empty || waiting || bad} why={empty || waiting || bad ? why : undefined} onPress={() => void test()} />
      <View style={{ height: sp(4) }} />
      {log}
      {which && options ? <WhoSheet which={which} options={options} value={d.filter[which]} onChange={(ids) => edit((x) => ({ filter: { ...x.filter, [which]: ids } }))} onClose={() => setWhich(null)} /> : null}
      {plus ? <Plus to={bcSink} onClose={() => setPlus(false)} onSent={() => setPlus(false)} /> : null}
    </Screen>
  );
}
const ICON = { units: "business-outline", ranks: "ribbon-outline", systems: "school-outline", years: "calendar-outline", roles: "briefcase-outline", kinds: "people-outline" } as const;

function When({ d }: { d: Draft }) {
  const { sp } = useTheme();
  return (
    <View style={{ gap: sp(12) }}>
      <DateSelect label="日期" value={d.day} min={today()} onChange={(day) => edit({ day })} />
      <Select label="時間" value={d.time} options={TIMES.map((t) => ({ key: t, label: t }))} onChange={(time) => edit({ time })} hint="用這支手機的時區" />
    </View>
  );
}
function PartRow({ p }: { p: Part }) {
  const { c, tint, sp } = useTheme();
  const [icon, color] = p.kind === "contact" ? (["person-circle-outline", "green"] as const) : fileIcon(p.kind === "image" || p.kind === "video" ? p.kind : "pdf");
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: 48, paddingLeft: sp(12), borderRadius: 12, backgroundColor: c.surfaceMuted }}>
      <Icon name={icon} size={24} color={tint(color)} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text lines={1}>{p.name}</Text>
        {p.bad || p.up !== undefined ? (
          <Text variant="caption" tone={p.bad ? "danger" : "muted"}>
            {p.bad ?? `正在傳 ${Math.round((p.up ?? 0) * 100)}%`}
          </Text>
        ) : null}
      </View>
      <IconButton icon="close" label={`拿掉「${p.name}」`} onPress={() => dropPart(p.key)} />
    </View>
  );
}
/** 符合的有幾位；停下來半秒才問，還沒算好先留著上一個數字。 */
function useCount(sender: BcSender | null, filter: BcFilter): number | null {
  const key = useLate(sender ? JSON.stringify({ sender, filter }) : "");
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    if (!key) return;
    let on = true;
    void api<{ n: number }>("POST", "/chat/broadcast/count", JSON.parse(key))
      .then((r) => on && setN(r.n))
      .catch(() => on && setN(null));
    return () => void (on = false);
  }, [key]);
  return n;
}

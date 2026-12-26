/** 群發（/chat/broadcast）：選給誰、寫內容、加附件、馬上發或預約。只有秘書和有中心職務的人進得來。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, DateSelect, EmptyState, ErrorView, Field, flashText, FormBlock, Icon, IconButton, lazyPart, Loading, Screen, SegmentTabs, Select, SheetRow, Text, today } from "@kit/ui";
import { BC_ANY, BC_FILTER_LABEL, BC_FILTERS, type BcAccess, type BcDraft, type BcFilter, type BcFilterKey, type BcOptions, type BcSender, CHAT_TEXT_MAX, noFilter } from "@shared/chat.ts";
import { fileIcon } from "../../studio/pics.ts";
import { useLate } from "../late.ts";
import { bcSink, clearDraft, type Draft, draft, dropPart, edit, openDraft, type Part, sendAtOf } from "./draft.ts";
import { again, History } from "./history.tsx";
import { WhoSheet } from "./who-sheet.tsx";

const Plus = lazyPart(() => import("../plus"));
const TIMES = Array.from({ length: 24 * 4 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);

export default function BroadcastPage() {
  const { data, fail, reload } = useApi<BcAccess>("/chat/broadcast/access", { fresh: 300 });
  if (data?.senders.length) return <Desk senders={data.senders} />;
  return (
    <Screen title="群發訊息" up="/chat">
      {data ? <EmptyState icon="megaphone-outline" title="現在還不能群發" body={data.why} /> : fail ? <ErrorView fail={fail} onRetry={reload} /> : <Loading />}
    </Screen>
  );
}

const say = (o: BcOptions, k: BcFilterKey, ids: readonly string[]): string => (ids.includes(BC_ANY) ? "所有有職務的人" : ids.map((id) => o[k].find((x) => x.id === id)?.label ?? id).join("、"));
const some = (f: BcFilter): boolean => BC_FILTERS.some((k) => f[k].length);
function Desk({ senders }: { senders: readonly BcSender[] }) {
  const { sp } = useTheme();
  useEffect(openDraft, []);
  const d = draft.use();
  const sender = d.sender && senders.includes(d.sender) ? d.sender : senders.at(-1)!;
  const { data: options } = useApi<BcOptions>("/chat/broadcast/options", { fresh: 600 });
  const [which, setWhich] = useState<BcFilterKey | null>(null);
  const [plus, setPlus] = useState(false);
  const [busy, setBusy] = useState<"send" | "test" | null>(null);
  const n = useCount(sender, d.filter);
  const waiting = d.parts.some((p) => p.up !== undefined);
  const bad = d.parts.some((p) => p.bad);
  const empty = !d.body.trim() && !d.parts.length;
  const past = !!d.day && Date.parse(sendAtOf(d)!) < Date.now();
  const why = empty ? "先寫內容，或加一個附件" : waiting ? "附件還在傳，等一下就好" : bad ? "有附件沒傳成功，先拿掉再試" : past ? "預約的時間已經過了" : n === 0 ? "沒有符合條件的會員" : undefined;
  const body = (): BcDraft => ({ sender, body: d.body.trim(), parts: d.parts.map(({ kind, id, name }) => ({ kind, id, name })), filter: d.filter, sendAt: sendAtOf(d) });
  const send = async () => {
    setBusy("send");
    try {
      const { item } = await api<{ item: { total: number; state: string } }>("POST", "/chat/broadcast", body());
      clearDraft();
      flashText(item.state === "sched" ? "已經預約好了" : `已發給 ${item.total} 位`, "good");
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
  return (
    <Screen
      title="群發訊息"
      up="/chat"
      width="read"
      onRefresh={again}
      footer={<Button fullWidth icon={d.day ? "time-outline" : "send"} label={n === null ? "發送" : d.day ? `預約發給 ${n} 位` : `發給 ${n} 位`} sub={d.day ? `${d.day.slice(5).replace("-", "/")} ${d.time}` : undefined} disabled={!!why} why={why} loading={busy === "send"} onPress={() => void send()} />}
    >
      {senders.length > 1 ? <SegmentTabs value={sender} onChange={(s) => edit({ sender: s })} options={[{ key: "hq", label: "用寰宇總部" }, { key: "me", label: "用我自己" }]} /> : null}
      <FormBlock title="給誰">
        <Text tone={some(d.filter) ? "default" : "muted"}>{some(d.filter) ? "每一類都要符合的人才會收到" : `全體會員${options ? `（${options.all} 位）` : ""}；要縮小範圍就選下面的`}</Text>
        <View>
          {BC_FILTERS.map((k) => (
            <SheetRow key={k} icon={ICON[k]} title={BC_FILTER_LABEL[k]} subtitle={d.filter[k].length && options ? say(options, k, d.filter[k]) : "不限"} count={d.filter[k].length || undefined} chevron disabled={!options} why={options ? undefined : "讀取中，請再按一次"} onPress={() => setWhich(k)} />
          ))}
        </View>
        {some(d.filter) ? <Button size="small" variant="ghost" icon="refresh" label="改回全體會員" onPress={() => edit({ filter: noFilter() })} /> : null}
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
      <History sender={sender} />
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
function useCount(sender: BcSender, filter: BcFilter): number | null {
  const key = useLate(JSON.stringify({ sender, filter }));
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

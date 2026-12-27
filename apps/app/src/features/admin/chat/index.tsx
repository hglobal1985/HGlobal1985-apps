/** 後台「溝通 › 聊天」：誰代表寰宇總部（看和回覆、群發兩個開關）、個人群發的門檻、哪些中心一開始就顯示「會後會」、群發的入口。按了就生效，五秒內可以復原。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, BottomSheet, Button, ErrorView, flashText, FormBlock, IconButton, lazyPart, ListRow, Pill, Select, SkeletonRows, Stepper, SwitchRow, Text, undoBar, useSheetDismiss, type UndoInfo } from "@kit/ui";
import type { ChatAdmin, ChatPeer } from "@shared/chat.ts";
import { PersonPick } from "../parts/person-pick.tsx";
import { AdminScreen } from "../screen.tsx";
import { Cols } from "../setting/cols.tsx";

const UnitPick = lazyPart(() => import("../parts/unit-pick"));
const LogSheet = lazyPart(() => import("../setting/log-sheet"));
const AT = "/admin/chat";
/** 存好馬上換上新的，五秒內可以復原；沒成功就說明原因。 */
async function send(path: string, body: object): Promise<boolean> {
  try {
    const { undo } = await api<ChatAdmin & { undo: UndoInfo }>("PUT", path, body);
    await refresh(AT);
    undoBar(undo, () => refresh(AT));
    return true;
  } catch (e) {
    flashText(errorText(e), "bad");
    return false;
  }
}
type Can = { id: string; read: boolean; send: boolean };
const sayWho = (p: ChatPeer): string => [p.rankName, p.center?.name].filter(Boolean).join("・");

export default function ChatAdminPage() {
  const { data, fail, loading, reload } = useApi<ChatAdmin>(AT, { fresh: 0 });
  const [open, setOpen] = useState<"add" | "units" | "log" | null>(null);
  const shut = () => setOpen(null);
  const list = data?.secretaries.map(({ id, read, send }) => ({ id, read, send })) ?? [];
  const put = (next: Can[]) => send(`${AT}/secretaries`, { people: next });
  return (
    <AdminScreen code="chat" onRefresh={reload} right={<IconButton icon="time-outline" label="修改紀錄" onPress={() => setOpen("log")} />}>
      {data ? (
        <Cols
          left={<Hq data={data} onAdd={() => setOpen("add")} onDrop={(id) => put(list.filter((x) => x.id !== id))} onSet={(id, to) => put(list.map((x) => (x.id === id ? { ...x, ...to } : x)))} />}
          right={
            <>
              <After data={data} onEdit={() => setOpen("units")} />
              <Rule key={data.amg.ver} data={data} />
            </>
          }
        />
      ) : loading ? (
        <SkeletonRows />
      ) : (
        <ErrorView fail={fail!} onRetry={reload} />
      )}
      {open === "add" ? <AddSheet had={list.map((x) => x.id)} onPick={(id) => put([...list, { id, read: true, send: true }])} onClose={shut} /> : null}
      {open === "units" && data ? (
        <UnitPick title="一開始就是「會後會」的中心" units={data.centers} value={data.amg.units} onSave={(units) => send(`${AT}/amg`, { units, ver: data.amg.ver })} onClose={shut} />
      ) : null}
      {open === "log" ? <LogSheet group="chat" path={AT} onClose={shut} /> : null}
    </AdminScreen>
  );
}
type HqProps = { data: ChatAdmin; onAdd: () => void; onDrop: (id: string) => Promise<unknown>; onSet: (id: string, to: Partial<Can>) => Promise<unknown> };
function Hq({ data, onAdd, onDrop, onSet }: HqProps) {
  const { c, sp } = useTheme();
  const [busy, setBusy] = useState(false);
  const last = data.secretaries.length < 2;
  const run = async (job: Promise<unknown>) => {
    setBusy(true);
    await job;
    setBusy(false);
  };
  return (
    <FormBlock title="誰代表寰宇總部" hint="聊天最上面的「寰宇總部廣播系統」只有這裡的人看得到。會員只看得到「寰宇總部」，不會知道是哪一位；換了人，以前的對話都還在。">
      {data.auto ? (
        <Text variant="callout" tone="muted">
          還沒有指定，現在是有「總部秘書」職務的人。加人、拿掉或改開關以後，就照這裡的名單。
        </Text>
      ) : null}
      <View style={{ gap: sp(10) }}>
        {data.secretaries.map((p) => (
          <View key={p.id} style={{ borderWidth: 1, borderColor: c.border, borderRadius: 14, paddingHorizontal: sp(12), paddingBottom: sp(6) }}>
            <ListRow
              title={p.name}
              subtitle={sayWho(p)}
              leading={<Avatar name={p.name} src={p.avatar} badge={p.badge} />}
              right={last ? <Pill label="至少要一位" /> : <IconButton icon="close" label={`拿掉${p.name}`} disabled={busy} onPress={() => void run(onDrop(p.id))} />}
            />
            <SwitchRow label="可以看和回覆" sub="會員寫來時會通知他" value={p.read} disabled={busy} onChange={(read) => void run(onSet(p.id, { read }))} />
            <SwitchRow label="可以群發" value={p.send} disabled={busy} onChange={(on) => void run(onSet(p.id, { send: on }))} />
          </View>
        ))}
      </View>
      <Button fullWidth variant="secondary" icon="person-add-outline" label="加一位" onPress={onAdd} />
      {data.supers.length ? (
        <Text variant="callout" tone="muted">
          {`超級管理員（${data.supers.map((p) => p.name).join("、")}）固定都可以看、回覆和群發，不用加進來。沒有加進來的，會員寫來時手機不會響。`}
        </Text>
      ) : null}
    </FormBlock>
  );
}
/** 用自己的名義群發：到哪個獎銜、一天幾次。 */
function Rule({ data }: { data: ChatAdmin }) {
  const [rank, setRank] = useState(data.bc.rank);
  const [perDay, setPerDay] = useState(data.bc.perDay);
  const [busy, setBusy] = useState(false);
  const same = rank === data.bc.rank && perDay === data.bc.perDay;
  const save = async () => {
    setBusy(true);
    await send(`${AT}/bc`, { rank, perDay, ver: data.amg.ver });
    setBusy(false);
  };
  return (
    <FormBlock title="用自己的名義群發" hint="聊天右上角的「群發訊息」。只能發給自己的好友、同中心、上線、下線。總部和中心的廣播不算在次數裡。">
      <Select label="哪個獎銜以上可以用" value={rank} options={data.ranks.map((x) => ({ key: x.code, label: x.name }))} onChange={setRank} hint="超級管理員不受限" />
      <Stepper label="每個人一天最多幾次" value={perDay} min={1} max={50} unit="次" onChange={setPerDay} />
      <Button fullWidth label="儲存" loading={busy} disabled={same} why={same ? "沒有改" : undefined} onPress={() => void save()} />
      <Button fullWidth variant="secondary" icon="megaphone-outline" label="打開群發" href="/chat/broadcast" />
    </FormBlock>
  );
}
function After({ data, onEdit }: { data: ChatAdmin; onEdit: () => void }) {
  const { sp } = useTheme();
  const names = data.amg.units.flatMap((id) => data.centers.find((u) => u.id === id)?.name ?? []);
  return (
    <FormBlock title="會後會" hint="聊天上面那一排分類裡，這幾個中心的會員，「中心」那一格一開始就顯示「會後會」（同一位會後會小組領導人底下的人）；他自己還是可以切換。">
      {names.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
          {names.map((x) => (
            <Pill key={x} tone="accent" label={x} />
          ))}
        </View>
      ) : (
        <Text variant="callout" tone="muted">
          還沒有選，每個人一開始都顯示「中心」。
        </Text>
      )}
      <Button fullWidth variant="secondary" icon="create-outline" label="選中心" onPress={onEdit} />
    </FormBlock>
  );
}
function AddSheet({ had, onPick, onClose }: { had: string[]; onPick: (id: string) => Promise<unknown>; onClose: () => void }) {
  return (
    <BottomSheet title="加一位代表寰宇總部的人" subtitle="他馬上就看得到寰宇總部的對話，兩個開關先都打開" tall onClose={onClose}>
      <Finder had={had} onPick={onPick} />
    </BottomSheet>
  );
}
function Finder({ had, onPick }: { had: string[]; onPick: (id: string) => Promise<unknown> }) {
  const close = useSheetDismiss();
  return <PersonPick autoFocus onPick={(p) => (had.includes(p.id) ? flashText(`${p.name}已經在名單裡了`) : close(() => void onPick(p.id)))} />;
}

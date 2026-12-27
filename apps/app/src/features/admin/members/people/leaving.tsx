/** 刪除了、還沒永久清除的會員：還剩幾天（或不限天數）、馬上永久清除；超級管理員可以改「留多久可以恢復」。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Avatar, Button, confirmDanger, EditSheet, ErrorLine, flashText, FormBlock, ListRow, Stepper, SwitchRow, Text } from "@kit/ui";
import type { GonePerson, Saved } from "@shared/id-api.ts";
import { isSuper, KEEP_DAYS } from "@shared/member.ts";
import { act, freshId } from "../data.ts";
import { leftLine } from "./filters.ts";

export function Leaving() {
  const boss = isSuper(useViewer());
  const { sp } = useTheme();
  const { data, fail, reload } = useApi<{ list: GonePerson[] }>("/id/people/leaving");
  const { data: set } = useApi<{ keep_days?: number }>(boss ? "/id/settings/list" : null);
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState(false);
  const list = data?.list ?? [];
  const wipe = async (p: GonePerson) => {
    if (!(await confirmDanger("馬上永久清除？", `${p.name}的資料會馬上清掉，救不回來；他再登入也不能恢復，只剩聊過的對話裡的名字。`, "永久清除"))) return;
    setBusy(p.id);
    await act("people/purge", { id: p.id, ok: "ok" }, `${p.name}的資料永久清除了`);
    setBusy("");
  };
  const days = set?.keep_days;
  return (
    <FormBlock title={`已刪除的會員（${list.length}）`} hint="本人用同一個方式登入，資料會全部恢復。他來信要求清掉的，按「馬上永久清除」。" collapsible defaultOpen={false}>
      {fail && !data ? (
        <ErrorLine message={fail.message} onRetry={() => void reload()} />
      ) : !list.length ? (
        <Text tone="muted">現在沒有</Text>
      ) : (
        <View>
          {list.map((p, i) => (
            <ListRow key={p.id} leading={<Avatar name={p.name} src={null} size={44} />} title={p.name} subtitle={leftLine(p)} line={i < list.length - 1} right={<Button size="small" variant="danger" label="馬上永久清除" loading={busy === p.id} onPress={() => void wipe(p)} />} />
          ))}
        </View>
      )}
      {days === undefined ? null : (
        <View style={{ paddingTop: sp(4) }}>
          <ListRow icon="time-outline" title="刪除以後，留多久可以恢復" subtitle={sayDays(days)} onPress={() => setOpen(true)} />
        </View>
      )}
      {open && days !== undefined ? <DaysSheet days={days} onClose={() => setOpen(false)} /> : null}
    </FormBlock>
  );
}
const sayDays = (days: number): string => (days === KEEP_DAYS.forever ? "不限天數，什麼時候回來都可以恢復" : days ? `${days} 天（會員刪除帳號那一頁也寫這個天數）` : "不留，刪除就馬上永久清除");
function DaysSheet({ days, onClose }: { days: number; onClose: () => void }) {
  const [n, setN] = useState(days);
  const save = async (): Promise<boolean> => {
    try {
      await api<Saved>("POST", "/id/settings/save", { key: "keep_days", value: n });
      freshId();
      flashText("存好了，之後刪除的人照新的天數");
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    }
  };
  return (
    <EditSheet title="留多久可以恢復" dirty={n !== days} onSave={save} onClose={onClose}>
      <SwitchRow label="不限天數" sub="什麼時候回來都可以恢復；會員自己還是可以選「立刻永久刪除」" value={n === KEEP_DAYS.forever} onChange={(on) => setN(on ? KEEP_DAYS.forever : days > 0 ? days : KEEP_DAYS.some)} />
      {n === KEEP_DAYS.forever ? null : (
        <Stepper name="天數" value={n} min={0} max={KEEP_DAYS.most} step={10} unit="天" onChange={setN} hint={`最長 ${KEEP_DAYS.most} 天；0＝刪除就馬上永久清除。按中間的數字可以直接打。`} />
      )}
      <Text variant="callout" tone="muted">
        只管之後刪除的人；已經刪除的照原本的期限。
      </Text>
    </EditSheet>
  );
}

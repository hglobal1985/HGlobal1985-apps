/** 後台「溝通 › 聊天」：誰代表寰宇總部回訊息、哪些中心一開始就顯示「會後會」、群發的入口。按了就生效，五秒內可以復原。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, BottomSheet, Button, ErrorView, flashText, FormBlock, IconButton, lazyPart, ListRow, Pill, SkeletonRows, Text, undoBar, useSheetDismiss, type UndoInfo } from "@kit/ui";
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
const sayWho = (p: ChatPeer): string => [p.rankName, p.center?.name].filter(Boolean).join("・");

export default function ChatAdminPage() {
  const { data, fail, loading, reload } = useApi<ChatAdmin>(AT, { fresh: 0 });
  const [open, setOpen] = useState<"add" | "units" | "log" | null>(null);
  const shut = () => setOpen(null);
  const ids = data?.secretaries.map((p) => p.id) ?? [];
  const put = (next: string[]) => send(`${AT}/secretaries`, { ids: next });
  return (
    <AdminScreen code="chat" onRefresh={reload} right={<IconButton icon="time-outline" label="修改紀錄" onPress={() => setOpen("log")} />}>
      {data ? (
        <Cols
          left={<Hq data={data} onAdd={() => setOpen("add")} onDrop={(id) => put(ids.filter((x) => x !== id))} />}
          right={
            <>
              <After data={data} onEdit={() => setOpen("units")} />
              <FormBlock title="群發" hint="一次傳給很多人：依中心、獎銜、加入年份、職務挑對象，可以預約時間，發出去以後看得到誰看過，也可以收回。">
                <Button fullWidth variant="secondary" icon="megaphone-outline" label="打開群發" href="/chat/broadcast" />
              </FormBlock>
            </>
          }
        />
      ) : loading ? (
        <SkeletonRows />
      ) : (
        <ErrorView fail={fail!} onRetry={reload} />
      )}
      {open === "add" ? <AddSheet had={ids} onPick={(id) => put([...ids, id])} onClose={shut} /> : null}
      {open === "units" && data ? (
        <UnitPick title="一開始就是「會後會」的中心" units={data.centers} value={data.amg.units} onSave={(units) => send(`${AT}/amg`, { units, ver: data.amg.ver })} onClose={shut} />
      ) : null}
      {open === "log" ? <LogSheet group="chat" path={AT} onClose={shut} /> : null}
    </AdminScreen>
  );
}
function Hq({ data, onAdd, onDrop }: { data: ChatAdmin; onAdd: () => void; onDrop: (id: string) => Promise<unknown> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const last = data.secretaries.length < 2;
  const drop = async (id: string) => {
    setBusy(id);
    await onDrop(id);
    setBusy(null);
  };
  return (
    <FormBlock title="誰代表寰宇總部回訊息" hint="每位會員的聊天最上面都有「寰宇總部」。下面這幾位都看得到、都能回；會員只看得到「寰宇總部」。換了人，以前的對話都還在。">
      {data.auto ? (
        <Text variant="callout" tone="muted">
          還沒有指定，現在是有「總部秘書」職務的人。加一位或拿掉一位以後，就照這裡的名單。
        </Text>
      ) : null}
      <View>
        {data.secretaries.map((p) => (
          <ListRow
            key={p.id}
            line
            title={p.name}
            subtitle={sayWho(p)}
            leading={<Avatar name={p.name} src={p.avatar} badge={p.badge} />}
            right={last ? <Pill label="至少要一位" /> : <IconButton icon="close" label={`拿掉${p.name}`} disabled={!!busy} onPress={() => void drop(p.id)} />}
          />
        ))}
      </View>
      <Button fullWidth variant="secondary" icon="person-add-outline" label="加一位" onPress={onAdd} />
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
    <BottomSheet title="加一位總部秘書" subtitle="他馬上就看得到寰宇總部的對話" tall onClose={onClose}>
      <Finder had={had} onPick={onPick} />
    </BottomSheet>
  );
}
function Finder({ had, onPick }: { had: string[]; onPick: (id: string) => Promise<unknown> }) {
  const close = useSheetDismiss();
  return <PersonPick autoFocus onPick={(p) => (had.includes(p.id) ? flashText(`${p.name}已經在名單裡了`) : close(() => void onPick(p.id)))} />;
}

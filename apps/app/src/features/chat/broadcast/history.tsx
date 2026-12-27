/** 發過的群發：多少人看過、誰還沒看、修改、收回。總部、中心的紀錄，可以用那個身分發的人都看得到。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useMore, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Card, confirmDanger, EditSheet, EmptyState, ErrorView, Field, flashText, List, LoadingRow, PersonRow, Section, SegmentTabs, SkeletonRows, Text } from "@kit/ui";
import { type BcReaders, type BcRow, type BcSender, CHAT_TEXT_MAX } from "@shared/chat.ts";
import { whenText } from "@shared/time.ts";

const STATE: Record<BcRow["state"], { label: string; tone: "success" | "warning" | "danger" | "muted" }> = {
  sched: { label: "預約中", tone: "warning" },
  live: { label: "已發出", tone: "success" },
  erased: { label: "已收回", tone: "danger" },
  off: { label: "已取消", tone: "muted" },
  hold: { label: "先存著，還沒發", tone: "warning" },
};
export const again = (): Promise<unknown> => refresh("/chat/broadcast");
export function History({ sender, title, hold }: { sender: BcSender; title: string; /** 這裡是預覽版：先存著的還不能發。 */ hold: boolean }) {
  const { sp } = useTheme();
  const { items, more, loading, loadingMore, fail, reload } = useMore<BcRow>(withQuery("/chat/broadcast", { sender }), { fresh: 15 });
  const [open, setOpen] = useState<{ row: BcRow; what: "seen" | "edit" } | null>(null);
  const run = async (path: string, say: string) => {
    try {
      await api("POST", path);
      flashText(say, "good");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    void again();
  };
  const erase = async (r: BcRow) => {
    if (r.state === "sched" || r.state === "hold") return run(`/chat/broadcast/${r.id}/erase`, "已取消，不會發出");
    if (await confirmDanger("收回這次群發", "會從每一位收到的人的聊天室一起刪掉，對方完全看不到，也不會顯示「已收回」。刪了就救不回來。", "收回")) await run(`/chat/broadcast/${r.id}/erase`, "正在從大家的聊天室拿掉");
  };
  return (
    <Section title={title} look="plain">
      {loading ? (
        <SkeletonRows count={3} />
      ) : fail && !items.length ? (
        <ErrorView compact fail={fail} onRetry={reload} />
      ) : (
        <List
          items={items}
          keyOf={(r) => String(r.id)}
          rowHeight={200}
          gap={sp(10)}
          more={more}
          empty={<EmptyState compact icon="megaphone-outline" title="還沒有發過" />}
          render={(r) => <Row r={r} hold={hold} go={() => void run(`/chat/broadcast/${r.id}/go`, "已發出")} open={(what) => setOpen({ row: r, what })} erase={() => void erase(r)} hide={() => void run(`/chat/broadcast/${r.id}/hide`, "已從紀錄拿掉")} />}
        />
      )}
      {loadingMore ? <LoadingRow /> : null}
      {open?.what === "seen" ? <Readers r={open.row} onClose={() => setOpen(null)} /> : null}
      {open?.what === "edit" ? <Edit r={open.row} onClose={() => setOpen(null)} /> : null}
    </Section>
  );
}
function Row({ r, hold, go, open, erase, hide }: { r: BcRow; hold: boolean; go: () => void; open: (what: "seen" | "edit") => void; erase: () => void; hide: () => void }) {
  const { c, sp } = useTheme();
  const s = STATE[r.state];
  const gone = r.state === "erased" || r.state === "off";
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <Text bold tone={s.tone}>
          {r.sweeping ? "正在收回…" : s.label}
        </Text>
        <Text tone="muted" lines={1} style={{ flex: 1 }}>
          {r.state === "sched" ? `${whenText(r.sendAt)} 發出` : whenText(r.liveAt ?? r.at)}
          {r.editedAt ? "・改過" : ""}
        </Text>
      </View>
      <Text lines={4} style={{ color: gone ? c.textMuted : c.text }}>
        {r.body || "（只有附件）"}
      </Text>
      {r.parts.length ? (
        <Text variant="caption" tone="muted" lines={2}>
          {`附件：${r.parts.map((p) => (p.kind === "contact" ? `${p.name}的名片` : p.name)).join("、")}`}
        </Text>
      ) : null}
      <Text variant="caption" tone="muted">
        {`給${r.to || "全體會員"}・${r.by} 發的`}
      </Text>
      <Text variant="caption" tone="muted">
        {r.liveAt ? `對象 ${r.total} 位・手機通知 ${r.pushN} 位\n已放進聊天室 ${r.putN} 位・看過 ${r.readN} 位` : `對象 ${r.total} 位`}
      </Text>
      {r.liveAt && !gone && r.putN < r.total ? (
        <Text variant="caption" tone="muted">
          其他人下次打開網站就會看到
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {r.state === "hold" ? <Button size="small" icon="send" label="發出" disabled={hold} why={hold ? "正式上線後才能按" : undefined} onPress={go} /> : null}
        {r.liveAt && !gone ? <Button size="small" variant="secondary" icon="eye-outline" label="誰看過" onPress={() => open("seen")} /> : null}
        {gone ? null : <Button size="small" variant="secondary" icon="create-outline" label="修改" disabled={!r.body} why={r.body ? undefined : "這次只有附件，沒有文字可以改"} onPress={() => open("edit")} />}
        <Button size="small" variant="cancel" label={gone ? "刪除" : r.state === "sched" ? "取消預約" : r.state === "hold" ? "不要了" : "收回"} onPress={gone ? hide : erase} />
      </View>
    </Card>
  );
}
function Edit({ r, onClose }: { r: BcRow; onClose: () => void }) {
  const [text, setText] = useState(r.body);
  const save = async () => {
    try {
      await api("POST", `/chat/broadcast/${r.id}/edit`, { body: text });
      flashText("改好了，大家打開看到的就是新內容", "good");
      void again();
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    }
  };
  return (
    <EditSheet title="修改群發" subtitle={r.state === "live" ? "已經收到的人也會看到新內容；不會再響一次手機" : "發出去的時候用新的內容"} dirty={text.trim() !== r.body} why={text.trim() ? undefined : "要有文字；不要這一則請按「收回」"} onSave={save} onClose={onClose}>
      <Field value={text} onChange={setText} multiline rows={8} max={CHAT_TEXT_MAX} autoFocus />
    </EditSheet>
  );
}
function Readers({ r, onClose }: { r: BcRow; onClose: () => void }) {
  const [seen, setSeen] = useState<"1" | "0">("1");
  const { items, more, loading, loadingMore, fail, reload } = useMore<BcReaders["items"][number]>(`/chat/broadcast/${r.id}/readers?seen=${seen}`, { fresh: 30 });
  return (
    <BottomSheet tall title="誰看過" subtitle={`${r.total} 位裡面，${r.readN} 位看過`} onClose={onClose}>
      <SegmentTabs value={seen} onChange={setSeen} options={[{ key: "1", label: "看過了" }, { key: "0", label: "還沒看" }]} />
      {loading ? (
        <SkeletonRows />
      ) : fail && !items.length ? (
        <ErrorView compact fail={fail} onRetry={reload} />
      ) : (
        <List items={items} keyOf={(x) => x.peer.id} rowHeight={64} more={more} empty={<EmptyState compact icon="people-outline" title={seen === "1" ? "還沒有人看過" : "大家都看過了"} />} render={(x) => <PersonRow person={x.peer} size={44} sub={x.at ? whenText(x.at) : undefined} />} />
      )}
      {loadingMore ? <LoadingRow /> : null}
    </BottomSheet>
  );
}

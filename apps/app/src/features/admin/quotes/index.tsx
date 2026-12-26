/** 學習金句：按了就生效、五秒內可以復原。可以一次貼很多句，一行一句。 */
import { useState } from "react";
import { api, errorText, refresh, useApi } from "@kit/data";
import { BottomSheet, Button, EditSheet, EmptyState, ErrorView, Field, flashText, IconButton, lazyPart, List, ListRow, SkeletonRows, Text, undoBar, useSheetDismiss, type UndoInfo } from "@kit/ui";
import type { Quote } from "@shared/settings/lead.ts";
import { norm } from "@shared/text.ts";
import { AdminScreen } from "../screen.tsx";
import { linesOf, QUOTE_MAX } from "./lines.ts";

const LogSheet = lazyPart(() => import("../setting/log-sheet"));
const PATH = "/admin/settings/quotes";

export default function Quotes() {
  const { data, fail, loading, reload } = useApi<{ value: { list: Quote[] }; ver: number }>(PATH, { fresh: 0 });
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<"add" | "log" | Quote | null>(null);
  const list = data?.value.list ?? [];
  const save = async (next: Quote[], text: string) => {
    const { undo } = await api<{ undo: UndoInfo }>("PUT", PATH, { change: { list: next }, ver: data!.ver, text });
    await refresh(PATH);
    undoBar(undo, () => refresh(PATH));
  };
  const drop = (x: Quote) => void save(list.filter((y) => y.id !== x.id), `刪掉「${x.text}」`).catch((e) => flashText(errorText(e), "bad"));
  const hit = q ? list.filter((x) => norm(x.text).includes(norm(q))) : list;
  return (
    <AdminScreen code="quotes" sub={list.length ? `一共 ${list.length} 句` : undefined} width="read" onRefresh={reload} right={<IconButton icon="time-outline" label="修改紀錄" onPress={() => setOpen("log")} />}>
      {loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <>
          <Button fullWidth icon="add" label="新增金句" onPress={() => setOpen("add")} />
          {list.length > 8 ? <Field kind="search" value={q} onChange={setQ} placeholder="找金句" /> : null}
          <List
            items={hit}
            keyOf={(x) => x.id}
            rowHeight={64}
            empty={<EmptyState icon="chatbox-ellipses-outline" title={q ? "找不到這一句" : "還沒有金句"} body={q ? undefined : "加了以後，會隨機出現在首頁和 LINE 分享卡片的第二行。"} />}
            render={(x) => <ListRow line title={x.text} titleLines={3} onPress={() => setOpen(x)} action={<IconButton icon="trash-outline" label={`刪掉「${x.text}」`} onPress={() => drop(x)} />} />}
          />
        </>
      )}
      {open === "add" ? (
        <BottomSheet title="新增金句" subtitle="可以一次貼很多句，一行一句" tall onClose={() => setOpen(null)}>
          <Add list={list} save={save} />
        </BottomSheet>
      ) : null}
      {open === "log" ? <LogSheet group="quotes" path={PATH} onClose={() => setOpen(null)} /> : null}
      {open && typeof open === "object" ? <Edit x={open} onClose={() => setOpen(null)} save={(text) => save(list.map((y) => (y.id === open.id ? { ...y, text } : y)), `改成「${text}」`)} /> : null}
    </AdminScreen>
  );
}
function Add({ list, save }: { list: Quote[]; save: (next: Quote[], text: string) => Promise<void> }) {
  const close = useSheetDismiss();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const fresh = linesOf(text, list.map((q) => q.text));
  const add = async () => {
    setBusy(true);
    try {
      const at = Date.now().toString(36);
      await save([...fresh.map((t, i) => ({ id: `q${at}${i}`, text: t })), ...list], fresh.length === 1 ? `新增「${fresh[0]}」` : `新增 ${fresh.length} 句`);
      close();
    } catch (e) {
      flashText(errorText(e), "bad");
      setBusy(false);
    }
  };
  return (
    <>
      <Field value={text} onChange={setText} multiline rows={8} autoFocus placeholder={"學習是最好的投資\n每天進步一點點"} />
      <Text variant="caption" tone="muted">
        {text.trim() && !fresh.length ? "這幾句都已經有了" : `每一句最多 ${QUOTE_MAX} 個字；已經有的會自動略過。`}
      </Text>
      <Button fullWidth loading={busy} disabled={!fresh.length} label={fresh.length > 1 ? `加入 ${fresh.length} 句` : "加入"} onPress={() => void add()} />
    </>
  );
}
function Edit({ x, save, onClose }: { x: Quote; save: (text: string) => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState(x.text);
  return (
    <EditSheet title="修改金句" dirty={text.trim() !== x.text} why={text.trim() ? undefined : "不可以空白"} onSave={() => save(text.trim())} onClose={onClose}>
      <Field value={text} onChange={setText} multiline rows={3} max={QUOTE_MAX} autoFocus />
    </EditSheet>
  );
}

/** 這一堂的幫手：審核報名、或上傳和編輯教材。課程結束自動收回。改了馬上生效，不用按「發布」。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, BottomSheet, Button, Check, Field, flashText, SheetRow, SheetScroll, shareLink, undoBar, useSheetDismiss } from "@kit/ui";
import type { HelperRow } from "@shared/studio-api.ts";
import { useDesk, useDoc } from "./desk.ts";
import { Group, Hint } from "./parts.tsx";

type Work = { review: boolean; edit: boolean };
type Undo = { undo: { id: string; label: string } };
export function Helpers({ id }: { id: string }) {
  const { sp } = useTheme();
  const list = useDoc((d) => d.course.kind === "list");
  const path = `/studio/courses/${id}/helpers`;
  const { data, reload } = useApi<{ items: HelperRow[] }>(path);
  const [open, setOpen] = useState<"add" | "invite" | HelperRow | null>(null);
  const save = async (member: string, work: Work) => {
    try {
      const r = await api<Undo>("PUT", `${path}/${member}`, work);
      undoBar(r.undo, reload);
      await reload();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  return (
    <Group title="這一堂的幫手" hint={list ? "改了馬上生效；清單沒有結束日，不用時請自己收回" : "改了馬上生效；課程結束後自動收回"}>
      <View>
        {(data?.items ?? []).map((x) => (
          <SheetRow key={x.member} leading={<Avatar name={x.name} src={x.avatar} size={42} />} title={x.name} subtitle={[x.review && "審核報名", x.edit && "上傳、編輯教材"].filter(Boolean).join("・")} chevron onPress={() => setOpen(x)} />
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: sp(8) }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth size="small" variant="secondary" icon="ph-user-plus-bold" label="加幫手" onPress={() => setOpen("add")} />
        </View>
        <View style={{ flex: 1 }}>
          <Button fullWidth size="small" variant="secondary" icon="ph-paper-plane-tilt-fill" label="傳邀請給他" onPress={() => setOpen("invite")} />
        </View>
      </View>
      {open === "add" ? (
        <BottomSheet title="加幫手" tall scroll={false} onClose={() => setOpen(null)}>
          <Add path={path} had={data?.items ?? []} onPick={(m) => setOpen({ member: m.id, name: m.name, avatar: m.avatar, review: false, edit: false })} />
        </BottomSheet>
      ) : open === "invite" ? (
        <Invite id={id} onClose={() => setOpen(null)} />
      ) : open ? (
        <BottomSheet title={open.name} subtitle="請他幫忙什麼" closeLabel={false} onClose={() => setOpen(null)}>
          <WorkForm now={open} label="儲存" onSave={(w) => save(open.member, w)} onRemove={open.review || open.edit ? () => save(open.member, { review: false, edit: false }) : undefined} />
        </BottomSheet>
      ) : null}
    </Group>
  );
}

function WorkForm({ now, label, onSave, onRemove }: { now: Work; label: string; onSave: (w: Work) => Promise<unknown>; onRemove?: () => Promise<unknown> }) {
  const close = useSheetDismiss();
  const { sp } = useTheme();
  const [w, setW] = useState<Work>({ review: now.review, edit: now.edit });
  return (
    <View style={{ gap: sp(10) }}>
      <Check label="審核報名" sub="看得到這一堂的報名名單，可以通過或退回" value={w.review} onChange={(review) => setW({ ...w, review })} />
      <Check label="上傳、編輯教材" sub="可以新增、修改、排序這一堂的教材；不能改費用和日期" value={w.edit} onChange={(edit) => setW({ ...w, edit })} />
      <Button fullWidth label={label} disabled={!w.review && !w.edit} onPress={() => close(() => void onSave(w))} />
      {onRemove ? <Button fullWidth variant="danger" label="收回" onPress={() => close(() => void onRemove())} /> : null}
    </View>
  );
}

type Found = { id: string; name: string; avatar: string | null; rank: string };
function Add({ path, had, onPick }: { path: string; had: readonly HelperRow[]; onPick: (m: Found) => void }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [q, setQ] = useState("");
  const word = q.trim();
  const { data, loading } = useApi<{ items: Found[] }>([...word].length >= 2 ? `${path}/find?q=${encodeURIComponent(word)}` : null, { keep: true });
  return (
    <View style={{ gap: sp(8) }}>
      <Field kind="search" value={q} onChange={setQ} placeholder="打名字找會員（兩個字以上）" autoFocus />
      <SheetScroll>
        {(data?.items ?? []).map((m) => (
          <SheetRow key={m.id} leading={<Avatar name={m.name} src={m.avatar} size={42} />} title={m.name} subtitle={m.rank} why={had.some((x) => x.member === m.id) ? "已經是這一堂的幫手" : undefined} onPress={() => close(() => onPick(m))} />
        ))}
        {word.length >= 2 && data && !data.items.length && !loading ? <Hint>找不到這個名字的會員。還沒加入的人，請用「傳邀請給他」。</Hint> : null}
      </SheetScroll>
    </View>
  );
}

/** 產生一個只能用一次、24 小時內有效的網址，傳給對方。 */
function Invite({ id, onClose }: { id: string; onClose: () => void }) {
  const title = useDesk().doc.course.title;
  return (
    <BottomSheet title="傳邀請給他" subtitle="網址只能用一次，24 小時內有效" closeLabel={false} onClose={onClose}>
      <WorkForm
        now={{ review: false, edit: true }}
        label="產生網址並分享"
        onSave={async (w) => {
          try {
            const r = await api<{ path: string }>("POST", `/courses/${id}/helper-invites`, w);
            await shareLink({ title: `請你當《${title}》的幫手`, url: r.path });
          } catch (e) {
            flashText(errorText(e), "bad");
          }
        }}
      />
    </BottomSheet>
  );
}

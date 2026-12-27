/** 「加入清單」：每一種內容右邊的＋。已經在某份清單裡是黃色打勾；按了選要放進哪一份，再按一次拿掉。 */
import { useState } from "react";
import { api, errorText, mutate, refresh, useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Check, Field, flashText, Icon, IconButton, LoginPrompt, Press, SkeletonRows, Text, undoBar, type UndoInfo } from "@kit/ui";
import { LIST_TITLE_MAX, type ListMarks } from "@shared/walk/list.ts";
import { tileKey, type TileRef } from "@shared/walk/tile.ts";

const MARKS = "/lists/marks";
/** 清單改過了：我的收藏、清單頁、＋的樣子都重抓。 */
export const freshLists = () => refresh("/lists");

/** 這個內容有沒有在我的任何一份清單裡。 */
export function useMarked(what: TileRef): boolean {
  const { viewer } = useSession();
  const { data } = useApi<ListMarks>(viewer ? MARKS : null, { fresh: 60 });
  return (data?.marks[tileKey(what)]?.length ?? 0) > 0;
}
/** pill＝寫著「收藏」的按鈕，和「訂閱」並排、一樣高（中心頁）；平常是一顆＋。 */
export function AddButton({ what, title, pill }: { what: TileRef; title: string; pill?: boolean }) {
  const { c, sz, sp } = useTheme();
  const on = useMarked(what);
  const [open, setOpen] = useState(false);
  return (
    <>
      {pill ? (
        <Press
          label={on ? `${title}，已收藏` : `收藏${title}`}
          onPress={() => setOpen(true)}
          style={{ flexDirection: "row", alignItems: "center", gap: sp(6), minHeight: sz(44), paddingHorizontal: sp(16), borderRadius: 999, borderWidth: 2, borderColor: c.accent, backgroundColor: on ? c.accentSoft : c.surface }}
        >
          <Icon name={on ? "checkmark-circle" : "add-circle-outline"} size={20} color={c.accentText} />
          <Text bold tone="accent">
            {on ? "已收藏" : "收藏"}
          </Text>
        </Press>
      ) : (
        <IconButton icon={on ? "checkmark-circle" : "add-circle-outline"} color={on ? c.gold : c.textMuted} size={26} label={on ? `${title}，已加入清單` : `把${title}加入清單`} onPress={() => setOpen(true)} />
      )}
      {open ? <AddSheet what={what} title={title} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
export function AddSheet({ what, title, onClose }: { what: TileRef; title: string; onClose: () => void }) {
  const { viewer, state } = useSession();
  const { data, loading, fail } = useApi<ListMarks>(viewer ? MARKS : null, { fresh: 60 });
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = tileKey(what);
  const toggle = (id: string, put: boolean) =>
    void mutate<ListMarks, { undo: UndoInfo }>(
      MARKS,
      (d) => ({ lists: d.lists.map((l) => (l.id === id ? { ...l, count: l.count + (put ? 1 : -1) } : l)), marks: { ...d.marks, [key]: put ? [...(d.marks[key] ?? []), id] : (d.marks[key] ?? []).filter((x) => x !== id) } }),
      () => api("PUT", `/lists/${id}/items`, { ...what, put }),
    )
      .then((r) => undoBar(r.undo, freshLists))
      .catch((e) => flashText(errorText(e), "bad"));
  const create = async () => {
    setBusy(true);
    try {
      await api("POST", "/lists", { title: name!.trim(), item: what });
      await freshLists();
      flashText("已加入新的清單");
      onClose();
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
    }
  };
  if (!viewer)
    return (
      <BottomSheet title="加入清單" onClose={onClose}>
        {state === "guest" ? <LoginPrompt compact title="登入後就能收藏" body="把喜歡的課收進自己的清單，還可以整份分享給朋友。" icon="heart" /> : <SkeletonRows count={2} picture={false} />}
      </BottomSheet>
    );
  return (
    <BottomSheet title="加入清單" subtitle={title} onClose={onClose}>
      {loading ? <SkeletonRows count={3} picture={false} /> : null}
      {fail && !data ? <Button variant="secondary" label="讀不到你的清單，再試一次" onPress={() => void freshLists()} /> : null}
      {data?.lists.map((l) => {
        const on = data.marks[key]?.includes(l.id) ?? false;
        return <Check key={l.id} value={on} onChange={(v) => toggle(l.id, v)} label={l.title} sub={`${l.count} 個內容`} />;
      })}
      {name === null ? (
        <Button variant="secondary" icon="add" label="新增一份清單" onPress={() => setName(data?.lists.length ? "" : "我的收藏")} />
      ) : (
        <>
          <Field label="清單名稱" value={name} onChange={setName} max={LIST_TITLE_MAX} autoFocus onEnter={() => name.trim() && void create()} />
          <Button label="新增並加入" loading={busy} disabled={!name.trim()} onPress={() => void create()} />
        </>
      )}
    </BottomSheet>
  );
}

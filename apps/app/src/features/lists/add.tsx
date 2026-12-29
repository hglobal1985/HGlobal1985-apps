/** 「收藏」：每一種內容右邊的那一顆。按了選要放進哪一份清單，再按一次拿掉。 */
import { useState } from "react";
import { ActKey } from "@kit/content";
import { api, errorText, mutate, refresh, useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Check, Field, flashText, IconButton, LoginPrompt, SkeletonRows, undoBar, type UndoInfo } from "@kit/ui";
import { LIST_TITLE_MAX, type ListMarks } from "@shared/walk/list.ts";
import { tileKey, type TileRef } from "@shared/walk/tile.ts";

const MARKS = "/lists/marks";
/** 清單改過了：我的收藏、清單頁、收藏鈕的樣子都重抓。 */
export const freshLists = () => refresh("/lists");

/** 這個內容有沒有在我的任何一份清單裡。 */
export function useMarked(what: TileRef): boolean {
  const { viewer } = useSession();
  const { data } = useApi<ListMarks>(viewer ? MARKS : null, { fresh: 60 });
  return (data?.marks[tileKey(what)]?.length ?? 0) > 0;
}
/** 收藏鈕：全站同一顆書籤（和短影音的一樣，杜杜龍 2026-12-28），只有圖示；收藏過是實心金色。 */
export function AddButton({ what, title, bar }: { what: TileRef; title: string; /** 放在上面工具列：和旁邊的分享、＋同一個顏色和大小。 */ bar?: boolean }) {
  const { c } = useTheme();
  const on = useMarked(what);
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton icon={on ? "ph-bookmark-simple-fill" : "ph-bookmark-simple-bold"} color={on ? c.gold : bar ? c.accentText : c.textMuted} size={bar ? undefined : 26} label={on ? `${title}，已收藏` : `收藏${title}`} onPress={() => setOpen(true)} />
      {open ? <AddSheet what={what} title={title} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
/** 名稱下面那一排的「收藏」（有字）：收藏過是實心、有底色。 */
export function AddKey({ what, title }: { what: TileRef; title: string }) {
  const on = useMarked(what);
  const [open, setOpen] = useState(false);
  return (
    <>
      <ActKey icon={on ? "ph-bookmark-simple-fill" : "ph-bookmark-simple-bold"} label={on ? "已收藏" : "收藏"} on={on} onPress={() => setOpen(true)} />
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
      flashText("收藏好了");
      onClose();
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
    }
  };
  if (!viewer)
    return (
      <BottomSheet title="收藏" onClose={onClose}>
        {state === "guest" ? <LoginPrompt compact title="登入後就能收藏" body="把喜歡的課收進自己的清單，還可以整份分享給朋友。" icon="ph-bookmark-simple-bold" /> : <SkeletonRows count={2} picture={false} />}
      </BottomSheet>
    );
  return (
    <BottomSheet title="收藏" subtitle={title} onClose={onClose}>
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

/** 一個地方的留言：讀、送出、改、刪、置頂、讚。改完馬上看得到，背後再和伺服器對一次。 */
import { useCallback, useMemo, useState } from "react";
import type { CommentPage, CommentRow, CommentSend, CommentSort, TalkKind } from "@shared/watch/comments.ts";
import { api, errorText, refresh, useMore, withQuery } from "@kit/data";
import { flashText, undoBar, type UndoInfo } from "@kit/ui";

export type TalkAt = { kind: TalkKind; id: string; lesson?: string | null };
/** 看哪裡的：整門課（每一筆教材的都在裡面），或其中一個地方。 */
export type TalkOf = { course: string } | TalkAt;
export const talkPath = (of: TalkOf, more: { sort?: CommentSort; size?: number; focus?: string } = {}): string =>
  withQuery("/comments", { ...("course" in of ? { course: of.course } : { kind: of.kind, id: of.id, lesson: of.lesson || undefined }), sort: more.sort === "top" ? "top" : undefined, size: more.size, focus: more.focus });

type Change = Partial<CommentRow> & { gone?: true };
export function useTalk(of: TalkOf, more: { sort?: CommentSort; size?: number; focus?: string }) {
  const got = useMore<CommentRow>(talkPath(of, more));
  /** 剛剛寫的（伺服器的清單還沒帶回來之前先放上去）、剛剛改的。 */
  const [mine, setMine] = useState<CommentRow[]>([]);
  const [changes, setChanges] = useState<Record<string, Change>>({});
  const change = useCallback((id: string, x: Change | null) => setChanges((all) => ({ ...all, [id]: x === null ? {} : { ...all[id], ...x } })), []);

  const items = useMemo(() => {
    const known = new Set(got.items.flatMap((r) => [r.id, ...r.replies.map((x) => x.id)]));
    const fresh = mine.filter((r) => !known.has(r.id));
    const paint = (r: CommentRow): CommentRow[] => {
      const x = changes[r.id];
      return x?.gone ? [] : [{ ...r, ...x, replies: [...r.replies, ...fresh.filter((m) => m.parent === r.id)].flatMap(paint) }];
    };
    const list = [...fresh.filter((r) => !r.parent), ...got.items].flatMap(paint);
    return [...list.filter((r) => r.pinned), ...list.filter((r) => !r.pinned)];
  }, [got.items, mine, changes]);

  const send = useCallback(async (x: CommentSend): Promise<{ row: CommentRow; n: number }> => {
    const out = await api<{ row: CommentRow; n: number }>("POST", "/comments", x);
    setMine((l) => [out.row, ...l]);
    void refresh("/comments");
    return out;
  }, []);
  const edit = useCallback(async (id: string, body: string) => {
    const { row } = await api<{ row: CommentRow }>("PUT", `/comments/${id}`, { body });
    change(id, { body: row.body, marks: row.marks, edited: true });
  }, [change]);
  const drop = useCallback(async (r: CommentRow) => {
    change(r.id, { gone: true });
    try {
      const { undo } = await api<{ undo: UndoInfo | null }>("DELETE", `/comments/${r.id}`);
      const back = () => {
        setChanges(({ [r.id]: _gone, ...rest }) => rest);
        return refresh("/comments");
      };
      if (undo) undoBar(undo, back);
      else flashText("已刪除");
    } catch (e) {
      setChanges(({ [r.id]: _gone, ...rest }) => rest);
      flashText(errorText(e), "bad");
    }
  }, [change]);
  const pin = useCallback(async (r: CommentRow) => {
    try {
      const { on } = await api<{ on: boolean }>("POST", `/comments/${r.id}/pin`, { on: !r.pinned });
      change(r.id, { pinned: on });
      flashText(on ? "已置頂" : "已取消置頂");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  }, [change]);

  return { ...got, items, n: (got.first as CommentPage | undefined)?.n ?? 0, send, edit, drop, pin, change };
}
export type TalkStore = ReturnType<typeof useTalk>;

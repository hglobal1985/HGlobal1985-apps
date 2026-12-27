/** 開著一間聊天室時在背後做的事：抓最新的、告訴伺服器正在看、看到了就算已讀、連線斷掉時改成定時問。 */
import { useEffect, useMemo } from "react";
import { useSession } from "@kit/session";
import type { Store } from "@kit/store";
import { linesOf, type Line, type Sec } from "./core.ts";
import { linked, look, onWatching, watching } from "./live";
import { outs, pump } from "./outbox.ts";
import { lastOf, nowRoom, roomOf, seenRoom, syncRoom, type Room } from "./room-store.ts";

/** 剛剛有人說話時多久問一次、安靜時多久問一次。 */
const [HOT, QUIET, CALM] = [3000, 10_000, 60_000];

export function useRoom(conv: number, sec: Sec): { store: Store<Room>; room: Room; lines: Line[] } {
  const store = roomOf(conv, sec);
  const room = store.use();
  const all = outs.use();
  const live = linked.use();
  const { key } = room;
  const me = useSession().viewer?.id;

  useEffect(() => {
    nowRoom.set(key);
    const tell = () => {
      look(conv);
      if (watching()) void seenRoom(store);
    };
    tell();
    void syncRoom(store);
    pump();
    const off = onWatching(tell);
    return () => {
      off();
      look(0);
      nowRoom.set((k) => (k === key ? null : k));
    };
  }, [store, key, conv, me]);
  useEffect(() => {
    if (watching()) void seenRoom(store);
  }, [store, room.items, room.old]);
  useEffect(() => {
    if (live) return;
    let timer: ReturnType<typeof setTimeout>;
    let last = lastOf(store.get());
    let hot = Date.now();
    const run = async () => {
      if (watching()) await syncRoom(store);
      const n = lastOf(store.get());
      if (n !== last) [last, hot] = [n, Date.now()];
      timer = setTimeout(() => void run(), Date.now() - hot < CALM ? HOT : QUIET);
    };
    timer = setTimeout(() => void run(), HOT);
    return () => clearTimeout(timer);
  }, [live, store]);

  const lines = useMemo(() => linesOf(room.items, all.filter((o) => o.room === key), room.newFrom), [room.items, room.newFrom, all, key]);
  return { store, room, lines };
}

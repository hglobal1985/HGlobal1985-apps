/**
 * 伺服器呼叫聊天室「小房間」與每個人的「信箱旗子」（杜杜龍 2026-12-19 聊天擴充到 20 萬人，第一優先是穩定）。
 * - 房間（ChatRoom）：每個對話一個，存這個對話的全部訊息（core/chat-room-core.ts）。
 * - 信箱旗子（ChatInbox）：每個人一個，只記一個「版本號」。這個人的聊天清單有任何變化（新訊息、讀了、收回、釘選）就加 1。
 *   底部選單的未讀數、聊天首頁定時更新時先問旗子：版本沒變就直接回「沒變」，完全不碰聊天資料庫。
 * 正式站：Durable Object（src/chat-do.ts）；測試：同一份邏輯跑在 node:sqlite（memoryRooms）。
 */
import { HttpError } from "./base.ts";
import { RoomCore, RoomError, type RoomErr, type RoomSql } from "./chat-room-core.ts";

export interface ChatRooms {
  /** 對某個對話的房間做一個動作；房間的錯誤會變成一般的錯誤訊息（HttpError）。 */
  room<T>(convId: number, op: string, body: Record<string, unknown>): Promise<T>;
  /** 這些人的聊天清單有變化（旗子版本加 1）。失敗不影響訊息本身（畫面每分鐘也會整份重讀一次）。 */
  bump(subs: string[]): Promise<void>;
  /** 這些人目前的旗子版本（合成一個字串）；讀不到回空字串＝當作有變化。 */
  ver(subs: string[]): Promise<string>;
}

/** Durable Object 命名空間裡本專案用到的部分。 */
export interface DoNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(url: string, init?: RequestInit): Promise<Response> };
}

const ROOM_TIMEOUT_MS = 10_000;
const DOWN = "聊天室暫時連不上，請稍後再試";

export function doRooms(rooms: DoNamespace, inbox: DoNamespace): ChatRooms {
  const call = async <T,>(ns: DoNamespace, name: string, op: string, body: unknown): Promise<T> => {
    let res: Response;
    try {
      res = await ns.get(ns.idFromName(name)).fetch(`https://chat/${op}`, { method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout(ROOM_TIMEOUT_MS) });
    } catch (e) {
      console.error("chat room", op, e instanceof Error ? e.message : "error");
      throw new HttpError(503, "chat_room_down", DOWN);
    }
    const j = (await res.json().catch(() => null)) as { data?: T; err?: RoomErr } | null;
    if (!j) throw new HttpError(503, "chat_room_down", DOWN);
    if (j.err) throw new HttpError(j.err.status, j.err.code, j.err.message);
    return j.data as T;
  };
  return {
    room: (convId, op, body) => call(rooms, `c${convId}`, op, body),
    bump: async (subs) => {
      await Promise.all([...new Set(subs)].filter(Boolean).map((s) => call(inbox, s, "bump", {}).catch(() => undefined)));
    },
    ver: async (subs) => {
      try {
        return (await Promise.all(subs.map((s) => call<string>(inbox, s, "ver", {})))).join(".");
      } catch {
        return "";
      }
    },
  };
}

/** 測試用：同一份房間邏輯，跑在記憶體裡的 SQLite（每個房間一個）。 */
export function memoryRooms(newSql: () => RoomSql): ChatRooms & { core(convId: number): RoomCore } {
  const rooms = new Map<number, RoomCore>();
  const flags = new Map<string, number>();
  const core = (id: number) => rooms.get(id) ?? (rooms.set(id, new RoomCore(newSql())), rooms.get(id)!);
  return {
    core,
    room: async <T,>(convId: number, op: string, body: Record<string, unknown>) => {
      try {
        return JSON.parse(JSON.stringify(core(convId).handle(op, body) ?? null)) as T;
      } catch (e) {
        if (e instanceof RoomError) throw new HttpError(e.status, e.code, e.message);
        throw e;
      }
    },
    bump: async (subs) => void [...new Set(subs)].forEach((s) => flags.set(s, (flags.get(s) ?? 0) + 1)),
    ver: async (subs) => subs.map((s) => `t:${flags.get(s) ?? 0}`).join("."),
  };
}

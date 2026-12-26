/**
 * 現在改的是誰的資料：自己的，或某一位會員的（後台、協助窗口）。
 * 填資料的面板大家用同一套，差在送到哪裡、說明怎麼寫；沒有特別包的就是自己。
 */
import { createContext, useContext } from "react";
import { api, upload } from "@kit/data";
import type { Identity, NumberEntry, ProfileView, Saved } from "@shared/id-api.ts";
import { saveMine, took } from "./data.ts";
import type { Values } from "./inputs/values.ts";

export type Part = { fields?: Values; shown?: Record<string, boolean>; identity?: Identity | null; numbers?: NumberEntry[]; numberUnknown?: boolean; /** 編號和別人一樣：是不是夫妻。 */ couple?: boolean };
export type Whose = {
  /** 別人的編號和名字；自己的是 null。 */
  id: string | null;
  name: string | null;
  save: (part: Part, say?: string) => Promise<unknown>;
  /** 換大頭照：給圖檔、用登入帶來的那張、拿掉。 */
  avatar: (what: Blob | "login" | "none", say: string) => Promise<unknown>;
};
type Done = Saved & { profile: ProfileView };
const MINE: Whose = {
  id: null,
  name: null,
  save: ({ numbers, numberUnknown, couple, ...rest }, say) =>
    numbers ? saveMine("me/numbers", { numbers, unknown: !!numberUnknown, ...(couple === undefined ? {} : { couple }) }, say) : saveMine("me/save", rest, say),
  avatar: async (what, say) => took(typeof what === "string" ? await api<Done>("POST", "/id/me/avatar", { use: what }) : await upload<Done>("/id/me/avatar", what), say),
};
const Ctx = createContext<Whose>(MINE);
export const WhoseIs = Ctx.Provider;
export const useWhose = (): Whose => useContext(Ctx);

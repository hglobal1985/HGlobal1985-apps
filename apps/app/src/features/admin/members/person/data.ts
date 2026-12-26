/** 一位會員的資料：讀、替他改。總部什麼都能改；其他職務是他的協助窗口，只能改會員中心給的那幾欄。 */
import { api, put, upload, useApi } from "@kit/data";
import { useViewer } from "@kit/session";
import { flashText, undoBar } from "@kit/ui";
import type { PersonOne, Saved } from "@shared/id-api.ts";
import { isHq } from "@shared/member.ts";
import type { Whose } from "../../../account/whose.tsx";
import { freshId, idGet } from "../data.ts";

export const oneUrl = (id: string, help = false): string => idGet(help ? "assist/one" : "people/one", { id });
/** help＝從「我負責的會員」進來的：只看得到可以代改的那幾欄。 */
export const useOne = (id: string, help = false) => useApi<PersonOne>(oneUrl(id, help));

/** 只有本人改得到的欄位；電話、生日、信箱另外有「看聯絡資料」那一塊。 */
export const PRIVATE = new Set(["phone", "birthday", "contact_email", "locale"]);
/** 能不能改他的這幾欄（who＝換身分，窗口也可以；編號和夫妻只有總部）。 */
export function useMay(): { hq: boolean; can: (keys: readonly string[]) => boolean } {
  const viewer = useViewer();
  const hq = !!viewer && isHq(viewer);
  const { data } = useApi<{ fields: string[] }>(viewer && !hq ? "/id/assist/me" : null, { fresh: 600 });
  return { hq, can: (keys) => hq || (!!data && keys.every((k) => k === "who" || data.fields.includes(k))) };
}

/** 存好了：這一頁馬上換新的，其他讀過的（清單、紀錄）背後再換。 */
export function kept(url: string | null, r: Saved & Partial<PersonOne>, say: string): void {
  if (url && r.profile) put(url, r);
  if (r.undo) undoBar(r.undo, freshId);
  else flashText(say);
  freshId();
}
/** 填資料的面板存到這一位身上。 */
export function whoseOf(id: string, name: string, hq: boolean): Whose {
  const url = oneUrl(id, !hq);
  return {
    id,
    name,
    save: async (part, say = "改好了") => kept(url, await api<Saved & Partial<PersonOne>>("POST", hq ? "/id/people/save" : "/id/assist/save", { id, ...part }), say),
    avatar: async (what, say) =>
      kept(url, typeof what === "string" ? await api<Saved & PersonOne>("POST", "/id/people/avatar", { id, use: what }) : await upload<Saved & PersonOne>(`/id/people/avatar?id=${encodeURIComponent(id)}`, what), say),
  };
}

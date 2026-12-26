/**
 * 會員自己的資料：讀、改、改完可以復原。全部是會員中心的（/id/<路徑>，合約在 apps/id/README.md）。
 * 改完伺服器會回一份最新的，畫面一律照那一份，不自己猜。
 */
import { api, put, refresh, RequestError, useApi } from "@kit/data";
import { reloadSession } from "@kit/session";
import { flashText, undoBar } from "@kit/ui";
import type { FormField, FormView, IdProblem, Identity, ProfileView, Saved } from "@shared/id-api.ts";

export const PROFILE = "/id/me/profile";
export const FORM = "/id/fields/list";
/** 只讀的路徑要帶內容：放在網址的 ?b=（同樣的內容就是同一個網址，才記得住）。 */
export const idGet = (path: string, body: object): string => `/id/${path}?b=${encodeURIComponent(JSON.stringify(body))}`;

export function useProfile() {
  const { data, ...rest } = useApi<{ profile: ProfileView }>(PROFILE);
  return { profile: data?.profile, ...rest };
}
/** 有哪些欄位、必填什麼、中心和獎銜的清單：很少變。 */
export const useForm = () => useApi<FormView>(FORM, { fresh: 600 });

type Done = Saved & { profile: ProfileView };
/** 名字、頭像、中心這些到處都看得到：自己的名片重新拿，讀過的頁面下次打開再換。 */
export async function took(r: Done, say?: string): Promise<ProfileView> {
  put(PROFILE, { profile: r.profile });
  void reloadSession();
  if (r.undo) undoBar(r.undo, () => Promise.all([refresh(PROFILE), reloadSession()]));
  else if (say) flashText(say);
  return r.profile;
}
/** 改自己的資料。失敗會丟出錯誤，哪一欄不對用 problemOf 看。 */
export const saveMine = async (path: string, body: object, say = "存好了"): Promise<ProfileView> => took(await api<Done>("POST", `/id/${path}`, body), say);

/** 會員中心說不行時的細節（哪一欄、同名的有哪幾位…）。 */
export const problemOf = (e: unknown): { code: string; text: string } & IdProblem =>
  e instanceof RequestError ? { code: e.code, text: e.message, ...((e.more.details as IdProblem | undefined) ?? {}) } : { code: "", text: "" };

/** 這種身分要填的欄位，照順序。 */
export const fieldsFor = (form: FormView, identity: Identity | null): FormField[] => form.fields.filter((f) => !f.who || (identity !== null && f.who.includes(identity)));
export const requiredFor = (form: FormView, identity: Identity | null): string[] => form.identities.find((x) => x.value === identity)?.required ?? [];

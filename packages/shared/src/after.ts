/** 後台「搬家以後」：沒有搬過去的資料（搬資料的程式寫進來）、上線後還要杜杜龍決定的六件大事。 */
import { type AdminPage, PAGES } from "./pages/index.ts";

/** 同一種資料、同一個原因的放在一起。 */
export type LeftGroup = { key: string; what: string; why: string; redo: string; path: string; items: { id: number; name: string; done: boolean }[] };
export type BigState = "wait" | "want" | "no" | "done";
export type AfterPage = {
  /** 哪一天搬的；還沒搬過（本機、測試）是 null。 */
  at: string | null;
  /** 要重設的。 */
  todo: LeftGroup[];
  /** 不用處理的。 */
  fine: LeftGroup[];
  /** 整份不搬的舊資料：為什麼。 */
  gone: { name: string; why: string }[];
  notes: string[];
  big: Record<string, { state: BigState; at: string }>;
};

/** 舊網站一頁一頁的樣子（tools/move/old-site.mjs 做的；打碼資料拍的，沒有真的會員資料）。shots＝用誰的身分看 → 圖（第二張是整頁往下捲的）。 */
export type OldPage = { name: string; url: string; /** 這一頁有哪些功能。 */ what: string[]; /** 舊程式在哪裡。 */ code: string; shots: Partial<Record<OldWho, string[]>> };
export const OLD_WHO = { admin: "管理員", partner: "事業經營者", consumer: "消費者", guest: "訪客" } as const;
export type OldWho = keyof typeof OLD_WHO;
export type OldSite = { version: string; pages: OldPage[] };
/** 找舊網站的頁：每一個字都要有（名字、功能、網址）；who 不給＝全部。 */
export function findOld(pages: readonly OldPage[], text: string, who?: OldWho): OldPage[] {
  const keys = text.toLowerCase().split(/\s+/).filter(Boolean);
  return pages.filter((p) => {
    if (who && !p.shots[who]) return false;
    const all = `${p.name} ${p.url} ${p.what.join(" ")}`.toLowerCase();
    return keys.every((k) => all.includes(k));
  });
}

/** 計劃裡說好「全部做完再問杜杜龍」的六件事（docs/pending-decisions.md）。say＝他要跟 AI 說的那一句。 */
export const BIG = [
  { key: "homework", icon: "ph-clipboard-text-fill", title: "全新的繳作業系統", why: "現在的繳作業照舊可以用，這次只換了登入的接法。重新做一個更好用的，還沒開始。", say: "開始做全新的繳作業系統" },
  { key: "temple", icon: "ph-trophy-fill", title: "成功殿堂", why: "第四款 App。已經留好接口：成功榜、學習時數、三種身分都可以直接用。", say: "開始做成功殿堂" },
  { key: "echo", icon: "ph-chats-circle-fill", title: "繁星回聲用寰宇帳號登入", why: "會員中心已經可以給別款 App 登入，繁星回聲那一邊還沒接上，所以還看不到「用寰宇帳號登入」。", say: "幫繁星回聲接上用寰宇帳號登入" },
  { key: "looks", icon: "ph-palette-fill", title: "其他四款佈景和節日檔期", why: "上線只有經典校園這一款。其他四款照學習時數解鎖、節日自動換佈景的後台，都還沒開始。", say: "開始做其他四款佈景主題和節日檔期" },
  { key: "private", icon: "ph-lock-simple-fill", title: "程式庫改成不公開", why: "現在程式放在公開的地方，看得到的只有程式，沒有會員資料、沒有金鑰。改成不公開比較安心，但每天晚上的自動檢查會變成有每月的免費上限。", say: "把程式庫改成不公開" },
  { key: "store", icon: "ph-device-mobile-fill", title: "上架 App Store 和 Google Play", why: "先把網頁版用順、沒有問題再上架。蘋果規定線上課程收費要用蘋果自己的付款，所以 App 裡先不顯示繳費。", say: "開始準備上架 App Store 和 Google Play" },
] as const;
export const BIG_SAY: Record<BigState, string> = { wait: "還沒決定", want: "要做", no: "先不要", done: "做好了" };
export const isBig = (v: unknown): boolean => BIG.some((b) => b.key === v);

/** 「後台「誰審核報名」」→ 那一頁。名字對得上才有。 */
export function redoPage(redo: string, pages: readonly Pick<AdminPage, "title" | "path">[] = PAGES): string {
  for (const [, name] of redo.matchAll(/「([^」]+)」/g)) {
    const hit = pages.find((p) => p.title === name) ?? pages.find((p) => p.title.includes(name!) || name!.includes(p.title));
    if (hit) return hit.path;
  }
  return "";
}

type Row = { id: number; kind: string; what: string; name: string; why: string; redo: string; done_at: string | null };
/** 資料庫的列 → 畫面要的樣子。 */
export function afterPage(rows: readonly Row[], big: AfterPage["big"]): AfterPage {
  const groups = new Map<string, LeftGroup>();
  for (const r of rows) {
    if (r.kind !== "row") continue;
    const key = `${r.what}｜${r.why}｜${r.redo}`;
    const g = groups.get(key) ?? { key, what: r.what, why: r.why, redo: r.redo, path: redoPage(r.redo), items: [] };
    g.items.push({ id: r.id, name: r.name, done: !!r.done_at });
    groups.set(key, g);
  }
  const list = [...groups.values()].sort((a, b) => b.items.length - a.items.length);
  const of = (kind: string) => rows.filter((r) => r.kind === kind);
  return { at: of("at")[0]?.name ?? null, todo: list.filter((g) => g.redo), fine: list.filter((g) => !g.redo), gone: of("table").map((r) => ({ name: r.name, why: r.why })), notes: of("note").map((r) => r.why), big };
}
/** 還有幾筆要處理。 */
export const leftCount = (p: Pick<AfterPage, "todo">): number => p.todo.reduce((n, g) => n + g.items.filter((x) => !x.done).length, 0);

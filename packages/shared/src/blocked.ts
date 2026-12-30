/**
 * 做到一半被擋下來的時候：說清楚怎麼解決，並附上帶他過去的按鈕（杜杜龍 2026-12-30：「無法操作的時候，必須附上解決方法和連結按鈕」）。
 * 用伺服器回的代碼對照；沒列在這裡的，代表那一句話本身就說完了（例如「已經有這個名稱了」）。
 * 新增一種擋下來的原因：先想會員自己能不能解決，能的話在這裡加一筆。
 */
import { HQ_ID } from "./chat.ts";

export type Blocked = {
  /** 不寫就用伺服器說的那一句當標題。 */
  title?: string;
  /** 最多三步，一步一句。 */
  steps: string[];
  /** href＝帶他去哪裡（back＝做完要回到這一頁）；do＝在這一頁就能解決的。 */
  act: { label: string; href?: string; back?: true; do?: "reload" | "self" };
};
const HQ = { label: "聯絡寰宇總部", href: `/chat/${HQ_ID}` };
const RIGHTS: Blocked = { steps: ["按下面的按鈕，告訴總部你要做什麼", "總部幫你開好權限", "回到這一頁再按一次"], act: HQ };
const AGAIN: Blocked = { steps: ["按「重新整理」，拿到最新的內容", "再改一次你要改的地方"], act: { label: "重新整理", do: "reload" } };
const SELF: Blocked = { title: "你現在是用別人的身分在看", steps: ["按「回到自己的身分」", "再做一次剛剛的動作"], act: { label: "回到自己的身分", do: "self" } };
const RANK: Blocked = { steps: ["到「基本資料」看你的獎銜", "已經晉升的話，按獎銜送出更新", "審核通過就能用"], act: { label: "看我的獎銜", href: "/me/settings/profile" } };

const WAYS: Record<string, Blocked> = {
  needs_setup: { title: "還差一步：填好你的基本資料", steps: ["按「去填寫」，把空的格子填好", "按最下面的「完成」", "會自動回到這一頁，再按一次就可以"], act: { label: "去填寫", href: "/me/join", back: true } },
  forbidden: RIGHTS,
  not_editable: RIGHTS,
  no_sender: RIGHTS,
  view_only: SELF,
  viewing: SELF,
  changed: AGAIN,
  no_rank: RANK,
  no_space: RANK,
  need_code: { steps: ["到「基本資料」填你的會員編號", "回到這一頁再按一次"], act: { label: "去填會員編號", href: "/me/settings/profile" } },
};
export const wayOut = (code: string): Blocked | null => (Object.hasOwn(WAYS, code) ? WAYS[code]! : null);

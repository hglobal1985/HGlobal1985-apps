/** 個人名片（杜杜龍 2026-12-12，規則見 docs/rules/me-page.md「個人名片」）：前後端共用的格式與上限。 */
export const CARD_INTRO_MAX = 300;
export const CARD_LINKS_MAX = 4;
export const CARD_LINK_LABEL_MAX = 12;
export const CARD_PICK_MAX = 6;
export type MemberCardLink = { label: string; url: string };
/** 會員自己存的內容：lists＝我的清單編號、courses＝課程編號。 */
export type MemberCard = { intro: string; links: MemberCardLink[]; lists: string[]; courses: string[] };
/** 「我 › 我的名片」編輯用：目前內容＋可以選的清單與課程＋名片網址路徑（還沒有會員編號網址＝null）。 */
export type MemberCardMine = { card: MemberCard; options: { lists: { id: string; title: string }[]; courses: { id: string; title: string }[] }; path: string | null };
/** 給看的人：主推清單用網址對回個人頁的清單（listUrls）；主推課程只列看的人看得到的。完全沒內容＝null。 */
export type MemberCardView = { intro: string; links: MemberCardLink[]; listUrls: string[]; courses: { id: string; title: string; coverUrl: string | null }[] };

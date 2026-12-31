/** 人物：個人頁、人物照、後台「上台的人」。前後端共用的格式和小計算。 */
import type { LessonRow } from "./content.ts";
import type { Card } from "./member.ts";
import type { Follow } from "./walk/find.ts";
import type { MePage } from "./walk/me.ts";

// ───────────── 個人頁 ─────────────
/** 一張大頭照；big＝沒有裁切的整張（沒有留就是同一張）。 */
export type FacePic = { url: string; big: string };
export type PersonPage = {
  /** 名片。還不是會員的人，名字、獎銜、傳統職業用他最近一次上台時寫的。 */
  who: Card;
  /** 上台的人的編號；沒有上過台是 null。 */
  person: string | null;
  /** 這一頁對外的網址。 */
  path: string;
  me: boolean;
  /** 已經加入行動大學：可以聊天、訂閱、看他的雲端檔案。 */
  joined: boolean;
  /** 全部的大頭照，第一張是平常顯示的那一張。 */
  faces: FacePic[];
  /** 我可以管他的人物照（本人、能編課程的人）。 */
  photos: boolean;
  follow: Follow;
  /** 學了多久、看完幾堂、連續幾天：每個人都看得到，沒登入也一樣；還沒加入的是 null。 */
  learn: MePage["learn"];
  /** 我看得到他幾個雲端檔案；一個都看不到時 why 說明原因。 */
  cloud: { n: number; why?: string };
  /** 他的分享：我看得到的教材，最近的在前面。 */
  total: number;
  items: LessonRow[];
  next: string | null;
};

// ───────────── 人物照 ─────────────
/** 上次在整張照片上框了哪一塊。舊網站存的是原圖的幾點到幾點（有 h），現在存的是 0～1。 */
export type PhotoCrop = { x: number; y: number; w: number; h?: number };
export type PersonPhoto = { id: string; url: string; /** 上傳時的整張，重新裁切用；沒有留是 null。 */ whole: string | null; crop: PhotoCrop | null; /** 不公開：前台全部不出現、不能下載，只有管理照片的人看得到。 */ hidden?: true };
export type PersonPhotos = { /** 沒有上過台是 null。 */ person: { id: string; name: string } | null; items: PersonPhoto[]; /** 前台也在輪播、但不是從這裡放的：他自己換的大頭照、聲音教材的封面。列出來才和看到的一樣；沒有就不給。 */ more?: { url: string; from: "own" | "lesson" }[] };
/** 存一張：id＝改哪一張（不給就是新增）；cover、whole 是 POST /images/… 回的鑰匙。 */
export type PhotoSave = { id?: string; cover: string; whole?: string | null; crop: PhotoCrop | null };
export const PERSON_PHOTO_MAX = 60;

/** 換成 0～1 的框（CropSheet 用的）；看不懂就從頭框。 */
export function boxOf(crop: PhotoCrop | null, width: number, height: number): { x: number; y: number; w: number } | null {
  if (!crop || !(crop.w > 0) || !(width > 0) || !(height > 0)) return null;
  return crop.h ? { x: crop.x / width, y: crop.y / height, w: crop.w / width } : { x: crop.x, y: crop.y, w: crop.w };
}

// ───────────── 後台「上台的人」─────────────
export type SpeakerMember = Pick<Card, "id" | "code" | "name" | "avatar" | "rankName" | "registered"> & { center: string };
export type SpeakerRow = {
  id: string;
  name: string;
  /** 教材上寫過的其他寫法。 */
  others: string[];
  /** 個人頁網址。 */
  path: string;
  /** 認過的會員；null＝還沒認。 */
  member: SpeakerMember | null;
  /** 還不是會員，但是在人名簿上。 */
  book: boolean;
  pic: string | null;
  photos: number;
  lessons: number;
  /** 最近一次上台。 */
  last: string | null;
  /** 新增教材時預設帶出來的獎銜（代碼）、傳統職業。 */
  rank: string;
  title: string;
  /** 本人關掉了「問 AI」。 */
  askOff: boolean;
};
/** 名字一模一樣、而且會員裡只有一位這樣叫：建議認成他，杜杜龍按了才算。 */
export type SpeakerHint = { id: string; member: SpeakerMember };
export type SpeakerList = { items: SpeakerRow[]; hints: SpeakerHint[]; /** 選獎銜用的。 */ ranks: { code: string; name: string }[]; /** 會員中心沒有回答，建議暫時列不出來。 */ unsure?: true };
/** others＝整份其他寫法；改了名字的，舊名字會自動留著。 */
export type SpeakerEdit = { name?: string; others?: string[]; rank?: string; title?: string; askOff?: boolean };
export const SPEAKER_NAME = 20;
export const SPEAKER_TITLE = 60;

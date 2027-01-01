/**
 * 會員中心回答的格式（路徑和誰可以叫：apps/id/README.md）。會員中心、行動大學的伺服器、畫面用同一份型別，哪一邊改了另一邊會先編不過。
 * 名片（Card）、中心、職務在 member.ts；登入在 packages/member-kit/src/types.ts。
 */
import type { Badge, MemberKind, RoleCode } from "./member.ts";

// ───────────── 每一次改資料的回答 ─────────────
/** batch＝這一次的批號；members＝誰的名片變了；undo＝可以復原（undoBar 直接用）。 */
export type Saved = { batch: string | null; members: string[]; undo?: { id: string; label: string } };
/**
 * 會員中心說不行時，錯誤的 details。field＝哪一欄（一句話放在那一欄下面）；
 * missing 給 fields（還缺哪幾欄）；same_name 給 choices（請他選是哪一位）；maybe_couple 給 member、name（編號和哪一位一樣）。
 */
export type IdProblem = { field?: string; fields?: string[]; choices?: NamePerson[]; member?: string; name?: string };

// ───────────── 欄位 ─────────────
export type Identity = "business" | "consumer" | "non_amway";
export const IDENTITY_LABEL: Record<Identity, string> = { business: "安麗事業經營者", consumer: "安麗會員消費者", non_amway: "無安麗會員" };
export type UplineKind = "referrer" | "platinum" | "diamond" | "crown" | "meeting";
export type FieldGroup = "basic" | "education" | "contact" | "birthday" | "amway" | "custom";
export type FieldType = "text" | "textarea" | "tags" | "select" | "country" | "email" | "phone" | "date" | "url" | "system" | "center" | "rank" | "person";
export type Option = { value: string; label: string };
/** 編輯用的值：系統、中心、上手是 { id, text }（選到的人或單位、或只有文字），其他是字或好幾個字。 */
export type EditValue = string | string[] | { id: string | null; text: string | null } | null;
export type FieldView = { value: EditValue; /** 給人看的字。 */ text: string | null; shown: boolean; /** 等審核的新值。 */ waiting?: { text: string; since: string } };
/** 一個安麗會員編號。 */
export type NumberEntry = { country: string; number: string };

/** 一欄怎麼填。 */
export type FormField = {
  key: string; group: FieldGroup; label: string; type: FieldType; help: string | null; max: number | null; items: number | null;
  /** 詞庫：打字會提示別人用過的寫法。 */ pool: string | null; /** 只能從詞庫裡選。 */ closed: boolean; /** 可以設成公開或隱藏。 */ canHide: boolean; /** 哪幾種身分才填；null＝都可以。 */ who: Identity[] | null;
  options: Option[] | null;
};
/** 必填的規則（apps/id 的 rules.ts 是正本）：這種身分一定要填哪幾欄。 */
export type FormView = {
  identities: { value: Identity; label: string; required: string[] }[];
  /** 區塊的順序；鍵是 fields 的 group，加上 avatar、member_number。 */
  blocks: { key: string; label: string }[];
  fields: FormField[];
  /** ours＝寰宇：要選中心。別的系統沒有寰宇的中心，中心自動算「無」。 */
  systems: { id: string; name: string; ours: boolean }[]; centers: { id: string; name: string }[]; /** 別的系統自己的中心：安麗公司底下的各個國家（杜杜龍 2027-01-01）。換版那一刻的舊伺服器沒有這一格。 */ branches?: { id: string; name: string; system: string }[]; ranks: { code: string; name: string; short: string; level: number }[];
  /** 特別的答案：不是名字，也不是真的中心。 */
  answers: { none: string; unknown: string }; referrals: (Option & { /** 選了這個，再問一句（是誰、哪一個群組）；pool＝打字建議用的詞庫。 */ detail?: { label: string; pool: string } | null })[]; countries: { value: string; label: string }[]; numberCountries: { value: string; label: string }[];
};

// ───────────── 一個人的資料 ─────────────
export type Rings = { /** 黑圈：出生年月日裡出現幾次。 */ black: number; /** 黃圈：生日數。 */ birthday: boolean; /** 紫圈：星座數。 */ zodiac: boolean; /** 綠圈：在天賦數裡出現幾次。 */ talent: number; /** 紅色三角形：加總命數。 */ life: boolean };
/** 生命靈數九宮格：從生日算出來的。 */
export type LifeChart = {
  zodiac_name: string; zodiac_number: number; birthday_number: number; talent_numbers: number[]; life_number: number;
  /** 0～9 每個數字上的圈（0 排在最下面一列 9 的右邊）。 */
  rings: Record<number, Rings>;
  /** 主線：九宮格裡三個數字都有標到的直線、橫線、斜線；最下面 3-6-9 遇到 0 也有標就連到 0。 */
  lines: number[][];
  /** 副線：中間那圈兩個都有標到的短斜線（畫虛線）。 */
  sub_lines: [number, number][];
};
export type Life = { zodiac: string | null; chart: LifeChart | null };
export type CoupleView = { id: string; name: string; avatar: string | null; registered: boolean; since: string | null; mode: "shared" | "separate"; first: string | null; label: string | null; short: string | null; /** 兩個人對外的會員編號（TW…-1、TW…-2）；還沒分開的是 null。 */ codes?: { me: string; mate: string } | null } | null;
export type ProfileRole = { role: RoleCode; unit: string | null; unitName: string | null };
/** 本人（和後台）看的整份資料。 */
export type ProfileView = {
  id: string; /** 本名；沒填是登入帳號上的名稱（noName）。 */ name: string; noName?: true; avatar: string | null; avatarFrom: string | null; registered: boolean; state: "ok" | "off" | "gone"; kind: MemberKind; identity: Identity | null;
  passed: boolean; passedBy: string | null; waiting: string[]; /** 還沒填的必填欄位。 */ missing: string[]; needsSetup: boolean;
  code: string | null; /** false＝系統配的代碼：打得開頁面，但不要把那串數字顯示出來。 */ codeShown: boolean;
  numbers: NumberEntry[]; numberUnknown: boolean; couple: CoupleView; fields: Record<string, FieldView>; life: Life | null;
  roles: ProfileRole[]; founder: boolean; badgeSet: string | null; indexable: boolean; noticeVer: string | null; since: string;
};
/** 大家看得到的個人頁：只有公開的、有填的。獎銜、中心、名字在名片（Card）裡。 */
export type PageView = {
  fields: { key: string; group: FieldGroup; label: string; type: FieldType; text: string; value?: EditValue }[];
  country: string | null; couple: { id: string; name: string; registered: boolean } | null; life: Life | null; indexable: boolean;
};
export type LinkView = { id: string; platform: string; name: string; label: string | null; url: string; icon: string; custom: boolean };
/** 打字時的建議。 */
export type Suggestion = { id: string; name: string; sub: string; avatar: string | null; registered: boolean; /** 名字不完全一樣：畫面寫「你是指這位嗎」。 */ close?: true };

/** 一套獎章：每個獎銜（代碼）長什麼樣子。 */
export type BadgeSet = { id: string; name: string; /** 沒有自己挑的人看到的。 */ main: boolean; badges: Record<string, Badge> };

// ───────────── 帳號與登入 ─────────────
export type Provider = "line" | "google" | "apple";
/** 一台裝置：同一支手機的好幾款 App 是一筆。 */
export type Device = { id: string; name: string; platform: string; apps: { id: string; name: string }[]; how: string | null; firstAt: string; lastAt: string; current: boolean };
export type MyLogin = { provider: Provider; name: string; email: string | null; linkedAt: string; lastAt: string | null };
export type MyApp = { id: string; name: string; url: string | null; icon: string | null; state: "on" | "paused"; why: string | null; usedAt: string | null };

// ───────────── 邀請 ─────────────
export type InviteCard = {
  id: string; by_id: string; name: string | null; identity: Identity | null; unit: string | null; rank: string | null; note: string | null; max_uses: number; uses: number; expires_at: string | null; created_at: string; ended_at: string | null;
  people: { id: string; name: string; avatar: string | null; at: string }[]; /** 還可以用。 */ alive: boolean;
};

/** 打開邀請連結（/join/邀請碼 或 /join/邀請卡編號）看到的；ended＝這張邀請卡用完或過期了。 */
export type InviteInfo = { by: { name: string; avatar: string | null; code: string | null } | null; /** 邀請卡上寫的名字。 */ name: string | null; ended: boolean };
/** 我邀請進來的人（done＝什麼時候填好資料，還沒是 null）。total、done 是全部的人數，清單最多 500 位。 */
export type InvitedOne = Named & { avatar: string | null; at: string; done: string | null };
export type Invitees = { list: InvitedOne[]; total: number; done: number };

// ───────────── 後台：審核、要決定的事 ─────────────
/** noName＝還沒填本名，name 是登入帳號上的名稱（畫面旁邊標「未填本名」）。 */
export type Named = { id: string; name: string; noName?: true };
/** 等人按的一件（中心、獎銜、會員消費者各算一件）。 */
export type Review = {
  id: string; field: "center" | "rank" | "consumer"; member: Named & { avatar: string | null; code: string | null; numbers: string[]; center: string | null; rank: string | null; joined: string };
  from: string | null; to: string; since: string; unit: string | null;
  /** 幫忙看的：只給人參考。 */
  hints: { book: (Named & { rank: string | null; center: string | null }) | null; sameNumber: Named[]; invitedBy: (Named & { sameCenter: boolean }) | null; platinum: string | null; diamond: string | null; spouse: string | null };
};
export type Decided = { id: string; member: Named; field: string; to: string; ok: boolean | null; by: string | null; at: string; /** 什麼時候送的（看更早的用這個當 before）。 */ asked: string; why: string | null };
/** 像同一個人的兩個。 */
export type DupSide = Named & { avatar: string | null; code: string | null; registered: boolean; center: string | null; rank: string | null; numbers: string[]; joined: string };
export type Dup = { a: DupSide; b: DupSide; why: string; at: string; /** 編號一樣的：綁成夫妻以後，兩個人對外的編號。 */ codes?: { a: string; b: string } };
/** 編號一樣的多半是夫妻（杜杜龍 2026-12-27）：問「是夫妻／不是夫妻」，不是問同一個人。 */
export const SAME_NUMBER = "會員編號一樣";
/** 編號一樣、名字不一樣＝兩位會員（問是不是夫妻）；連名字都一樣的才可能是同一個人開了兩個帳號。 */
export const isMates = (d: Dup): boolean => d.why === SAME_NUMBER && d.a.name.replace(/\s/g, "") !== d.b.name.replace(/\s/g, "");
/** 請人幫我接回來。guess＝名字一樣的人；opened＝等不及先開了新帳號，要用「合併」把兩個合起來。 */
export type Claim = { id: string; provider: string; name: string; note: string | null; email: string | null; at: string; guess: Named[]; opened: Named | null };
/** 上手欄的名字還不知道是哪一位。 */
export type NamePerson = Named & { sub: string; registered: boolean };
export type NameAsk = { norm: string; text: string; /** 幾個人這樣填。 */ n: number; kinds: string[]; by: string[]; /** 建議是哪一位，和為什麼。 */ suggest: NamePerson | null; reason: string | null; options: NamePerson[] };
/** App 拿一批名字去問是誰：id＝剛好一位才有。 */
export type NameMatch = { name: string; id: string | null; registered: boolean; coupled: boolean };
/** 等超級管理員決定的（主動提醒用）：像同一個人的、名字還不知道是哪一位的。 */
export type Undecided = Record<"dups" | "names", { k: string; label: string }[]>;
export type MergeSide = "kept" | "dropped";
export type MergeField = { key: string; label: string; kept: string | null; dropped: string | null; pick: MergeSide; /** 不能選另一邊的原因。 */ locked?: string };
export type MergePerson = Named & { avatar: string | null; registered: boolean; code: string | null; since: string; logins: string[]; roles: number; couple: string | null };
export type MergePlan = { kept: MergePerson; dropped: MergePerson; /** 不能這樣合併的原因。 */ blocked: string | null; fields: MergeField[]; notes: string[] };
export type MergeRow = { id: string; kept: Named; dropped: Named; at: string; by: string | null; undoneAt: string | null; canUndo: boolean };
export type TodayCount = { reviews: number; /** 等最久的那一件是哪一天送的。 */ since: string | null; claims: number; dups: number; names: number; legacy: number; rolesMissing: number; loose: number; hooksFailed: number };

// ───────────── 後台：人、夫妻、職務、協助 ─────────────
export type PersonRow = Named & {
  avatar: string | null; code: string | null; registered: boolean; state: "ok" | "off"; identity: Identity | null; kind: MemberKind; passed: boolean; legacy: boolean;
  center: string | null; unit: string | null; system: string | null; rank: string | null; rankCode: string | null; rankLevel: number; titles: string[]; since: string | null;
  platinum: string | null; diamond: string | null; meeting: string | null; spouse: string | null; roles: { role: RoleCode; unit: string | null }[]; joined: string; seen: string | null; setup: boolean; founder: boolean; /** 其他寫法：要求了才有。 */ aliases?: string[];
};
/** 後台一個人的頁：電話、生日、信箱不在這裡，按了「看聯絡資料」才另外拿。 */
export type PersonOne = {
  profile: ProfileView; /** 登入帳號帶來的名字（超級管理員才有）。 */ nick: string | null; apps: MyApp[]; logins: Omit<MyLogin, "email">[];
  /** 停用中：什麼時候、為什麼。 */ off: { why: string | null; at: string } | null; invitedBy: Named | null;
  /** 其他寫法（人名簿的人才有）。 */ aliases?: string[];
};
/** next 拿去當 after；總數只有第一頁給。 */
export type PersonPage = { list: PersonRow[]; next: string | null; total: number | null };
export type CoupleHalf = Named & { display: string; short: string | null; avatar: string | null; registered: boolean; rank: string | null; center: string | null; /** 對外的會員編號。 */ code?: string | null };
export type Couple = { id: string; people: CoupleHalf[]; label: string | null; custom: string | null; first: string | null; mode: "shared" | "separate"; rank: string | null; at: string; by: "member" | "staff" | "move" | null };
export type RoleHolder = Named & { avatar: string | null; center: string | null; off: boolean; roles: { role: RoleCode; label: string; unit: string | null; unitName: string | null; at: string; by: string | null }[] };
export type HelpScope = "center" | "platinum" | "diamond" | "meeting" | "member";
export type MyScope = { all: boolean; scopes: { scope: HelpScope; target: string; label: string; auto?: true }[] };
export type HelpGroup = { key: string; label: string; members: number; /** 併進來的其他寫法。 */ writings: { key: string; text: string; members: number }[] };
export type BookResult = { row: number; name: string; result: "added" | "changed" | "same" | "skipped" | "failed"; why?: string };

/** 刪除了帳號、還沒永久清除的人。self＝他自己刪除的（回來時職務也恢復）；不是的話是管理員刪除的。 */
export type GonePerson = { id: string; name: string; at: string; /** 什麼時候永久清除；NO_END＝不限天數。 */ until: string; self: boolean };

// ───────────── 後台：組織、獎銜、紀錄、App ─────────────
export type UnitView = Named & { kind: "hq" | "system" | "center" | "group"; parent: string | null; active: boolean; hglobal: boolean; names: string[]; members: number; staff: number };
/** 有人填、但不在清單上的系統和中心。 */
export type LooseUnit = { kind: "system" | "center"; text: string; members: number };
export type RankView = { code: string; name: string; english: string | null; short: string; level: number; active: boolean; members: number; badges: Record<string, { url: string; own: boolean; of: string | null; width: number; height: number; art: number[]; full: number[]; plate: number } | null> };
export type ChangeStep = { field: string; from: string | null; to: string | null; /** 一次改了很多位時，這一項是誰的。 */ who?: string };
export type Change = { batch: string; what: string; label: string; at: string; by: Named | null; members: Named[]; people: number; app: string | null; steps: ChangeStep[]; /** 沒列出來的還有幾項。 */ more: number; undone: string | null; canUndo: boolean };
export type Overview = {
  members: { total: number; week: number; active: number; off: number; noName: number; notSetUp: number; book: number };
  kinds: Record<string, number>;
  days: { day: string; joined: number; signedIn: number; failed: number }[];
  providers: Record<string, number>;
  logins: number;
  centers: { id: string; name: string; members: number; partners: number }[];
  apps: { id: string; name: string; state: string; members: number; week: number }[];
};
export type AppView = {
  id: string; name: string; state: "on" | "paused" | "off"; why: string | null; kind: "inside" | "outside" | "login"; url: string | null; icon: string | null; callback: string | null; origins: string[]; returns: string[]; fields: string[]; scopes: string[] | null; purposes: string[]; google: string[];
  minVersion: string; ios: string | null; android: string | null; hook: { url: string | null; on: boolean; waiting: number; failed: number; lastAt: string | null }; peopleUrl: string | null; dayLimit: number; today: number; members: number; lastAt: string | null;
  keys: { id: string; kind: string; at: string; lastAt: string | null }[]; leaves: string[];
};
/** 接好了沒有：系統自己一項一項看。null＝還沒有人用過，看不出來。 */
export type AppCheck = { what: string; ok: boolean | null; why?: string };
/** 這七天回報的錯誤（只有種類、頁面、版本、次數）。 */
export type AppErrors = { total: number; list: { kind: string; label: string; page: string; version: string; n: number; day: string }[] };
export type FeatureView = { key: string; label: string; settings: Record<string, unknown>; apps: { app: string; name: string; joined: boolean; status: string | null; note: string | null; checkedAt: string | null }[] };

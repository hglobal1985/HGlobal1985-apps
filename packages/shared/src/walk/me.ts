/** 「我的」：功能格照身分怎麼排、學習紀錄、按讚的內容、上台紀錄、獎章樣式。 */
import type { LessonRow } from "../content.ts";
import { type Badge, type Card, KIND_LABEL, type MemberKind } from "../member.ts";
import type { HomeResume } from "./home.ts";
import type { Tile } from "./tile.ts";

/** 每一格：名稱（和那一頁的標題一樣）、圖示、去哪裡。加一格：在這裡加，後台的順序會自動多一列。 */
export const ME_TILES = {
  lists: { title: "我的最愛", icon: "list-outline", href: "/me/lists" },
  history: { title: "學習紀錄", icon: "play-circle-outline", href: "/me/history" },
  space: { title: "我的雲端", icon: "cloud-outline", href: "/me/space" },
  badges: { title: "成就", icon: "trophy-outline", href: "/me/achievements" },
  pass: { title: "通行證", icon: "id-card-outline", href: "/me/pass" },
  orders: { title: "報名紀錄", icon: "receipt-outline", href: "/me/orders" },
  invite: { title: "邀請夥伴", icon: "person-add-outline", href: "/me/invite" },
  likes: { title: "按讚的內容", icon: "thumbs-up-outline", href: "/me/likes" },
  stage: { title: "上台紀錄", icon: "mic-outline", href: "/me/stage" },
  team: { title: "陪伴夥伴", icon: "people-outline", href: "/me/team" },
  channel: { title: "Line雲端頻道", icon: "albums-outline", href: "/channel" },
  rank: { title: "排行榜", icon: "podium-outline", href: "/rank" },
  apps: { title: "我的 App", icon: "apps-outline", href: "/me/apps" },
} as const;
export type MeTileKey = keyof typeof ME_TILES;
export const ME_TILE_KEYS = Object.keys(ME_TILES) as MeTileKey[];
/** 最前面幾格放大。 */
export const ME_BIG = 4;
/** 「簡單畫面」留在外面的；其他收進「更多」。 */
export const ME_SIMPLE: readonly MeTileKey[] = ["pass", "orders", "lists", "history"];

/** 四種人各排各的。 */
export const ME_WHO = ["partner", "consumer", "outsider", "guest"] as const;
export type MeWho = (typeof ME_WHO)[number];
export const ME_WHO_LABEL: Record<MeWho, string> = { ...KIND_LABEL, guest: "還沒登入" };
export const meWho = (v: { kind: MemberKind } | null | undefined): MeWho => v?.kind ?? "guest";
export type MeTilesSetting = Record<MeWho, MeTileKey[]>;
const FIRST: MeTilesSetting = {
  partner: ["space", "lists", "history", "invite"],
  consumer: ["history", "lists", "space", "pass"],
  outsider: ["history", "lists", "space", "pass"],
  guest: ["history", "lists", "space", "pass"],
};
/** 沒排到的（以後新增的）照原本的順序接在後面，每一格一定都在。 */
export const cleanMeTiles = (v: unknown): MeTilesSetting => {
  const s = (v && typeof v === "object" ? v : {}) as Partial<Record<MeWho, unknown>>;
  const order = (w: MeWho): MeTileKey[] => {
    const list = (Array.isArray(s[w]) ? (s[w] as unknown[]) : FIRST[w]).filter((k): k is MeTileKey => ME_TILE_KEYS.includes(k as MeTileKey));
    return [...new Set([...list, ...ME_TILE_KEYS])];
  };
  return Object.fromEntries(ME_WHO.map((w) => [w, order(w)])) as MeTilesSetting;
};

/** GET /me */
export type MePage = {
  /** 照總部替這種身分排的順序。 */
  tiles: MeTileKey[];
  /** 這種身分不能用的：為什麼。格子照樣在，變灰。 */
  off: Partial<Record<MeTileKey, string>>;
  /** 右邊的小字（「4 份」「1 件審核中」）。 */
  notes: Partial<Record<MeTileKey, string>>;
  /** 學習數字；沒登入是 null。 */
  learn: { seconds: number; lessons: number; streak: number } | null;
  /** 接著看：沒看完的，最近的在前面。 */
  resume: HomeResume[];
  /** 有幾個人訂閱我。 */
  fans: number;
};
/** 學習紀錄的一列：一支教材一列，最近看的在前面。pos＝停在第幾秒。 */
export type HistoryItem = HomeResume & { course: string };
/** GET /me/history?tab=open|done&after=：open＝學習中、done＝已看完，各有幾支。 */
export type MeHistory = { items: HistoryItem[]; next: string | null; open: number; done: number };
/** 按過讚的一列；like＝收回讚時要送的（POST /like）。 */
export type LikedItem = { tile: Tile; like: { kind: "play" | "clip" | "photo" | "file"; id: string } };
/** GET /me/likes?after= */
export type MeLikes = { items: LikedItem[]; next: string | null };
/** GET /me/stage：我上台分享過的教材；person＝還沒對到上台的人是 null。 */
export type MeStage = { person: string | null; items: LessonRow[] };
/** GET /followers?kind=channel&id=：訂閱的人，最新的在前面，最多 100 位。 */
export type Followers = { n: number; items: Pick<Card, "id" | "code" | "name" | "avatar" | "rankName" | "badge" | "center">[] };

/** 獎章圖有好幾套：會員挑一套，之後他看到的每一個人都是那一套（只有他自己看得到）。GET /id/me/looks */
export type BadgeLook = { id: string; name: string; /** 沒有挑的人用的那一套。 */ main: boolean; /** 獎銜代碼 → 那一張圖。 */ badges: Record<string, Badge> };
export type BadgeLooks = { looks: BadgeLook[] };

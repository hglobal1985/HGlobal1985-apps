/** 陪伴夥伴（/me/team）：帶人的人看得到夥伴學到哪裡。要夥伴自己同意，隨時可以收回。 */
import type { Card } from "../member.ts";
import type { HistoryItem } from "./me.ts";
import type { Tile } from "./tile.ts";

/** none＝還沒問、ask＝問了還沒回答、ok＝同意、no＝不要（只有本人看得到自己選了不要，帶他的人看到的還是 ask）。 */
export type MateState = "none" | "ask" | "ok" | "no";
export type MateWho = Pick<Card, "id" | "code" | "name" | "avatar" | "rankName" | "badge" | "center">;
export type MateLearn = {
  /** 最近一次學習是哪一天；空的＝還沒開始。 */
  last: string;
  /** 最近七天一共幾秒。 */
  week: number;
  /** 看完幾堂。 */
  lessons: number;
  /** 連續幾天。 */
  streak: number;
};
/** 我帶的人（填我當上手的）。learn 要他同意了才有；flower＝今天送過花了。 */
export type Mate = { who: MateWho; state: MateState; flower: boolean; learn: MateLearn | null };
/** 帶我的人。flowers＝他一共送過我幾朵。 */
export type Lead = { who: MateWho; state: MateState; flower: boolean; flowers: number };
/** GET /me/team */
export type MeTeam = { mates: Mate[]; leads: Lead[] };
/** GET /me/team/:id：這七天每天學多久、最近在看什麼（我看得到的那些）。 */
export type MateView = { who: MateWho; flower: boolean; learn: MateLearn & { seconds: number }; days: { day: string; seconds: number }[]; items: HistoryItem[] };
/** GET /me/team/:id/picks?q=：可以傳給他的影片。 */
export type MatePicks = { items: Tile[] };

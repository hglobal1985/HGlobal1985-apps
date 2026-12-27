/** 會員那一邊的主動提醒：等超級管理員決定的（同一個人的帳號、可能是夫妻的、名字還不知道是哪一位的），和各款 App 的錯誤週報。 */
import type { Undecided } from "../../../../../packages/shared/src/id-api.ts";
import type { Base } from "../../kernel/base.ts";
import type { Watch } from "../../kernel/sources.ts";
import { pairsOf } from "./pairs.ts";

const undecided = async (b: Base): Promise<Undecided> => b.id.call<Undecided>("today/undecided");
export const memberWatches: Watch[] = [
  {
    // 錯誤週報：會員中心每星期整理一次，放在「今天」，不寄信
    kind: "app-errors", group: "error", label: "每一款 App 的錯誤週報", desc: "每星期一整理前七天各款 App 回報的錯誤，放三天", link: "/admin/apps", everyH: 6,
    title: (n) => `過去七天有 ${n} 款 App 回報錯誤`, run: async (b) => (await b.id.call<{ list: { k: string; label: string }[] }>("today/errors")).list,
  },
  { kind: "account-merge", group: "decide", label: "會員帳號合併", desc: "同一個人可能有兩個帳號，或編號一樣的夫妻還沒綁定", link: "/admin/merge", everyH: 6, title: (n) => `有 ${n} 組會員帳號可能是夫妻，或同一個人`, run: async (b) => (await undecided(b)).dups },
  { kind: "couples", group: "decide", label: "夫妻配對", desc: "表揚名單裡排在一起的兩位可能是夫妻", link: "/admin/couples?tab=pairs", everyH: 6, title: (n) => `有 ${n} 對上台的人可能是夫妻`, run: async (b) => (await pairsOf(b)).list.map((x) => ({ k: x.key, label: `${x.a.name}＋${x.b.name}` })) },
  { kind: "name-merge", group: "decide", label: "名字是哪一位", desc: "會員填的上手、會後會，名冊上還不知道是哪一位", link: "/admin/names", everyH: 6, gapH: 24, title: (n) => `有 ${n} 個上手的名字還不知道是哪一位`, run: async (b) => (await undecided(b)).names },
];

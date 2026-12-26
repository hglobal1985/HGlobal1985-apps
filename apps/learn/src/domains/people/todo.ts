/** 「今天」的一張卡：上台的人裡，名字和一位會員一模一樣、還沒認的有幾位。到那一頁一次看完，不用一位一張卡。 */
import type { TodoSource } from "../../kernel/sources.ts";
import { isSuper } from "../../shared.ts";
import { speakerHints } from "./admin.ts";

export const speakerTodo: TodoSource = {
  kind: "speaker", label: "上台的人是哪一位會員", unit: "位", icon: "ph-microphone-stage-fill", tint: "purple", later: true,
  mine: async (c) => {
    if (c.viewing || !isSuper(c.me)) return { n: 0, items: [] };
    const list = await speakerHints(c);
    if (!list.length) return { n: 0, items: [] };
    return {
      n: 1,
      items: [{
        id: "speaker:all", kind: "speaker", at: c.now, link: "/admin/speakers", title: `有 ${list.length} 位上台的人，名字和會員一模一樣`,
        lines: [`例如 ${list.slice(0, 3).map((x) => `「${x.name}」`).join("、")}`, "認好以後，個人頁、獎銜、訂閱都會接在一起"],
      }],
    };
  },
  // 沒有人在等，早上不用提醒
  waiting: async () => [],
};

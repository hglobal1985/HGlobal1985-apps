/** 主動提醒：網站有狀況就通知超級管理員一次（規則在 domains/notices/owner.ts）。 */
import type { Base } from "../../kernel/base.ts";
import type { Watch } from "../../kernel/sources.ts";
import { daysAgo, SPEED_KINDS, type SpeedKind, speedAt, speedState, twDay } from "../../shared.ts";
import { appsDown } from "./apps.ts";
import { backupLate } from "./backup/page.ts";
import { askGuard } from "../../kernel/spend.ts";
import { errorSpike } from "./errors.ts";
import { speedBoxes } from "./speed.ts";
import { cronStates, jobStates } from "./work.ts";

const LINK = "/admin/health";
/** 昨天全天的速度：至少 50 次才算數，避免三更半夜一兩個人很慢就通知。 */
async function slowDays(b: Base): Promise<{ k: string; label: string }[]> {
  const day = daysAgo(1);
  const kinds = Object.keys(SPEED_KINDS) as SpeedKind[];
  const list = (await speedBoxes(b, kinds, day)).filter((x) => x.day === day);
  return kinds.flatMap((kind) => {
    const mine = list.filter((x) => x.kind === kind);
    const half = speedAt(mine, 0.5);
    return mine.reduce((a, x) => a + x.n, 0) >= 50 && speedState(kind, half) === "bad" ? [{ k: `${kind}:${day}`, label: `${SPEED_KINDS[kind]}：一半的人要等 ${half} 秒` }] : [];
  });
}
export const watches: Watch[] = [
  { kind: "app-down", group: "error", label: "有 App 沒有回答", desc: "行動大學、繳作業、點餐、會員中心、名冊，連續兩次（10 分鐘）沒有回答", link: LINK, title: (n) => `有 ${n} 款沒有回答`, run: appsDown },
  {
    kind: "errors", group: "error", label: "錯誤突然變多", desc: "今天的錯誤超過 50 次，而且是平常的三倍以上", link: LINK, title: () => "網站的錯誤突然變多",
    run: async (b) => {
      const { today, usual, spike } = await errorSpike(b);
      return spike ? [{ k: twDay(), label: `今天已經 ${today} 次，平常一天 ${usual} 次` }] : [];
    },
  },
  {
    // 用量保全壞掉時，花太多錢不會有人知道，也不會自動暫停
    kind: "guard-silent", group: "error", label: "用量保全停了", desc: "超過一小時沒有檢查 Cloudflare 的用量", link: "/admin/cost", title: () => "用量保全停了，用量異常不會通知你",
    run: async (b) => {
      const o = await askGuard(b).catch(() => "down" as const);
      return o === "down" || (o?.ready && o.ok_at && b.ms - o.ok_at > 3_600_000) ? [{ k: twDay(), label: "超過一小時沒有檢查用量，請找 Claude 處理" }] : [];
    },
  },
  { kind: "slow", group: "error", label: "網站變慢", desc: "昨天一半的人打開網站、換頁或影片開始播，等的時間超過「太慢」的那條線", link: LINK, everyH: 12, title: () => "網站昨天變慢了", run: slowDays },
  {
    kind: "cron-late", group: "error", label: "自動做的事沒有做", desc: "每天、每小時該自動做的，過了時間還沒做完，或做失敗了", link: LINK, title: (n) => `有 ${n} 件自動做的事沒做成`,
    run: async (b) => (await cronStates(b)).filter((c) => c.state === "bad").map((c) => ({ k: c.name, label: c.label })),
  },
  { kind: "backup", group: "error", label: "沒有備份成功", desc: "每天凌晨的備份超過 30 小時沒有做好", link: "/admin/backups", everyH: 3, title: () => "昨天的備份沒有做成", run: backupLate },
  {
    kind: "job-fail", group: "error", label: "背景工作失敗", desc: "轉檔、匯入、寄信…試了好幾次還是不行的，按一下就能全部重試", link: LINK, gapH: 24, title: (n) => `有 ${n} 種背景工作失敗了`,
    run: async (b) => (await jobStates(b)).filter((j) => j.fail && j.kind !== "ops.backup").map((j) => ({ k: j.kind, label: `${j.label} ${j.fail} 件` })),
  },
];

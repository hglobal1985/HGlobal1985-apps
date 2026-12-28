/** 聊天、群發（負責：5 說）。規則見 docs/old-rules/chat.md；檔案怎麼分見 docs/new/notes/talk.md。 */
import type { Domain } from "../../kernel/domain.ts";
import { undoMeet } from "./meet.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { adminRoutes } from "./admin.ts";
import { backupRooms } from "./backup.ts";
import { goLive } from "./broadcast-in.ts";
import { patrol, pushBroadcast, sweep } from "./broadcast.ts";
import { back, left } from "./hide.ts";
import { undoSecretaries } from "./hq.ts";
import { merged } from "./merge.ts";
import { settle } from "./reach.ts";
import { routes } from "./routes.ts";
import { shareJob } from "./share.ts";
import { tables } from "./tables.ts";

export const chat: Domain = {
  name: "chat",
  routes: [...routes, ...adminRoutes],
  tables,
  jobs: {
    "chat.share": { label: "分享給很多位", lane: "fast", maxTries: 5, run: shareJob },
    "chat.bc.live": { label: "發出預約的群發", lane: "fast", maxTries: 5, run: async (j, p: { id: number }) => void (await goLive(j, p.id)) },
    "chat.bc.push": { label: "群發響手機", lane: "fast", maxTries: 3, run: pushBroadcast },
    "chat.bc.sweep": { label: "收回群發", lane: "fast", maxTries: 8, run: sweep },
    "chat.join": { label: "合併帳號：把聊天室接起來", lane: "fast", maxTries: 8, run: async (j) => ((await settle(j)) === 200 ? { again: 1 } : undefined) },
    "chat.backup": { label: "備份聊天內容", lane: "heavy", maxTries: 5, run: backupRooms },
  },
  crons: [
    {
      name: "chat.patrol", label: "聊天：預約的群發、沒清完的收回、還沒接好的聊天室", every: "10m",
      run: async (j) => {
        await patrol(j);
        await settle(j);
      },
    },
    { name: "chat.backup", label: "每週備份聊天內容", every: "weekly@0-03:20", lane: "heavy", run: (j) => enqueue(j, { kind: "chat.backup", key: "chat.backup" }) },
  ],
  undos: { "chat.secretaries": undoSecretaries, "chat.meet": undoMeet },
  merged, left, back,
  // 直接永久清除的（沒有先藏起來）：一樣封存。
  gone: left,
};

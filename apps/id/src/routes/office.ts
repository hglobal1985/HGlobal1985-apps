/** apps/*、features/*、keys/*、changes/*、today/*、notices/*：App 登記、共用功能、確認本人、變更紀錄、數字、通知。 */
import { keysDrop, keysList, keysStart, confirmed } from "../auth/keys.ts";
import type { SqlValue } from "../../../../packages/shared/src/cloud.ts";
import { isSuper } from "../../../../packages/shared/src/member.ts";
import { lastBackup } from "../backup/index.ts";
import { rows } from "../lib/db.ts";
import { changeList, type HistoryQuery } from "../members/history.ts";
import { errorList, errorWeek } from "../jobs/errors.ts";
import { overview, today, waitingAll, undecided } from "../members/today.ts";
import { undoBatch } from "../members/undo.ts";
import { featureList, featureSave } from "../features.ts";
import { appCheck, appDrop, appKey, appKeyStop, appList, appOrder, appSave, appState } from "../registry.ts";
import { app, me, type Routes } from "../route.ts";
import { hqOnly, list, self, str, superOnly, sure } from "../who.ts";

/** 晚十秒才給 App：五秒內按了復原的，通知就不會出去。 */
const HOLD = 10_000;

export const OFFICE_ROUTES: Routes = {
  "apps/list": me(async (c) => (superOnly(c), appList(c))),
  "apps/save": me(async (c) => (superOnly(c), appSave(c, c.body, self(c)))),
  "apps/order": me(async (c) => (superOnly(c), appOrder(c, list(c.body.ids), self(c)))),
  "apps/state": me(async (c) => (superOnly(c), confirmed(c), appState(c, str(c.body.id), c.body.state, str(c.body.why) || null, self(c)))),
  "apps/drop": me(async (c) => (superOnly(c), confirmed(c), sure(c), appDrop(c, str(c.body.id), self(c)))),
  /** 新鑰匙只在這一次的回答裡看得到。 */
  "apps/key": me(async (c) => (superOnly(c), confirmed(c), appKey(c, str(c.body.id), c.body.what, self(c)))),
  "apps/stop": me(async (c) => (superOnly(c), confirmed(c), appKeyStop(c, str(c.body.key), self(c)))),
  "apps/check": me(async (c) => (superOnly(c), appCheck(c, str(c.body.id)))),
  "apps/errors": me(async (c) => (superOnly(c), errorList(c, str(c.body.id)))),
  "features/list": me(async (c) => (superOnly(c), featureList(c))),
  "features/save": me(async (c) => (superOnly(c), featureSave(c, { key: c.body.key, settings: c.body.settings, app: c.body.app, joined: c.body.joined }, self(c)))),

  /** 用指紋、臉部確認是本人：拿到網址轉過去，做完會回到 back。 */
  "keys/start": me(async (c) => (superOnly(c), keysStart(c, str(c.body.back, 800), c.body.add === true))),
  "keys/list": me(async (c) => (superOnly(c), keysList(c))),
  "keys/drop": me(async (c) => (superOnly(c), keysDrop(c, str(c.body.id)))),

  "changes/list": me(async (c) => {
    hqOnly(c);
    const q: HistoryQuery = { limit: Number(c.body.limit) || 50 };
    for (const k of ["by", "text", "member", "what", "app", "before"] as const) if (typeof c.body[k] === "string" && c.body[k]) q[k] = str(c.body[k], 100);
    return changeList(c, q, { id: c.me.id, boss: isSuper(c.me) });
  }),
  "changes/undo": me(async (c) => (hqOnly(c), undoBatch(c, str(c.body.batch), self(c), { boss: isSuper(c.me), confirm: () => confirmed(c) }, str(c.body.member, 100)))),
  "today/count": me((c) => today(c)),
  /** 行動大學的「備份與還原」頁、健康看板。 */
  "backup/last": app((c) => lastBackup(c)),
  "today/waiting": app(async (c) => ({ list: await waitingAll(c) })),
  "today/undecided": app((c) => undecided(c)),
  "today/errors": app(async (c) => ({ list: await errorWeek(c) })),
  "today/overview": me(async (c) => (hqOnly(c), overview(c))),

  /** App 每分鐘來拿會員中心發的通知，和自己的放在一起。after＝上次拿到第幾號。 */
  "notices/list": app(async (c) => {
    const after = Math.max(0, Math.trunc(Number(c.body.after) || 0));
    const got = await rows<{ seq: number; member_id: string; type: string; payload_json: string; at: string }>(c.roster, "SELECT seq, member_id, type, payload_json, at FROM notices WHERE seq > ? ORDER BY seq LIMIT ?", after, Math.min(500, Math.max(1, Math.trunc(Number(c.body.limit) || 200))));
    // 照號碼給：遇到還不到十秒的就停在它前面，才不會漏掉
    const young = got.findIndex((n) => c.now.getTime() - Date.parse(n.at) < HOLD);
    const ready = young < 0 ? got : got.slice(0, young);
    return { list: ready.map((n) => ({ seq: n.seq, member: n.member_id || null, type: n.type, at: n.at, ...(JSON.parse(n.payload_json) as Record<string, SqlValue>) })), next: ready.at(-1)?.seq ?? after };
  }),
};

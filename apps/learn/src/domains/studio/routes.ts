/** 編輯工作室的網址。誰可以做什麼在 rules.ts、staff.ts 判斷（上台的人沒有職務，也可以改自己那一筆，所以多半只要求登入）。 */
import type { Published, StudioCourse } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { st } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { type Routes, del, get, post, put } from "../../kernel/router.ts";
import { loadSetting, saveSetting } from "../../kernel/setting.ts";
import type { UndoInfo } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { applySeries, joinRoster, moveZone } from "./apply.ts";
import { addBrand, brandList, orderBrands, removeBrand, saveBrand } from "./brands.ts";
import { commit } from "./bulk.ts";
import { cleanEdits } from "./clean.ts";
import { type Move, moveLessons } from "./move.ts";
import { cardPicks, findPeople, options } from "./options.ts";
import { lessonPicks, pickLesson } from "../media/pick-admin.ts";
import { peek, pickable } from "./peek.ts";
import { probe } from "./probe.ts";
import { fromEdits, publish } from "./publish.ts";
import { addSeries, orderSeries, removeSeries, saveSeries, seriesList, seriesOne } from "./series.ts";
import { previewShorts, shortsStmt } from "./shorts.ts";
import { saveSlug, slugList } from "./slugs.ts";
import { editorFind, editorList, helperFind, helperList, removeEditor, removeHelper, saveEditor, saveHelper } from "./staff.ts";
import { eraseCourse, impactOf, putBack, removeCourse, trashList } from "./trash.ts";
import { restore, versionAt, versionsOf } from "./versions.ts";
import { blankCourse, openCourse, viewOf } from "./view.ts";

const id = (c: Ctx): string => c.params.id!;
const now = async (c: Ctx, course: string): Promise<StudioCourse> => {
  const { d, cur } = await openCourse(c, course);
  return viewOf(c, d, cur);
};
const publishing = async (c: Ctx, course: string | null): Promise<Published> => {
  const b = await c.body<{ edits?: unknown; keep?: unknown }>();
  const edits = cleanEdits(b.edits);
  const keep = new Set(Array.isArray(b.keep) ? b.keep.map(String) : []);
  const { done, undo } = await publish(c, [{ id: course, make: fromEdits(edits, keep) }], course ? "已發布" : "已新增");
  return { course: await now(c, done[0]!.id), undo };
};
const body = (c: Ctx) => c.body<Record<string, unknown>>();

export const routes: Routes = [
  // ── 一張卡 ──
  get("/studio/options", "ready", options),
  get("/studio/people", "ready", findPeople),
  get("/studio/cards", "ready", cardPicks),
  get("/studio/new", "ready", (c) => blankCourse(c, { series: c.q("series") ?? "", brand: c.q("brand") ?? "", copy: c.q("copy") ?? "", kind: c.q("kind") ?? "" })),
  post("/studio/probe", "ready", probe),
  /** 編輯時先看、先聽：?media=影片編號&at=第幾秒 → 轉到圖片或聲音。 */
  get("/studio/peek", "ready", peek),
  /** 這支影片 AI 挑的五張；POST＝請 AI（再）挑一次。 */
  get("/studio/lessons/:id/picks", "ready", async (c) => lessonPicks(c, await pickable(c))),
  post("/studio/lessons/:id/picks", "ready", async (c) => pickLesson(c, await pickable(c))),
  post("/studio/courses", "ready", (c) => publishing(c, null)),
  get("/studio/courses/:id", "ready", (c) => now(c, id(c))),
  post("/studio/courses/:id/publish", "ready", (c) => publishing(c, id(c))),
  get("/studio/courses/:id/impact", "ready", (c) => impactOf(c, id(c))),
  del("/studio/courses/:id", "ready", (c) => removeCourse(c, id(c))),
  get("/studio/courses/:id/versions", "ready", (c) => versionsOf(c, id(c), Number(c.q("after")) || 0)),
  get("/studio/courses/:id/versions/:ver", "ready", (c) => versionAt(c, id(c), Number(c.params.ver))),
  post("/studio/courses/:id/restore", "ready", async (c): Promise<Published & { missing: number }> => {
    const { undo, missing } = await restore(c, id(c), Number((await body(c)).ver));
    return { course: await now(c, id(c)), undo, missing };
  }),
  post("/studio/lessons/move", "ready", async (c) => {
    const b = await c.body<Partial<Move>>();
    const ids = Array.isArray(b.ids) ? b.ids.map(String) : [];
    return moveLessons(c, { ids, from: String(b.from ?? ""), to: { course: String(b.to?.course ?? ""), block: String(b.to?.block ?? "") }, copy: b.copy === true });
  }),

  // ── 這一堂的幫手 ──
  get("/studio/courses/:id/helpers", "ready", (c) => helperList(c, id(c))),
  get("/studio/courses/:id/helpers/find", "ready", (c) => helperFind(c, id(c))),
  put("/studio/courses/:id/helpers/:member", "ready", async (c) => saveHelper(c, id(c), c.params.member!, await body(c))),
  del("/studio/courses/:id/helpers/:member", "ready", (c) => removeHelper(c, id(c), c.params.member!)),

  // ── 回收桶 ──
  get("/studio/trash", "editor", trashList),
  post("/studio/trash/:id/back", "editor", (c) => putBack(c, id(c))),
  del("/studio/trash/:id", "editor", (c) => eraseCourse(c, id(c))),

  // ── 小編 ──
  get("/studio/editors", "ready", editorList),
  get("/studio/editors/find", "ready", editorFind),
  put("/studio/editors/:member", "ready", async (c) => saveEditor(c, c.params.member!, await body(c))),
  del("/studio/editors/:member", "ready", (c) => removeEditor(c, c.params.member!, c.q("unit"))),

  // ── 系列、品牌、短網址、短片規則（只有超級管理員）──
  get("/studio/series", "super", seriesList),
  post("/studio/series", "super", async (c) => addSeries(c, (await body(c)).name)),
  get("/studio/series/:id", "super", (c) => seriesOne(c, id(c))),
  put("/studio/series/:id", "super", async (c) => saveSeries(c, id(c), await body(c))),
  del("/studio/series/:id", "super", (c) => removeSeries(c, id(c))),
  put("/studio/series/:id/order", "super", async (c) => orderSeries(c, id(c), (await body(c)).ids)),
  post("/studio/series/:id/apply", "super", async (c) => applySeries(c, id(c), await body(c))),
  post("/studio/series/:id/roster", "super", async (c) => joinRoster(c, id(c), await body(c))),
  post("/studio/zone", "super", async (c) => moveZone(c, await body(c))),
  get("/studio/brands", "super", brandList),
  post("/studio/brands", "super", async (c) => addBrand(c, (await body(c)).name)),
  put("/studio/brands/order", "super", async (c) => orderBrands(c, (await body(c)).ids)),
  put("/studio/brands/:id", "super", async (c) => saveBrand(c, id(c), await body(c))),
  del("/studio/brands/:id", "super", (c) => removeBrand(c, id(c))),
  get("/studio/slugs", "super", slugList),
  put("/studio/slugs/:kind/:id", "super", async (c) => saveSlug(c, c.params.kind!, id(c), (await body(c)).slug)),
  get("/studio/shorts", "super", async (c) => {
    const saved = await loadSetting(c, "shorts");
    const max = Number(c.q("max")) || saved.value.maxMinutes;
    const cat = await c.catalog();
    const name = (list: string[]) => list.flatMap((x) => (cat.lessons.has(x) ? [{ id: x, title: cat.lessons.get(x)!.title, course: cat.lessons.get(x)!.course.title, path: cat.lessons.get(x)!.course.path }] : []));
    const p = await previewShorts(c.db, max);
    return { max: saved.value.maxMinutes, ver: saved.ver, on: name(p.on), off: name(p.off), manual: name(p.manual) };
  }),
  put("/studio/shorts", "super", async (c): Promise<{ undo: UndoInfo; changed: number }> => {
    const b = await c.body<{ max?: unknown; ver?: number; manual?: unknown }>();
    const max = Number(b.max);
    if (!Number.isInteger(max) || max < 1 || max > 600) return fail(400, "bad_input", "請填 1 到 600 分鐘");
    const { undo } = await saveSetting(c, "shorts", { maxMinutes: max }, b.ver, "已儲存", `${max} 分鐘以內算短片`);
    // 復原只會把分鐘數放回去，教材在下一次重算（每天凌晨）時跟著回去。
    const free = b.manual === true ? [st(c.db, "UPDATE lessons SET short_manual = 0 WHERE short_manual = 1")] : [];
    const n = await commit(c, [...free, shortsStmt(c.db, max, null), audit(c, "shorts", "setting", "shorts", `${max} 分鐘以內算短片`), bump(c.db, "catalog")]);
    return { undo, changed: n[free.length]! };
  }),
];

/** 編輯工作室：課程、系列、品牌、區塊、教材（負責：4 編）。 */
import { isSuper } from "../../shared.ts";
import type { Domain } from "../../kernel/domain.ts";
import type { Job } from "../../kernel/jobs.ts";
import { bump } from "../../kernel/versions.ts";
import { holders } from "../../kernel/org.ts";
import { coverOf } from "../catalog/cards.ts";
import { undoRoster, undoZone } from "./apply.ts";
import { undoBrand, undoBrandGone, undoBrandOrder } from "./brands.ts";
import { undoPublish } from "./publish.ts";
import { routes } from "./routes.ts";
import { unsortedOf } from "./rules.ts";
import { undoOrder, undoSeries, undoSeriesGone } from "./series.ts";
import { shortsStmt } from "./shorts.ts";
import { undoStaff } from "./staff.ts";
import { tables } from "./tables.ts";
import { tell } from "./tell.ts";
import { sweepTrash, trash } from "./trash.ts";
import { sweepVersions } from "./versions.ts";
import type { Base } from "../../kernel/base.ts";

const unsorted = async (b: Base) => (unsortedOf(await b.catalog())?.courses ?? []).filter((x) => x.status === "published" && x.head !== "brands");

export const studio: Domain = {
  name: "studio",
  tables,
  routes,
  jobs: { "studio.tell": { label: "新內容通知", lane: "fast", maxTries: 3, run: (j, p) => tell(j, p as Parameters<typeof tell>[1]) } },
  crons: [
    {
      name: "studio.sweep",
      label: "整理舊版本與回收桶",
      every: "daily@03:50",
      run: async (j: Job) => {
        const old = await sweepVersions(j);
        // 短片規則改過又復原、影片長度後來才知道：每天重算一次，只改真的不一樣的。
        const res = await j.db.batch([shortsStmt(j.db, (await j.settings("shorts")).maxMinutes, null)]);
        if (res[0]!.meta.changes) await bump(j.db, "catalog").run();
        const bin = await sweepTrash(j);
        return { note: `舊版本 ${old}、短片 ${res[0]!.meta.changes ?? 0}、${bin && "note" in bin ? bin.note : ""}` };
      },
    },
  ],
  undos: {
    "studio.course": undoPublish,
    "studio.trash": (c, d: { ids: string[] }) => trash(c, d.ids, false),
    "studio.series": undoSeries,
    "studio.series.gone": undoSeriesGone,
    "studio.series.order": undoOrder,
    "studio.brand": undoBrand,
    "studio.brand.gone": undoBrandGone,
    "studio.brand.order": undoBrandOrder,
    "studio.staff": undoStaff,
    "studio.roster": undoRoster,
    "studio.zone": undoZone,
  },
  todos: [
    {
      kind: "unsorted",
      label: "還沒歸到系列的課",
      unit: "張",
      icon: "ph-folder-open-fill",
      tint: "orange",
      mine: async (c) => {
        const list = isSuper(c.me) ? await unsorted(c) : [];
        const all = `/admin/content?kind=course&state=published&series=${unsortedOf(await c.catalog())?.id ?? ""}`;
        return { link: all, n: list.length, items: list.map((x) => ({ id: `unsorted:${x.id}`, kind: "unsorted", title: x.title, lines: ["還沒有系列，找課看不到，請選一個系列"], at: x.createdAt, link: `/studio/${x.id}`, pic: coverOf(x.art, null) })) };
      },
      waiting: async (b) => {
        const list = await unsorted(b);
        if (!list.length) return [];
        const to = await holders(b, ["super_admin"]);
        return list.map((x) => ({ id: x.id, at: x.createdAt, to }));
      },
    },
  ],
};

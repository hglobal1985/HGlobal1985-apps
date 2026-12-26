/** 清單裡的雲端檔案：看不到的、刪掉的不列。 */
import type { TileSource } from "../../kernel/tiles.ts";
import { peersOf } from "../chat/people.ts";
import { dayOf, filesOf, thumbOf } from "./rows.ts";
import { eyesOf } from "./see.ts";

export const lockerTiles: TileSource = {
  file: async (c, refs) => {
    const list = await filesOf(c, refs.map((r) => r.id));
    const [eyes, who] = await Promise.all([eyesOf(c, list), peersOf(c, [...new Set(list.map((r) => r.owner_id))])]);
    return Promise.all(list.filter((r) => eyes.can(r, true)).map(async (r) => {
      const src = await thumbOf(c.env, r);
      return { kind: "file" as const, id: r.id, path: `/f/${r.id}`, title: r.name, sub: who.get(r.owner_id)!.name, pic: src ? { src, ...(r.width && r.height ? { ratio: r.width / r.height } : {}) } : null, tint: "", on: dayOf(r), seconds: r.seconds, gate: null };
    }));
  },
};

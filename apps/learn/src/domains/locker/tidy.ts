/** 整理空間：每一類佔多少、哪幾個內容一模一樣、放很久都沒有人打開的。打開這一頁才算，一次讀完這一櫃（走 owner 索引）。 */
import { type FileKind, type FileTab, type LockerTidy, QUIET_DAYS, fileTab, iso } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, st } from "../../kernel/db.ts";
import { mayTouch, whose } from "./desk.ts";
import { filesOf, toFile } from "./rows.ts";

type R = { id: string; kind: FileKind; hash: string | null; bytes: number; at: string; link: number; embed: number; views: number };
const GROUPS = 20;
const QUIET = 30;
const TABS: readonly FileTab[] = ["photo", "video", "audio", "doc", "link"];
const sum = (list: readonly { bytes: number }[]): number => list.reduce((n, x) => n + x.bytes, 0);

/** GET /locker/tidy?owner= */
export async function tidyPage(c: Ctx): Promise<LockerTidy> {
  const owner = whose(c, c.q("owner"));
  const [every, bin] = await many<[R, { n: number; bytes: number }]>(
    c.db,
    st(
      c.db,
      `SELECT f.id, f.kind, f.hash, f.bytes, f.created_at AS at, (f.url IS NOT NULL AND f.file_key IS NULL) AS link, f.embed_url IS NOT NULL AS embed, COALESCE(n.views, 0) AS views
       FROM locker_files f LEFT JOIN counts n ON n.kind = 'file' AND n.target_id = f.id WHERE f.owner_id = ? AND f.deleted_at IS NULL ORDER BY f.created_at`,
      owner,
    ),
    st(c.db, "SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS bytes FROM locker_files WHERE owner_id = ? AND deleted_at IS NOT NULL", owner),
  );
  // 超級管理員幫別人整理時，他本來就看不到的（只有本人）不列。
  const ok = new Set(await mayTouch(c, owner, every.map((x) => x.id)));
  const list = every.filter((x) => ok.has(x.id));
  const by = new Map<string, R[]>();
  for (const x of list) if (x.hash) by.set(x.hash, [...(by.get(x.hash) ?? []), x]);
  const twins = [...by.values()].filter((g) => g.length > 1).sort((a, b) => b[0]!.bytes - a[0]!.bytes);
  const old = iso(c.ms - QUIET_DAYS * 86_400_000);
  const quiet = list.filter((x) => !x.link && !x.views && x.at < old).sort((a, b) => b.bytes - a.bytes);
  const shown = [...new Set([...twins.slice(0, GROUPS).flat(), ...quiet.slice(0, QUIET)].map((x) => x.id))];
  const face = new Map(await Promise.all((await filesOf(c, shown)).map(async (r) => [r.id, await toFile(c.env, r, true)] as const)));
  const faces = (g: readonly R[]) => g.flatMap((x) => face.get(x.id) ?? []);
  return {
    tabs: TABS.map((key) => {
      const mine = list.filter((x) => fileTab({ kind: x.kind, ...(x.embed ? { embed: true } : {}), ...(x.link ? { link: null } : {}) }) === key);
      return { key, n: mine.length, bytes: sum(mine) };
    }),
    twins: twins.slice(0, GROUPS).map(faces),
    twinBytes: twins.reduce((n, g) => n + sum(g.slice(1)), 0),
    quiet: { n: quiet.length, bytes: sum(quiet), items: faces(quiet.slice(0, QUIET)) },
    bin: bin[0] ?? { n: 0, bytes: 0 },
  };
}

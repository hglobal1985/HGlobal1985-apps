/** terms/*、fields/*、platforms/*、names/*、settings/*、book/*：詞庫、欄位、社群平台、認名字、設定、人名簿。 */
import { fail } from "../lib/errors.ts";
import { bookImport, bookSave, type BookRow } from "../members/book.ts";
import { namesMatch } from "../members/names.ts";
import { nameDecide, nameList, namesForAi, nameSuggest } from "../members/links.ts";
import { platformDrop, platformIconSave, platformList, platformOrder, platformSave } from "../members/platforms.ts";
import { mustPerson } from "../members/person.ts";
import { erase } from "../members/state.ts";
import { saveSetting, settingsOf } from "../members/settings.ts";
import { fieldAdmin, fieldOrder, fieldSave, termDrop, termList, termOrder, termSave } from "../members/words.ts";
import { app, me, type Routes } from "../route.ts";
import { hqOnly, list, self, str, superOnly, sure } from "../who.ts";

const bytes = async (req: Request): Promise<Uint8Array> => new Uint8Array(await req.arrayBuffer());
const objects = <T>(v: unknown, max: number): T[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object").slice(0, max) : []) as T[];

export const WORD_ROUTES: Routes = {
  "terms/list": me(async (c) => (hqOnly(c), termList(c, c.body.pool))),
  "terms/save": me(async (c) => (hqOnly(c), termSave(c, { pool: c.body.pool, from: c.body.from, to: c.body.to }, self(c)))),
  "terms/drop": me(async (c) => (hqOnly(c), termDrop(c, c.body.pool, list(c.body.terms), self(c)))),
  "terms/order": me(async (c) => (hqOnly(c), termOrder(c, c.body.pool, list(c.body.terms, 2000), self(c)))),

  "fields/all": me(async (c) => (hqOnly(c), fieldAdmin(c))),
  "fields/save": me(async (c) => (superOnly(c), fieldSave(c, c.body, self(c)))),
  /** keys 是 null＝回到原本的順序。 */
  "fields/order": me(async (c) => (hqOnly(c), fieldOrder(c, c.body.group, c.body.keys === null ? null : list(c.body.keys, 200), self(c)))),

  "platforms/list": me(async (c) => (hqOnly(c), platformList(c))),
  "platforms/save": me(async (c) => (hqOnly(c), platformSave(c, c.body, self(c)))),
  "platforms/icon": me(async (c) => (hqOnly(c), platformIconSave(c, c.url.searchParams.get("key") ?? "", await bytes(c.req), self(c)))),
  "platforms/order": me(async (c) => (hqOnly(c), platformOrder(c, list(c.body.keys), self(c)))),
  "platforms/drop": me(async (c) => (hqOnly(c), platformDrop(c, c.body.key, self(c)))),

  /** 認名字：系統一個都不自動連，全部等杜杜龍按。 */
  "names/list": me(async (c) => (superOnly(c), nameList(c))),
  "names/decide": me(async (c) => (superOnly(c), nameDecide(c, objects<{ norm?: unknown; to?: unknown }>(c.body.list, 200).map((x) => ({ norm: str(x.norm), to: typeof x.to === "string" && x.to ? x.to : null })), self(c)))),
  "names/match": app((c) => namesMatch(c, list(c.body.names, 500), c.body.members === true)),
  "names/open": app((c) => namesForAi(c, Number(c.body.limit) || 20)),
  "names/suggest": app((c) => nameSuggest(c, objects<{ norm?: unknown; id?: unknown; reason?: unknown }>(c.body.list, 100).map((x) => ({ norm: str(x.norm), id: str(x.id) || null, reason: str(x.reason, 200) })))),

  "settings/list": me(async (c) => (hqOnly(c), settingsOf(c))),
  "settings/save": me(async (c) => (superOnly(c), saveSetting(c, c.body.key, c.body.value, self(c)))),

  /** 人名簿：還沒註冊的人。綁定到會員用 merge/*；清單用 people/list 的 book。 */
  "book/save": me(async (c) => (hqOnly(c), bookSave(c, c.body, self(c)))),
  "book/import": me(async (c) => (hqOnly(c), bookImport(c, objects<BookRow>(c.body.rows, 100), self(c)))),
  "book/drop": me(async (c) => {
    superOnly(c);
    sure(c);
    const x = await mustPerson(c, c.body.id);
    return x.p.registered ? fail(409, "is_member", "他已經是會員，請到「會員」刪除帳號") : erase(c, x.p.id, self(c));
  }),
};

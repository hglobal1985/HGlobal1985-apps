/** 測試共用：開兩個假資料庫、放示範資料。 */
import { type FakeD1, openD1 } from "../../../packages/devkit/src/index.ts";
import { type SeedPerson, seedRoster } from "../dev/seed.ts";

const folder = (name: string) => new URL(`../${name}`, import.meta.url);
/** 名冊；不給 people 就放整組示範會員。 */
export function rosterDb(people?: SeedPerson[]): FakeD1 {
  const db = openD1({ folders: [folder("migrations-roster")] });
  seedRoster(db.raw, people);
  return db;
}
export const vaultDb = (): FakeD1 => openD1({ folders: [folder("migrations-vault")] });
export const ISSUER = "https://id.hglobal1985.com";

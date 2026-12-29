/**
 * 每個請求（Ctx）和每件背景工作（Job）共用的工具箱：資料庫、設定、目錄、名冊、背景收尾。
 */
import type { IdClient, Roster } from "../../../../packages/member-kit/src/types.ts";
import type { Catalog } from "../domains/catalog/types.ts";
import { catalogOf } from "../domains/catalog/load.ts";
import { type ExecutionContext, SETTINGS, type SettingKey, type SettingValue, iso } from "../shared.ts";
import { type Stmt, many, rows, st } from "./db.ts";
import type { Env } from "./env.ts";
import { facesOf, withFaces } from "./faces.ts";
import { withUnitNames } from "./unit-names.ts";
import { logError } from "./log.ts";
import { type Memory, memoryOf } from "./memory.ts";
import { type VersionKey, type VersionRow, versionsStmt } from "./versions.ts";

type SettingRow = { key: string; value_json: string };
type Snap = { stamp: string; value: unknown };

/** 外面的程式：名冊窗口和會員中心。正式站是內部連線，測試給假的。 */
export type Deps = { roster: Roster; id: IdClient };

export abstract class Base {
  readonly env: Env;
  readonly exec: ExecutionContext;
  readonly mem: Memory;
  readonly roster: Roster;
  readonly id: IdClient;
  /** 這次請求的時間（ISO）；同一個請求裡從頭到尾一樣。 */
  readonly now: string;
  readonly ms: number;
  private newest = false;
  private seen: Record<string, number> | null = null;
  /** 同一個請求裡正在等的東西（只在這個請求裡共用，不可以放進 mem）。 */
  private readonly waiting = new Map<string, Promise<unknown>>();
  private kept: { at: string; cat: Promise<Catalog> } | null = null;
  /** 這個請求已經跟 KV 要過的快照。 */
  private readonly early = new Map<string, Promise<Snap | null>>();

  constructor(env: Env, exec: ExecutionContext, deps: Deps) {
    this.env = env;
    this.exec = exec;
    this.mem = memoryOf(env);
    this.roster = withFaces(withUnitNames(deps.roster), () => facesOf(this));
    this.id = deps.id;
    this.ms = Date.now();
    this.now = iso(this.ms);
  }
  /** true＝一定要最新的（管理的人剛改完，下一眼就要看到自己改的）。 */
  get fresh(): boolean {
    return this.newest;
  }
  /** 改完資料再設一次 true：手上的版本號不算了，接下來讀到的設定、目錄、清單都是剛改好的樣子。 */
  set fresh(v: boolean) {
    this.newest = v;
    if (v) this.seen = null;
  }
  get db() {
    return this.env.DB;
  }
  get watch() {
    return this.env.WATCH;
  }
  get events() {
    return this.env.EVENTS;
  }
  get chat() {
    return this.env.CHAT;
  }

  /** 回應送出後才做的事；出錯會自動記下來，不影響這次請求。 */
  after(p: Promise<unknown> | (() => Promise<unknown>), what = "背景"): void {
    const run = typeof p === "function" ? p() : p;
    this.exec.waitUntil(run.catch((e) => logError(this, what, e)));
  }

  /** 同一個請求裡同時要同一份東西：一起等同一次。沒有這個，剛啟動時目錄會同時組好幾份，又慢又會各拿各的。 */
  private once<T>(key: string, run: () => Promise<T>): Promise<T> {
    const name = `${key}${this.fresh ? "!" : ""}`;
    const had = this.waiting.get(name);
    if (had) return had as Promise<T>;
    const p = run().finally(() => this.waiting.delete(name));
    this.waiting.set(name, p);
    return p;
  }

  /** 每個請求第一趟都要問的：版本號；剛開的機器連全部設定一起問，少等一趟。答案交給 tookFirst。 */
  firstAsk(): Stmt[] {
    return [versionsStmt(this.db), ...(this.mem.slots.has("settings") ? [] : [st(this.db, "SELECT key, value_json FROM settings")])];
  }
  tookFirst([versions, settings]: unknown[][]): void {
    if (!versions) return;
    this.tookVersions(versions as VersionRow[]);
    if (settings) this.tookSettings(`settings${this.seen!.settings ?? 0}`, settings as SettingRow[]);
  }
  /** 讀到新的版本號時記下來（登入那一趟會順便帶回來，不用另外查）。 */
  tookVersions(list: VersionRow[]): void {
    const v = Object.fromEntries(list.map((r) => [r.k, r.n]));
    this.seen = v;
    this.mem.versions = v;
    this.mem.versionsAt = Date.now();
  }
  async versions(): Promise<Record<string, number>> {
    if (this.seen) return this.seen;
    if (!this.fresh && Date.now() - this.mem.versionsAt < 5000) return (this.seen = this.mem.versions);
    await this.once("versions", async () => this.tookFirst(await many<unknown[]>(this.db, ...this.firstAsk())));
    return this.seen!;
  }
  /** 這幾個版本號合成一個記號；資料改過，記號就不一樣。 */
  async stamp(keys: readonly VersionKey[]): Promise<string> {
    const v = await this.versions();
    return keys.map((k) => `${k}${v[k] ?? 0}`).join(".");
  }

  private tookSettings(stamp: string, list: SettingRow[]): void {
    this.mem.slots.set("settings", { stamp, value: { raw: new Map(list.map((r) => [r.key, r.value_json])), clean: new Map() } });
  }
  /** 後台設定：有預設值、一定合法。 */
  async settings<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
    const stamp = await this.stamp(["settings"]);
    if (this.mem.slots.get("settings")?.stamp !== stamp) this.tookSettings(stamp, await this.once("settings", () => rows<SettingRow>(this.db, "SELECT key, value_json FROM settings")));
    const { raw, clean } = this.mem.slots.get("settings")!.value as { raw: Map<string, string>; clean: Map<string, unknown> };
    if (!clean.has(key)) {
      const def = (SETTINGS as Record<string, { def: unknown; clean: (v: unknown) => unknown }>)[key]!;
      const text = raw.get(key);
      clean.set(key, text === undefined ? def.def : def.clean(JSON.parse(text)));
    }
    return clean.get(key) as SettingValue<K>;
  }

  /**
   * 全站內容的目錄（課程、區塊、教材、系列、品牌、人物）：在記憶體裡，查它不花資料庫。
   * 同一個請求從頭到尾用同一份：背後剛好換成新的時候，一半舊一半新會把「誰看得到」記錯。
   */
  async catalog(): Promise<Catalog> {
    const at = `${await this.stamp(["catalog"])}|${this.fresh}`;
    if (this.kept?.at !== at) this.kept = { at, cat: catalogOf(this) };
    return this.kept!.cat;
  }

  /** 每一版程式各存各的：欄位可能不一樣，新版拿到舊版存的會壞掉；預覽版和正式版也不會互相蓋來蓋去。 */
  private snapAt(name: string): string {
    return `snap:${(this.env.GIT_SHA ?? "").slice(0, 7)}:${name}`;
  }
  private saved(name: string): Promise<Snap | null> {
    const had = this.early.get(name);
    if (had) return had;
    const p = this.env.SHARED.get<Snap>(this.snapAt(name), "json").catch(() => null);
    this.early.set(name, p);
    return p;
  }
  /**
   * 這一頁等一下會用到哪些快照，一開始就一起去拿，不用一個等一個。
   * 只有剛開的機器才真的會去拿（每一台每一份最多先拿一次）。
   */
  ahead(...names: string[]): void {
    for (const n of names) {
      if (this.mem.slots.has(n) || this.mem.asked.has(n)) continue;
      this.mem.asked.add(n);
      void this.saved(n);
    }
  }

  /**
   * 大家都一樣、算起來比較貴的清單：照版本號存在記憶體和 KV。
   * 內容改過以後，一般會員先拿舊的（最多舊 60 秒）、背後重算；管理的人一定等新的。
   * build 丟出錯誤＝不存；「不知道」絕對不可以當成結果存起來。
   */
  snapshot<T>(name: string, keys: readonly VersionKey[], build: () => Promise<T>): Promise<T> {
    return this.once(`snap:${name}`, () => this.snap(name, keys, build));
  }
  private async snap<T>(name: string, keys: readonly VersionKey[], build: () => Promise<T>): Promise<T> {
    const [stamp, kept] = await Promise.all([this.stamp(keys), this.mem.slots.has(name) ? null : this.saved(name)]);
    let slot = this.mem.slots.get(name);
    if (slot?.stamp === stamp) return slot.value as T;
    const make = async (): Promise<T> => {
      const value = await build();
      this.mem.slots.set(name, { stamp, value });
      this.after(this.env.SHARED.put(this.snapAt(name), JSON.stringify({ stamp, value }), { expirationTtl: 30 * 86_400 }), `存 ${name}`);
      return value;
    };
    if (!slot) {
      if (!kept) return make();
      slot = kept;
      this.mem.slots.set(name, slot);
      if (slot.stamp === stamp) return slot.value as T;
    }
    slot.late ??= Date.now();
    // 背後重算一直沒成功（超過 60 秒）就不再給舊的，直接等。
    if (this.fresh || Date.now() - slot.late > 60_000) return make();
    if (!this.mem.building.has(name)) {
      this.mem.building.add(name);
      this.after(make().finally(() => this.mem.building.delete(name)), `重算 ${name}`);
    }
    return slot.value as T;
  }
}

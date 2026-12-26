/**
 * 我是誰。
 *   const { state, viewer } = useSession();     // unknown | guest | member | unsure
 *   const viewer = useViewer();                 // 沒登入、還在認都是 null；要分清楚就用 state
 * 登入憑證在伺服器給的 Cookie 裡，網頁程式讀不到也不用管。
 */
import type { SettingKey, SettingValue } from "../../../shared/src/settings/index.ts";
import { api, wireApi } from "../data/client.ts";
import { RequestError } from "../data/errors.ts";
import { client, resetData, seedData } from "../data/query.ts";
import { clearKept } from "../data/shelf";
import { createStore } from "../store/store.ts";
import { kv, tabKv } from "../store/kv";
import { isWeb } from "../theme/device";
import { askAgain, bootFor, changedPerson, decide, isGuestId, isProvider, PASS_KEY, safeBack, startUrl, type Boot, type Provider, type Session } from "./core.ts";
import { fromHomeIcon, goAway, hasOldLogin, herePath, lastProviderSaved, oldLoginDead, onBackHere, oneAtATime, readOldLogin } from "./old";

const GUEST_KEY = "hglobal:learn:guest-id";
const VIEW_AS_KEY = "hglobal:learn:view-as";
const PROVIDER_KEY = "hg:last-provider";
const CHECKED_KEY = "hg:old-login-checked";

export const sessionStore = createStore<Session>({ state: "unknown", viewer: null, viewAs: null });
/** 前台一打開就要用到的設定（伺服器跟著開機資料一起給）。 */
export const frontStore = createStore<NonNullable<Boot["front"]>>({});
/** 伺服器現在是哪一版（git 編號）；和這一頁的不一樣就是有新版了。 */
export const serverVersion = createStore("");

function guestId(): string {
  const old = kv.get(GUEST_KEY);
  if (isGuestId(old)) return old;
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2).padEnd(12, "0")}-${Math.random().toString(36).slice(2)}`;
  kv.set(GUEST_KEY, id);
  return id;
}
const viewAs = (): string | null => (isWeb ? tabKv.get(VIEW_AS_KEY) || null : null);

function become(next: Session): void {
  const old = sessionStore.get();
  if (changedPerson(old, next)) resetData();
  sessionStore.set(next);
}
function take(boot: Boot, oldLogin: boolean, kept = false): void {
  if (boot.front) frontStore.set(boot.front);
  if (boot.sha && !kept) serverVersion.set(boot.sha);
  become(decide(boot, { oldLogin, viewAs: viewAs() }));
  seedData(boot.data, kept);
}

/** 重新問一次我是誰。問不到就維持原本的，絕對不會因為網路不好就變成登出。 */
export async function reloadSession(): Promise<void> {
  try {
    take(await api<Boot>("GET", "/boot"), false);
  } catch (e) {
    const { state, viewer } = sessionStore.get();
    // 伺服器有回答、而且不是忙線：這個瀏覽器確實沒有登入。
    if (e instanceof RequestError && e.status === 401) become(decide({ viewer: null }, { oldLogin: false, viewAs: viewAs() }));
    else if (state === "unknown" && viewer) sessionStore.set((s) => ({ ...s, state: "unsure" }));
  }
}
/** 把舊版網站的登入換成新的。換不到就下次再換，舊的不清掉。 */
async function upgradeOld(): Promise<void> {
  await oneAtATime("hglobal.learn.refresh", async () => {
    const old = await readOldLogin();
    if (!old) return;
    await api("POST", "/session/upgrade", old).catch((e: unknown) => {
      // 401＝會員中心說這一份真的登出了；其他（忙線、斷線）都是下次再試。
      if (e instanceof RequestError && e.status === 401) oldLoginDead(old);
    });
  }).catch(() => undefined);
  await reloadSession();
}
/** 有些瀏覽器只清掉一半：localStorage 沒了、備份還在。畫面照訪客畫，背後翻一次備份，找到就接回來。 */
async function upgradeLater(): Promise<void> {
  if (kv.get(CHECKED_KEY)) return;
  if (await readOldLogin()) await upgradeOld();
  else kv.set(CHECKED_KEY, "1");
}

let asked = 0;
let started = false;
/** 開機時呼叫一次（App 外框）。boot＝伺服器直接放在網頁裡的那一份；沒有就去問。kept＝這一頁是手機裡存的：先照著畫，馬上在背後重新問。 */
export function startSession(boot: Boot | null, kept = false): void {
  if (started) return;
  started = true;
  wireApi({
    headers: () => {
      const s = sessionStore.get();
      const as = viewAs();
      return { "x-client-platform": isWeb ? "web" : "app", ...(s.state === "member" || s.state === "unsure" ? {} : { "x-guest-id": guestId() }), ...(as ? { "x-view-as": as } : {}) };
    },
    allow: (method) => {
      if (method !== "GET" && viewAs()) throw new RequestError("現在是用別人的身分看畫面，只能看、不能改。要操作請先按上面的「結束檢視」。", 0, "view_only");
    },
    // 伺服器認到的人和畫面上的不一樣（在別的分頁換了帳號、登出）：重新確認是誰。
    who: (id) => {
      const s = sessionStore.get();
      if (s.viewAs || s.state === "unknown" || id === "?" || id === (s.viewer?.id ?? "-") || Date.now() - asked < 5000) return;
      asked = Date.now();
      void reloadSession();
    },
    mine: () => {
      const s = sessionStore.get();
      return s.viewAs || s.state === "unknown" ? null : (s.viewer?.id ?? "-");
    },
    // 會員中心剛剛沒回答，給的是上一次的名片：過一會兒再問一次，正在看的畫面也重抓。
    unsure: () => {
      if (Date.now() - asked < 30_000) return;
      asked = Date.now();
      setTimeout(() => void reloadSession().then(() => client.invalidateQueries()), 2500);
    },
    needLogin: () => {
      if (sessionStore.get().state === "guest" || Date.now() - asked < 5000) return;
      asked = Date.now();
      void reloadSession();
    },
  });
  onBackHere(() => void reloadSession(), () => !!sessionStore.get().viewer);
  const [old, as] = [hasOldLogin(), viewAs()];
  if (boot) take(bootFor(boot, as), old, kept);
  if (boot && askAgain(boot, { kept, viewAs: as, oldLogin: old })) void reloadSession();
  if (boot?.viewer) return;
  if (old) return void upgradeOld();
  if (!boot) void reloadSession();
  if (!kept) void upgradeLater();
}

/** 去登入。回來時停在 back（預設是現在這一頁）。 */
export function signIn(via: Provider, back?: string): void {
  kv.set(PROVIDER_KEY, via);
  goAway(startUrl(via, safeBack(back ?? herePath()), fromHomeIcon()));
}
/** 上次用哪一種登入（大門把它排第一個、加上「上次用這個」）。 */
export function lastProvider(): Provider | null {
  const v = kv.get(PROVIDER_KEY) ?? lastProviderSaved();
  return isProvider(v) ? v : null;
}
/** 登出這台裝置。伺服器確定登出了才算；斷線時會丟出錯誤，畫面照樣是登入的。 */
export async function signOut(): Promise<void> {
  await api("POST", "/session/end");
  kv.del(PASS_KEY);
  clearKept();
  become({ state: "guest", viewer: null, viewAs: null });
  // 舊版網站的登入還留在這個瀏覽器：記下「不要再用」，不然下次打開又自己登入回來。
  await Promise.all([reloadSession(), readOldLogin().then((old) => old && oldLoginDead(old))]);
}
/** 用別人的身分看畫面（超級管理員；只能看）：`member:會員編號`、`kind:guest`…。null＝結束檢視。只有這個分頁有效，關掉就結束。 */
export function setViewAs(who: string | null): void {
  if (who) tabKv.set(VIEW_AS_KEY, who);
  else tabKv.del(VIEW_AS_KEY);
  resetData();
  sessionStore.set((s) => ({ ...s, state: who === "kind:guest" ? "guest" : "unknown", viewer: null, viewAs: who }));
  void reloadSession();
}

export const useSession = (): Session => sessionStore.use();
/** 正在使用的這個人；沒登入、還在認時是 null。 */
export const useViewer = () => sessionStore.use((s) => s.viewer);
/** 前台設定的某一塊（packages/shared 的 settings 裡登記 front=true 的）；還沒拿到時是 undefined。 */
export const useFront = <K extends SettingKey>(key: K): SettingValue<K> | undefined => frontStore.use((f) => f[key]) as SettingValue<K> | undefined;

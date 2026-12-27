/**
 * 我是誰。
 *   const { state, viewer } = useSession();     // unknown | guest | member | unsure
 *   const viewer = useViewer();                 // 沒登入、還在認都是 null；要分清楚就用 state
 * 登入憑證在伺服器給的 Cookie 裡，網頁程式讀不到也不用管。
 */
import type { Run } from "../../../shared/src/festival.ts";
import type { SettingKey, SettingValue } from "../../../shared/src/settings/index.ts";
import { api, wireApi } from "../data/client.ts";
import { RequestError } from "../data/errors.ts";
import { client, resetData, seedData } from "../data/query.ts";
import { clearKept } from "../data/shelf";
import { createStore } from "../store/store.ts";
import { kv, tabKv } from "../store/kv";
import { isWeb } from "../theme/device";
import { bootFor, changedPerson, decide, firstStep, isGuestId, isProvider, PASS_KEY, safeBack, startUrl, type Boot, type Provider, type Session } from "./core.ts";
import { askKnown, fromHomeIcon, goAway, hasOldLogin, herePath, lastProviderSaved, oldLoginDead, onBackHere, oneAtATime, readOldLogin, signedInBefore } from "./old";

const GUEST_KEY = "hglobal:learn:guest-id";
const VIEW_AS_KEY = "hglobal:learn:view-as";
const PROVIDER_KEY = "hg:last-provider";
const CHECKED_KEY = "hg:old-login-checked";

export const sessionStore = createStore<Session>({ state: "unknown", viewer: null, viewAs: null });
/** 前台一打開就要用到的設定（伺服器跟著開機資料一起給）。 */
export const frontStore = createStore<NonNullable<Boot["front"]>>({});
/** 接下來幾個月的節日佈景（skin/fest.ts 照著換）。 */
export const festivalStore = createStore<readonly Run[]>([]);
/** 伺服器現在是哪一版（git 編號）；和這一頁的不一樣就是有新版了。 */
export const serverVersion = createStore("");
/** 伺服器現在的佈景記號（packages/shared/src/festival.ts 的 lookMark）；和這一頁的不一樣就是佈景換新了。 */
export const serverLook = createStore("");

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
  if (boot.festivals && JSON.stringify(boot.festivals) !== JSON.stringify(festivalStore.get())) festivalStore.set(boot.festivals);
  if (boot.sha && !kept) serverVersion.set(boot.sha);
  if (boot.look && !kept) serverLook.set(boot.look);
  become(decide(boot, { oldLogin, viewAs: viewAs() }));
  seedData(boot.data, kept);
}

/** 舊版網站的登入還沒換好（正在換、會員中心忙）：伺服器說「沒登入」時先當成還不知道。tried＝這一頁開始換過了，之後它自己會再換。 */
let [changing, tried] = [false, false];
/** 重新問一次我是誰。問不到就維持原本的，絕對不會因為網路不好就變成登出。 */
export async function reloadSession(): Promise<void> {
  try {
    take(await api<Boot>("GET", "/boot"), changing);
  } catch (e) {
    const { state, viewer } = sessionStore.get();
    // 伺服器有回答、而且不是忙線：這個瀏覽器確實沒有登入。
    if (e instanceof RequestError && e.status === 401) become(decide({ viewer: null }, { oldLogin: changing, viewAs: viewAs() }));
    else if (state === "unknown" && viewer) sessionStore.set((s) => ({ ...s, state: "unsure" }));
  }
}
/** 會員中心剛好沒回答時，舊登入過多久再換一次（毫秒）。這幾次都換不到才先當訪客畫（不然沒有登入的按鈕，會卡住），背後照樣每分鐘再換。 */
const AGAIN = [15_000, 30_000, 60_000, 60_000, 60_000];
/** 把舊版網站的登入換成新的。會員中心忙、斷線：舊的不清掉，先當成還不知道是誰（不可以叫他登入），過一會兒再換。 */
async function upgradeOld(round = 0): Promise<void> {
  let busy = false;
  if (!round) changing = tried = true;
  await oneAtATime("hglobal.learn.refresh", async () => {
    const old = await readOldLogin();
    if (!old) return;
    await api("POST", "/session/upgrade", old).catch((e: unknown) => {
      // 401＝會員中心說這一份真的登出了；403＝帳號停用；其他（忙線、斷線）都是等一下再試。
      if (!(e instanceof RequestError) || ![401, 403].includes(e.status)) busy = true;
      else if (e.status === 401) oldLoginDead(old);
    });
  }).catch(() => undefined);
  changing = busy && round < AGAIN.length;
  await reloadSession();
  if (busy) setTimeout(() => !sessionStore.get().viewer && void upgradeOld(round + 1).then(findLogin), AGAIN[round] ?? 60_000);
}
/**
 * 伺服器說這裡沒有登入：畫面照訪客畫，背後再找兩個地方，找到就接回來，不用再登入一次。
 * ① 舊網站的備份（有些瀏覽器只清掉一半）② 會員中心還認得這個瀏覽器：有「登入過」的小記號才問；舊網站登入過的人沒有這個記號，所以每個瀏覽器先問一次。
 */
async function findLogin(): Promise<void> {
  const guest = () => sessionStore.get().state === "guest" && !viewAs();
  const first = !kv.get(CHECKED_KEY);
  if (guest() && first && !tried && (await readOldLogin())) await upgradeOld();
  if (!guest() || !(first || signedInBefore())) return;
  const got = await askKnown();
  if (got === undefined) return; // 問不到：下次打開再問
  kv.set(CHECKED_KEY, "1");
  if (got) await api("POST", "/session/redeem", got).then(() => reloadSession()).catch(() => undefined);
}

/** 這一版畫面看得懂第幾代的資料（伺服器的 ctx.knows）。多了舊畫面不認得的種類時加一，還開著舊版網頁的人才不會整頁壞掉。2＝找課的寰宇明星。 */
const LEVEL = "2";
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
      return { "x-client-platform": isWeb ? "web" : "app", "x-client-level": LEVEL, ...(s.state === "member" || s.state === "unsure" ? {} : { "x-guest-id": guestId() }), ...(as ? { "x-view-as": as } : {}) };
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
      const { state } = sessionStore.get();
      if (state !== "guest" && Date.now() - asked >= 5000) {
        asked = Date.now();
        void reloadSession();
      }
      return state === "unknown" ? "正在認你是誰，等一下再試" : null;
    },
  });
  onBackHere(() => void reloadSession(), () => !!sessionStore.get().viewer);
  const [old, as] = [hasOldLogin(), viewAs()];
  if (boot) take(bootFor(boot, as), old, kept);
  const step = firstStep(boot, { kept, viewAs: as, oldLogin: old });
  void (step === "upgrade" ? upgradeOld() : step === "ask" ? reloadSession() : Promise.resolve()).then(findLogin);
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
  // 按了登出就是登出：也不再去問會員中心認不認得
  kv.set(CHECKED_KEY, "1");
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

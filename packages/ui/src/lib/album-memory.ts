/**
 * 相簿的「上次位置」記憶（杜杜龍 2026-11-25）：退出相簿時記住最後看的類別、資料夾與照片，下次進入顯示同一條路徑。
 * 存在這支裝置的瀏覽器（localStorage，只是個人使用的便利，不上傳伺服器）；沒有 localStorage（App、無痕）就只記在這次開啟期間。
 * mode＝library：停在資料夾檢視（folder＝null 是相簿首頁、有值是那個資料夾的照片格）；photo：停在單張看圖（photo＝照片編號）。
 */
export type AlbumPos = { group: string | null; folder: string | null; photo: string | null; mode: "library" | "photo" };
const KEY = "hg_album_pos";
let mem: AlbumPos | null = null;

export function loadAlbumPos(): AlbumPos | null {
  if (mem) return mem;
  try {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    if (v) mem = JSON.parse(v) as AlbumPos;
  } catch {
    /* 讀不到就當沒有 */
  }
  return mem;
}
export function saveAlbumPos(p: Partial<AlbumPos>): void {
  mem = { group: null, folder: null, photo: null, mode: "library", ...(mem ?? {}), ...p };
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(KEY, JSON.stringify(mem));
  } catch {
    /* 寫不進去就只記在記憶體 */
  }
}

/**
 * 從別的頁面（中心卡的「完整版」「歷年課表」連結）直接開某個資料夾（杜杜龍 2026-12-09）：
 * 在這個資料夾按上方工具列的返回＝回到真正的上一頁（中心卡），不是退回相簿首頁／類別。相簿頁離開時清掉。
 */
let direct: string | null = null;
export function setAlbumDirect(folder: string | null): void {
  direct = folder;
}
export function albumDirect(): string | null {
  return direct;
}

/**
 * 相簿頁「目前開著的資料夾」（杜杜龍 2026-12-09：上傳一律走右下角綠色＋，不再在資料夾裡放長條上傳鈕）。
 * 相簿資料夾檢視（lightbox-library）開著時設定，App 的相簿頁依它決定右下角＋要顯示哪些上傳選項；上傳完用 bumpAlbum() 通知相簿重新讀取。
 */
export type AlbumCurrent = { id: string; kind: string; key: string; title: string; scope?: string; canEdit: boolean; sub?: string | null; /** 這個畫面可以「新增相簿」（杜杜龍 2026-12-09：超級管理員；中心底下＝該中心能管相片的人）。 */ addAlbum?: boolean } | null;
let current: AlbumCurrent = null;
const curSubs = new Set<() => void>();
export function setAlbumCurrent(v: AlbumCurrent): void {
  if (JSON.stringify(v) === JSON.stringify(current)) return;
  current = v;
  curSubs.forEach((f) => f());
}
export function albumCurrent(): AlbumCurrent {
  return current;
}
export function subscribeAlbumCurrent(f: () => void): () => void {
  curSubs.add(f);
  return () => void curSubs.delete(f);
}
const bumpSubs = new Set<() => void>();
export function bumpAlbum(): void {
  bumpSubs.forEach((f) => f());
}
export function onAlbumBump(f: () => void): () => void {
  bumpSubs.add(f);
  return () => void bumpSubs.delete(f);
}

/**
 * 相簿首頁＋的「新增食譜」（杜杜龍 2026-12-09：相簿首頁也要有＋）：相簿切到食譜類別，食譜區一打開就進新增畫面。
 * requestNewRecipe() 由＋呼叫；相簿（lightbox-library）收到後切到食譜；食譜區（RecipeZone）用 takeNewRecipe() 取走這個請求。
 */
let newRecipe = false;
const recipeSubs = new Set<() => void>();
export function requestNewRecipe(): void {
  newRecipe = true;
  recipeSubs.forEach((f) => f());
}
export function onNewRecipe(f: () => void): () => void {
  recipeSubs.add(f);
  return () => void recipeSubs.delete(f);
}
export function takeNewRecipe(): boolean {
  const v = newRecipe;
  newRecipe = false;
  return v;
}

/**
 * 右下角＋的「新增相簿」（杜杜龍 2026-12-09：新增在目前畫面）：＋呼叫 requestNewAlbum()，相簿（lightbox-library）收到後在目前畫面打開新增相簿面板。
 */
const albumSubs = new Set<() => void>();
export function requestNewAlbum(): void {
  albumSubs.forEach((f) => f());
}
export function onNewAlbum(f: () => void): () => void {
  albumSubs.add(f);
  return () => void albumSubs.delete(f);
}

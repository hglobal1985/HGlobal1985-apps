/**
 * 檔案和連結是哪一種（決定圖示、文字、預設名稱），貼上的網址是不是影片。全站只有這一份，只看名字和網址、不連線。
 */
type Kind = { label: string; /** 抓不到標題時的名稱。 */ title: string };
export const FILE_KINDS = {
  youtube: { label: "YouTube 影片", title: "YouTube 影片" },
  ganjing: { label: "乾淨世界影片", title: "乾淨世界影片" },
  vimeo: { label: "Vimeo 影片", title: "Vimeo 影片" },
  canva: { label: "Canva", title: "Canva 簡報" },
  google_slides: { label: "Google 簡報", title: "Google 簡報" },
  google_docs: { label: "Google 文件", title: "Google 文件" },
  google_sheets: { label: "Google 試算表", title: "Google 試算表" },
  google_forms: { label: "Google 表單", title: "Google 表單" },
  google_drive: { label: "Google 雲端硬碟", title: "Google 雲端硬碟" },
  notion: { label: "Notion", title: "Notion 頁面" },
  ishare: { label: "安麗 iShare", title: "安麗 iShare" },
  amway_learn: { label: "安麗行動大學", title: "安麗行動大學" },
  facebook: { label: "Facebook", title: "Facebook 連結" },
  instagram: { label: "Instagram", title: "Instagram 連結" },
  wechat: { label: "微信", title: "微信連結" },
  web: { label: "網頁", title: "網頁連結" },
  pdf: { label: "PDF", title: "PDF 文件" },
  word: { label: "Word", title: "Word 文件" },
  ppt: { label: "PowerPoint", title: "PowerPoint 簡報" },
  excel: { label: "Excel", title: "Excel 試算表" },
  zip: { label: "壓縮檔", title: "壓縮檔" },
  image: { label: "圖片", title: "圖片" },
  text: { label: "文字檔", title: "文字檔" },
  audio: { label: "聲音", title: "聲音檔" },
  video: { label: "影片檔", title: "影片檔" },
  file: { label: "檔案", title: "檔案" },
} satisfies Record<string, Kind>;
export type FileKind = keyof typeof FILE_KINDS;
export const isFileKind = (k: unknown): k is FileKind => typeof k === "string" && Object.hasOwn(FILE_KINDS, k);
export const fileKind = (k: string): Kind => (FILE_KINDS as Record<string, Kind>)[k] ?? FILE_KINDS.file;

// ───────────── 檔案 ─────────────
const EXT: Record<string, [FileKind, string]> = {
  pdf: ["pdf", "application/pdf"],
  docx: ["word", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  doc: ["word", "application/msword"],
  rtf: ["word", "application/rtf"],
  odt: ["word", "application/vnd.oasis.opendocument.text"],
  pptx: ["ppt", "application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  ppsx: ["ppt", "application/vnd.openxmlformats-officedocument.presentationml.slideshow"],
  ppt: ["ppt", "application/vnd.ms-powerpoint"],
  key: ["ppt", "application/vnd.apple.keynote"],
  odp: ["ppt", "application/vnd.oasis.opendocument.presentation"],
  xlsx: ["excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  xls: ["excel", "application/vnd.ms-excel"],
  csv: ["excel", "text/csv; charset=utf-8"],
  ods: ["excel", "application/vnd.oasis.opendocument.spreadsheet"],
  txt: ["text", "text/plain; charset=utf-8"],
  md: ["text", "text/plain; charset=utf-8"],
  jpg: ["image", "image/jpeg"], jpeg: ["image", "image/jpeg"], png: ["image", "image/png"], webp: ["image", "image/webp"], gif: ["image", "image/gif"], heic: ["image", "image/heic"], heif: ["image", "image/heic"], avif: ["image", "image/avif"],
  zip: ["zip", "application/zip"], rar: ["zip", "application/vnd.rar"], "7z": ["zip", "application/x-7z-compressed"],
  m4a: ["audio", "audio/mp4"], mp3: ["audio", "audio/mpeg"], wav: ["audio", "audio/wav"], aac: ["audio", "audio/aac"], ogg: ["audio", "audio/ogg"], oga: ["audio", "audio/ogg"], opus: ["audio", "audio/ogg"], flac: ["audio", "audio/flac"], weba: ["audio", "audio/webm"], amr: ["audio", "audio/amr"], aif: ["audio", "audio/aiff"], aiff: ["audio", "audio/aiff"], caf: ["audio", "audio/x-caf"],
  mp4: ["video", "video/mp4"], m4v: ["video", "video/mp4"], mov: ["video", "video/quicktime"], webm: ["video", "video/webm"], mkv: ["video", "video/x-matroska"], avi: ["video", "video/x-msvideo"], wmv: ["video", "video/x-ms-wmv"], mpg: ["video", "video/mpeg"], mpeg: ["video", "video/mpeg"], "3gp": ["video", "video/3gpp"],
};
/** 每一種檔案有哪些副檔名（後台「課程檔案下載」的說明）。 */
export const extsOf = (kinds: readonly FileKind[]): string[] => Object.entries(EXT).flatMap(([ext, [kind]]) => (kinds.includes(kind) ? [ext] : []));
export const extOfName = (name: string): string => /\.([a-z0-9]{1,8})$/i.exec(name.trim())?.[1]?.toLowerCase() ?? "";
export const nameWithoutExt = (name: string): string => name.trim().replace(/\.[a-z0-9]{1,8}$/i, "");
/** 看檔名判斷；認不得的看瀏覽器給的種類，再不行就是一般檔案。 */
export function kindOfFile(name: string, mime = ""): { kind: FileKind; mime: string } {
  const hit = EXT[extOfName(name)];
  if (hit) return { kind: hit[0], mime: hit[1] };
  const kind: FileKind = /^image\//.test(mime) ? "image" : /^audio\//.test(mime) ? "audio" : /^video\//.test(mime) ? "video" : mime === "application/pdf" ? "pdf" : "file";
  return { kind, mime: /^[\w.+-]+\/[\w.+-]+$/.test(mime) ? mime : "application/octet-stream" };
}
/** 種類 → 副檔名（雲端硬碟的檔名常常沒有寫）；不認得的回空白。 */
export const extOfMime = (mime: string): string => Object.entries(EXT).find(([, x]) => x[1] === mime)?.[0] ?? "";
/** 雲端硬碟裡的一個檔案：Google 自己的文件看種類，其他的看檔名；檔名沒有副檔名才看種類。 */
export function kindOfDrive(name: string, mime: string): FileKind {
  const own = /^application\/vnd\.google-apps\.(\w+)$/.exec(mime)?.[1];
  if (own) return ({ document: "google_docs", presentation: "google_slides", spreadsheet: "google_sheets", form: "google_forms" } as Record<string, FileKind>)[own] ?? "file";
  const { kind } = kindOfFile(name, mime);
  return kind === "file" ? (Object.values(EXT).find((x) => x[1] === mime)?.[0] ?? "file") : kind;
}

// ───────────── 連結 ─────────────
type Rule = { kind: FileKind; hosts?: string[]; /** 不含子網域。 */ exact?: string[]; path?: string; end?: string };
const RULES: Rule[] = [
  { kind: "youtube", hosts: ["youtube.com", "youtube-nocookie.com"] },
  { kind: "youtube", exact: ["youtu.be"] },
  { kind: "ganjing", hosts: ["ganjingworld.com", "ganjing.com"] },
  { kind: "vimeo", hosts: ["vimeo.com"] },
  { kind: "canva", hosts: ["canva.com"] },
  { kind: "canva", exact: ["canva.link"] },
  { kind: "google_slides", exact: ["docs.google.com"], path: "/presentation" },
  { kind: "google_docs", exact: ["docs.google.com"], path: "/document" },
  { kind: "google_sheets", exact: ["docs.google.com"], path: "/spreadsheets" },
  { kind: "google_forms", exact: ["docs.google.com"], path: "/forms" },
  { kind: "google_forms", exact: ["forms.gle"] },
  { kind: "file", exact: ["drive.google.com"], path: "/file" },
  { kind: "google_drive", exact: ["drive.google.com"] },
  { kind: "notion", hosts: ["notion.so", "notion.site"] },
  { kind: "ishare", exact: ["amway.com.tw"], path: "/ishare" },
  { kind: "amway_learn", exact: ["tw.click.amway.com"] },
  { kind: "facebook", hosts: ["facebook.com", "fb.com", "fb.watch", "fb.me"] },
  { kind: "instagram", hosts: ["instagram.com", "instagr.am"] },
  { kind: "wechat", hosts: ["weixin.qq.com", "wechat.com"] },
  { kind: "pdf", end: ".pdf" },
];
const under = (host: string, d: string) => host === d || host.endsWith(`.${d}`);
export function kindOfUrl(u: { hostname: string; pathname: string }): FileKind {
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const path = u.pathname.toLowerCase();
  return RULES.find((r) => (!r.hosts || r.hosts.some((d) => under(host, d))) && (!r.exact || r.exact.includes(host)) && (!r.path || path.startsWith(r.path)) && (!r.end || path.endsWith(r.end)))?.kind ?? "web";
}
/** 這一種是怎麼認出來的，一行一條（後台「附件圖示」的說明）：直接讀上面的規則，加了新的就自動多一條。 */
export function howKind(kind: FileKind): string[] {
  const out = RULES.filter((r) => r.kind === kind).map((r) =>
    [r.hosts && `網址是 ${r.hosts.join("、")}`, r.exact && `網址是 ${r.exact.join("、")}`, r.path && `後面接 ${r.path}`, r.end && `網址最後是 ${r.end}`].filter(Boolean).join("，"),
  );
  if (kind === "web") out.push("其他的網址");
  const exts = extsOf([kind]);
  return exts.length ? [...out, `檔案 ${exts.map((x) => `.${x}`).join("、")}`] : out;
}
/** 只收 https 的公開網址（沒寫 https:// 的自動補）；不合格回 null。 */
export function httpsUrl(input: unknown): URL | null {
  const s = typeof input === "string" ? input.trim() : "";
  if (!s || s.length > 1000 || /\s/.test(s)) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s.replace(/^http:/i, "https:") : `https://${s}`);
    return u.protocol === "https:" && u.hostname.includes(".") && !u.username && !u.password ? u : null;
  } catch {
    return null;
  }
}

// ───────────── 影片 ─────────────
export const isYoutubeId = (s: string | null | undefined): s is string => /^[\w-]{11}$/.test(s ?? "");
/** 乾淨世界的影片、清單編號：1 開頭、20～40 個英數字（YouTube 是 11 個字、Mux 是 44 個字以上，不會混在一起）。 */
export const isGanjingId = (s: string | null | undefined): s is string => /^1[0-9A-Za-z]{19,39}$/.test(s ?? "");
export type VideoLink =
  | { type: "youtube" | "gj"; ref: string }
  /** 整份播放清單（要用「匯入」）。 */
  | { type: "youtube-list" | "gj-list"; ref: string }
  /** 乾淨世界的短網址，要連線才知道是哪一支。 */
  | { type: "gj-short"; ref: string };
/** 貼上的東西是不是影片：YouTube 網址或 11 碼編號、乾淨世界網址。單一影片優先，其次才是清單。 */
export function videoLink(input: string): VideoLink | null {
  const s = input.trim();
  if (isYoutubeId(s)) return { type: "youtube", ref: s };
  if (isGanjingId(s)) return { type: "gj", ref: s };
  const u = httpsUrl(s);
  if (!u) return null;
  const kind = kindOfUrl(u);
  const parts = u.pathname.split("/").filter(Boolean);
  if (kind === "youtube") {
    const id = u.hostname.replace(/^www\./, "") === "youtu.be" ? parts[0] : (u.searchParams.get("v") ?? /^\/(?:shorts|embed|live|v)\/([^/?#]+)/.exec(u.pathname)?.[1]);
    if (isYoutubeId(id)) return { type: "youtube", ref: id };
    const list = u.searchParams.get("list");
    return list && /^[\w-]{10,64}$/.test(list) ? { type: "youtube-list", ref: list } : null;
  }
  if (kind !== "ganjing") return null;
  const at = parts.findIndex((x) => /^(video|shorts|live|embed)$/.test(x));
  const id = at >= 0 ? parts.slice(at + 1).find(isGanjingId) : undefined;
  if (id) return { type: "gj", ref: id };
  const lp = parts.indexOf("playlist");
  const list = lp >= 0 ? parts.slice(lp + 1).find(isGanjingId) : u.searchParams.get("playlist_id");
  if (isGanjingId(list)) return { type: "gj-list", ref: list };
  const sp = parts.indexOf("s");
  const code = sp === 0 || sp === 1 ? parts[sp + 1] : undefined;
  return code && /^[\w-]{4,32}$/.test(code) ? { type: "gj-short", ref: code } : null;
}
/** 影片在原本網站的網址（教材清單上的「到原網站看」、下載備份用）。 */
export const watchUrl = (type: string, ref: string): string | null => (type === "youtube" ? `https://www.youtube.com/watch?v=${ref}` : type === "gj" ? `https://www.ganjingworld.com/video/${ref}` : null);

// ───────────── 貼上的一段文字 ─────────────
const MAX_LINKS = 50;
/** 一段文字裡的網址（一次貼很多個、中間夾著說明文字都可以）；影片編號也認得。 */
export function linksIn(text: string): string[] {
  const out = new Set<string>();
  for (const word of text.split(/[\s，、；;]+/)) {
    const url = /https?:\/\/[^\s<>"'「」（）]+/i.exec(word)?.[0].replace(/[。.,!?)\]]+$/, "");
    if (url) out.add(url);
    else if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(word) && httpsUrl(word)) out.add(`https://${word}`);
    // 11 個字的英文單字也會長得像影片編號：至少要有數字或大小寫混著。
    else if ((isYoutubeId(word) && /\d|[a-z][A-Z]|[A-Z][a-z]*[A-Z]/.test(word)) || isGanjingId(word) || /^[A-Za-z0-9]{40,60}$/.test(word)) out.add(word);
  }
  return [...out].slice(0, MAX_LINKS);
}

// ───────────── Google 雲端 ─────────────
/** Google 雲端的檔案、簡報、文件、試算表：哪一種、編號；不是的回 null。 */
export function googleFile(url: string | null | undefined): { kind: "file" | "document" | "presentation" | "spreadsheets"; id: string } | null {
  const m = /^https:\/\/(?:drive|docs)\.google\.com\/(file|document|presentation|spreadsheets)\/(?:u\/\d+\/)?d\/([\w-]{10,})/.exec(url ?? "");
  return m ? { kind: m[1] as "file", id: m[2]! } : null;
}
/**
 * 連結是哪一種。放在 Google 雲端的檔案，網址看不出是 PDF 還是簡報（PPTX 的網址還長得像 Google 簡報）：
 * 匯入時 Google（或那個網頁）有說、或名稱帶著副檔名的，照那個；都沒有才看網址。
 */
export function kindOfLink(u: URL, name: string, said?: unknown): FileKind {
  const byUrl = kindOfUrl(u);
  if (!googleFile(u.href)) return byUrl === "web" && isFileKind(said) && ["pdf", "ppt", "word", "excel", "zip"].includes(said) ? said : byUrl;
  if (isFileKind(said) && !["web", "file", "google_drive"].includes(said)) return said;
  const { kind } = kindOfFile(name);
  return kind === "file" ? byUrl : kind;
}
/** 請 Google 把這份文件變成 PDF（別的格式）；雲端硬碟裡的檔案沒有「變成」，只能直接下載。 */
export function googleExport(url: string | null | undefined, as: "pdf" | "office" = "pdf"): string | null {
  const g = googleFile(url);
  if (!g) return null;
  if (g.kind === "file") return as === "pdf" ? `https://drive.google.com/uc?export=download&id=${g.id}` : null;
  const type = as === "pdf" ? "pdf" : { document: "docx", presentation: "pptx", spreadsheets: "xlsx" }[g.kind];
  return g.kind === "presentation" ? `https://docs.google.com/presentation/d/${g.id}/export/${type}` : `https://docs.google.com/${g.kind}/d/${g.id}/export?format=${type}`;
}

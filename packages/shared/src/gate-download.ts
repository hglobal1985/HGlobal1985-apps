/**
 * 誰可以下載檔案（杜杜龍 2026-12-29，docs/new/06-誰看得到.md）：全站唯一的判斷，伺服器擋、畫面說明都用這一支。
 *   - 兩種資格分開（杜杜龍 2026-12-31）：預覽＝在網站上打開來看（gateLook）、下載＝拿走原始檔（gateDownload）。
 *   - 預覽沒有另外設＝看得到這門課就能看；能下載的人一定能預覽。
 *   - 每一種先看這個檔案自己的，沒有設就照這門課的（課程可以再跟著系列）。
 *   - 沒有另外設的檔案照全站預設（白金以上，後台「開關和數字」可以改）；每一門課可以自己改。
 *   - 沒有資格的人照樣看得到「下載」，按了說明原因。
 */
import { isHq, type Viewer } from "./member.ts";

/** 存在課程、檔案、設定裡的寫法。空白＝照上一層的（檔案→課程→全站）；rank:獎銜代碼＝這個獎銜以上。 */
export type DownloadWho = "" | "guest" | "member" | "partner" | "none" | `rank:${string}`;
/** 全站一開始的預設：白金以上。 */
export const DOWNLOAD_FIRST: DownloadWho = "rank:Platinum";
export const isDownloadWho = (v: unknown): v is DownloadWho => typeof v === "string" && /^(|guest|member|partner|none|rank:[\w-]{1,40})$/.test(v);
export const DOWNLOAD_LABEL = { guest: "還沒登入的人也可以", member: "登入的會員", partner: "寰宇夥伴", none: "不開放下載" } as const;

/** 選單：還沒登入的人也可以／登入的會員／寰宇夥伴／每一種獎銜以上／不開放下載。課程設定、後台「開關和數字」、修改紀錄都照它。 */
export const downloadPicks = (ranks: readonly { code: string; name: string }[]): { key: Exclude<DownloadWho, "">; label: string }[] => [
  { key: "guest", label: DOWNLOAD_LABEL.guest },
  { key: "member", label: DOWNLOAD_LABEL.member },
  { key: "partner", label: DOWNLOAD_LABEL.partner },
  ...ranks.map((r) => ({ key: `rank:${r.code}` as const, label: `${r.name}以上` })),
  { key: "none", label: DOWNLOAD_LABEL.none },
];

/** 誰可以預覽的選單：第一項是「看得到這門課的人」，其他和下載一樣。 */
export const LOOK_ALL = "看得到這門課的人都可以";
export const lookPicks = (ranks: readonly { code: string; name: string }[]): ReturnType<typeof downloadPicks> => downloadPicks(ranks).map((x) => (x.key === "guest" ? { ...x, label: LOOK_ALL } : x.key === "none" ? { ...x, label: "不開放打開" } : x));

/** 判斷要用的：找好名字和高度的規則。 */
export type DownloadRule = {
  who: Exclude<DownloadWho, "">;
  /** who 是獎銜時：高度和名稱。代碼在階梯裡找不到的當最高，寧可擋住。 */
  level: number;
  rankName: string;
  /** 報名通過的人也可以下載。 */
  enrolled: boolean;
};
export function downloadRule(own: DownloadWho, site: DownloadWho, ranks: readonly { code: string; name: string; level: number }[], enrolled = false): DownloadRule {
  const who = own || site || DOWNLOAD_FIRST;
  const rank = who.startsWith("rank:") ? ranks.find((r) => r.code === who.slice(5)) : undefined;
  return { who: who as DownloadRule["who"], level: who.startsWith("rank:") ? (rank?.level ?? Number.MAX_SAFE_INTEGER) : 0, rankName: rank?.name ?? "", enrolled };
}
/** 「白金以上」「登入的會員」；活動資訊、課程設定、原因都用它。 */
export function downloadLabel({ who, rankName }: Pick<DownloadRule, "who" | "rankName">): string {
  return who.startsWith("rank:") ? `${rankName || "指定獎銜"}以上` : DOWNLOAD_LABEL[who as keyof typeof DOWNLOAD_LABEL];
}

/** login＝登入以後可能就可以；rank、partner＝資格不到；none＝誰都不能；busy＝這一刻不知道他是誰。 */
export type DownloadGate = { open: boolean; why: "login" | "rank" | "partner" | "none" | "busy" | null; /** 原因，一句話。 */ title: string; /** 他現在是什麼、可以怎麼做。 */ note: string };
const OPEN: DownloadGate = { open: true, why: null, title: "", note: "" };
const LOOK = "不下載也可以直接在這裡打開來看。";
/** 誰可以預覽：檔案自己的 → 這門課的 → 看得到課就可以。 */
export const lookRule = (file: DownloadWho, course: DownloadWho, ranks: readonly { code: string; name: string; level: number }[]): DownloadRule => downloadRule(file, course || "guest", ranks);
export const lookLabel = (r: Pick<DownloadRule, "who" | "rankName">): string => (r.who === "guest" ? LOOK_ALL : r.who === "none" ? "不開放打開" : downloadLabel(r));

type Who = Pick<Viewer, "kind" | "rankLevel" | "rankName" | "roles" | "founder" | "unsure">;
type Facts = { manages?: boolean; enrolled?: boolean };
/** 兩種資格同一套判斷，只差寫什麼字。 */
function decide(v: Who | null, r: DownloadRule, f: Facts, say: { none: string; login: string; need: string; more: string; free: string }): DownloadGate {
  if (f.manages || v?.founder || (v && isHq(v)) || r.who === "guest" || (r.enrolled && f.enrolled)) return OPEN;
  const shut = (why: DownloadGate["why"], title: string, note = say.more): DownloadGate => ({ open: false, why, title, note });
  if (r.who === "none") return shut("none", say.none);
  const need = r.who === "member" ? say.login : say.need;
  if (!v) return shut("login", need, r.who === "member" ? say.free : `登入以後才知道你可不可以。${say.more}`);
  const ok = r.who === "member" || (r.who === "partner" ? v.kind === "partner" : v.rankLevel >= r.level);
  if (ok) return OPEN;
  if (v.unsure) return shut("busy", "會員中心暫時沒有回應，請稍後再試一次");
  const now = r.who === "partner" ? "你現在不是寰宇夥伴。" : v.rankName ? `你現在的獎銜是${v.rankName}。` : "你現在還沒有獎銜。";
  return shut(r.who === "partner" ? "partner" : "rank", need, `${now}${say.more}`);
}
/** manages＝管得到這個檔案的人（總部、課程的管理者、上傳的人、自己上台的）；what＝「這門課的附件」；look＝他能不能預覽。看不看得到檔案本身由別的關卡先擋。 */
export function gateDownload(v: Who | null, r: DownloadRule, f: Facts, what = "這個檔案", look = true): DownloadGate {
  return decide(v, r, f, {
    none: `${what}沒有開放下載`, login: `登入以後就能下載${what}`, need: `${what}，${downloadLabel(r)}才能下載`, more: look ? LOOK : "", free: look ? "還沒登入也可以直接在這裡打開來看。" : "",
  });
}
/** 放在附件的影片、聲音（杜杜龍 2027-01-01）：open＝能不能打開原本的影片網站，不然就是能不能下載原始檔。能不能在這裡播由看課的資格決定，不受影響。 */
export function gateOwn(v: Who | null, r: DownloadRule, f: Facts, open: boolean): DownloadGate {
  const [what, can, more] = open ? ["這支影片的外部連結", "打開", "在這裡照樣可以直接播放。"] : ["這個檔案", "下載", "在這裡照樣可以直接播放。"];
  return decide(v, r, f, { none: `${what}沒有開放${can}`, login: `登入以後就能${can}${what}`, need: `${what}，${downloadLabel(r)}才能${can}`, more, free: more });
}
/** 能不能在網站上打開來看（連結＝點過去）。能下載的一定能看。 */
export function gateLook(v: Who | null, r: DownloadRule, f: Facts, save: DownloadGate, what = "這個檔案"): DownloadGate {
  return save.open ? OPEN : decide(v, r, f, { none: `${what}沒有開放預覽`, login: `登入以後就能看${what}`, need: `${what}，${downloadLabel(r)}才能打開`, more: "", free: "" });
}

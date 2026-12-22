import { trackFeature } from "@/lib/feature-track";
import { currentModeKey } from "@/lib/elder-mode";
import { withInvite } from "@/lib/invite-link";
import { Platform, Share } from "react-native";
import { reelShareMessage, centerShareMessage, DEFAULT_SHARE_SETTINGS, lessonShareLine, lessonShareMessage, resolveUrl, reviewerInviteMessage, shareMessage, shareSeries, lessonShareMedia, type ShareMedia, type ShareParts, type ShareSharer, type UiConfig } from "@/api/client";

/**
 * 分享、下載到手機的圖片一律是 JPEG（杜杜龍 2026-11-25）：相簿照片可能存成 AVIF／WebP（省空間），
 * 但存到手機相簿、傳給其他 App 時要最通用的 JPEG。網頁在瀏覽器內解碼再用畫布輸出 JPEG（不花伺服器額度；透明背景墊白色）。
 * 轉不成（舊瀏覽器）就維持原檔。
 */
async function asJpeg(blob: Blob): Promise<Blob> {
  if (blob.type === "image/jpeg" || typeof createImageBitmap !== "function") return blob;
  try {
    const bmp = await createImageBitmap(blob);
    // 解析度維持原樣、絕不縮小（杜杜龍 2026-11-25）：畫布尺寸＝圖片原尺寸。超大圖（>6400 萬像素，部分手機畫布放不下會被系統偷偷縮小）不轉，原檔直接用。
    if (bmp.width * bmp.height > 64_000_000) {
      bmp.close?.();
      return blob;
    }
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const g = c.getContext("2d");
    if (!g) return blob;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0);
    const out = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.95));
    return out ?? blob;
  } catch {
    return blob;
  }
}
const jpgName = (n: string) => n.replace(/\.(avif|webp|png|jpe?g)$/i, "") + ".jpg";

/** 分享、下載一律用「原圖」網址：把即時縮圖的參數（w＝寬度、r＝版本）拿掉，絕不下載縮小版（杜杜龍 2026-11-25）。 */
const originalUrl = (url: string): string => {
  if (!url.includes("/media/pub")) return url;
  const [path = "", q = ""] = url.split("?");
  const keep = q.split("&").filter((p) => p && !/^(w|r)=\d+$/.test(p));
  return keep.length ? `${path}?${keep.join("&")}` : path;
};

/** 絕對網址（分享與下載用）。 */
/** 頁面路徑 → 完整網址（邀請的 QR Code 與分享共用）。 */
export const absoluteUrl = (url: string) => absolute(url);
const absolute = (url: string) => {
  const u = resolveUrl(url);
  return /^https?:/.test(u) || typeof location === "undefined" ? u : `${location.origin}${u.startsWith("/") ? "" : "/"}${u}`;
};

/**
 * 分享網址帶「使用模式」（杜杜龍 2026-12-07）：目前是至尊模式就在網址後面加 `?m=XL`（網址已有參數用 `&`），超派模式不加。
 * 對方打開時由 `lib/mode-link.ts` 讀到後自動進至尊模式（只這次有效）。邀請面板的 QR Code、複製、分享都用這個。
 */
export const MODE_PARAM = "m=XL";
/** 顯示用：網址只在「/」之後換行（杜杜龍 2026-12-07）；複製、分享仍用原網址。 */
export const breakAtSlash = (url: string): string => url.replace(/\//g, "/\u200B");
export const URL_WRAP_STYLE = { wordBreak: "normal", overflowWrap: "break-word" } as object;
/** 分享網址要不要帶邀請碼（預設不帶，杜杜龍 2026-12-17；只有邀請面板勾了「讓對方與我綁定」才傳 true）：true＝帶我的；false＝不帶（永久網址）；{ fallback }＝帶我的，我沒有就帶 fallback（例：儲存櫃檔案沿用上傳者的，杜杜龍 2026-12-16）。 */
export type InviteMode = boolean | { fallback?: string | null };
export function shareUrl(path: string, invite: InviteMode = false): string {
  // 預設不帶邀請碼（杜杜龍 2026-12-17）；invite＝true 才加自己的邀請碼 ?r=TW9475831（lib/invite-link.ts）。
  const u = invite ? withInvite(absolute(path), typeof invite === "object" ? invite.fallback : null) : absolute(path);
  if (currentModeKey() !== "elder" || (typeof location !== "undefined" && !u.startsWith(location.origin))) return u; // 只加在自己網站的網址
  const [base = "", hash = ""] = u.split(/(?=#)/);
  return `${base}${base.includes("?") ? "&" : "?"}${MODE_PARAM}${hash}`;
}

/** 分享選單的文字設定（超級管理員在「設定 > 分享預設值」調整；UiConfigProvider 載入後更新這裡）。 */
let shareSettings: UiConfig["share"] = DEFAULT_SHARE_SETTINGS;
export const setShareSettings = (s: UiConfig["share"]) => {
  shareSettings = s;
};

/**
 * 分享：一律呼叫手機的系統分享選單（網頁用 Web Share、App 用系統 Share）。
 * 文字統一格式（杜杜龍 2026-12-12）：第一行「系列 - 卡片 - 區塊 - 教材（寰宇行動大學）」、空一行、「按此開啟網址 👉」、網址（格式在「設定 > 分享預設值」）。
 * parts＝名稱段落（依序系列、卡片、區塊、教材；空白略過、重複只留一個）；沒傳就只用 title 一段，傳空陣列＝沒有名稱（首頁邀請）。
 * 回傳 "shared"＝已叫出選單；"copied"＝這個瀏覽器沒有分享選單（例如電腦），已改為複製連結（含文字）。
 */
export async function shareLink(title: string, url: string, parts?: ShareParts, invite: InviteMode = false, /** 標題前面的「類型＋長度＋圖示」（杜杜龍 2026-12-21）；沒有＝不加。 */ media?: ShareMedia | null): Promise<"shared" | "copied" | "cancelled"> {
  return shareText(title, shareMessage(shareSettings, shareUrl(url, invite), parts ?? [title], media));
}

/** 中心頁的「邀請」分享（杜杜龍 2026-12-20）：「新竹中心活動EDM與課表」、空一行、引導文字、網址；和 LINE 上架後的回覆同一個函式（contract 的 centerShareMessage）。 */
export async function shareCenter(centerName: string, url: string, invite: InviteMode = false): Promise<"shared" | "copied" | "cancelled"> {
  return shareText(centerName, centerShareMessage(shareSettings, shareUrl(url, invite), centerName));
}

/** 短影音的分享（杜杜龍 2026-12-22）：「我發現這個短影音超讚，只有50秒…」、空一行、引導文字、網址；第一行在「設定 > 分享預設值」改。 */
export function shareReel(name: string, seconds: number, url: string, invite: InviteMode = false): Promise<"shared" | "copied" | "cancelled"> {
  return shareText(name, reelShareMessage(shareSettings, shareUrl(url, invite), { seconds, name }));
}

/** 課程卡分享的名稱段落：系列（未分類不列）- 課程名稱。 */
export const courseShareParts = (course: { series?: string | null; title: string }): ShareParts => [shareSeries(course.series), course.title];

type ShareLesson = { id: string; position: number; section?: boolean; title: string };
/** 教材所在的區塊名稱：照清單排列往前找最近的一個區塊（section；名稱空白就沒有）。
 *  不能用 position 比大小：區塊的 position 在課程資料裡是 0（杜杜龍 2026-12-12 回報台中場的教材被寫成台北場2）。 */
export function blockTitleOf(lessons: ShareLesson[], lessonId: string): string {
  const i = lessons.findIndex((l) => l.id === lessonId);
  for (let j = i - 1; j >= 0; j--) if (lessons[j]!.section) return lessons[j]!.title;
  return "";
}

/** 教材分享的名稱段落：系列 - 課程 - 區塊 - 教材。 */
export const lessonShareParts = (course: { series?: string | null; title: string; lessons?: ShareLesson[] }, lesson: { id: string; title: string }): ShareParts => [
  ...courseShareParts(course),
  course.lessons ? blockTitleOf(course.lessons, lesson.id) : "",
  lesson.title,
];

/**
 * 教材（影片、音檔、章節）分享（杜杜龍 2026-12-19 統一格式）：第一行「課程名稱 – 教材名稱 – 上台者獎銜」、空一行、「按此開啟網址 👉」、網址。
 * 第一行和 LINE 預覽卡的標題是同一個函式（contract 的 lessonShareLine）；全站分享教材一律用這個，不要再用 shareLink＋lessonShareParts。
 */
type SharedLesson = Parameters<typeof lessonShareMedia>[0] & { title: string; sharer?: string; sharerShown?: string; sharerRankName?: string; autoRankName?: string; extraSharers?: ShareSharer[] };
export const lessonSharers = (l: SharedLesson): ShareSharer[] => [{ name: l.sharer, shown: l.sharerShown, rankName: l.sharerRankName || l.autoRankName }, ...(l.extraSharers ?? [])];
export function shareLesson(courseTitle: string, lesson: SharedLesson, url: string): Promise<"shared" | "copied" | "cancelled"> {
  return shareText(lesson.title, lessonShareMessage(shareSettings, shareUrl(url), lessonShareLine(courseTitle, lesson.title, lessonSharers(lesson)), lessonShareMedia(lesson)));
}

/** 邀請特定會員擔任課程審核人員：文字範本在「設定 > 分享預設值」的 reviewerInviteText。 */
export function shareReviewerInvite(courseTitle: string, path: string): Promise<"shared" | "copied" | "cancelled"> {
  return shareText(`審核人員邀請：${courseTitle}`, reviewerInviteMessage(shareSettings, absolute(path), courseTitle));
}

/** 叫出系統分享選單，送出已組好的整段文字（網頁沒有分享選單時改為複製）。 */
export async function shareText(title: string, message: string): Promise<"shared" | "copied" | "cancelled"> {
  const r = await shareTextCore(title, message);
  if (r === "shared") trackFeature("share");
  else if (r === "copied") trackFeature("copy_link");
  return r;
}
async function shareTextCore(title: string, message: string): Promise<"shared" | "copied" | "cancelled"> {
  if (Platform.OS !== "web") {
    try {
      await Share.share({ title, message });
      return "shared";
    } catch {
      return "cancelled";
    }
  }
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      // 只送文字：網頁分享若同時帶 title，LINE 等 App 會把它另外當成第一行貼出來（課程名稱就重複兩次）。
      await navigator.share({ text: message });
      return "shared";
    } catch {
      return "cancelled"; // 使用者關掉選單
    }
  }
  await navigator.clipboard?.writeText(message).catch(() => undefined);
  return "copied";
}

/**
 * 分享「圖片本身」（不是網址）：呼叫系統分享選單，直接把圖片檔傳出去。
 * 網頁：Web Share 的檔案分享（手機瀏覽器支援）；這個瀏覽器不能傳檔案時退而求其次分享連結，連分享選單都沒有（電腦）就複製連結。
 * App：先下載到暫存，再交給系統分享選單。
 */
export async function shareImage(title: string, url: string, fileName = "poster.jpg"): Promise<"shared" | "copied" | "cancelled"> {
  const link = absolute(originalUrl(url));
  if (Platform.OS !== "web") {
    try {
      // App 才用到的檔案工具，用到才載入（網頁版不必下載，2026-11-21）。
      const [{ Directory, File, Paths }, Sharing] = await Promise.all([import("expo-file-system"), import("expo-sharing")]);
      const file = await File.downloadFileAsync(link, new Directory(Paths.cache));
      await Sharing.shareAsync(file.uri, { mimeType: "image/jpeg", dialogTitle: title });
      return "shared";
    } catch {
      return "cancelled";
    }
  }
  try {
    const blob = await asJpeg(await (await fetch(link)).blob());
    const file = new window.File([blob], blob.type === "image/jpeg" ? jpgName(fileName) : fileName, { type: blob.type || "image/jpeg" });
    if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title });
      return "shared";
    }
  } catch (e) {
    if ((e as { name?: string }).name === "AbortError") return "cancelled"; // 使用者關掉選單
  }
  return shareLink(title, url);
}

/** 下載圖片：網頁直接觸發瀏覽器下載；App 交給系統分享選單（可選「儲存圖片」）。 */
export async function downloadImage(url: string, fileName: string): Promise<void> {
  if (Platform.OS !== "web") {
    await shareImage(fileName, url, fileName);
    return;
  }
  trackFeature("download_image");
  const blob = await asJpeg(await (await fetch(absolute(originalUrl(url)))).blob());
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = blob.type === "image/jpeg" ? jpgName(fileName) : fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/**
 * 一次分享多張圖片（杜杜龍 2026-11-25，照片全螢幕「檢視全部」複選後分享）：
 * 網頁：Web Share 一次傳多個圖片檔；瀏覽器不能傳檔案就改分享所有連結，連分享選單都沒有（電腦）就複製連結。
 * App：系統分享選單一次只能傳一個檔案，所以改傳所有圖片連結（文字）。
 */
export async function shareImages(title: string, urls: string[]): Promise<"shared" | "copied" | "cancelled"> {
  if (urls.length === 1) return shareImage(title, urls[0]!, `${title}.jpg`);
  if (Platform.OS === "web") {
    try {
      const files = await Promise.all(urls.map(async (u, i) => {
        const blob = await asJpeg(await (await fetch(absolute(originalUrl(u)))).blob());
        return new window.File([blob], `${title}-${i + 1}.jpg`, { type: blob.type || "image/jpeg" });
      }));
      if (typeof navigator.canShare === "function" && navigator.canShare({ files })) {
        await navigator.share({ files, title });
        trackFeature("share");
        return "shared";
      }
    } catch (e) {
      if ((e as { name?: string }).name === "AbortError") return "cancelled";
    }
  }
  return shareText(title, urls.map(absolute).join("\n"));
}

/**
 * 食譜分享（杜杜龍 2026-11-26，最終版）：**一次只傳固定的文字**——食譜名稱、整篇食譜（含 YouTube 連結行）、最後一段「更多食譜按這裡 👉 短網址」（範本 `recipeText`，
 * 在「設定 › 分享預設值」）。**不傳照片檔案**：實測 LINE 收到「照片＋文字」只收照片、把文字丟掉，所以照片改由 LINE 預覽卡的縮圖呈現（圖＝食譜封面照片，見 `og.ts` 的 `recipeMeta`）。
 * 網頁／App 都呼叫系統分享選單；電腦（沒有分享選單）複製文字。
 */
export function recipeShareText(o: { title: string; body: string; path: string; uploader?: string; center?: string }): string {
  // 最後一段（網址下面空一行）：「食譜上傳：暱稱 所屬中心」，範本 `recipeUploaderText`；沒有中心就只有暱稱（杜杜龍 2026-11-26）。
  const by = o.uploader ? shareSettings.recipeUploaderText.replaceAll("{姓名}", o.uploader).replaceAll("{暱稱}", o.uploader).replaceAll("{中心}", o.center ?? "").replace(/[ \u3000]+$/, "").trim() : "";
  return [o.title, o.body.trim(), shareSettings.recipeText.replaceAll("{網址}", absolute(o.path)), by].filter(Boolean).join("\n\n");
}
export const shareRecipeText = (o: { title: string; body: string; path: string; uploader?: string; center?: string }) => shareText(o.title, recipeShareText(o));

/** 一次下載多張圖片：網頁依序觸發瀏覽器下載（每張間隔一下，避免被瀏覽器擋下）；App 交給系統分享選單。 */
export async function downloadImages(urls: string[], baseName: string): Promise<void> {
  if (Platform.OS !== "web") {
    await shareImages(baseName, urls);
    return;
  }
  for (let i = 0; i < urls.length; i++) {
    await downloadImage(urls[i]!, `${baseName}-${i + 1}.jpg`);
    await new Promise((r) => setTimeout(r, 350));
  }
}

/**
 * 從瀏覽器識別字串判斷是不是 App 內建瀏覽器（LINE、Facebook、Instagram、微信…點連結時在自己視窗裡開的網頁）。
 * 前台（packages/ui 的 lib/in-app-browser.ts）與伺服器（apps/learn 的 shell/guide.ts、apps/id 的登入）共用這一份；要新增 App 只改下面 APPS 一處。
 * 抓分享預覽的程式（Twitterbot、TelegramBot、WhatsApp/2.x）不是內建瀏覽器，不可以比對到，否則分享出去沒有縮圖。
 */
const APPS: { name: string; test: RegExp }[] = [
  { name: "LINE", test: /\bLine\//i },
  { name: "Instagram", test: /Instagram/i },
  { name: "Messenger", test: /Messenger|Orca-Android/i },
  { name: "Facebook", test: /FBAN|FBAV|FB_IAB|FBIOS/i },
  { name: "微信", test: /MicroMessenger/i },
  { name: "TikTok", test: /musical_ly|TikTok|Bytedance/i },
  { name: "KakaoTalk", test: /KAKAOTALK/i },
  { name: "Snapchat", test: /Snapchat/i },
  { name: "Threads", test: /\bBarcelona\b/i }, // Barcelona＝Threads 的開發代號
  { name: "X", test: /\bTwitter(?!bot)/i },
  { name: "WhatsApp", test: /\b(WAiOS|WA4A)\//i },
  { name: "Telegram", test: /Telegram-(Android|iOS)\//i }, // 一般聊天點開的網頁不帶名字，見下面 inAppNow
];

export type InAppInfo = { app: string; /** 按鈕上寫的系統瀏覽器：iPhone＝Safari，其餘＝Chrome（Android 看不出使用者實際的預設瀏覽器）。 */ browser: "Safari" | "Chrome"; ios: boolean };

const infoOf = (app: string, ua: string): InAppInfo => {
  const ios = /iPad|iPhone|iPod|Macintosh/.test(ua); // iPad 常自稱 Macintosh
  return { app, browser: ios ? "Safari" : "Chrome", ios };
};

export function inAppOf(ua: string): InAppInfo | null {
  const hit = APPS.find((a) => a.test.test(ua));
  return hit ? infoOf(hit.name, ua) : null;
}

/**
 * Telegram 故意把識別字串改成和 Safari、Chrome 一樣，伺服器認不出來；但它會在網頁裡放一個 TelegramWebviewProxy 物件。
 * 網頁開頭的小程式（TELEGRAM_BOOT，embed-static.mjs 放進 index.html）看到這個物件就記一個 Cookie、重新整理一次，
 * 伺服器之後看到 Cookie 就直接送引導頁。Telegram 的 Cookie 和手機的瀏覽器分開，不會影響 Safari、Chrome。
 */
const TG_COOKIE = "hg_inapp=tg";
export const telegramCookieOn = (cookie: string | null | undefined): boolean => (cookie ?? "").split(/;\s*/).includes(TG_COOKIE);
export const TELEGRAM_BOOT = `(function(){try{if(("TelegramWebviewProxy" in window||"TelegramWebview" in window)&&location.pathname.indexOf("/auth/")!==0&&document.cookie.indexOf("${TG_COOKIE}")<0){document.cookie="${TG_COOKIE};path=/;max-age=31536000;samesite=lax;secure";if(document.cookie.indexOf("${TG_COOKIE}")>=0)location.reload()}}catch(e){}})()`;

/** 網頁裡用：目前是不是在 App 內建瀏覽器（比 inAppOf 多認得 Telegram）。 */
export function inAppNow(): InAppInfo | null {
  const ua = navigator.userAgent;
  const tg = "TelegramWebviewProxy" in globalThis || "TelegramWebview" in globalThis || (typeof document !== "undefined" && telegramCookieOn(document.cookie));
  return inAppOf(ua) ?? (tg ? infoOf("Telegram", ua) : null);
}

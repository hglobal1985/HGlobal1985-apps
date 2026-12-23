/**
 * 從瀏覽器識別字串判斷是不是 App 內建瀏覽器（LINE、Facebook、Instagram、微信…點連結時在自己視窗裡開的網頁）。
 * 前台（packages/ui 的 lib/in-app-browser.ts）與伺服器（apps/launch 的 open-guide.ts）共用這一份；要新增 App 只改下面 APPS 一處。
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
];

export type InAppInfo = { app: string; /** 按鈕上寫的系統瀏覽器：iPhone＝Safari，其餘＝Chrome（Android 看不出使用者實際的預設瀏覽器）。 */ browser: "Safari" | "Chrome"; ios: boolean };

export function inAppOf(ua: string): InAppInfo | null {
  const hit = APPS.find((a) => a.test.test(ua));
  const ios = /iPad|iPhone|iPod/.test(ua);
  return hit ? { app: hit.name, browser: ios ? "Safari" : "Chrome", ios } : null;
}

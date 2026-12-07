import { lazyPart } from "@/lib/lazy-part";

/**
 * 「完善個人資料」面板與「會員中心」連結：用到才下載（杜杜龍 2026-12-08 深度健康檢查，面板程式約 23KB，資料齊全的人一輩子不會打開）。
 * 首頁／我頁的 useProfileGate 與至尊模式頁都從這裡取，不要直接 import profile-prompt（否則又被打包回每個人都要下載的主程式）。
 */
const load = () => import("./profile-prompt");
export const ProfilePrompt = lazyPart(load, "ProfilePrompt");
export const AccountCenterLink = lazyPart(load, "AccountCenterLink");
/** 會員資料有缺、即將彈出面板時先在背景下載，面板出現時就不用等。 */
export const preloadProfilePrompt = () => { load().catch(() => undefined); };

/** expo-router 裡我們用不到的部分（說明看 ../web-lite.cjs）。名字和原本的一樣，內容是空的。 */
import { createContext } from "react";

const nothing = () => null;
const pass = ({ children }) => children;
const no = () => false;
const later = () => Promise.resolve();

// 沒有外框的資料夾、網站地圖、找不到頁面：我們都有自己的。
export const NavigatorContext = createContext(null);
export { nothing as DefaultNavigator, nothing as EmptyRoute, nothing as Navigator, nothing as RootUnmatched, nothing as Sitemap, nothing as Slot, nothing as Toast, nothing as Tutorial, nothing as Unmatched, nothing as getNavOptions, nothing as useNavigatorContext };
// 長按連結的預覽、放大換頁：只有 iPhone App 有。
export { nothing as ZoomTransitionEnabler, pass as LinkPreviewContextProvider, pass as ZoomTransitionSourceContextProvider, pass as ZoomTransitionTargetContextProvider, no as isZoomTransitionEnabled, nothing as disableZoomTransition };
export const useLinkPreviewContext = () => ({ isStackAnimationDisabled: false, openPreviewKey: undefined, setOpenPreviewKey: nothing });
// 原生的分頁列：只有 iPhone App 有。
export { no as isNativeTabTrigger, nothing as convertTabPropsToOptions, nothing as NativeTabTrigger };
// 開機畫面、原生畫面的設定、網頁元件的導覽：網頁版沒有。
export { nothing as cancelSplashScreenAnimationFrame, nothing as hide, later as hideAsync, nothing as initScreensFeatureFlags, nothing as maybeHideSplashScreen, later as preventAutoHideAsync, later as _internal_maybeHideAsync, later as _internal_preventAutoHideAsync, nothing as useDomComponentNavigation };
// 伺服器載入資料、效能記號：我們用自己的（@kit/data、伺服器的 __BOOT__）。
export { nothing as LoaderRouteLifecycle, nothing as resolveLoaderPath, no as isEnabled, nothing as mark, nothing as unstable_enablePerformanceIntegration };
export const unstable_performance = {};
export class unstable_PerformanceObserver {}

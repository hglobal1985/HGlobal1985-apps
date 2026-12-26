/**
 * 網頁版的「替身」：別的套件會順手帶進一大堆我們用不到的東西（抽屜選單、原生分頁、長按預覽、整套清單元件…），
 * 光是一個空的 Expo Router 頁面就要 290 KB。打包時把用不到的檔案換成同名的小替身，第一包才裝得下。
 * 手機 App 不走這裡，用的是原本的套件。
 *
 * 升級 expo-router、react-native-web 時：檔案搬家了 `npm run check:new` 會說，照著改這張表。
 */
const path = require("node:path");

const lite = (f) => path.join(__dirname, "web-lite", f);
const R = "expo-router/build/";
const W = "react-native-web/dist/";
/** 真的檔案（node_modules 底下的路徑）→ 替身。 */
const FILES = {
  [`${R}views/Navigator.js`]: lite("router.js"),
  [`${R}views/Sitemap.js`]: lite("router.js"),
  [`${R}views/RootUnmatched.js`]: lite("router.js"),
  [`${R}views/Unmatched.js`]: lite("router.js"),
  [`${R}views/EmptyRoute.js`]: lite("router.js"),
  [`${R}views/SuspenseFallback.js`]: lite("waiting.js"),
  [`${R}views/Splash.js`]: lite("router.js"),
  [`${R}utils/splash.js`]: lite("router.js"),
  [`${R}onboard/Tutorial.js`]: lite("router.js"),
  [`${R}screensFeatureFlags.js`]: lite("router.js"),
  [`${R}domComponents/useDomComponentNavigation.js`]: lite("router.js"),
  [`${R}link/preview/LinkPreviewContext.js`]: lite("router.js"),
  [`${R}link/zoom/ZoomTransitionEnabler.js`]: lite("router.js"),
  [`${R}link/zoom/zoom-transition-context-providers.js`]: lite("router.js"),
  [`${R}loaders/LoaderRouteLifecycle.js`]: lite("router.js"),
  [`${R}loaders/resolveLoaderPath.js`]: lite("router.js"),
  [`${R}performance/index.web.js`]: lite("router.js"),
  [`${R}native-tabs/NativeTabTrigger.js`]: lite("router.js"),
  // 資料載入器、伺服器先畫頁、轉址表、設定寫法檢查：沒有用到。
  ...Object.fromEntries(
    ["hooks/useLoaderData", "react-navigation/native/ServerContainer", "react-navigation/native/theming/fonts", "react-navigation/core/checkSerializable", "domComponents/emitDomEvent", "rsc/router/errors", "fork/validatePathConfig", "getRoutesRedirects"].map((f) => [`${R}${f}.js`, lite("unused.js")]),
  ),
  // 抽屜、按連結換頁、按分頁回頂端：我們有自己的。
  [`${R}react-navigation/routers/DrawerRouter.js`]: lite("nothing.js"),
  [`${R}react-navigation/native/useLinkBuilder.js`]: lite("nothing.js"),
  [`${R}react-navigation/native/useLinkTo.js`]: lite("nothing.js"),
  [`${R}react-navigation/native/useRoutePath.js`]: lite("nothing.js"),
  [`${R}react-navigation/native/useScrollToTop.js`]: lite("nothing.js"),
  [`${R}link/Link.js`]: lite("link.js"),
  [`${R}primitives/index.js`]: lite("primitives.js"),
  "@tanstack/query-core/build/modern/mutationCache.js": lite("mutations.js"),
  [`${W}vendor/react-native/Animated/components/AnimatedFlatList.js`]: lite("nothing.js"),
  [`${W}vendor/react-native/Animated/components/AnimatedSectionList.js`]: lite("nothing.js"),
  [`${W}vendor/react-native/Animated/AnimatedMock.js`]: lite("nothing.js"),
  // 手勢系統、原廠按鈕：用到的那一頁才帶進來。
  [`${W}modules/useResponderEvents/index.js`]: lite("responder.js"),
  [`${W}exports/PanResponder/index.js`]: lite("pan.js"),
  [`${W}exports/Pressable/index.js`]: lite("pressable.js"),
  // 只有開發時才會檢查樣式寫法，型別檢查已經看過了。
  [`${W}exports/StyleSheet/validate.js`]: lite("nothing.js"),
  "react-native-safe-area-context/lib/module/index.js": lite("safe-area.js"),
  [`${W}modules/prefixStyles/index.js`]: lite("prefix.js"),
  [`${W}exports/StyleSheet/compiler/normalizeColor.js`]: lite("color.js"),
  [`${W}modules/normalizeColor/index.js`]: lite("color.js"),
};
/** 只有這些套件去拿的時候才換（我們自己的程式和其他套件拿到的還是真的）。 */
const CORE = /node_modules\/(expo-router|react-native-safe-area-context)\//;
const PACKAGES = {
  "react-native": lite("react-native.js"),
  "react-native-web/dist/index": lite("react-native.js"), // babel 已經先把上面那個名字改寫成這樣
  "expo-linking": lite("outside.js"),
  "expo-constants": lite("constants.js"),
  expo: lite("outside.js"),
  "expo/dom": lite("outside.js"),
  "expo/dom/global": lite("outside.js"),
};
const slash = (p) => p.split(path.sep).join("/");
/** from＝誰要拿它。替身自己要拿真的那一份時給真的，不然會一直繞圈。 */
const fileLite = (file, from = "") => {
  const to = FILES[slash(file).replace(/^.*\/node_modules\//, "")];
  return to && slash(to) !== slash(from) ? to : undefined;
};
const packageLite = (name, origin) => (CORE.test(slash(origin)) ? PACKAGES[name] : undefined);
module.exports = { FILES, PACKAGES, CORE, fileLite, packageLite };

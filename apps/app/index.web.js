/**
 * 網頁版的入口。不用 expo-router 自己的入口，因為：
 * ① 開機的事（返回鍵、登入狀態、伺服器先給的資料）要比換頁程式先做；
 * ② 最外層和分頁列直接放進第一包，不用多等一趟下載；其他頁都是用到才下載。
 */
import "@expo/metro-runtime"; // 一定要第一個：開發時的熱更新、用到才下載的程式檔都靠它
import "hg-chunks"; // 下載「用到才下載」的程式檔（在 metro.config.js 指到 expo 裡的那一支）
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { ctx } from "expo-router/_ctx";
import { ExpoRoot } from "expo-router/build/ExpoRoot";
import * as rootLayout from "./app/_layout";
import * as tabsLayout from "./app/(tabs)/_layout";
import { start } from "./src/shell/start";

const FIRST = { "./_layout.tsx": rootLayout, "./(tabs)/_layout.tsx": tabsLayout };
const context = Object.assign((key) => FIRST[key] ?? ctx(key), { keys: () => ctx.keys(), resolve: (key) => key, id: "app" });

start();
createRoot(document.getElementById("root")).render(createElement(ExpoRoot, { context }));

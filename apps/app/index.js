// 手機 App 的入口。網頁版是 index.web.js。
import { start } from "./src/shell/start";

start();
// eslint-disable-next-line import/first -- 開機的事要比換頁程式先做
require("expo-router/entry");

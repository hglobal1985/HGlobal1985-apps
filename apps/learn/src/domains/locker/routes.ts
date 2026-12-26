import { type Routes, del, get, post, put } from "../../kernel/router.ts";
import { channelAdmin, exceptions, giveQuota, lockerAdmin, lockerStats, lookChannel, saveChannel, saveLocker } from "./admin.ts";
import { facts } from "./facts.ts";
import { channelOf, feed, takeEvents } from "./feed.ts";
import { addFiles, addLink, editFile, grabAgain, grabbing, publishFile, replaceFile, sendThumb } from "./files.ts";
import { addFolder, dropFolder, editFolder } from "./folders.ts";
import { binPage, changeLevel, deleteFiles, moveFiles, restore, saveMine } from "./many.ts";
import { filePage, findPeople, lockerPage, myLocker, options, rulePage, waitPage } from "./page.ts";
import { raw } from "./raw.ts";
import { searchFiles } from "./search.ts";
import { tidyPage } from "./tidy.ts";

export const routes: Routes = [
  // ── 看（公開的、有連結的，沒登入也看得到） ──
  get("/locker/me", "member", myLocker),
  get("/locker/of/:member", "guest", lockerPage),
  get("/locker/files/:id", "guest", filePage),
  get("/locker/files/:id/facts", "guest", facts),
  get("/locker/files/:id/grab", "guest", grabbing),
  get("/locker/wait/:id", "guest", waitPage),
  get("/locker/search", "guest", searchFiles),
  get("/locker/rule", "member", rulePage),
  get("/locker/options", "member", options),
  get("/locker/people", "member", findPeople),
  get("/locker/bin", "member", binPage),
  get("/locker/tidy", "member", tidyPage),
  // ── 新增、整理 ──
  post("/locker/files", "member", addFiles),
  post("/locker/links", "member", addLink),
  put("/locker/files/:id", "member", editFile),
  put("/locker/files/:id/thumb", "member", sendThumb),
  post("/locker/files/:id/replace", "member", replaceFile),
  post("/locker/files/:id/grab", "member", grabAgain),
  post("/locker/files/:id/publish", "member", publishFile),
  post("/locker/level", "member", changeLevel),
  post("/locker/move", "member", moveFiles),
  post("/locker/delete", "member", deleteFiles),
  post("/locker/restore", "member", restore),
  post("/locker/folders", "member", addFolder),
  put("/locker/folders/:id", "member", editFolder),
  del("/locker/folders/:id", "member", dropFolder),
  put("/locker/settings", "member", saveMine),
  // ── Line雲端頻道 ──
  get("/channel", "guest", feed),
  get("/channel/of/:member", "guest", channelOf),
  // 看了幾秒：會員中心剛好沒回答也照收，只是這一次不知道是誰就不記。
  post("/channel/events", "guest", takeEvents, { calm: true }),
  // ── 後台 ──
  get("/admin/locker", "page:locker", lockerAdmin),
  put("/admin/locker", "page:locker", saveLocker),
  get("/admin/locker/stats", "page:locker", lockerStats),
  get("/admin/locker/exceptions", "page:locker", exceptions),
  put("/admin/locker/quota", "page:locker", giveQuota),
  get("/admin/channel", "page:channel", channelAdmin),
  put("/admin/channel", "page:channel", saveChannel),
  post("/admin/channel/look", "page:channel", lookChannel),
];
/** 照片、影片、下載的網址：和舊網站一樣，搬家以前拿到的還打得開（HEAD 也要：LINE 抓影片前會先問大小）。 */
export const compat: Routes = [get("/locker/raw", "open", raw)];

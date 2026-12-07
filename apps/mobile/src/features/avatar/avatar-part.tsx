import { lazyPart } from "@/lib/lazy-part";

/** 更換大頭照面板「用到才下載」（裁切工具只有點頭像的人才需要，不放進首頁主程式）。 */
export const AvatarSheet = lazyPart(() => import("./avatar-sheet"), "AvatarSheet");

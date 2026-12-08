import { Platform } from "react-native";

/**
 * 縮圖上白字／白色圖示共用的描邊＋陰影（杜杜龍 2026-12-07：封面圖花俏時也要看得清楚，陰影加深＋極細灰色描邊；網頁用 text-stroke，App 只有陰影）。
 * 影片長度、鎖頭下方的字、縮圖右上角的主題／總結小圖示（`ThumbCornerMark`）、已完成勾勾（`ThumbDone`）、
 * 縮圖與相簿上的白色鎖頭（`ThumbLock`、`LockMask`、相簿資料夾，杜杜龍 2026-12-08）都用這一份，改一處全部一起變。
 * 新增任何疊在圖片上的白字或白色圖示一律套用。
 */
export const THUMB_TEXT_FX = { color: "#fff", textShadowColor: "rgba(0,0,0,1)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4, ...(Platform.OS === "web" ? ({ WebkitTextStroke: "0.5px rgba(70,70,70,0.9)", paintOrder: "stroke fill", textShadow: "0 1px 4px rgba(0,0,0,1), 0 0 2px rgba(0,0,0,0.9)" } as object) : null) } as const;


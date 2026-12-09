import { Platform } from "react-native";

/**
 * 縮圖上白字／白色圖示共用的描邊＋陰影（杜杜龍 2026-12-07：封面圖花俏時也要看得清楚，陰影加深＋極細灰色描邊；網頁用 text-stroke，App 只有陰影）。
 * 影片長度、鎖頭下方的字、縮圖右上角的主題／總結小圖示（`ThumbCornerMark`）、已完成勾勾（`ThumbDone`）、
 * 縮圖與相簿上的白色鎖頭（`ThumbLock`、`LockMask`、相簿資料夾，杜杜龍 2026-12-08）都用這一份，改一處全部一起變。
 * 新增任何疊在圖片上的白字或白色圖示一律套用。
 */
export const THUMB_TEXT_FX = { color: "#fff", textShadowColor: "rgba(0,0,0,1)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4, ...(Platform.OS === "web" ? ({ WebkitTextStroke: "0.5px rgba(70,70,70,0.9)", paintOrder: "stroke fill", textShadow: "0 1px 4px rgba(0,0,0,1), 0 0 2px rgba(0,0,0,0.9)" } as object) : null) } as const;


/**
 * 縮圖白字的「陰影空間」（杜杜龍 2026-12-09「縮圖的陰影效果被截斷」）：限制行數的文字（numberOfLines）在網頁會把超出字框的部分裁掉，
 * 陰影就被切成方塊。字框內加留白、外面用一樣多的負邊距抵銷，陰影有地方畫、版面位置與可用字寬都不變。
 * 縮圖上任何有 numberOfLines 的白字（影片長度、檔案大小、鎖頭下方的「付費解鎖」、相簿鎖住原因…）都要和 `THUMB_TEXT_FX` 一起套用。
 */
export const THUMB_TEXT_ROOM = {
  paddingHorizontal: 6,
  paddingVertical: 4,
  marginHorizontal: -6,
  marginVertical: -4,
  // 網頁的單行文字最寬＝外框的 100%；左右多出的留白要另外放寬，字才不會因為留白被擠成「免…」。
  ...(Platform.OS === "web" ? ({ maxWidth: "calc(100% + 12px)" } as object) : null),
} as const;

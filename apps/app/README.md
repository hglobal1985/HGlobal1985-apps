# 前台（apps/app）

## 加一頁
1. 畫面寫在自己那一區：`src/features/<區>/<名字>.tsx`，`export default function …`。
2. 在 `app/` 放一行路由檔：`export { default } from "@/features/<區>/<名字>";`。檔名就是網址：`app/center/[id].tsx` → `/center/013`，用 `useLocalSearchParams()` 拿 `id`。
3. 完成。不用登記；每一頁自動變成「用到才下載」，手指一碰到連到它的 `<Press href>` 就先下載。
4. 一打開就要的資料登記在 `packages/shared/src/first/<區>.ts`，換頁時會先抓。

五個分頁放在 `app/(tabs)/`，其他的都疊在分頁上面（分頁列照樣看得到）。要自己佔滿整個畫面的網址，加到 `src/shell/where.ts` 的 `ALONE`；只有某一刻要滿版（全螢幕播放）用 `wantFull("play", true)`。

## 外框（src/shell）
| 檔案 | 做什麼 |
|---|---|
| `root.tsx`、`frame.tsx` | 最外層、分頁列、左側欄 |
| `pages.web.tsx`／`pages.tsx` | 換頁（網頁／手機 App） |
| `slots.ts` | 各區要放進外框的東西：`dock` 迷你播放器、`badges` 分頁上的紅色數字、`wantFull` 暫時滿版 |
| `always.tsx` | 不管在哪一頁都要跑的小程式，加一行 `lazy(() => import(…))` |
| `again.ts` | 已經在這個分頁又按一次：`useAgain("home", …)` |
| `short.tsx` | 短網址（/013、/TW…）找到是哪一種頁面；也是「找不到這一頁」 |
| `start(.web).ts` | 開機：返回鍵 → 先載頁面 → 伺服器先給的資料 → 登入狀態 |

外框的檔案不可以引用任何一區的程式，不然第一次下載會變大（上限 220 KB，超過打包就失敗）。

## 打包、看畫面
```bash
npm run build -w @hg/app            # 約 15 秒，放進 apps/learn/dist
npm run dev:learn -- --port 8831    # 本機伺服器，http://localhost:8831/dev 換身分
```

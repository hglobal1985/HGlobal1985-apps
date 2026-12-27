# 共用元件＋App 骨架＋「6 走」（幫手 3）進度筆記

## 做到哪
1. 完成：`packages/kit`（資料、登入、返回鍵、主題、聲音、約七十個元件、十六個佈景插座、`README.md`）。
2. 完成：`apps/app` 骨架（五個分頁、換頁、電腦左欄、大門、設定頁、管理中心外框、短網址、`/dev/kit` 展示頁、打包、`npm run size -w @hg/app` 看誰佔空間）。第一次下載 213 KB（上限 220）。
3. 完成：`npm run check:new`（七個套件的型別和測試、語法檢查、自己的規矩 `scripts/rules-new.mjs`）。
4. 進行中：接「6 走」——首頁、找課、搜尋、中心、課表、報名、清單、相簿、食譜、我的、成就、排行榜（清單 `docs/new/list/6-走.md`、筆記 `筆記-6.md`，資料表 0600～0699）。
5. 之後：缺的元件（頁首捲動縮起、快速捲動誤點、按住拖曳排序、長按多選、左滑更多、貼鍵盤的儲存列…）、三首背景音樂、慶祝動畫磨細、`docs/old-rules/ui-templates.md` 補檔案位置、`0-帶頭.md` 打勾。

## 決定過什麼
- **匯入寫法**：畫面一律 `import { Button } from "@kit/ui"`。打包時 `apps/app/babel.config.js` 會改寫成直接拿那一個檔（`scripts/barrel.cjs`，TanStack Query 和 expo-router 也一樣）。
- **網頁版替身**：expo-router、react-native-web 用不到的大檔案換成小替身（`apps/app/scripts/web-lite.cjs`）；套件升級後檔案搬家，`check:new` 會說。
- **圖示**：全部內嵌 SVG；第一包只有四十幾個常用的，其他「有用到的」打包時自動掃描成另一包。
- **返回鍵**：全站只有 `packages/kit/src/layers` 接 `popstate`、`BackHandler`。
- **換頁**：根是一疊頁，五個分頁在 `(tabs)`。切分頁＝先收掉上面的頁再換；返回＝上一個看的分頁；被蓋住的頁用 `Activity` 藏起來（最多留 8 頁）。
- **先改畫面再送出**：畫面＝伺服器說的＋還在路上的改動（`data/pending.ts` 的帳本），失敗只退那一個。
- **清單分頁格式**：伺服器回 `{ items, next }`，下一頁帶 `?after=next`（`useMore`）。
- **登入**：`unknown`、`unsure` 都不畫「請登入」。舊憑證換新遇到 401 就記住不再試，但不清掉舊的。登入方式的順序照伺服器，上次用的排第一。
- **字的大小**：一般最多 150%，開「簡單畫面」最多 220%；自己調的和手機的字體取大的（`theme/fit.ts`，舞台那邊用同一支）。字很大時 `Text` 的 `lines` 兩行以上自動多給兩行；固定格子裡的短字用 `fitLine` 縮小，不出現「…」。
- **不能震動的裝置**：開關照樣看得到，灰色加原因。
- **鍵盤有沒有開看 `useVisible().typing`**，不可以看 `bottom`：iPhone 會自己把整個畫面往上推，這時 `bottom` 是 0。畫面被推上去時 `theme/visible.web.ts` 會照鍵盤排好再拉回來，不要另外寫。
- **iPhone 只准在手指剛按下去的那一刻分享、複製、存檔**：前面要等網路或準備檔案的，一律用 `shareNow`、`copyText`、`saveMade`，被擋下時會請他再按一次。主畫面 App 不可以直接開下載網址，會卡在預覽畫面回不來。

## 動到的共用檔案（不是我建立的）
- `packages/shared/src/pages/def.ts`：加選填的 `icon`。
- `apps/app/stage/view/{frame,stage,css,icons}.ts`、`stage/tests/view.test.ts`、`stage/run/head.ts`：標誌改用 `/mark.webp`、字體規則同一支。
- `apps/learn/src/shell/files.ts`：本機每次讀最新的 `shell.json`，重新打包不用重開伺服器。
- `eslint.config.mjs`：新資料夾的 `useEffect` 依賴要寫齊。

## 後台做到哪（2026-12-26）
- 後台八頁：課表、停車場清單、誰審核報名、報名統計、中心照片與相簿、清單封面底圖、清單份數、中心頁分頁。
- 編輯區五頁（`features/admin/{series,brands,slugs,shorts,editors}`，舊網址六個都轉得過去）：系列（含一次套用、帶名單、換專區、刪除）、品牌和附件圖示、短網址、短片規則、小編。伺服器是幫手 4 的 `domains/studio`。
- 後台子頁拿網址裡的編號用 `useAdminParams`（`features/admin/pages.tsx`），不可以用 `useLocalSearchParams`：外層是同一個檔，拿不到。
- 後台的新增鈕放頁面最上面，不要用 `Fab`（會被底部的＋蓋住）。
- 品牌標誌的底色跟著圖一起給（`Pic.logo`），`Cover` 自己照淺色、深色換；標誌是白字的（XS）才看得到。
- **不要做「新增相簿」**：杜杜龍 2026-12-26 回覆「不需要此功能，拿掉」（2026-12-20 也決定過相簿只能看，`cards-zones#128`）。
- 還沒做：上面第 5 點缺的元件；深色模式裡 satinique、g&h 的標誌偏暗（是現在設的底色，到「品牌和圖示」換一個深色底就好）。

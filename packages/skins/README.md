# 佈景：一款一個資料夾

規則正本在 `docs/rules/skins.md`。這裡只寫怎麼加新的一款。

## 最少要有的（有了就能用，其他地方自動套色）
1. 開一個資料夾 `packages/skins/<代號>/`（代號用小寫英文），照 `xmas/` 寫：
   - `card.ts`：代號、名字、哪一種、歌名。
   - `colors.ts`：主色，淺色、深色各一個，其他全部自己算（`palette.ts`）：
     ```ts
     export const SEA_COLORS = dye({ main: { light: "#0E5A6B", dark: "#2E8FA3" } });
     ```
     想精修再加：`tone` 底色和字帶哪一種色調（不寫就跟主色）、`light`／`dark` 單獨指定某幾個顏色、`sky` 天空三段、`hills` 山坡兩層、`spark` 太陽或星星、`plain` 信件和 LINE 卡片。
2. 登記：`cards.ts`、`colors.ts` 各加一行。後台「節日佈景」就選得到。

寫好主色，按鈕、膠囊、連結、標題、框線、文字封面、短影音外框、登入頁、管理中心的按鈕就全部換好了；主色是紅的，危險的按鈕會自己改成紅框加驚嘆號。手機最上面那一條（瀏覽器的工具列、桌面 App 的狀態列）就會自己跟著換：和主選單的 `navBar` 同一個顏色，淺色深色都是。不用另外寫，也不可以另外指定別的顏色（`strip.ts`，杜杜龍 2026-12-27：以後每一款都要一致）。

## 再一樣一樣做成專屬的
寫好檔案，在旁邊那個登記的地方加一行，最後把 `done.ts` 的那一樣寫成 `slots.ts` 的 `rev`。

| 哪幾樣 | 檔案 | 登記在 |
|---|---|---|
| ①～⑮、⑲㉑㉔㉕、沒有封面時的圖 | `app/`（進入點 `app/index.ts`） | `packages/kit/src/skin/registry.ts` |
| 背景音樂的譜 | `songs.ts` | `packages/kit/src/feel/songs.ts` |
| 背景音樂的錄音（沒有版權的） | `card.ts` 的 `tracks`；檔案怎麼轉、放哪裡看 `docs/rules/skins.md`「錄音怎麼放」 | 不用登記 |
| ⑯ LINE 引導頁 | `guide.ts`（名稱一定叫 `GUIDE`） | `guides.ts`（打包會自己找到） |
| ⑰⑳㉙ 短影音、先畫的外框 | `stage.ts`（首頁的樹 `home-tree.ts`） | `stage.ts` |
| ⑱ 登入頁 | `door.ts` | `door.ts` |
| ㉒ 升級中、沒有網路 | `down.ts` | `down.ts` |
| ㉓㉖㉗㉘ 要用圖檔的 | `art.mjs` 產生到 `apps/app/public/skins/<代號>/` | `colors.ts` 的 `files: true`、`plain.top` |

## 一張風景做成一整款（三月到十一月都是這樣做的）
`scenic/` 是共用的工廠：一款只寫兩個檔，其他每一樣都自己長出來。照 `kids/` 抄最快。
1. `scene.mjs`：畫風景（向量圖），匯出 `scene`：`gate` 直的大門、`back` 後面那一層（左右翻面一直接下去，平板和電腦才夠寬）、`main` 中間的主角、`sides` 兩邊、`acts` 會動的、`plant` 小樹、`plot` 小樹卡、`card` 資訊卡…每一塊多大寫在 `scenic/art.mjs` 開頭。改完跑 `node --no-warnings packages/skins/<代號>/art.mjs`（後面可以加檔名，只做那幾張），圖換過 `spec.ts` 的 `v` 要加 1。
2. `spec.ts`：飄的小東西 `bits`、全螢幕淡淡的小動畫 `air`、主選單的花邊、會動的 `actors`、按了會有反應的 `toys`。每一格的說明在 `scenic/spec.ts`，會動的方式在 `scenic/moves.ts`。
3. 其他檔案（`app/`、`stage.ts`、`door.ts`、`down.ts`、`done.ts`）各幾行，照抄改名字；`guide.ts` 換樹和花。

LINE 選單的圖不可以超過 1 MB：太大就在 `scene` 加 `menuSee: .2`（背景淡一點）。

## 檢查
- `npm run skins`：每一款還欠哪幾樣。
- `node apps/app/tests/live/skins.mjs <埠號> <放圖的資料夾> <代號>`：每一個重要的畫面拍一張（先 `node apps/learn/dev/serve.mjs --port <埠號>`）。
- `node --no-warnings apps/app/tests/live/dye.mjs <埠號>`：染色測試，找還有哪裡沒有跟著佈景換顏色。
- `vars.ts`：先畫的網頁用的顏色變數，每一款自動產生一組。
- `auto/`：自動套色。改它會影響每一款還沒做的地方。

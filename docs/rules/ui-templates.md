# 一鍵更換介面（UI 模板）架構規範（杜杜龍 2026-12-22）

杜杜龍：「之後要做一個全網通用的 UI 模板更換功能，趁這個機會先把一鍵更換 UI 界面的架構規範出來。」目前有「短影音推薦」「短影音成效」兩個畫面可以換，之後逐頁加入。

> 佈景主題要做齊的 28 樣、節日佈景怎麼運作，搬到 `docs/rules/skins.md`。

## 三個名詞
- **畫面（surface）**：可以換外觀的一塊，例如「短影音推薦」。
- **樣式（skin）**：同一個畫面的一種長相。**每個畫面一定要有 `classic`（原本樣式）**，它是永遠的退路。
- **介面模板（template）**：一次決定全部畫面各用哪個樣式＝「一鍵更換」。

登記在 `apps/launch/src/contract/skins.ts`：`SURFACES`、`UI_TEMPLATES`、`DEFAULT_TEMPLATE`。選擇存在 `ui_settings` 的 `key='ui_skins'`（`{ template, only }`），`only`＝個別畫面自己指定、優先於模板。跟著 `GET /feature-flags` 一起下載（不多一次連線）。

## 怎麼換
- 設定 › 全站設定 › 預覽與介面 › **介面樣式**（`/admin/ui-templates`，只有超級管理員）：按「全部換成這款」立刻生效；也可以只換某一個畫面。所有人看到的一起換，重新打開頁面就是新的。

## 永久規則（新增樣式、新增畫面都要遵守）
1. **資料和長相分開**：抓資料、計算、草稿、儲存全部放在畫面共用的 hook（例如 `useStudio`、`useStats`），樣式只收 `data` 一個參數、只管長相。樣式不可以自己抓資料、不可以自己存。所以換樣式不會動到任何資料，也不會掉草稿。
2. **`classic` 的功能要和新樣式一樣完整**，不可以只留空殼。
3. 頁面一律用 `<SkinHost surface="…" skins={{ classic, 新樣式 }} data={…} />`（`features/skin/use-skin.tsx`）。新樣式畫面出錯會自動退回 `classic` 並回報錯誤；樣式被刪掉、代碼對不上，也自動退回。
4. 顏色、字、按鈕、整頁層、底部面板一律用 `features/skin/kit.tsx`，外面包 `<LookProvider value="外觀">`。「外觀（look）」＝一組顏色＋圓角：`classic` 取自全站 `tokens.ts`，`bloom` 是試用中的新款。同一份子畫面換一組外觀就是另一種樣子，不用寫兩次。新外觀要同時給淺色與深色。
5. 樣式自己畫上方工具列時放 `<OwnTopBar />`（收起全站標題列、也不疊標題列的陰影）；沿用全站標題列的放 `<SiteTopBar />`。
6. 整頁層用 `Layer`、底部面板用 `Panel`，兩個都已經接好瀏覽器上一頁與手機返回；寫在按鈕旁邊的整頁層用 `<AtRoot>` 搬到 `<LayerRoot>` 那一層。
7. 電腦版要「看得到比較多」時用 `<DeskSize>`＋`useWide()`（`features/skin/real-size.tsx`），不要自己量視窗寬度。

## 新增一種樣式
1. 在該功能的 `skins/` 加一個檔，只收 `{ data }`。
2. 在 `SURFACES` 那個畫面的 `skins` 加一筆（試用中加 `trial: true`）。
3. 在頁面的 `<SkinHost skins={{…}}>` 加一個。
4. 要讓「一鍵更換」帶到，就在 `UI_TEMPLATES` 的模板裡寫 `畫面代碼: 樣式代碼`。

## 新增一個可以換的畫面
1. 把原本的頁面拆成「共用 hook」＋「`skins/classic.tsx`」，畫面要和拆之前一模一樣。
2. 在 `SURFACES` 登記；沒有寫進模板的畫面＝原本樣式，所以可以一頁一頁慢慢加，不會一次全部變。

## 移除一種樣式（試用後不要了）
1. 先在「介面樣式」換回原本介面（立刻生效、不用部署）。
2. 要連程式一起刪：刪 `skins/` 那個檔、`SURFACES`／`UI_TEMPLATES`／`SkinHost` 各拿掉那一筆；如果是預設模板，把 `DEFAULT_TEMPLATE` 改成 `classic`。資料庫不用動。

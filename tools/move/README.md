# 搬資料（舊網站 → 新網站）

全部在自己的電腦上做，舊資料庫只讀、從來不改。四步：
1. **抄下來** `pull.mjs`：雲端的舊資料庫 → `old-learn.sqlite`、`old-chat.sqlite`、`old-id.sqlite`（真資料，只有帶頭的人可以碰）。
   三個資料庫同時抄，大約半分鐘。
2. **換成新的樣子** `run.mjs <舊資料夾> <新資料夾>`：每一區一支轉換程式（`domains/*.mjs`），跑完有新的資料庫檔案和 `報告.md`（誰沒人認領、哪裡對不上、哪些沒搬）。加 `--strict`＝有任何對不上就算失敗。
3. **放上雲端** `push.mjs`：新的檔案匯入新的 D1，逐張表核對筆數和內容。
4. 舊資料庫留著不刪。

上線那天不用自己一步一步做：`launch.mjs <工作資料夾>` 從停機做到開放，每一步做完就記住（這台機器一份、檔案桶 `old-site/move/` 一份，換一台機器也接得下去），中途停住修好再跑同一個指令會接著做。**照著做的清單在 `docs/new/上線當天.md`。**
- 演練：先 `rehearse.mjs --empty <編號檔> --n 3` 建一組空的，再 `launch.mjs <資料夾> --rehearsal <編號檔>`；`--from <資料夾>`＝不連正式的資料庫，用抄好的那一份；`--loose`＝還有沒人搬的先往下走（只有演練可以）。
- `--files <記錄檔>`：檔案已經先抄過大部分時，接著那份記錄做（`files/copy.mjs`，只抄新增和改過的）。`--to 檔案先抄`＝只做停機以前的準備；`--again 步驟`＝從那一步重做；`--now`＝不等舊網站背景工作的空檔。
- 停機以後那一份用 `pull.mjs --still` 抄：抄的時候有人還在寫就再抄一次，抄到內容不變為止；開放以前再用 `--same` 看一眼有沒有又變過。
- Cloudflare 五分鐘只准問 1,200 次（整個帳號加起來）：小的表湊在一起問（`lib/cloud.mjs` 的 `readAll`），被擋住會自己等。新增步驟時不要一張表問一次。
- `--undo`：換回舊網站（程式、排程、隱私權頁，收掉最前面那一層的路由）。新網站開放過的話，那段時間寫進新資料庫的會先抄一份留在工作資料夾；之後同一個指令就是從頭再來一次（`push.mjs --redo` 會先拿掉自己上次放的）。
- `old-links.mjs <舊資料夾> <新資料夾>`：把舊網站每一個可能分享出去的網址真的打開一次，一個打不開就不算過。

開發時用打過碼的資料：`mask.mjs <真資料夾> <打碼資料夾>`（人名、編號、信箱、聊天內容都換成假的）。平常只要跑：
```bash
node --no-warnings tools/move/run.mjs /tmp/claude-0/s/220054932546/scratchpad/mask <自己的資料夾> --only 我的區
```

## 寫一區的轉換程式
```js
export default {
  name: "orders",                 // 這一區的名字
  after: ["catalog"],             // 要等誰先做完（"id"＝會員中心那一份）
  takes: ["learn.orders"],        // 我搬了哪幾張舊表（learn／chat／id 加點加表名）
  skips: { "learn.order_x": "空的，從來沒用過" }, // 整張不搬的，寫白話原因（杜杜龍會看到）
  skipSettings: { recompress_job: "以前的背景工作做到哪裡" },     // 不搬的舊設定
  run(m) { … },                   // 搬
  check(m) { … },                 // 核對
};
```
`m` 裡有：
- `m.old.learn / .chat / .id`：`all(sql, …)`、`one(sql, …)`、`rows(表)`、`count(表)`、`has(表)`。
- `m.put(新資料庫, 表, 一筆或很多筆)`：新資料庫＝`learn watch events chat roster vault`。true／false、物件會自己轉。
- `m.member(編號)`：現在的會員編號（合併過的換成留下的；已經不在的＝null）。`m.members`＝還在的會員。
- `m.unit(中心名字)`：中心的固定編號（不在會員中心清單上的＝null，名字照留）；`m.unitName(名字)`。
- `m.setting("ui_config.app.freshDays", 預設)`：讀一個舊設定，同時記下「有人處理了」；`m.putSetting(新的鍵, 值)`。
- `m.skip(哪一種資料, 編號, 名字, 為什麼, 杜杜龍要去哪裡重設)`：這一筆沒有搬。**搬不動的就先不搬、記下來，不要整個停住**。
- `m.same(名稱, 新的數字, 應該是)`：核對；`m.problem(文字)`：有問題，要修好才能上線；`m.note(文字)`：備註。
- `m.iso(時間)`、`m.twDay(時間)`（台灣日期）、`m.idOf("x-", 字)`（算出來固定不變的編號）、`m.norm`、`m.splitList`、`m.json(字, 預設)`。
- `m.maps`：別區算好的對照：`playOf(教材)`→播放編號、`courseOf`（教材→課程）、`courseIds`、`seriesId(系列名)`、`personOf(分享人名字)`、`mediaId(種類, 編號)`、`topics`。自己算的也可以放進去給別人用（`after` 要寫對）。

規則：每一張舊表、每一個舊設定都要有人認領（`takes` 或 `skips`、`setting()` 或 `skipSettings`）；一張舊表可以好幾區一起認領。編號一律用舊的，沒有的用 `m.idOf` 算（重搬一次要一模一樣）。不可以把真資料、打碼資料放進程式庫。

# 會員中心（幫手 1）進度筆記

## 做到哪
1. 完成：兩個資料庫的建表檔、名冊窗口、`member-kit` 的 `roster.ts`、`unit-id.ts`。
2. 進行中：登入。

## 決定過什麼
- **人**：會員和人名簿同一張 `persons`（`registered`）。三種身分 `kind` 由資料庫自己算（`identity`＋`passed`），程式不能寫，才不會有一處忘了改。
- **獎銜、編號**放在直銷權 `dists`，夫妻兩個人指到同一筆，不用同步；「各自維持」才用 `persons.rank_own`。單身的人 `dist`＝自己的會員編號，綁成夫妻時新開一筆，解除就指回原本那一筆，獎銜自然退回。
- **上手** `uplines`：`linked` 確定是誰、`text` 只有文字（`target_id` 有值＝寫法一樣先當他，還沒有人按過對）。
- **搜尋**：名字拆成後半段存進 `person_parts`，打一部分的字也用得到索引。
- **登入的正本** `logins` 一張裝四種（新的、舊 App 憑證、共用登入、會員中心網頁），登出全部只要一句。
- **兩個資料庫一起改**：先寫保險箱（同一批放 `outbox`），再寫名冊（同一批留 `applied`），最後刪掉 `outbox`。
- 單位編號公式 `unitId(kind, 名字)`：公式不可以再改（測試有存一個答案）。
- 帶人的名單（team 的 down、all）：本人或配偶白金以上才給，窗口就擋好了。

## 動到的共用檔案
- `packages/shared/src/member.ts`：`Badge` 加 `display`（獎章要顯示多寬）。
- `packages/member-kit/src/types.ts`：`Roster` 加 `people`；事件加 `notice`。`fake.ts` 補 `people`。
- `packages/devkit/src/d1.ts`：抓「掃整張表」的規則修正兩個誤報（表名被截掉最後一個字、WITH 自己取的名字）。

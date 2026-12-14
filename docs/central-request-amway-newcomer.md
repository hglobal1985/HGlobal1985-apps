# 給中央會員系統 AI 的指令（安麗新朋友、不知道、如何得知此 App，杜杜龍 2026-12-14）

請先抓最新 main，照 AGENTS.md 的平台規範做（寫進串接指令包、升 HANDOFF_VERSION、更新 docs/integration-guide.md 與測試摘要）。欄位代碼若有更合適的命名可以調整，但請在串接指令裡寫清楚最後的代碼。

## 1. 「非 Amway 會員」改名「非安麗會員」
- `field-definitions` 的 `non_amway_label` 改成「非安麗會員」；中央自己的會員中心頁也一起改。行為不變。

## 2. 新增 Amway 欄位「安麗新朋友」 `amway_newcomer`
- 布林值（true＝安麗新朋友），預設 false。讀 `GET /v1/me/amway` 的 `fields.amway_newcomer`（amway.read），寫 `PUT /v1/me/amway/fields/amway_newcomer`，body `{"value": true|false}`（amway.write）。
- 只有「Amway 會員」才有意義：勾了「非安麗會員」時這欄隱藏、存成 false。
- **勾了 true 時，必填規則改成只有**：加入安麗年份 `join_date`、上手白金 `upline_platinum`、上手鑽石 `upline_diamond`、系統 `education_system`、中心 `education_center`、如何得知此 App `app_referral`（見第 4 點）。獎銜 `rank`、職稱、會後會小組白金領導人 `after_meeting_group` 等其他欄位**不必填、畫面隱藏**（已經有值的保留不刪）。
- 獎銜沒填不要擋「已完成資料」判斷；中央的必填檢查與「資料不完整」提醒也照這個規則。

## 3. 四個欄位新增專用值「不知道」
- 適用：`upline_platinum`、`upline_diamond`、`education_system`、`education_center`。
- 存法同「無」：value 直接送文字 `"不知道"`；算已填寫；**不收進關聯詞、不出現在建議清單**。
- `education_center`：系統是「不知道」時，中心也可以選中央的中心清單或「不知道」（不要回 `center_requires_hglobal`）。中心選「不知道」不需要人工審核。
- 行動大學只在 `amway_newcomer = true` 時顯示「不知道」，並把「無／同上」藏起來；沒勾新朋友時維持「無／同上」。中央請兩種值都接受。

## 4. 新增欄位「如何得知此 App？」
- `app_referral`：單選代碼 `friend`（朋友介紹）、`line_group`（Line群組）、`hglobal_site`（寰宇官網）、`app_store`（App Store）、`play_store`（Play 商店）；null＝未填。選項名稱放在 `field-definitions`（App 依定義顯示，不寫死）。
- `app_referral_detail`：文字、最長 50 字、不審核。只有 `friend`／`line_group` 才用：
  - `friend` → 欄位名稱「哪一位朋友介紹？」，建議清單＝**和上手白金一樣**：先列已註冊的會員名字，再接關聯詞池 `app_referral_friend`。
  - `line_group` → 欄位名稱「哪一個line群組看到？」，關聯詞池 `app_referral_line_group`。
  - 換成其他選項時清空 detail。
- 兩個關聯詞池要能用 `GET /v1/vocab/suggestions?pool=app_referral_friend|app_referral_line_group` 查，後台「關聯詞」頁可管理。
- 讀寫：放在 Amway 欄位最方便（`GET /v1/me/amway` 的 `fields.app_referral`／`fields.app_referral_detail`，`PUT /v1/me/amway/fields/app_referral`、`/app_referral_detail`）；若中央認為放一般個人資料更合適，請寫明路徑。
- 這兩欄記的是「這位會員從哪裡知道 App」，全生態系共用一份（不是只有行動大學）。

## 5. 代改與讀別人
- 協助窗口代改 `PUT /v1/eligibility/members/<id>/profile` 與超級管理員代改，也請開放 `amway_newcomer`、`app_referral`、`app_referral_detail`，以及四個欄位的「不知道」。
- `members/lookup` 的 fields 也帶出這三個新欄位（杜杜龍在平台設定勾選才回）。
- 第 3、4 點的值請在後台會員列表看得到，方便杜杜龍統計新朋友從哪裡來。

## 6. 中央自己的會員中心頁
- 照同樣規則加「安麗新朋友」勾選、「不知道」、「如何得知此 App？」。

行動大學會在中央上線後依串接指令做畫面（C 款設計：分段「基本資料／帶我認識安麗的人／我怎麼找到這個 App」，3×2 大方塊單選，選了其他變超淡，朋友／Line 群組的輸入框浮在上層蓋住第二排方塊）。

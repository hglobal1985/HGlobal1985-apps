# 請中央開放：非安麗會員也能存「如何得知此 App？」

（行動大學 2026-12-14 提出，杜杜龍請貼給中央會員系統的 AI）

## 需求
杜杜龍決定「如何得知此 App？」是固定欄位，跟職稱一樣：安麗會員、非安麗會員、安麗新朋友三種狀態都要能填。

目前 `app_referral`、`app_referral_detail` 放在 Amway 欄位底下（`PUT /v1/me/amway/fields/…`），會員勾了「非安麗會員」（Amway 停用）時，中央會回 `403 amway_disabled`，所以非安麗會員存不進去。

## 請中央調整（擇一，由中央決定）
1. `app_referral`、`app_referral_detail` 不受 Amway 停用限制：非安麗會員照樣可以用 `PUT /v1/me/amway/fields/app_referral`、`…/app_referral_detail` 寫入與讀取；代填 `PUT /v1/eligibility/members/<id>/profile` 也一樣。
2. 或把這兩個欄位搬到一般會員欄位（非 Amway），並在串接指令寫明新網址，行動大學照新版改。

## 不變的部分
- 選項、補充問句、建議詞庫仍由 field-definitions 提供，行動大學不自己定義。
- 行動大學不保存這兩個欄位，只即時讀寫中央。

做完請更新串接指令版本號，並在「六、已串接 App 的更新檢查清單」寫一條，行動大學會照著補。

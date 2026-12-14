# 給中央會員系統的請求：切換身份時 Amway 欄位一律保留（杜杜龍 2026-12-14）

（以下整段可直接貼給中央會員系統的 AI）

杜杜龍 2026-12-14 永久規定：會員在三種身份之間切換（安麗事業經營者＝Amway 開著、安麗會員消費者＝amway_newcomer true、非安麗會員＝Amway 關閉），**已經填過、或曾經填過的資料都要保留**；就算在欄位較少的身份按了儲存，之後切回欄位較多的身份，資料要自動回來。

行動大學這邊已經做到：切到欄位較少的身份時，被隱藏的欄位一律不送出（不會送 null 或空字串去清空）。要請中央確認並保證以下三點，有任何一點目前不是這樣，請改成這樣：

1. `PUT /v1/me/amway/enabled {"enabled": false}`（改成非安麗會員）**不清除**任何 Amway 欄位的值（rank、education_system、education_center、upline_platinum、upline_diamond、after_meeting_group、join_date、member_number、app_referral、app_referral_detail）；之後 `{"enabled": true}` 時 `GET /v1/me/amway` 要回原本的值。
2. `amway_newcomer` 改成 true（安麗會員消費者）時，rank、after_meeting_group、member_number 這些隱藏欄位的值保留（串接指令 2026-12-14.1 已寫「已經存的值保留」，請確認實作一致）；改回 false 時照原值顯示。
3. 協助窗口／超級管理員代改（`PUT /v1/eligibility/members/<id>/profile`）切換 amway_newcomer 時同上，不清除其他欄位。

請回覆：目前實作是否已符合（三點各自回答），若有修改請在串接指令加一條並升版本號。

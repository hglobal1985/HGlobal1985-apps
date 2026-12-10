-- 會員編號是不是會員自己輸入的（杜杜龍 2026-12-10：「認識他」頁只顯示會員自己輸入的編號，不顯示系統自動產生的）。
-- 中央只有本人讀得到 member_number.customized，所以本人用行動大學時記下來：1＝自己輸入的、0＝系統產生或沒開 Amway 專區、NULL＝還不知道（不顯示）。
-- 只存是／否，不存編號本身。
ALTER TABLE member_profiles ADD COLUMN number_own INTEGER;

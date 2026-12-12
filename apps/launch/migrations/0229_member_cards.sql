-- 個人名片（杜杜龍 2026-12-12）：會員自己編排、放在個人頁（/TW9475831）最上面的內容。
-- intro＝自我介紹；links＝聯絡連結（JSON：[{label,url}]，會員自己決定公開的連結，不存電話、信箱等會員中心資料）；
-- lists＝主推清單（JSON：我的清單編號）；courses＝主推課程（JSON：課程編號）。
CREATE TABLE member_cards (
  member_sub TEXT PRIMARY KEY,
  intro TEXT NOT NULL DEFAULT '',
  links TEXT NOT NULL DEFAULT '[]',
  lists TEXT NOT NULL DEFAULT '[]',
  courses TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

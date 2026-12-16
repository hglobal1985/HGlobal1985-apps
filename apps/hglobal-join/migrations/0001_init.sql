-- 寰宇點餐系統 hglobal-join（杜杜龍 2026-12-16）：從 Google 試算表版移植，一開始就支援多場活動。
CREATE TABLE events (
  id TEXT PRIMARY KEY,                 -- 網址代號，例如 pgc-1215（/e/pgc-1215）
  title TEXT NOT NULL,
  config TEXT NOT NULL,                -- JSON：日期文字、地點、地址、交通、菜單與價格、子選項、升級套餐與飲品、服務費比例（見 src/event.ts）
  closed INTEGER NOT NULL DEFAULT 0,   -- 1＝管理員已關閉點餐
  notice TEXT NOT NULL DEFAULT '',     -- 關閉點餐時最上方的公告
  starts_at TEXT NOT NULL DEFAULT '',  -- 活動開始時間（排序、首頁顯示哪一場）
  hidden INTEGER NOT NULL DEFAULT 0,   -- 1＝不在首頁出現（網址仍可開）
  deleted_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  device_id TEXT NOT NULL DEFAULT '',  -- 沒登入時用裝置記憶（和舊版一樣）
  member_sub TEXT,                     -- 中央會員編號（登入後點的、或登入後從這台裝置歸過來的）
  name TEXT NOT NULL,
  referrer TEXT NOT NULL DEFAULT '',   -- 介紹人；勾「無」存「無」
  dish_id TEXT NOT NULL,
  dish_name TEXT NOT NULL,             -- 下單當下的餐點名稱（不含括弧備註）
  price INTEGER NOT NULL,
  choice TEXT NOT NULL DEFAULT '',     -- 餐點的子選項（例如高湯：葷／純素）
  upgrade INTEGER NOT NULL DEFAULT 0,
  upgrade_price INTEGER NOT NULL DEFAULT 0,
  drink TEXT NOT NULL DEFAULT '',
  fee INTEGER NOT NULL DEFAULT 0,      -- 服務費
  total INTEGER NOT NULL DEFAULT 0,    -- 合計（含服務費）
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,                  -- 刪除／清空先做記號，10 分鐘內可復原
  deleted_by TEXT
);
CREATE INDEX orders_event ON orders(event_id, deleted_at, created_at);
CREATE INDEX orders_member ON orders(member_sub);
CREATE INDEX orders_device ON orders(device_id);

-- 示範活動：舊版 12/15 那一場的設定
INSERT INTO events (id, title, config, closed, notice, starts_at, hidden, created_at, updated_at) VALUES (
  'pgc-1215',
  '新竹PGC試營運 球敘晚餐交流',
  '{"dateText":"12/15 (二) 17:30","place":"奕家親餐廳 2F","address":"竹北市新泰路122號（竹北火車站斜對面）","transport":"可停火車站停車場・球場開車 15~20 分鐘抵達","serviceRate":0.1,"menu":[{"id":"dish-1","name":"三杯杏鮑菇","note":"素食可","price":280,"choice":{"title":"三杯杏鮑菇的高湯選擇","options":["葷","純素"]}},{"id":"dish-2","name":"小卷米粉湯","price":330},{"id":"dish-3","name":"素紅燒牛肉麵","note":"五辛素","price":360},{"id":"dish-4","name":"西京燒鮭魚","note":"健管可","price":390}],"upgrade":{"enabled":true,"price":120,"title":"是否升級套餐？","desc":"精緻蛋糕＋飲品","tag":"套餐","drinkTitle":"選擇套餐飲品","drinks":["熱美式咖啡","冰美式咖啡","熱白桃烏龍","冰白桃烏龍","冰柳橙汁","熱甘草菊花茶"]}}',
  0, '', '2026-12-15T17:30', 0, 1765790000000, 1765790000000
);

-- 中央 webhook 去重
CREATE TABLE webhook_events (id TEXT PRIMARY KEY, received_at INTEGER NOT NULL DEFAULT (unixepoch()));

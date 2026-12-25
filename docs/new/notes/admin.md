# 後台（幫手 4，資料表 0300～0399）：做到哪、決定過什麼

> 清單在 `docs/new/list/3-後台.md`（做好的有打勾；`node --no-warnings tools/check-list.mjs --left 3` 看還剩哪些）。

## 全站統計（`/admin/stats`）
- **怎麼記**：前台 `apps/app/src/features/stats/track.web.ts` 停在一頁超過 1.2 秒才算，存著 15 秒送一批到 `POST /api/v3/track`；播教材由伺服器的 `/lessons/:id/played` 自己記。只記「哪一種頁、哪一個」，聊天室、檔案、邀請碼的編號不記。
- **存在哪**（events 庫）：`views`（那一天、這個人、這一頁）、`visits`（那一天、那一小時、裝置、從哪裡來、國家）、`first_days`（第一次來的那天）、`stat_days`（每天每種數字，凌晨 00:20 算好；`day` 空白＝到現在一共）、`own_devices`（杜杜龍自己的裝置）。
- **打開頁面很快的原因**：舊的日子讀 `stat_days`，只有今天現數。第一次跑會往回補 400 天。
- **杜杜龍自己的不算**：登入超級管理員、這個瀏覽器登入過、或裝置特徵＋網路都對得上（只存網路的雜湊）。登入的是別人時一定算別人的。
- **改做法**：舊的「統計分析」要去問 Mux 和 Cloudflare（常常連不上、等很久），新的全部用自己記的；Mux 分鐘數、Cloudflare 用量在「雲端花費」，錯誤在「網站健康」。
- 短影音成效在 `/admin/reels-stats`；報名統計在 `/admin/reg-stats`（走那一區）。

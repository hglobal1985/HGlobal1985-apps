/**
 * 相簿照片編號是不是「真的 cover_media 照片」（杜杜龍 2026-12-09 回報：相簿課表圖按驚嘆號出現「找不到這個 API」）。
 * 相簿裡有些照片不是 cover_media，而是別的資料借相簿顯示，編號帶前綴（例如中心課表 `schedule:中心:2026-09`）；
 * 這種編號不能拿去呼叫 `/cover-media/{id}/…`（圖片資訊、瀏覽數、能不能刪），圖片資訊改用網址裡的儲存檔名查（`/image-info?k=`）。
 */
export const isMediaId = (id?: string | null): id is string => !!id && /^[\w-]{1,40}$/.test(id);

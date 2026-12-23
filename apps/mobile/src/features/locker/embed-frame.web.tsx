/**
 * Facebook／Instagram 影片的官方嵌入播放器（杜杜龍 2026-12-18）：在站內直接播放，不離開 App。
 * 只放官方的嵌入頁（網址由伺服器組好，限定 facebook.com／instagram.com；影片來源測試頁另外用乾淨世界、Odysee、YouTube、Google 雲端硬碟的官方嵌入頁），不經過任何第三方服務。
 */
export function EmbedFrame({ url, title }: { url: string; title: string }) {
  if (!/^https:\/\/(www\.(facebook|instagram)\.com\/|www\.ganjingworld\.com\/embed\/|odysee\.com\/\$\/embed\/|www\.youtube\.com\/embed\/|drive\.google\.com\/file\/d\/[\w-]+\/preview)/.test(url)) return null;
  return <iframe src={url} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write" allowFullScreen scrolling="no" referrerPolicy="strict-origin-when-cross-origin" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0, backgroundColor: "#000" }} />;
}

/** 相簿裡的短片（網頁版）：瀏覽器自己的播放器，打開就播，換張就停。 */
export function Clip({ src, poster, label }: { src: string; poster?: string; label?: string }) {
  return <video src={src} poster={poster} aria-label={label} controls autoPlay playsInline loop style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", background: "black" }} />;
}

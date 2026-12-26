/** 影片擷取一格當縮圖（最長邊 640 的 JPEG）；這支手機放不出來的格式回 null，伺服器會再想辦法。 */
const SIDE = 640;
export async function frameOf(file: Blob): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  Object.assign(v, { muted: true, playsInline: true, preload: "auto", src: url });
  const until = (name: string, ms: number) =>
    new Promise<boolean>((ok) => {
      v.addEventListener(name, () => ok(true), { once: true });
      v.addEventListener("error", () => ok(false), { once: true });
      setTimeout(() => ok(false), ms);
    });
  try {
    if (!(await until("loadeddata", 8000)) || !v.videoWidth) return null;
    // 第一格常常是黑的：往後一點點。
    const at = until("seeked", 5000);
    v.currentTime = Math.min(1, (v.duration || 2) / 3);
    if (!(await at)) return null;
    const by = Math.min(1, SIDE / Math.max(v.videoWidth, v.videoHeight));
    const box = Object.assign(document.createElement("canvas"), { width: Math.round(v.videoWidth * by), height: Math.round(v.videoHeight * by) });
    box.getContext("2d")!.drawImage(v, 0, 0, box.width, box.height);
    return await new Promise((ok) => box.toBlob(ok, "image/jpeg", 0.8));
  } finally {
    v.removeAttribute("src");
    v.load();
    URL.revokeObjectURL(url);
  }
}

/** 聊天室「＋」：開手機／電腦的選檔案畫面（照片、影片、任何檔案都可以，一次可選好幾個）。取消＝空陣列。 */
export const chatPickSupported = true;
/** accept：只顯示某些種類（例："image/*,video/*"＝只挑照片影片）；沒給＝任何檔案。 */
export function pickChatFiles(accept?: string): Promise<File[]> {
  return new Promise((resolve) => {
    const el = document.createElement("input");
    el.type = "file";
    el.multiple = true;
    if (accept) el.accept = accept;
    el.style.display = "none";
    let done = false;
    const finish = (files: File[]) => {
      if (done) return;
      done = true;
      el.remove();
      resolve(files);
    };
    el.onchange = () => finish(Array.from(el.files ?? []).slice(0, 10));
    el.addEventListener("cancel", () => finish([]));
    document.body.appendChild(el);
    el.click();
  });
}

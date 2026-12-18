/** 聊天室「＋」：開手機／電腦的選檔案畫面（照片、影片、任何檔案都可以，一次可選好幾個）。取消＝空陣列。 */
export const chatPickSupported = true;
export function pickChatFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const el = document.createElement("input");
    el.type = "file";
    el.multiple = true;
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

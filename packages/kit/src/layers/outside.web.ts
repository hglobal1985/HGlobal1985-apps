/** 打開別的 App：信箱、電話、LINE（網頁版）。直接換過去就好，瀏覽器會叫出那個 App，這一頁還留著。 */
export function openApp(url: string): void {
  location.href = url;
}

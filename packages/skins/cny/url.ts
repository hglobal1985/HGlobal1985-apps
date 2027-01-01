/** 小圖放進樣式裡（拿掉只有網頁裡才有用的記號；只換掉一定要換的字，小一點）。 */
export const picUrl = (svg: string): string => `url("data:image/svg+xml,${svg.replace(/ (?:style|class|data-x)="[^"]*"/g, "").replace(/[%#<>"]/g, encodeURIComponent)}")`;

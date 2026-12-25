/** 哪些頁不放背景音樂：短影音（自己有聲音）、聊天室裡、管理中心和編輯課程（在工作）、分享進來的第一個畫面、聽課模式。 */
const QUIET = /^\/(?:$|reel(?:\/|$)|chat\/[^/]|admin(?:\/|$)|studio(?:\/|$)|gate(?:\/|$)|listen(?:\/|$))/;
export const isQuiet = (path: string): boolean => QUIET.test(path);

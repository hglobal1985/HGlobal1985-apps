/**
 * 哪些頁不放背景音樂：短影音（自己有聲音）、分享進來的第一個畫面、聽課模式。
 * 其他每一頁都要一直播，聊天和管理中心也是（杜杜龍 2026-12-27：「也要持續的播放，不能停」）；有人在出聲、在收音時才讓開。
 */
const QUIET = /^\/(?:$|reel(?:\/|$)|gate(?:\/|$)|listen(?:\/|$))/;
export const isQuiet = (path: string): boolean => QUIET.test(path);

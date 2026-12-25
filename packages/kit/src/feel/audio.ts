/** 全站共用的發聲器：手機 App 版沒有（網頁版見 audio.web.ts）。 */
export const audio = (): AudioContext | null => null;
export const keepAwake = (_on: boolean): void => undefined;

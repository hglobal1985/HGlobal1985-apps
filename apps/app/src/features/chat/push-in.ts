/** 手機通知和畫面的溝通（手機 App 版由系統處理）。網頁版見 push-in.web.ts。 */
export type PushIn = { open: (link: string) => void; fresh: () => void; nowRoom: () => string | null };
export const listenPush = (_: PushIn): (() => void) => () => undefined;
export const closePush = (_idOrLink: string): void => undefined;
/** 正在全螢幕看影片：不要在畫面上跳東西。 */
export const busyScreen = (): boolean => false;

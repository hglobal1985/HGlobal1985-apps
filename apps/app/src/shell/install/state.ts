/** 加到手機主畫面（手機 App 版：本來就是 App，不用裝）。網頁版見 state.web.ts，兩邊的名字要一樣。 */
export const isIos = (): boolean => false;
export const isIpad = (): boolean => false;
export const deviceNoun = (): "手機" | "平板" => "手機";
/** 要不要請他安裝。 */
export const useCanInstall = (): boolean => false;
export type Installed = "done" | "no" | "teach";
export const install = (): Promise<Installed> => Promise.resolve("no");
export const saidInstalled = (): void => undefined;

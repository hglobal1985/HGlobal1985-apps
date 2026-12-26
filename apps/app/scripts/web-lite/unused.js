/** 換頁套件裡我們沒有用到的功能：資料載入器、伺服器先畫頁、轉址表、設定寫法檢查。只留名字，讓引用它的檔照樣打得開。 */
export const useLoaderData = () => undefined;
export const ServerContainer = ({ children }) => children;
/** 舊網址換新網址由我們自己做（packages/shared/src/routes.ts），這裡原樣還給它。 */
export const applyRedirects = (url) => url;
export const convertRedirect = (path) => path;
export const mergeVariablesWithPath = (path) => path;
export const getRedirectModule = () => ({ default: () => null });
export const validatePathConfig = () => undefined;
export const checkSerializable = () => ({ serializable: true });
export const fonts = { regular: {}, medium: {}, bold: {}, heavy: {} };
export class MetroServerError extends Error {}
export class ReactServerError extends Error {}
export class NetworkError extends Error {}
/** 只有把網頁塞在手機 App 裡的寫法才需要通知外面；回 false＝照一般的做。 */
const no = () => false;
export { no as emitDomDismiss, no as emitDomDismissAll, no as emitDomGoBack, no as emitDomLinkEvent, no as emitDomSetParams };

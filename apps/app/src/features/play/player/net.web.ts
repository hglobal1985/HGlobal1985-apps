/** 手機現在是不是沒有網路（瀏覽器自己知道的）。 */
export const offline = (): boolean => navigator.onLine === false;

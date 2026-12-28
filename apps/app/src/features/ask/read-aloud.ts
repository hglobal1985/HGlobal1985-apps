/** 「聽回答」：App 版還沒有接手機的聲音，先顯示不能用；網頁版在 read-aloud.web.ts。 */
export const canRead = (): boolean => false;
export const stopReading = (): void => undefined;
export const readAloud = (_id: string, _text: string): void => undefined;
export const useReading = (_id: string): boolean => false;
export const useAnyReading = (): boolean => false;

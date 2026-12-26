/** 看過的內容存一份在手機裡：網頁版是 shelf.web.ts。手機 App 版等上架時再做（App 本來就不會因為沒網路打不開）。 */
export type Kept = { data: unknown; same: boolean };
export const keep = (_path: string, _who: string, _data: unknown): void => undefined;
export const kept = async (_path: string, _who: string): Promise<Kept | null> => null;
export const unkeep = (_path: string): void => undefined;
export const clearKept = (): void => undefined;
export const keepDoc = async (_id: string, _who: string, _url: string, _size: number): Promise<void> => undefined;
export const keptDoc = async (_id: string, _who: string): Promise<string | null> => null;

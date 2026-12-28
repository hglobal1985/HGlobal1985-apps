/** 從截圖找到行動條碼、裁下來（手機 App 版還不能讀圖）。網頁版是 read-qr.web.ts。 */
export type Area = { x: number; y: number; w: number };
export const findQr = async (_: Blob): Promise<{ text: string; area: Area } | null> => null;
export const cutQr = async (_: Blob, __: Area | null): Promise<string | null> => null;
export const textIn = async (_: string): Promise<string> => "";

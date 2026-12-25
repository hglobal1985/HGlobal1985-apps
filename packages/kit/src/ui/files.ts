/** 選照片、選檔案（手機 App 版：包 App 時再接上系統的相簿）。網頁版是 files.web.ts。 */
export type Picked = { file: Blob; name: string; type: string; size: number; width?: number; height?: number; /** 先給畫面預覽用的網址；用完呼叫 forget()。 */ uri: string; forget: () => void };
export type PickOptions = { many?: boolean; /** 接受哪些檔案，例如 ".pdf,.pptx" 或 "video/*"。 */ accept?: string; /** 直接開相機。 */ camera?: boolean };
export const pickFiles = async (_: PickOptions = {}): Promise<Picked[]> => [];
export const pickImages = async (_: Omit<PickOptions, "accept"> & { max?: number } = {}): Promise<Picked[]> => [];
/** 把圖片縮小再上傳；max＝最長邊幾點。 */
export const shrinkImage = async (file: Blob, _opt: { max?: number; quality?: number } = {}): Promise<{ file: Blob; width: number; height: number }> => ({ file, width: 0, height: 0 });

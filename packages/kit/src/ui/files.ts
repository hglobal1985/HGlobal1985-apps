/** 選照片、選檔案（手機 App 版：包 App 時再接上系統的相簿）。網頁版是 files.web.ts。 */
export type Picked = { file: Blob; name: string; type: string; size: number; width?: number; height?: number; /** 縮小之前的開頭一段：拍攝日期縮小以後就不見了，要從這裡讀。 */ raw?: Blob; /** 先給畫面預覽用的網址；用完呼叫 forget()。 */ uri: string; forget: () => void };
export type PickOptions = { many?: boolean; /** 接受哪些檔案，例如 ".pdf,.pptx" 或 "video/*"。 */ accept?: string; /** 直接開相機；front＝先開前鏡頭（拍自己）。 */ camera?: boolean | "front" };
export const pickFiles = async (_: PickOptions = {}): Promise<Picked[]> => [];
export const pickImages = async (_: Omit<PickOptions, "accept"> & { max?: number } = {}): Promise<Picked[]> => [];
/** 剪圖的框：x、y＝左上角，w＝寬度佔整張的幾成（0～1）；高度由比例算出來。 */
export type CropBox = { x: number; y: number; w: number };
export type Cropped = { file: Blob; width: number; height: number };
/** 從一張圖剪出一塊；box 給 null＝整張放進去，旁邊用同一張圖的模糊版墊著。 */
export const cropImage = async (_uri: string, _box: CropBox | null, _opt: { ratio?: number; max?: number; quality?: number } = {}): Promise<Cropped> => Promise.reject(new Error("這個版本還不能剪圖，請用網頁版"));
/** 把圖片縮小再上傳；max＝最長邊幾點。 */
export const shrinkImage = async (file: Blob, _opt: { max?: number; quality?: number } = {}): Promise<{ file: Blob; width: number; height: number }> => ({ file, width: 0, height: 0 });
/** 讀出一張圖每一點的顏色和透明度（量獎章用）；打不開回 null。 */
export const readPixels = async (_file: Blob): Promise<{ width: number; height: number; data: Uint8ClampedArray } | null> => null;

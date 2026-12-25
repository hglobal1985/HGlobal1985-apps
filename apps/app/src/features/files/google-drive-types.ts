import type { Picked } from "@kit/ui";

/** 從 Google 雲端硬碟挑到的一個檔案；get 才真的下載（一個一個來，不會一次全部塞進手機）。 */
export type CloudFile = { name: string; get: (o: { onProgress?: (ratio: number) => void; signal?: AbortSignal }) => Promise<Picked> };
export type PickerKeys = { client: string; key: string; app: string };

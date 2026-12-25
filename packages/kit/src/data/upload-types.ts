export type UploadOptions = {
  /** 0～1。 */
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  method?: "POST" | "PUT";
};

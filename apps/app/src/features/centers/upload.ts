/** 中心頁上面的＋：上傳活動海報，或中心的照片和短片；一次可以選很多個，換到別頁也會繼續傳。 */
import { refresh, withQuery } from "@kit/data";
import type { CenterPage } from "@shared/walk/center.ts";
import { sendShots } from "../albums/send.ts";

export const photosUrl = (url: string, use: "edm" | "cover", album?: string | null): string => withQuery(`${url}/photos/${use}`, { album });
export const addPhotos = (url: string, use: "edm" | "cover", clip?: CenterPage["clip"], album?: string | null): Promise<void> =>
  sendShots({ to: photosUrl(url, use, album), clip: use === "cover" ? clip : undefined, drop: (id) => `${url}/photos/${id}`, fresh: () => refresh(url, "/albums") });

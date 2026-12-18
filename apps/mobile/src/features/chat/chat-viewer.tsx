import { useEffect } from "react";
import type { ChatFile } from "@/api/client";
import { resolveUrl } from "@/api/client";
import { openExternal } from "@/features/locker/locker-util";

/** 手機 App 版：直接交給系統打開（網頁版在 chat-viewer.web.tsx，全螢幕看照片、影片、聽聲音檔）。 */
export function ChatViewer({ file, onClose }: { file: ChatFile; onClose: () => void }) {
  useEffect(() => {
    openExternal(resolveUrl(file.url));
    onClose();
  }, [file, onClose]);
  return null;
}

import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/api/client";
import { coverFrom, remoteSrc } from "@/features/files/file-cover";

/**
 * 分享頁預覽區：還沒有封面的文件，只讀「第一頁」來顯示（杜杜龍 2026-12-19：按「打開文件」之前只要第一張，加快顯示）。
 * - 簡報、Word、Excel、Keynote、Pages、Numbers、OpenOffice：用分段讀取只抓檔案裡附的那張預覽圖（不用整個下載）。
 * - PDF：只畫第一頁。
 * - 做得出來、而且看的人可以管理這個檔案時，順手存成封面，下次（和清單縮圖）就直接秀圖。
 * - 做不出來就顯示 fallback（原本的預覽：簡報／Word 小檔只排版第一頁、或檔案圖示）。
 * LINE 雲頻道和課程檔案下載共用（同一個分享頁 ItemPreview）。
 */
export function FirstPageCover({ id, url, name, mime, bytes, text, save, fallback }: { id: string; url: string; name: string; mime: string; bytes: number; /** 沒附預覽圖時可以畫成文字頁。 */ text: boolean; save: boolean; fallback: ReactNode }) {
  const [st, setSt] = useState<{ src: string | null; done: boolean }>({ src: null, done: false });
  useEffect(() => {
    let dead = false;
    let made: string | null = null;
    setSt({ src: null, done: false });
    coverFrom(remoteSrc(url, bytes), name, mime, url, text).then(
      (info) => {
        if (dead) return;
        if (info.cover) {
          made = URL.createObjectURL(info.cover);
          setSt({ src: made, done: true });
          if (save) {
            void api("PUT", `/locker/items/${id}/thumb?auto=1`, info.cover).catch(() => undefined);
            if (info.pages) void api("PUT", `/locker/items/${id}`, { pages: info.pages }).catch(() => undefined);
          }
        } else setSt({ src: null, done: true });
      },
      () => !dead && setSt({ src: null, done: true }),
    );
    return () => {
      dead = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id, url, name, mime, bytes, text, save]);
  if (st.done && !st.src) return <>{fallback}</>;
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "#2a2d2c", overflow: "hidden", paddingBottom: 76 }}>
      {st.src ? <img src={st.src} alt={name} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", background: "#fff" }} /> : <div style={{ color: "#cfd6d2", font: "15px system-ui, sans-serif" }}>第一頁讀取中…</div>}
    </div>
  );
}

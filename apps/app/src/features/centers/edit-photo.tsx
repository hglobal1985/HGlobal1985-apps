/** 改照片的名稱、活動日期、圖上的字（自動讀錯的時候改這裡，搜尋和排序會跟著變）。 */
import { useState } from "react";
import { api, refresh } from "@kit/data";
import { DateSelect, EditSheet, Field, flashText, Img } from "@kit/ui";
import type { Photo } from "@shared/walk/center.ts";

export default function EditPhoto({ photo, url, onClose }: { photo: Photo; url: string; onClose: () => void }) {
  const [on, setOn] = useState(photo.on);
  const [text, setText] = useState(photo.text);
  const [title, setTitle] = useState(photo.title ?? "");
  const save = async () => {
    await api("PUT", `${url}/photos/${photo.id}`, { on, text, title });
    void refresh(url, "/albums", "/photos");
    flashText("已儲存");
  };
  return (
    <EditSheet title="改名稱、日期和文字" dirty={title !== (photo.title ?? "") || on !== photo.on || text !== photo.text} onSave={save} onClose={onClose}>
      <Img src={photo.pic.src} w={180} ratio={photo.pic.ratio ?? 0.75} radius={10} style={{ alignSelf: "center", width: 150 }} />
      <Field label="名稱" value={title} onChange={setTitle} max={60} clearable placeholder="可以不填" />
      <DateSelect label="活動日期" value={on} onChange={setOn} clearable hint="海報照這個日期排順序" />
      <Field label="圖上的字" value={text} onChange={setText} multiline rows={6} max={4000} hint="打字搜尋時會用到" />
    </EditSheet>
  );
}

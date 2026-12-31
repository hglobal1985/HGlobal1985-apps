/** 改照片的名稱、日期、圖上的字（自動讀錯的時候改這裡，搜尋和排序會跟著變）。日期清空＝回到自動找的那一天。 */
import { useState } from "react";
import { api, refresh } from "@kit/data";
import { DateSelect, EditSheet, Field, flashText, Img } from "@kit/ui";
import type { Photo, PhotoDayBy } from "@shared/walk/center.ts";

const BY: Record<PhotoDayBy, string> = { set: "這是有人自己填的；清空就回到自動找的那一天。", exif: "現在用的是照片原檔的拍攝日期。", read: "現在用的是 AI 從圖上讀到的活動日期。", upload: "圖上和原檔都找不到日期，先用上傳那天。" };

export default function EditPhoto({ photo, url, onClose }: { photo: Photo; url: string; onClose: () => void }) {
  const [on, setOn] = useState(photo.on);
  const [text, setText] = useState(photo.text);
  const [title, setTitle] = useState(photo.title ?? "");
  const save = async () => {
    await api("PUT", `${url}/photos/${photo.id}`, { ...(on !== photo.on ? { on } : {}), text, title });
    void refresh(url, "/albums", "/photos");
    flashText("已儲存");
  };
  return (
    <EditSheet title="改名稱、日期和文字" dirty={title !== (photo.title ?? "") || on !== photo.on || text !== photo.text} onSave={save} onClose={onClose}>
      <Img src={photo.pic.src} w={180} ratio={photo.pic.ratio ?? 0.75} radius={10} style={{ alignSelf: "center", width: 150 }} />
      <Field label="名稱" value={title} onChange={setTitle} max={60} clearable placeholder="可以不填" />
      <DateSelect label="日期" value={on} onChange={setOn} clearable hint={`${photo.dayBy ? BY[photo.dayBy] : ""}照片照這個日期排，最新的在前。`} />
      <Field label="圖上的字" value={text} onChange={setText} multiline rows={6} max={4000} hint="打字搜尋時會用到" />
    </EditSheet>
  );
}

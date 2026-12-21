import { useEffect, useState } from "react";
import { View } from "react-native";
import { shareLink } from "@/lib/share";
import { space } from "@/theme/tokens";
import { itemShareHref } from "./locker-util";
import { lockerShareMedia, resolveUrl, type LockerItem } from "@/api/client";
import { AppText, Button, LoadingLadybug, NoticeBox, shareIconName } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";

/** 是不是文字檔（LINE 傳來的純文字就是存成 .txt）。 */
export const isTextItem = (it: LockerItem) => it.kind === "file" && (it.mime.startsWith("text/plain") || /\.txt$/i.test(it.name));

/** 讀文字檔的內容（上拉面板與檔案頁上半部的預覽共用）；item＝null 就不讀。太長只留前 20 萬字。 */
export function useItemText(item: LockerItem | null): { text: string | null; error: string | null } {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const url = item?.url;
  useEffect(() => {
    if (!url) return;
    let alive = true;
    fetch(resolveUrl(url))
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`讀取失敗（${r.status}）`))))
      .then((t) => alive && setText(t.replace(/^\ufeff/, "").slice(0, 200_000)), (e) => alive && setError((e as Error).message || "讀取失敗"));
    return () => void (alive = false);
  }, [url]);
  return { text, error };
}

/**
 * 文字檔直接在上拉面板看內容（杜杜龍 2026-12-12：不要下載檔案）。內容可以選取、一鍵複製；太長只顯示前 20 萬字。
 */
export function TextViewSheet({ item, onClose }: { item: LockerItem; onClose: () => void }) {
  const { text, error } = useItemText(item);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text ?? "");
      flashText("已複製全文");
    } catch {
      flashText("複製失敗，請長按文字複製");
    }
  };
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline" numberOfLines={2}>
        {item.name.replace(/\.txt$/i, "")}
      </AppText>
      {error ? <NoticeBox tone="warning" text={error} /> : text === null ? <LoadingLadybug /> : (
        <SheetScroll>
          <AppText selectable variant="body" style={{ lineHeight: 26 }}>
            {text}
          </AppText>
        </SheetScroll>
      )}
      {/* 複製全文、分享同一列（杜杜龍 2026-12-12）；分享＝這個檔案的永久連結 /f/編號。 */}
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Button variant="secondary" label="複製全文" icon="copy-outline" disabled={text === null} onPress={() => void copy()} fullWidth />
        </View>
        <View style={{ flex: 1 }}>
          <Button variant="secondary" label="分享" icon={shareIconName()} onPress={() => void shareLink(item.name.replace(/\.txt$/i, ""), itemShareHref(item), undefined, false, lockerShareMedia(item)).then((r) => (r === "copied" ? flashText("已複製連結") : undefined), () => undefined)} fullWidth />
        </View>
      </View>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

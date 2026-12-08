import { useState } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { resolveUrl } from "@/api/client";
import { saveAlbumPos } from "@/lib/album-memory";
import { useBackToClose } from "@/lib/back-close";
import { useThumb } from "@/lib/thumb";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Icon } from "@/ui";
import { DimBackdrop, useDimLayer } from "@/ui/dim-backdrop";

/**
 * 「認識他」頁點頭像彈出的小視窗（杜杜龍 2026-12-08）：上面大圖顯示選中的那張，下面一排是他所有已裁切的大頭照（會員頭像＋人物封面照），點小圖換大圖；
 * 有相簿資料夾就有「到相簿看完整照片」鈕（相簿「人物封面照」裡他的資料夾，放上傳時的原始照片）。點暗處、✕、上一頁、手機返回都會關閉。
 */
export function AvatarPopover({ name, photos, albumFolder, onClose }: { name: string; photos: string[]; albumFolder: string | null; onClose: () => void }) {
  const { c } = useTheme();
  const thumb = useThumb();
  const { width } = useWindowDimensions();
  const [sel, setSel] = useState(0);
  useBackToClose(onClose);
  useDimLayer();
  const w = Math.min(360, width - space.lg * 2);
  const big = Math.min(220, w - space.lg * 2);
  const small = 56;
  const toAlbum = () => {
    if (!albumFolder) return;
    saveAlbumPos({ group: "person", folder: albumFolder, photo: null, mode: "library" });
    onClose();
    setTimeout(() => router.push("/album"), 60); // 等上一頁攔截先退掉多記的那筆紀錄
  };
  const cur = photos[sel] ?? photos[0];
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="關閉">
        <DimBackdrop style={StyleSheet.absoluteFill} />
      </Pressable>
      <View style={styles.center} pointerEvents="box-none">
        <View style={[styles.card, { width, maxWidth: w, backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.head}>
            <AppText variant="headline" numberOfLines={1} style={{ flex: 1 }}>
              {name}的大頭照（{photos.length}）
            </AppText>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="關閉" hitSlop={10} style={styles.x}>
              <Icon name="close" size={26} color={c.textMuted} />
            </Pressable>
          </View>
          {cur ? <Image source={{ uri: resolveUrl(thumb(cur, big)) }} style={{ width: big, height: big, borderRadius: big / 2, alignSelf: "center", backgroundColor: c.surfaceMuted }} accessibilityLabel={`${name}的大頭照`} /> : null}
          {photos.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: 2, paddingVertical: 4 }}>
              {photos.map((u, i) => (
                <Pressable key={u} onPress={() => setSel(i)} accessibilityRole="button" accessibilityLabel={`第${i + 1}張`} style={{ borderRadius: small / 2 + 3, borderWidth: 3, borderColor: i === sel ? c.accent : "transparent" }}>
                  <Image source={{ uri: resolveUrl(thumb(u, small)) }} style={{ width: small, height: small, borderRadius: small / 2, backgroundColor: c.surfaceMuted }} />
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          {albumFolder ? (
            <Button label="到相簿看完整照片" onPress={toAlbum} icon="images-outline" fullWidth />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", padding: space.lg },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: space.lg, gap: space.md },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm },
  x: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", marginRight: -space.sm },
});

import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { apiBlob, api } from "@/api/client";
import { confirmDanger } from "@/features/confirm";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, EmptyState, LoadingView, Screen } from "@/ui";
import { Icon } from "@/ui/icon";
import { flashText } from "@/ui/flash-notice";

type Unused = { key: string; label: string; size: number; uploadedAt: string | null };

/** 沒人在用的圖片預覽（一般公開網址只服務使用中的檔案，超級管理員另外讀）。 */
function Thumb({ fileKey }: { fileKey: string }) {
  const { c } = useTheme();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    let dead = false;
    apiBlob(`/admin/cover-library/file?k=${encodeURIComponent(fileKey)}`)
      .then((b) => {
        if (dead || typeof URL === "undefined") return;
        url = URL.createObjectURL(b);
        setSrc(url);
      })
      .catch(() => undefined);
    return () => {
      dead = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [fileKey]);
  return <View style={[styles.thumb, { backgroundColor: c.surface }]}>{src ? <Image source={{ uri: src }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}</View>;
}

const mb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

/**
 * 設定 › 沒人在用的圖（超級管理員；杜杜龍 2026-12-20 相簿改唯讀時同意的建議）：
 * 雲端儲存裡的封面、EDM、相簿照片、中心課表，資料庫沒有任何地方引用的列在這裡，可以永久刪除（要打字 ok）。
 * 判斷「有沒有在用」只看 cover-library.ts 的 usedImageKeys（含 cover_media、center_schedules），刪除前伺服器會再確認一次。
 */
export default function UnusedImagesScreen() {
  const { member } = useSession();
  const { c } = useTheme();
  const ok = canUseSuperPage(member, "admin/unused-images");
  const { data, loading, reload } = useApi<{ unused: Unused[]; unusedTotal: number }>(ok ? "/admin/cover-library" : null);
  const [gone, setGone] = useState<Set<string>>(new Set());
  if (!ok)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以看沒人在用的圖" />
      </Screen>
    );
  if (loading && !data) return <LoadingView />;
  const items = (data?.unused ?? []).filter((x) => !gone.has(x.key));
  const remove = async (x: Unused) => {
    if (!(await confirmDanger("永久刪除這張圖？", `${x.label}（${mb(x.size)}）會從雲端儲存真的刪掉，刪了就救不回來。`, "永久刪除"))) return;
    try {
      await api("DELETE", `/admin/cover-library?k=${encodeURIComponent(x.key)}`);
      setGone((s) => new Set(s).add(x.key));
      flashText("已刪除");
    } catch (e) {
      flashText(e instanceof Error ? e.message : "刪除失敗");
      reload();
    }
  };
  return (
    <Screen header={false}>
      <AppText variant="caption" tone="muted">
        雲端儲存裡的封面、EDM、相簿照片、中心課表，已經沒有任何課程、中心、系列或相簿在用的圖片。確定不要了可以永久刪除，省空間。共 {data?.unusedTotal ?? 0} 張（最多列 300 張，新的在前）。
      </AppText>
      {items.length ? (
        <View style={styles.grid}>
          {items.map((x) => (
            <View key={x.key} style={[styles.cell, { borderColor: c.border }]}>
              <Thumb fileKey={x.key} />
              <AppText variant="caption" numberOfLines={1}>{x.label}</AppText>
              <AppText variant="caption" tone="muted" numberOfLines={1}>{`${mb(x.size)}${x.uploadedAt ? ` · ${x.uploadedAt.slice(0, 10)}` : ""}`}</AppText>
              <Pressable accessibilityRole="button" accessibilityLabel="永久刪除" onPress={() => void remove(x)} style={[styles.del, { borderColor: c.danger }]}>
                <Icon name="trash-outline" size={18} color={c.danger} />
                <AppText variant="caption" style={{ color: c.danger, fontWeight: "700" }}>永久刪除</AppText>
              </Pressable>
            </View>
          ))}
        </View>
      ) : (
        <EmptyState icon="checkmark-circle-outline" title="目前沒有沒人在用的圖" />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  cell: { width: "48%", gap: 4, padding: space.xs, borderWidth: 1, borderRadius: radius.md },
  thumb: { width: "100%", aspectRatio: 1, borderRadius: radius.sm, overflow: "hidden" },
  del: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, minHeight: 44, borderWidth: 1.5, borderRadius: radius.md },
});

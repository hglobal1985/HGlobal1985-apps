import { useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { api, FEATURE_FLAG_MODES, type FeatureFlagMode, type FeatureFlagRow } from "@/api/client";
import { refreshFeatures } from "@/features/flags/use-feature";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, EmptyState, ErrorView, Fold, LoadingView, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { SegmentTabs } from "@/ui/segment-tabs";

type PreviewInfo = { preview: { id: string; sha: string; branch: string; note: string; at: string } | null };
const PREVIEW_URL = "https://learn.hglobal1985.com/preview";
const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/**
 * 設定 › 預覽版與功能開關（超級管理員，杜杜龍 2026-12-13）：
 * ① 預覽版：試做中的版本，只有打開固定網址 /preview 的手機看得到，一般使用者不受影響（原理見 apps/launch/src/preview.ts）。
 * ② 功能開關：已上線、但先關著的新功能，這裡決定開給誰（關閉／只有我／全部人）；反悔就關掉，不用重新部署。
 */
export default function FeatureFlagsScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const can = canUseSuperPage(member, "admin/feature-flags");
  const flags = useApi<FeatureFlagRow[]>(can ? "/admin/feature-flags" : null);
  const pv = useApi<PreviewInfo>(can ? "/admin/preview-info" : null);
  const [saving, setSaving] = useState<string | null>(null);
  if (!can)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用" />
      </Screen>
    );
  if (flags.loading && !flags.data) return <LoadingView />;
  if (flags.error || !flags.data) return <ErrorView message={flags.error ?? "讀取失敗"} onRetry={flags.reload} />;
  const setMode = async (key: string, mode: FeatureFlagMode) => {
    setSaving(key);
    try {
      await api("PUT", `/admin/feature-flags/${key}`, { mode });
      refreshFeatures();
      await flags.reload();
      flashText(`已改成「${FEATURE_FLAG_MODES.find((m) => m.value === mode)?.label}」`);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setSaving(null);
    }
  };
  const p = pv.data?.preview ?? null;
  return (
    <Screen header={false}>
      <Fold title="預覽版" subtitle={p ? `${p.note || p.branch}・${when(p.at)}` : "目前沒有預覽版"}>
        <AppText variant="caption" tone="muted">
          試做中的畫面先放在預覽版，只有打開下面這個固定網址的手機看得到（畫面最上面會有橘色「預覽版」橫條），一般使用者完全不受影響。滿意了才正式上線；不滿意就繼續改或丟掉。資料和正式站共用。
        </AppText>
        <View style={[styles.box, { borderColor: c.border, backgroundColor: c.surface }]}>
          <AppText variant="callout" style={{ fontWeight: "800" }} selectable>
            {PREVIEW_URL}
          </AppText>
          {p ? (
            <AppText variant="caption" tone="muted">
              {`這次要看：${p.note || "（沒有說明）"}\n更新時間：${when(p.at)}`}
            </AppText>
          ) : (
            <AppText variant="caption" tone="muted">
              目前沒有預覽版：打開網址會先看到正式版，之後有新的預覽版會自動切換過去。
            </AppText>
          )}
        </View>
        {Platform.OS === "web" ? (
          <View style={styles.row}>
            <Button label="進入預覽版" icon="flask-outline" onPress={() => globalThis.location?.assign("/preview")} />
            <Button label="回到正式版" variant="secondary" onPress={() => globalThis.location?.assign("/preview/off")} />
          </View>
        ) : null}
      </Fold>
      <Fold title="功能開關" subtitle={flags.data.length ? `${flags.data.length} 個試用中的功能` : "目前沒有試用中的功能"}>
        <AppText variant="caption" tone="muted">
          新功能可以先上線但關著：選「只有我」自己先用幾天，確定了再改「全部人」。反悔就改回「關閉」，所有人立刻回到原本的樣子，不用重新部署。
        </AppText>
        {flags.data.length ? (
          flags.data.map((f) => (
            <View key={f.key} style={[styles.box, { borderColor: c.border, backgroundColor: c.surface }]}>
              <AppText variant="callout" style={{ fontWeight: "800" }}>
                {f.label}
              </AppText>
              {f.desc ? (
                <AppText variant="caption" tone="muted">
                  {f.desc}
                </AppText>
              ) : null}
              <View pointerEvents={saving === f.key ? "none" : "auto"} style={{ opacity: saving === f.key ? 0.5 : 1 }}>
                <SegmentTabs options={FEATURE_FLAG_MODES.map((m) => ({ key: m.value, label: m.label }))} value={f.mode} onChange={(m) => void setMode(f.key, m)} />
              </View>
              {f.updatedAt ? (
                <AppText variant="caption" tone="muted">{`最後修改：${when(f.updatedAt.replace(" ", "T") + "Z")}`}</AppText>
              ) : null}
            </View>
          ))
        ) : (
          <AppText variant="callout" tone="muted">
            目前沒有試用中的功能。之後新功能做好，會先出現在這裡，由你決定開給誰。
          </AppText>
        )}
      </Fold>
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: radius.md, padding: space.md, gap: space.xs },
  row: { flexDirection: "row", gap: space.sm, flexWrap: "wrap" },
});

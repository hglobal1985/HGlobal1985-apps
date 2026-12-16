import * as Clipboard from "expo-clipboard";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { api } from "@/api/client";
import { useSheetSave } from "@/features/course-edit/edit-sheet";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { Tool } from "./center-parking-field";
import { NO_AUTOFILL } from "@/lib/no-autofill";

/**
 * 教育中心地址（編輯中心頁，與 EDM 同一個面板）：顯示在課表卡與中心頁；留空儲存＝清除。
 * 杜杜龍 2026-12-11：和停車資訊一樣可以「貼上地圖網址」——名稱（地址文字）空著時自動抓網址裡的中文名稱，也可以自己改；
 * 網址不顯示，只有「貼上網址」「清除網址」兩顆圖示鈕；有網址時課表卡的「導航」直接開這個網址，沒有就用地址文字搜尋。
 */
export function CenterAddressField({ center, current, currentUrl = "", onSaved }: { center: string; current: string; currentUrl?: string; onSaved: () => void }) {
  const { c } = useTheme();
  const [draft, setDraft] = useState(current);
  const [url, setUrl] = useState(currentUrl);
  const [busy, setBusy] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setDraft(current), [current]);
  useEffect(() => setUrl(currentUrl), [currentUrl]);
  const seq = useRef(0);
  const autoName = (u: string) => {
    const my = ++seq.current;
    setFetching(true);
    api<{ title: string | null }>("GET", `/admin/link-title?url=${encodeURIComponent(u)}`)
      .then((r) => {
        const t = (r.title ?? "").trim().slice(0, 120);
        if (t && my === seq.current) setDraft((d) => (d.trim() ? d : t));
      })
      .catch(() => undefined)
      .finally(() => my === seq.current && setFetching(false));
  };
  const pasteUrl = async () => {
    setErr(null);
    try {
      const text = (await Clipboard.getStringAsync()).trim().slice(0, 300);
      if (!/^https:\/\/\S+$/i.test(text)) return setErr("剪貼簿裡不是 https 開頭的網址，請先複製地圖連結");
      setUrl(text);
      if (!draft.trim()) autoName(text);
    } catch {
      setErr("無法讀取剪貼簿，請允許瀏覽器的貼上權限");
    }
  };
  const save = async (address: string, addressUrl: string) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ adopted?: boolean }>("PUT", `/admin/center-info?center=${encodeURIComponent(center)}`, { address, addressUrl });
      onSaved();
      flashText(`${address.trim() || addressUrl ? "已更新中心地址" : "已清除中心地址"}${r.adopted ? "，已沿用同地址中心的停車資訊" : ""}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const dirty = draft.trim() !== current || url !== currentUrl;
  useSheetSave({ label: "儲存地址", onPress: () => save(draft, url), busy, dirty });
  return (
    <View style={{ gap: space.xs }}>
      <AppText variant="callout">中心地址</AppText>
      <TextInput {...NO_AUTOFILL}
        value={draft}
        onChangeText={(v) => setDraft(v.slice(0, 120))}
        placeholder={fetching ? "正在抓取網址的名稱…" : "例如：台北市中山區某某路 1 號 3 樓（可貼地圖網址自動帶入）"}
        placeholderTextColor={c.textMuted}
        accessibilityLabel="中心地址"
        style={[styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
      />
      <View style={styles.tools}>
        <AppText variant="caption" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
          {url ? "✓ 已貼上地圖網址（導航直接開它）" : "還沒有地圖網址（導航用地址文字搜尋）"}
        </AppText>
        <Tool icon="clipboard-outline" label="貼上地圖網址" active={!!url} onPress={() => void pasteUrl()} />
        <Tool icon="close-circle-outline" label="清除地圖網址" disabled={!url} onPress={() => setUrl("")} />
      </View>
      <View style={styles.row}>
        {current || currentUrl ? <Button variant="ghost" label="清除" disabled={busy} onPress={() => save("", "")} /> : null}
      </View>
      {err ? (
        <AppText variant="caption" tone="danger">
          {err}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  tools: { flexDirection: "row", alignItems: "center", gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
});

import { Pressable, View } from "react-native";
import type { DocText } from "@/api/client";
import { shareText } from "@/lib/share";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/theme";
import { AppText, Card, Icon, NoticeBox, ShareIcon } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { saveText, TEXT_TIGHT } from "./transcript-card";

/**
 * 簡報、文件、PDF 的「逐字稿」分頁（杜杜龍 2026-12-19「辨識結果要列入預覽頁的逐字稿分頁中」）：
 * 一頁一段「第 N 頁」，先放這一頁本來的文字，再放插圖／掃描頁由 AI 讀出的字（「圖片中的文字」）。
 * 右上角下載、分享兩個線條圖示，和影音逐字稿同一個位置（transcript-card.tsx）。資料由伺服器 core/doc-text.ts 產生。
 */
export function docPlainText(d: DocText): string {
  return d.pages.map((p) => [`【第 ${p.n} 頁】`, p.text.trim(), ...(p.ocr.length ? ["（圖片中的文字）", ...p.ocr] : [])].filter(Boolean).join("\n")).join("\n\n");
}

export function DocTextCard({ name, doc }: { name: string; doc: DocText }) {
  const { c } = useTheme();
  if (doc.status !== "done") {
    return (
      <Card>
        <NoticeBox tone={doc.status === "failed" ? "warning" : undefined} text={doc.status === "failed" ? "這個檔案讀不出文字（可能有密碼保護或檔案損壞）。" : "系統正在背景讀取每一頁的文字，通常幾分鐘內完成，請稍後再回來看。"} />
      </Card>
    );
  }
  const text = docPlainText(doc);
  return (
    <Card>
      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: space.xs, marginVertical: -space.xs }}>
        <Pressable accessibilityRole="button" accessibilityLabel="下載文字檔" hitSlop={6} onPress={() => void saveText(name, text, "-文字")} style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 })}>
          <Icon name="download-outline" size={26} color={c.accent} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="分享文字" hitSlop={6} onPress={() => void shareText(name, `${name}\n\n${text}`).then((r) => r === "copied" && flashText("已複製文字"))} style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 })}>
          <ShareIcon size={26} color={c.accent} />
        </Pressable>
      </View>
      {doc.pending > 0 ? <AppText variant="caption" tone="muted">還有 {doc.pending} 張圖片正在讀字，讀好會自動加進來。</AppText> : null}
      {doc.pages.length ? null : <AppText tone="muted">這個檔案裡沒有讀到文字。</AppText>}
      {doc.pages.map((p) => (
        <View key={p.n} style={{ gap: 4, marginBottom: space.md }}>
          <AppText variant="caption" tone="muted">第 {p.n} 頁{doc.total ? ` / ${doc.total}` : ""}</AppText>
          {p.text.trim() ? <AppText selectable style={{ lineHeight: TEXT_TIGHT * 1.25 }}>{p.text.trim()}</AppText> : null}
          {p.ocr.map((t, i) => (
            <View key={i} style={{ flexDirection: "row", gap: space.xs, alignItems: "flex-start" }}>
              <View style={{ marginTop: 2 }}><Icon name="image-outline" size={18} color={c.textMuted} /></View>
              <AppText selectable tone="muted" style={{ flex: 1, lineHeight: TEXT_TIGHT * 1.25 }}>{t}</AppText>
            </View>
          ))}
        </View>
      ))}
    </Card>
  );
}

import { StyleSheet, View } from "react-native";
import type { Attachment } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { TYPE_INFO } from "@/features/link-types";
import { CENTRAL_ICON_KEYS } from "@/lib/brand-icons";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, EmptyState, Screen } from "@/ui";
import { BrandIcon } from "@/ui/brand-icon";
import { classifyFile } from "../../../launch/src/files";
import { LINK_RULES, type LinkRule } from "../../../launch/src/link-rules";

type Kind = Attachment["type"];

/** 這一頁列的幾大類（杜杜龍 2026-12-10：先用這幾類）。一類可以包含好幾種類型（例如「簡報」＝Google 簡報＋PowerPoint）。 */
const GROUPS: { title: string; types: Kind[]; source: string; /** 這一類的特殊規則（杜杜龍 2026-12-11）。 */ rule?: string }[] = [
  { title: "安麗 iShare", types: ["ishare"], source: "中央會員系統" },
  { title: "安麗行動大學", types: ["amway_learn"], source: "安麗行動大學的學士帽標誌（拿掉文字）", rule: "特殊規則：這類教材一律是「短片」（編輯面板的短片勾選固定打勾、灰色不能改）。" },
  { title: "微信", types: ["wechat"], source: "中央會員系統" },
  { title: "Facebook", types: ["facebook"], source: "中央會員系統" },
  { title: "Instagram", types: ["instagram"], source: "中央會員系統" },
  { title: "YouTube", types: ["youtube"], source: "官方紅色標誌（只有附件這樣顯示，其他地方是綠色播放鈕）" },
  { title: "乾淨世界", types: ["ganjing"], source: "綠色播放鈕（和 YouTube 影片一樣）" },
  { title: "PDF", types: ["pdf"], source: "官方標誌" },
  { title: "簡報", types: ["google_slides", "ppt"], source: "官方標誌" },
  { title: "Canva 簡報", types: ["canva"], source: "官方標誌" },
  { title: "其他類", types: ["web"], source: "Chrome 圖示" },
];

/** 上傳檔案時會判斷成這種類型的副檔名（直接問上傳用的判斷規則 files.ts，不另寫一份）。 */
const EXTS = ["pdf", "pptx", "ppt", "key", "odp", "docx", "doc", "xlsx", "xls", "csv", "txt", "jpg", "png"];
const extsOf = (t: Kind) => EXTS.filter((e) => {
  const k = classifyFile(`a.${e}`);
  return k && k !== "video" && k.type === t;
});

/** 一條判斷規則寫成白話。 */
function ruleText(r: LinkRule): string {
  const parts: string[] = [];
  if (r.hosts) parts.push(`網域 ${r.hosts.join("、")}（含子網域）`);
  if (r.exact) parts.push(`網域 ${r.exact.join("、")}`);
  if (r.pathStarts) parts.push(`路徑開頭 ${r.pathStarts.join("、")}`);
  if (r.pathEnds) parts.push(`網址結尾 ${r.pathEnds.join("、")}`);
  return parts.join("＋");
}

/** 某一種類型的判斷方式（網址規則＋上傳檔案的副檔名）。 */
function howOf(t: Kind): string[] {
  const lines = LINK_RULES.filter((r) => r.type === t).map(ruleText);
  if (t === "web") lines.push("上面幾類都不符合的網址");
  const ex = extsOf(t);
  if (ex.length) lines.push(`上傳的檔案：${ex.map((e) => `.${e}`).join("、")}`);
  return lines;
}

/**
 * 設定 › 附件圖示（超級管理員，杜杜龍 2026-12-10）：各種常見附件來源對應的圖示總覽。
 * 圖示與判斷規則都直接讀共用的那一份（link-rules.ts、files.ts、BrandIcon），這頁只負責列出來；要新增來源照 link-rules.ts 開頭的步驟做，這頁自動出現。
 * iShare、微信、Facebook、Instagram 的圖示來自中央會員系統「個人資料頁最上面的連結」預設圖，中央換圖這裡跟著換。
 */
export default function AttachIconsScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  if (!canUseSuperPage(member, "admin/attach-icons"))
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以看附件圖示" />
      </Screen>
    );
  return (
    <Screen>
      <AppText variant="caption" tone="muted">
        教材附件依網址或檔案自動判斷來源，顯示對應的圖示。iShare、微信、Facebook、Instagram 用中央會員系統「個人資料頁連結」的預設圖示（中央換圖這裡會跟著換）；其他類維持 Chrome 圖示。
      </AppText>
      <View style={[styles.list, { borderColor: c.border, backgroundColor: c.surface }]}>
        {GROUPS.map((g, i) => (
          <View key={g.title} style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}>
            <View style={styles.icons}>
              {g.types.map((t) => (
                <BrandIcon key={t} type={t} fallback={TYPE_INFO[t].icon as never} size={36} official />
              ))}
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <AppText variant="callout" style={{ fontWeight: "800" }}>
                {g.title}
              </AppText>
              {g.types.map((t) => (
                <View key={t} style={{ gap: 1 }}>
                  {g.types.length > 1 ? (
                    <AppText variant="caption" style={{ fontWeight: "700" }}>
                      {TYPE_INFO[t].label}
                    </AppText>
                  ) : null}
                  {howOf(t).map((line) => (
                    <AppText key={line} variant="caption" tone="muted">
                      ・{line}
                    </AppText>
                  ))}
                </View>
              ))}
              <AppText variant="caption" tone="muted">
                圖示：{g.source}
                {g.types.some((t) => CENTRAL_ICON_KEYS[t]) ? "（中央連不上時改用通用圖示）" : ""}
              </AppText>
              {g.rule ? (
                <AppText variant="caption" style={{ color: c.warning, fontWeight: "700" }}>
                  {g.rule}
                </AppText>
              ) : null}
            </View>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "flex-start", gap: space.md, padding: space.md },
  icons: { width: 36, gap: space.xs, alignItems: "center", paddingTop: 2 },
});

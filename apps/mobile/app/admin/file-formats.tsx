import { StyleSheet, View } from "react-native";
import { AUDIO_EXT, FILE_FORMAT_GUIDE, FILE_TYPE_LABEL, FM_FILE_MAX_MB, FM_NAME } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, EmptyState, Fold, Screen } from "@/ui";

const extText = (xs: string[]) => xs.map((x) => `.${x}`).join("、");
const sizeText = FM_FILE_MAX_MB >= 1024 ? `${Math.round(FM_FILE_MAX_MB / 1024)}GB` : `${FM_FILE_MAX_MB}MB`;

/**
 * 設定 › 規則總覽 › 課程檔案下載格式（超級管理員；杜杜龍 2026-12-19「列出影片、簡報、文件、圖片所支援的副檔名格式，然後寫入後台>設定頁面讓我可查詢」）。
 * 只能看；內容全部讀 contract/files.ts 的 FILE_FORMAT_GUIDE 與副檔名清單，改清單這頁自動跟著變。
 */
export default function FileFormatsScreen() {
  const { member } = useSession();
  if (!canUseSuperPage(member, "admin/file-formats"))
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以看課程檔案下載格式" />
      </Screen>
    );
  return (
    <Screen header={false}>
      <AppText variant="caption" tone="muted">
        這一頁只能看、不能改。「{FM_NAME}」上傳檔案時，依副檔名自動分到下面五個分類標籤；單一檔案最大 {sizeText}。
      </AppText>
      {FILE_FORMAT_GUIDE.map((g) => (
        <Fold key={g.type} title={FILE_TYPE_LABEL[g.type]} subtitle={g.exts.length ? `${g.exts.length} 種副檔名` : "其餘所有格式"}>
          {g.exts.length ? <Line label="支援的副檔名" body={extText(g.exts)} /> : null}
          <Line label="可以直接線上看" body={g.type === "other" ? ".zip（列出裡面有哪些檔案）" : extText(g.view)} />
          {g.cover.length ? <Line label="顯示第一頁當封面（完整內容要下載）" body={extText(g.cover)} /> : null}
          {g.download.length ? <Line label="要下載後才能看（只有類型圖示）" body={g.type === "other" ? "其他所有格式" : extText(g.download)} /> : null}
          {g.more ? <Line label="另外" body={g.more} /> : null}
        </Fold>
      ))}
      <Fold title="特別說明" subtitle="第一頁封面、舊版 Office 與音檔">
        <Line label="第一頁封面" body="上傳時自動做；之前收進來還沒有封面的，到「課程檔案下載管理 › 補做封面」按一下。打開檔案頁時，還沒按「打開文件」之前一律只讀第一頁，比較快。" />
        <Line label="Keynote、Pages、Numbers" body="顯示檔案裡附的第一頁當封面，內容請下載後用 Keynote、Pages、Numbers 開啟。" />
        <Line label="沒附預覽圖的 Word、Excel、PowerPoint" body="清單裡顯示類型圖示（不自己畫，免得排版跟原本不一樣）；打開檔案頁時，預覽區照原本的排版只畫第一頁。" />
        <Line label="舊版 Office（.doc .ppt .xls .pps）" body="做不出封面也不能線上看，請下載；存成新版（.docx .pptx .xlsx）就能看。" />
        <Line label="音檔（不收）" body={`${extText(AUDIO_EXT)} 不放在「${FM_NAME}」；請到課程編輯把它加成教材，和 Mux、YouTube 影片一樣，只在課程頁、教材清單看得到。會員的 LINE 雲頻道照常收音檔。`} />
      </Fold>
    </Screen>
  );
}

function Line({ label, body }: { label: string; body: string }) {
  return (
    <View style={styles.line}>
      <AppText variant="callout" style={{ fontWeight: "700" }}>{label}</AppText>
      <AppText variant="body" selectable>{body}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({ line: { gap: 2, paddingVertical: space.xs } });

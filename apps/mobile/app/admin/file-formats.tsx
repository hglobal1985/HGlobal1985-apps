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
      <Fold title="封面規則" subtitle="上傳後系統在背景自動做，不用手動按">
        <Line label="PowerPoint（.pptx .ppsx）、Word（.docx）、PDF" body="上傳完成後，系統在背景用 Cloudflare 的雲端瀏覽器照原本的排版畫出第一頁，截圖存成封面（約 5～15 秒後出現）。不用留在頁面上、也不用手動按。" />
        <Line label="上傳當下的小縮圖" body="上傳時瀏覽器會先做一張小縮圖（檔案有附預覽圖才有）；雲端封面做好後會換成比較清楚的那張，之後瀏覽器的小縮圖不會再蓋掉它。" />
        <Line label="舊檔案" body="之前已經收進來的檔案，每 10 分鐘的排程會自動補做（每次最多 6 份），做完就停；也可以到「課程檔案下載管理 › 背景封面」按「現在就做」。" />
        <Line label="同一份內容只做一次" body="內容一模一樣的檔案共用同一張封面；換新版本時會自動重做一次。" />
        <Line label="做不出來時" body="失敗會在下一次排程再試一次；連續兩次都失敗就不再自動試（維持類型圖示），可到「背景封面」按「失敗的再試一次」。" />
        <Line label="其他格式" body="影片、圖片、TIFF、Keynote、Pages、Numbers、OpenDocument 由上傳的瀏覽器做（影片抓開頭畫面、iWork／OpenDocument 用檔案裡附的預覽圖）；還沒有封面的可到「補做封面」按一下。舊版 Office（.doc .ppt .xls .pps）做不出封面。" />
        <Line label="費用" body="雲端瀏覽器每月 10 小時內不另收費；一份約 5～15 秒，一般用量不會超過。" />
      </Fold>
      <Fold title="連結怎麼分類" subtitle="確定是影片才歸影片；Canva 用雲端瀏覽器看">
        <Line label="直接看網址" body="YouTube、Vimeo、TikTok、抖音、快手、Bilibili 等影音平台，以及社群網址本身就是影片的（例如 Facebook 的 reel、videos、watch，Instagram 的 reel、tv，fb.watch）→ 影片。一般網頁、Canva 網站（canva.site）→ 其他。" />
        <Line label="社群媒體的其他網址" body="Facebook、Instagram、Threads、X、小紅書、微博、LINE VOOM、LinkedIn、Pinterest、Reddit、Bluesky、Dcard、Lemon8、Snapchat 的貼文：系統在背景讀網頁公開的資訊，標明是影片才歸「影片」；照片、文章、讀不到的 → 其他。" />
        <Line label="Canva" body="系統在背景用雲端瀏覽器打開分享頁：有影片播放器 → 影片；多頁、橫的 → 簡報；多頁、直的 → 文件；只有一頁 → 圖片；要登入才看得到（私人設計）→ 其他，下次排程再試一次。有預覽圖會順便存成封面。" />
        <Line label="判斷前" body="新增後先放在「其他」，大約幾秒到 10 分鐘內換到正確的分類。" />
        <Line label="分錯了" body="打開連結 › 設定 ›「類型」手動改；改過之後系統不再自動改。選「交給系統自動判斷」可以還回去。" />
      </Fold>
      <Fold title="特別說明" subtitle="預覽只讀第一頁、舊版 Office 與音檔">
        <Line label="預覽只讀第一頁" body="打開檔案頁時，還沒按「打開文件」之前一律只讀第一頁，比較快。" />
        <Line label="Keynote、Pages、Numbers" body="顯示檔案裡附的第一頁當封面，內容請下載後用 Keynote、Pages、Numbers 開啟。" />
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

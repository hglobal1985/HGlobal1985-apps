/** 找課的標題列：每一區叫什麼、照什麼順序、相簿和 LINE頻道要不要放進去。誰看得到哪幾區，在「四種身分看得到什麼」設。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Field, FormBlock, ListRow, SortList, SwitchRow, Text } from "@kit/ui";
import { HEAD_LABEL, type HeadKey } from "@shared/gate.ts";
import { headOn, type HeadsSetting } from "@shared/walk/find.ts";
import { SettingPage } from "../setting/page.tsx";

const NOTE: Record<HeadKey, string> = {
  courses: "有報名的課程、活動的系列",
  centers: "每個中心一格",
  people: "上台分享過的寰宇夥伴，獎銜高的在前面",
  files: "每個品牌、分類一格",
  cloud: "會員最新分享的檔案",
  amway: "安麗的影片和資料",
  brands: "每個品牌一格",
  recipes: "大家投稿的食譜",
  albums: "課表、活動海報、照片",
};
export default function HeadsPage() {
  return (
    <SettingPage<HeadsSetting> code="heads" why={(v) => (v.list.some((x) => !x.title.trim()) ? "每一區都要有名稱" : undefined)}>
      {(v, set) => (
        <>
          <FormBlock title="名稱和順序" hint="找課左邊由上往下、首頁的捷徑由左到右，都照這個順序。按住左邊的點可以拖。手機左邊那一欄很窄，四個字剛好一行。點封面平常是先在右邊原地看，右上角的箭頭才進整頁；想省一步的那一區，打開「點封面直接進整頁」。">
            <SortList items={v.list} keyOf={(x) => x.key} label={(x) => x.title} onChange={(list) => set({ list })} render={(x) => <Row k={x.key} title={x.title} off={!headOn(v, x.key)} whole={!!x.whole} onWhole={(on) => set({ list: v.list.map(({ whole: was, ...y }) => ((y.key === x.key ? on : was) ? { ...y, whole: true as const } : y)) })} onChange={(title) => set({ list: v.list.map((y) => (y.key === x.key ? { ...y, title } : y)) })} />} />
          </FormBlock>
          <FormBlock title="要不要放進找課" hint="關著的時候，找課左邊、右邊、搜尋和首頁的捷徑都不會出現。它們自己的頁、中心頁和課程頁裡的照片、「我的」裡的 LINE頻道、已經分享出去的網址，都照舊打得開。想知道有多少人在看，到「全站統計」看「相簿」那一頁。">
            <SwitchRow label="相簿" value={v.albums} onChange={(albums) => set({ albums })} />
            <SwitchRow label="LINE頻道" value={v.cloud} onChange={(cloud) => set({ cloud })} />
            <ListRow icon="ph-images" title="打開相簿自己的頁" href="/album" />
            <ListRow icon="albums-outline" title="打開 LINE頻道自己的頁" href="/channel" />
          </FormBlock>
          <FormBlock>
            <ListRow icon="ph-users-three" title="誰看得到哪幾區" subtitle="四種身分分開設定" href="/admin/audience" />
          </FormBlock>
        </>
      )}
    </SettingPage>
  );
}
function Row({ k, title, off, whole, onWhole, onChange }: { k: HeadKey; title: string; /** 現在不會出現在找課。 */ off: boolean; /** 點封面直接進整頁。 */ whole: boolean; onWhole: (on: boolean) => void; onChange: (title: string) => void }) {
  const { sp } = useTheme();
  return (
    <View style={{ paddingVertical: sp(8), gap: sp(4) }}>
      <Field value={title} max={12} placeholder={HEAD_LABEL[k]} onChange={onChange} />
      <Text variant="caption" tone="muted">
        {off ? "現在沒有放進找課，要放請打開最下面的開關。" : `${title.trim() === HEAD_LABEL[k] ? "" : `原本叫「${HEAD_LABEL[k]}」。`}${NOTE[k]}`}
      </Text>
      <SwitchRow label="點封面直接進整頁" value={whole} onChange={onWhole} />
    </View>
  );
}

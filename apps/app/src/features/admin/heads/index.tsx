/** 找課的標題列：叫什麼、照什麼順序。誰看得到哪幾列，在「三種身分看得到什麼」設。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Field, FormBlock, ListRow, SortList, Stepper, Text } from "@kit/ui";
import { HEAD_LABEL, type HeadKey } from "@shared/gate.ts";
import { type HeadsSetting, NEW_DAYS } from "@shared/walk/find.ts";
import { SettingPage } from "../setting/page.tsx";

const NOTE: Record<HeadKey, string> = {
  mine: "會員自己上台分享過的，有才出現",
  courses: "有報名的課程、活動的系列",
  centers: "每個中心一張卡",
  amway: "安麗官方的影片和資料",
  brands: "每個品牌一張卡",
  albums: "課表、活動海報、照片",
  recipes: "皇后鍋食譜",
  files: "按了打開檔案頁",
  cloud: "按了打開 Line雲端頻道",
  homework: "按了打開繳作業系統",
};
export default function HeadsPage() {
  return (
    <SettingPage<HeadsSetting> code="heads" why={(v) => (v.list.some((x) => !x.title.trim()) ? "每一列都要有名稱" : undefined)}>
      {(v, set) => (
        <>
          <FormBlock title="名稱和順序" hint="找課頁由上往下、首頁的捷徑由左到右，都照這個順序。按住左邊的點可以拖。">
            <SortList items={v.list} keyOf={(x) => x.key} label={(x) => x.title} onChange={(list) => set({ list })} render={(x) => <Row k={x.key} title={x.title} onChange={(title) => set({ list: v.list.map((y) => (y.key === x.key ? { ...y, title } : y)) })} />} />
          </FormBlock>
          <FormBlock title="新加進來的" hint="每一區會寫「新 3」、露出最新的封面，裡面的卡片會標「有新的」。">
            <Stepper label="幾天以內算新的" value={v.newDays} min={0} max={NEW_DAYS.max} unit="天" onChange={(newDays) => set({ newDays })} />
          </FormBlock>
          <FormBlock>
            <ListRow icon="ph-users-three" title="誰看得到哪幾列" subtitle="三種身分分開設定" href="/admin/audience" />
          </FormBlock>
        </>
      )}
    </SettingPage>
  );
}
function Row({ k, title, onChange }: { k: HeadKey; title: string; onChange: (title: string) => void }) {
  const { sp } = useTheme();
  return (
    <View style={{ paddingVertical: sp(8), gap: sp(4) }}>
      <Field value={title} max={12} placeholder={HEAD_LABEL[k]} onChange={onChange} />
      <Text variant="caption" tone="muted">
        {title.trim() === HEAD_LABEL[k] ? NOTE[k] : `原本叫「${HEAD_LABEL[k]}」。${NOTE[k]}`}
      </Text>
    </View>
  );
}

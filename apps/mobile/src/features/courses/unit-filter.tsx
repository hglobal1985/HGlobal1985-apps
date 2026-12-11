import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";

/**
 * 「單元」模式的篩選：三個勾選（由左到右：主題、總結、短片），強制排成同一排、不換行（杜杜龍 2026-11-16 定案，取代原本的三顆眼睛按鈕）。
 * - 主題（原主講人）：只顯示標了主題的章節與教材。
 * - 總結：只顯示「總結與銷售課程」章節。可與主講人同時勾選（兩者都勾＝兩種章節都顯示）。
 * - 短片：只顯示短片，其餘不顯示；不能和另外兩個同時存在（勾短片會取消另外兩個，勾另外兩個會取消短片）。
 * - 檔案（杜杜龍 2026-12-07）：只顯示「只有附加檔案、沒有影音」的教材；和短片一樣只能單獨開啟，開了另外三個自動關閉。
 * - 公司（杜杜龍 2026-12-09 改，取代 2026-12-08「顯示／隱藏開關、預設關閉」）：和其他眼睛一樣，**關閉＝不篩選**、打開＝只顯示教材卡設定頁「主辦單位」選了「安麗公司」的教材。
 *   它看的是主辦單位、不是教材種類，所以可以和其他眼睛一起開（一起開＝兩個條件都要符合，例如公司＋檔案＝只看公司的檔案），開短片或檔案不會動到它。
 *   （改的原因：杜杜龍 2026-12-09 回報「所有眼睛都關閉＝檢視全部」，但舊的公司關閉會把安麗品牌館的教材全部藏起來，連單獨開檔案都看不到。）
 * 都沒開＝全部顯示。值（存在手機本機）用「+」連接：speaker、summary、company、shorts、files；都沒有＝all。舊版的值讀得懂（舊的 nocompany、「不看…」都忽略）。
 * 版面（杜杜龍 2026-12-07）：五顆強制同一列、高度＝上方工具列（minTouch）；窄（手機）＝第一行小眼睛、第二行文字；寬＝一行（眼睛＋文字）。
 */
export type UnitFilterValue = string;
type Unit = { speaker: boolean; summary: boolean; company: boolean; shorts: boolean; files: boolean };
const NONE: Unit = { speaker: false, summary: false, company: false, shorts: false, files: false };
/** 主辦單位是「安麗公司」的教材卡（主辦單位可複選，用頓號等分隔）。 */
export const COMPANY_HOST = "安麗公司";
export const isCompanyHost = (hostUnit: string | null | undefined) => (hostUnit ?? "").split(/[、,，;；\n]+/).some((x) => x.normalize("NFKC").trim() === COMPANY_HOST);

const parse = (v: string | null | undefined): Unit => {
  const set = new Set((v ?? "").split(/[+_]/));
  const company = set.has("company"); // 舊版的 nocompany（公司關閉＝隱藏）已取消，讀到就忽略
  if (set.has("files")) return { ...NONE, files: true, company }; // 檔案只能單獨開（公司開關不受影響）
  if (set.has("shorts")) return { ...NONE, shorts: true, company }; // 短片不能與主題、總結並存
  return { ...NONE, speaker: set.has("speaker"), summary: set.has("summary"), company };
};
const compose = (u: Unit): UnitFilterValue => {
  const parts = [u.speaker ? "speaker" : "", u.summary ? "summary" : "", u.company ? "company" : "", u.shorts ? "shorts" : "", u.files ? "files" : ""].filter(Boolean);
  return parts.length ? parts.join("+") : "all";
};

/**
 * 單元清單套用篩選：公司打開＝只留安麗公司主辦的（和其他條件同時成立）；其餘照舊：勾了主題／總結＝符合其中任何一種就顯示；勾了短片＝只顯示短片；勾了檔案＝只顯示檔案教材。course＝這堂所屬的教材卡（判斷主辦單位）。
 * 公司關閉（杜杜龍 2026-12-11）：有開主題、總結、短片或檔案時，安麗公司主辦的教材藏起來；眼睛全關＝看全部；
 * 選了品牌（安麗品牌館，keepCompany）時不藏，免得整館空白。
 */
export const unitFilterPass = (f: UnitFilterValue, l: { isSpeaker?: boolean; isShorts?: boolean; isSummary?: boolean; isFile?: boolean }, course?: { hostUnit?: string | null }, opts?: { keepCompany?: boolean }) => {
  const u = parse(f);
  if (u.company && !isCompanyHost(course?.hostUnit)) return false;
  if (!u.company && !opts?.keepCompany && (u.speaker || u.summary || u.shorts || u.files) && isCompanyHost(course?.hostUnit)) return false;
  if (u.files) return !!l.isFile;
  if (u.shorts) return !!l.isShorts;
  if (u.speaker || u.summary) return (u.speaker && !!l.isSpeaker) || (u.summary && !!l.isSummary);
  return true;
};

/** 讀取已存的選擇（不認得的值視為全部）。 */
export const parseUnitFilter = (v: string | null | undefined): UnitFilterValue => compose(parse(v));

export function UnitFilter({ value, onChange }: { value: UnitFilterValue; onChange: (v: UnitFilterValue) => void }) {
  const u = parse(value);
  const [w, setW] = useState(0);
  // 每顆至少要約 92 像素才放得下「眼睛＋短片」一行；不夠就改兩行（小眼睛在上、文字在下）。
  const stacked = !w || (w - 6 * 4) / 5 < 92;
  return (
    <View style={styles.row} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <CheckItem stacked={stacked} label="主題" checked={u.speaker} onPress={() => onChange(compose({ ...NONE, speaker: !u.speaker, summary: u.summary, company: u.company }))} />
      <CheckItem stacked={stacked} label="總結" checked={u.summary} onPress={() => onChange(compose({ ...NONE, speaker: u.speaker, summary: !u.summary, company: u.company }))} />
      <CheckItem stacked={stacked} label="公司" checked={u.company} onPress={() => onChange(compose({ ...u, company: !u.company }))} />
      <CheckItem stacked={stacked} label="短片" checked={u.shorts} onPress={() => onChange(compose(u.shorts ? { ...NONE, company: u.company } : { ...NONE, shorts: true, company: u.company }))} />
      <CheckItem stacked={stacked} label="檔案" checked={u.files} onPress={() => onChange(compose(u.files ? { ...NONE, company: u.company } : { ...NONE, files: true, company: u.company }))} />
    </View>
  );
}

/**
 * 手機直式的篩選鈕（杜杜龍 2026-12-06）：只佔一顆按鈕的寬度（漏斗圖示），點開上拉面板勾選主題／總結／短片；有勾選時鈕變綠色。
 * 寬版（平板、手機橫放）仍用上面三個並排的勾選。
 */
export function UnitFilterButton({ value, onChange }: { value: UnitFilterValue; onChange: (v: UnitFilterValue) => void }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const u = parse(value);
  const on = u.speaker || u.summary || u.company || u.shorts || u.files;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={on ? "篩選（已套用）" : "篩選"}
        onPress={() => setOpen(true)}
        style={{ width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: radius.md, backgroundColor: on ? c.accentSoft : c.surface, borderColor: on ? c.accent : c.border }}
      >
        <Icon name="funnel-outline" size={22} color={on ? c.accent : c.text} />
      </Pressable>
      {open ? (
        <BottomSheet onClose={() => setOpen(false)}>
          <AppText variant="headline">篩選</AppText>
          <UnitFilter value={value} onChange={onChange} />
        </BottomSheet>
      ) : null}
    </>
  );
}

function CheckItem({ label, checked, onPress, stacked }: { label: string; checked: boolean; onPress: () => void; stacked?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.item, stacked && styles.stacked, { backgroundColor: checked ? c.accentSoft : c.surface, borderColor: checked ? c.accent : c.border }]}
    >
      {/* 眼睛（杜杜龍 2026-12-07）：開＝睜眼（綠）；關＝眼睛加一條斜線、灰色。 */}
      <Icon name={checked ? "eye-outline" : "eye-off-outline"} size={stacked ? 18 : 24} color={checked ? c.accent : c.textMuted} />
      <AppText variant="callout" numberOfLines={1} style={[{ color: checked ? c.accentText : c.textMuted, fontWeight: "700", flexShrink: 0 }, stacked && { fontSize: 13, lineHeight: 16 }]}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 強制同一排、不換行；文字與勾選框貼近邊框（內距 4、間距 4），文字一律完整顯示、不縮小字體、不用「…」。
  // 各項先依內容寬度，剩下的空間平均分配（flexBasis auto + flexGrow）。
  row: { flexDirection: "row", flexWrap: "nowrap", gap: 6, paddingTop: space.xs },
  item: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, height: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 4 },
  stacked: { flexDirection: "column", gap: 1 },
});

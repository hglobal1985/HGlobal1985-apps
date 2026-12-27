/** 分享文字：會員按「分享」帶出去的字、LINE 預覽卡的字。每一塊下面就是朋友會看到的樣子。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Field, Fold, FormBlock, Stepper, SwitchRow, Text, UrlBox } from "@kit/ui";
import { cardTitle, centerText, helperText, lessonLine, lessonText, RECIPE_PREFIX, recipePath, recipeText, reelText, SHARE_TYPE_HINT, SHARE_TYPES, shareLead, shareText, type ShareTexts } from "@shared/share.ts";
import { SITES } from "@shared/sites.ts";
import { isReserved } from "@shared/slug.ts";
import { Bubble, LinkCard } from "../setting/bubble.tsx";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";

/** 範例用的假資料，不是真的課。 */
const COURSE = { url: `${SITES.learn}/013/new-001`, series: "新人系列", title: "新人第一課", lesson: "認識寰宇", who: [{ name: "林示範", rank: "創辦人白金" }], center: "示範教育中心" };
type P = { v: ShareTexts; set: (patch: Partial<ShareTexts>) => void };

const recipeWhy = (v: Pick<ShareTexts, "recipePrefix">, live: Pick<ShareTexts, "recipePrefix">): string | undefined =>
  !RECIPE_PREFIX.test(v.recipePrefix) ? "食譜網址的開頭只能用小寫英文和 -，最多 20 個字" : isReserved(v.recipePrefix) && v.recipePrefix !== live.recipePrefix ? `「${v.recipePrefix}」網站自己在用，換一個` : undefined;

export default function Share() {
  return (
    <SettingPage<ShareTexts> code="share" why={recipeWhy}>
      {(v, set, live) => (
        <Cols
          left={
            <>
              <Names v={v} set={set} />
              <Kinds v={v} set={set} />
            </>
          }
          right={
            <>
              <PreviewCard v={v} set={set} />
              <Others v={v} set={set} />
              <Recipes v={v} set={set} live={live} />
            </>
          }
        />
      )}
    </SettingPage>
  );
}
function Names({ v, set }: P) {
  return (
    <FormBlock title="課程和教材" hint="{名稱} 會換成「系列、課程、段落、教材」，沒有的自動略過。">
      <Field label="第一行" value={v.line} onChange={(line) => set({ line })} max={200} />
      <Field label="名稱中間的符號" value={v.sep} onChange={(sep) => set({ sep })} max={10} hint="前後的空白會保留" />
      <Field label="網址上面那一行" value={v.lead} onChange={(lead) => set({ lead })} max={60} />
      <Field label="完全沒有名稱時的第一行" value={v.emptyLine} onChange={(emptyLine) => set({ emptyLine })} max={60} />
      <Bubble label="分享一堂課" text={shareText(v, COURSE.url, [COURSE.series, COURSE.title])} />
      <Bubble label="分享一支教材" text={lessonText(v, `${COURSE.url}?3`, lessonLine(COURSE.title, COURSE.lesson, COURSE.who), { kind: "video", seconds: 2700 })} />
    </FormBlock>
  );
}
function Kinds({ v, set }: P) {
  const { sp, sz } = useTheme();
  const samples = [{ kind: "video" as const, seconds: 2700 }, { kind: "video" as const, seconds: 240 }, { kind: "slides" as const, pages: 20 }, { kind: "file" as const }];
  return (
    <FormBlock title="最前面寫是什麼" hint="分享教材時，第一行最前面的「短片4分鐘 🎞️」。">
      <SwitchRow label="要寫" value={v.typeLead} onChange={(typeLead) => set({ typeLead })} />
      {v.typeLead ? (
        <>
          <Field label="格式" value={v.typeFormat} onChange={(typeFormat) => set({ typeFormat })} max={60} hint="可以用 {類型} {長度} {圖示}" />
          <Stepper label="幾分鐘以內算短片" value={v.shortMax} min={1} max={180} unit="分鐘" onChange={(shortMax) => set({ shortMax })} />
          <Fold title="每一種的名字和圖示" count={SHARE_TYPES.length}>
            {SHARE_TYPES.map((k) => (
              <View key={k} style={{ gap: 2, paddingVertical: sp(6) }}>
                <View style={{ flexDirection: "row", gap: sp(8) }}>
                  <View style={{ flex: 1 }}>
                    <Field value={v.types[k].label} max={12} onChange={(label) => set({ types: { ...v.types, [k]: { ...v.types[k], label } } })} />
                  </View>
                  <View style={{ width: sz(84) }}>
                    <Field value={v.types[k].icon} max={8} onChange={(icon) => set({ types: { ...v.types, [k]: { ...v.types[k], icon } } })} />
                  </View>
                </View>
                <Text variant="caption" tone="muted">
                  {SHARE_TYPE_HINT[k]}
                </Text>
              </View>
            ))}
          </Fold>
          <Bubble label="看起來像這樣" text={samples.map((m) => `${shareLead(v, m)}${COURSE.lesson}`).join("\n")} />
        </>
      ) : null}
    </FormBlock>
  );
}
function PreviewCard({ v, set }: P) {
  return (
    <FormBlock title="LINE 預覽卡" hint="網址貼到 LINE 之後，下面自動出現的那張小卡。">
      <Field label="標題後面的站名" value={v.site} onChange={(site) => set({ site })} max={40} />
      <Field label="名稱和站名中間的符號" value={v.titleSep} onChange={(titleSep) => set({ titleSep })} max={10} />
      <Field label="標題最後面的小圖示" value={v.titleBadge} onChange={(titleBadge) => set({ titleBadge })} max={8} hint="站名裡已經有同一個圖示時不會重複" />
      <SwitchRow label="第二行放一句學習金句" sub="每次隨機一句；金句在「學習金句」那一頁" value={v.showQuote} onChange={(showQuote) => set({ showQuote })} />
      {v.showQuote ? null : <Field label="第二行固定寫" value={v.fallback} onChange={(fallback) => set({ fallback })} max={160} hint="空白＝寫站名" />}
      <SwitchRow label="中心的卡片寫地址" value={v.showAddress} onChange={(showAddress) => set({ showAddress })} />
      {v.showAddress ? <Field label="地址前面的圖示" value={v.addressIcon} onChange={(addressIcon) => set({ addressIcon })} max={8} /> : null}
      <Field label="沒有主辦中心的課叫什麼" value={v.hq} onChange={(hq) => set({ hq })} max={30} />
      <LinkCard title={cardTitle(v, COURSE.title)} body={v.showQuote ? "（這裡會放一句學習金句）" : v.fallback || v.site} />
    </FormBlock>
  );
}
function Others({ v, set }: P) {
  return (
    <FormBlock title="中心、短影音、審核幫手">
      <Field label="分享中心" value={v.centerLine} onChange={(centerLine) => set({ centerLine })} max={200} hint="可以用 {中心}" />
      <Bubble text={centerText(v, `${SITES.learn}/tp001`, COURSE.center)} />
      <Field label="從短影音分享" value={v.reelLine} onChange={(reelLine) => set({ reelLine })} multiline rows={2} max={200} hint="可以用 {秒數}、{名稱}" />
      <Bubble text={reelText(v, `${COURSE.url}?3`, { seconds: 50, name: COURSE.lesson })} />
      <Field label="邀請審核幫手" value={v.helperLine} onChange={(helperLine) => set({ helperLine })} multiline rows={4} max={400} hint="可以用 {課程名稱}" />
      <Bubble text={helperText(v, `${SITES.learn}/review-invite/abc123`, COURSE.title)} />
    </FormBlock>
  );
}
function Recipes({ v, set, live }: P & { live: ShareTexts }) {
  /** 換掉的開頭留著：以前分享出去的網址照樣打得開。 */
  const rename = (prefix: string) => {
    const recipePrefix = prefix.trim().toLowerCase();
    set({ recipePrefix, recipeAliases: [...new Set([...live.recipeAliases, live.recipePrefix])].filter((x) => x !== recipePrefix) });
  };
  return (
    <FormBlock title="食譜" hint="分享食譜會帶完整的作法，最後加上這幾行。">
      <Field label="食譜網址的開頭" value={v.recipePrefix} onChange={rename} max={20} hint={v.recipeAliases.length ? `以前的「${v.recipeAliases.join("」「")}」也照樣打得開` : "只能用小寫英文和 -"} />
      <UrlBox path={recipePath(v, 1)} live={v.recipePrefix === live.recipePrefix} when="儲存" bad={recipeWhy(v, live) || undefined} say="第一篇食譜的網址，其他的照號碼" />
      <Field label="更多食譜那一行" value={v.recipeMore} onChange={(recipeMore) => set({ recipeMore })} max={200} hint="可以用 {網址}" />
      <Field label="是誰上傳的" value={v.recipeBy} onChange={(recipeBy) => set({ recipeBy })} max={200} hint="可以用 {姓名}、{中心}" />
      <Bubble text={recipeText(v, `${SITES.learn}${recipePath(v, 1)}`, { title: "示範蒸蛋", body: "1. 蛋打散\n2. 小火蒸八分鐘", by: "林示範", center: COURSE.center })} />
    </FormBlock>
  );
}

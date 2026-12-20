import { Field, FormBlock, NoticeBox } from "@/ui";
import { useSession } from "@/state/session";
import type { CourseSummary } from "@/api/client";
import { HQ_UNIT } from "@/api/client";
import { useApi } from "@/state/session";
import { MultiChips } from "./course-sections"; // 函式只在畫面繪製時呼叫，互相引用沒問題
import { AppText } from "@/ui";
import { RedHint } from "./list-type";

/**
 * 編輯面板共用的欄位組（杜杜龍 2026-11-18：同類的編輯功能一律用共用模板，不各自重畫）。
 * 課程基本資料、新增課程／清單、區塊編輯，凡是要選「品牌」「分類」都用這裡的元件；要改版面只改這個檔案。
 */

/**
 * 品牌（可複選，杜杜龍 2026-12-07 全站適用：課程卡、清單卡、區塊、系列套用都用這一個）。
 * 依點選順序記錄；沒上傳封面時，用「第一個」品牌的 logo 當封面。全部取消＝沒有品牌。
 */
export function BrandField({ value, onChange, collapsible, locked, lockedBy }: { value: string[]; onChange: (ids: string[]) => void; collapsible?: boolean; /** 上層已設定的品牌：固定勾選、變灰，這裡只能再加（杜杜龍 2026-12-08）。 */ locked?: string[]; /** 上層的名稱（紅字說明用），例如「教材卡」。 */ lockedBy?: string }) {
  const brands = useApi<{ id: string; name: string }[]>("/brands");
  if (!brands.data?.length) return null;
  const labels = Object.fromEntries(brands.data.map((b) => [b.id, b.name]));
  const first = value[0] ? labels[value[0]] : undefined;
  return (
    <FormBlock collapsible={collapsible} title="品牌" hint={`可複選；沒上傳封面時，用第一個品牌的 logo 當封面${first ? `（目前：${first}）` : ""}`}>
      <MultiChips options={brands.data.map((b) => b.id)} labels={labels} locked={locked} value={value.join("、")} onChange={(v) => onChange(v.split("、").filter(Boolean))} />
      {locked?.length ? <RedHint text={`灰色的品牌已由${lockedBy ?? "上層"}設定，這裡不能取消，只能再加；要改請到${lockedBy ?? "上層"}的設定。`} /> : null}
    </FormBlock>
  );
}

/** 分類（可複選，值是用「、」分隔的字串）：標題列＋已有分類的點選清單；withInput＝多一個可自己輸入新分類的欄位。 */
export function CategoryField({ value, onChange, withInput = false, collapsible, locked, lockedBy }: { value: string; onChange: (v: string) => void; withInput?: boolean; collapsible?: boolean; /** 上層已設定的分類：固定勾選、變灰，這裡只能再加（杜杜龍 2026-12-08）。 */ locked?: string[]; /** 上層的名稱（紅字說明用），例如「教材卡」。 */ lockedBy?: string }) {
  const categories = useApi<string[]>("/admin/categories");
  return (
    <FormBlock collapsible={collapsible} title="分類" hint={withInput ? "可複選；點選加入或取消，也可以自己輸入（多個用「、」分開）" : "可複選"}>
      {withInput ? <Field label="" value={value} onChange={onChange} placeholder="例如：達標班、會議" /> : null}
      {categories.data?.length || locked?.length ? <MultiChips options={categories.data ?? []} locked={locked} value={value} onChange={onChange} /> : <AppText tone="muted">目前沒有分類</AppText>}
      {locked?.length ? <RedHint text={`灰色的分類已由${lockedBy ?? "上層"}設定，這裡不能取消，只能再加；要改請到${lockedBy ?? "上層"}的設定。`} /> : null}
    </FormBlock>
  );
}

/** 每個主辦單位（含總部）已有幾門課（用「、」分隔的主辦單位欄位）。 */
export function hostCountsOf(list: { hostUnit: string }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of list) for (const h of x.hostUnit.split(/[、,，]+/).map((v) => v.trim()).filter(Boolean)) out[h] = (out[h] ?? 0) + 1;
  return out;
}

/**
 * 主辦單位／建立單位（可複選，值是用「、」分隔的字串）：新增課程／清單與「進階設定」共用，不再有展開／收起（杜杜龍 2026-11-18）。
 * 只有總部管理員能選；中心的會長、音控、小編固定是自己的中心。含某個中心＝中心課程（出現在該中心頁）；只有寰宇總部＝一般課程。
 */
export function HostField({ title, value, fixed, onChange, lockedBy }: { title: string; value: string; fixed: string; onChange: (v: string) => void; /** 上層（系列卡）已設定主辦單位：整欄變灰不能改，紅字說明要到哪裡改（杜杜龍 2026-12-08）。 */ lockedBy?: string }) {
  const { member } = useSession();
  // hook 一律放在任何提早 return 之前（eslint react-hooks/rules-of-hooks，杜杜龍 2026-12-21）；被上層鎖住時不讀資料。
  const isHq = member?.role === "admin";
  const centers = useApi<string[]>(isHq && !lockedBy ? "/centers" : null);
  const all = useApi<CourseSummary[]>(isHq && !lockedBy ? "/admin/courses" : null);
  if (lockedBy) {
    const list = value.split(/[、,，]+/).map((v) => v.trim()).filter(Boolean);
    return (
      <FormBlock title={title}>
        <MultiChips options={[]} locked={list} value={value} onChange={() => undefined} />
        <RedHint text={`主辦單位已由${lockedBy}統一設定，這裡不能改；要改請到系列頁的設定（整個系列的主辦單位）。`} />
      </FormBlock>
    );
  }
  if (!isHq) return <NoticeBox text={`${title}固定為「${fixed}」，由系統帶入。`} />;
  const counts = hostCountsOf(all.data ?? []);
  return (
    <FormBlock title={title} hint="可複選；含某個中心＝中心課程，只出現在該中心頁；只有寰宇總部＝一般課程。管理權限與「中心」篩選以第一個中心為準。">
      <MultiChips options={[HQ_UNIT, ...(centers.data ?? [])]} value={value} counts={counts} onChange={onChange} />
    </FormBlock>
  );
}

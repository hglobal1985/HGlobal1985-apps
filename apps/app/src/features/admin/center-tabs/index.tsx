/** 中心頁上面那幾個分頁：叫什麼、照什麼順序、要不要顯示。全部中心共用。 */
import { FormBlock } from "@kit/ui";
import { CENTER_TAB_LABEL, type CenterTab, type CenterTabKey } from "@shared/walk/center.ts";
import { NameOrder } from "../parts/name-order.tsx";
import { SettingPage } from "../setting/page.tsx";

export default function CenterTabsPage() {
  return (
    <SettingPage<{ list: CenterTab[] }> code="center-tabs" why={(v) => (v.list.some((x) => !x.label.trim()) ? "每一個分頁都要有名稱" : undefined)}>
      {(v, set) => (
        <FormBlock title="分頁" hint="打開中心頁時先看到第一個。按住左邊的點可以拖。沒有內容的分頁，那個中心不會出現；總部的「交通方式」固定排最前面。">
          <NameOrder rows={v.list.map((x) => ({ key: x.key, title: x.label, hidden: x.hidden }))} first={CENTER_TAB_LABEL} max={8} onChange={(rows) => set({ list: rows.map((x) => ({ key: x.key as CenterTabKey, label: x.title, hidden: x.hidden })) })} />
        </FormBlock>
      )}
    </SettingPage>
  );
}

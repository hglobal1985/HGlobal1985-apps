/** 會員資料的欄位：有哪些欄、照什麼順序排、打字會提示哪些詞、社群平台有哪幾個。 */
import { useStay } from "@kit/layers";
import { SegmentTabs } from "@kit/ui";
import { AdminScreen } from "../../screen.tsx";
import { FieldList } from "./field-list.tsx";
import { Platforms } from "./platforms.tsx";
import { Terms } from "./terms.tsx";

type Tab = "fields" | "terms" | "links";
export default function Fields() {
  const [tab, setTab] = useStay<Tab>("tab", "fields");
  return (
    <AdminScreen code="fields">
      <SegmentTabs<Tab> options={[{ key: "fields", label: "欄位" }, { key: "terms", label: "打字提示" }, { key: "links", label: "社群平台" }]} value={tab} onChange={setTab} />
      {tab === "fields" ? <FieldList /> : tab === "terms" ? <Terms /> : <Platforms />}
    </AdminScreen>
  );
}

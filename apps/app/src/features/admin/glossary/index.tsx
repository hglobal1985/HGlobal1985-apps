/** 後台的詞庫：全站的逐字稿、字幕、搜尋都用。 */
import { refresh } from "@kit/data";
import { Glossary } from "@/features/speech/glossary.tsx";
import { AdminScreen } from "../screen.tsx";

export default function GlossaryPage() {
  return (
    <AdminScreen code="glossary" onRefresh={() => refresh("/admin/glossary")}>
      <Glossary path="/admin/glossary" />
    </AdminScreen>
  );
}

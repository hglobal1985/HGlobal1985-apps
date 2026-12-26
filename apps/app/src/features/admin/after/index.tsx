/** 後台「搬家以後」：沒有搬過去的資料、上線後的六件大事。 */
import { useApi } from "@kit/data";
import { ErrorView, SkeletonRows } from "@kit/ui";
import { type AfterPage, leftCount } from "@shared/after.ts";
import { dayText, twStamp } from "@shared/time.ts";
import { AdminScreen } from "../screen.tsx";
import { Cols } from "../setting/cols.tsx";
import { Big } from "./big.tsx";
import { Left } from "./left.tsx";
import { AFTER } from "./part.ts";

export default function AfterMove() {
  const { data, fail, reload } = useApi<AfterPage>(AFTER, { fresh: 10 });
  return (
    <AdminScreen code="after" sub={data?.at ? `${dayText(twStamp(data.at).slice(0, 10))}搬過來的` : undefined} count={data ? leftCount(data) || undefined : undefined} onRefresh={reload}>
      {data ? <Cols left={<Left p={data} />} right={<Big p={data} />} /> : fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows />}
    </AdminScreen>
  );
}

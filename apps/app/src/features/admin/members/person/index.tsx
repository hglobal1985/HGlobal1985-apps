/** 後台一位會員（/admin/people/<編號>）：看到的和他自己的「基本資料」是同一套，按哪一列就改哪一列；改了馬上生效，他會收到通知。 */
import { ErrorView, SkeletonRows } from "@kit/ui";
import { useForm } from "../../../account/data.ts";
import { useAdminParams } from "../../pages";
import { AdminScreen } from "../../screen.tsx";
import { Person } from "./body.tsx";
import { useOne } from "./data.ts";

export default function PersonPage() {
  const { id = "" } = useAdminParams<{ id: string }>();
  const { data, fail, loading, reload } = useOne(id);
  const form = useForm();
  return (
    <AdminScreen title={data?.profile.name ?? "會員"} up="/admin/people" onRefresh={reload}>
      {data && form.data ? <Person d={data} form={form.data} /> : loading || form.loading ? <SkeletonRows count={8} /> : <ErrorView fail={(fail ?? form.fail)!} onRetry={() => void Promise.all([reload(), form.reload()])} />}
    </AdminScreen>
  );
}

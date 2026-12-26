/** 我負責的一位會員（/me/assist/<編號>）。 */
import { useLocalSearchParams } from "expo-router";
import { ErrorView, Screen, SkeletonRows } from "@kit/ui";
import { useForm } from "../../../account/data.ts";
import { Person } from "../person/body.tsx";
import { useOne } from "../person/data.ts";

export default function AssistOne() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const { data, fail, reload } = useOne(id, true);
  const form = useForm();
  return (
    <Screen title={data?.profile.name ?? "會員"} up="/me/assist" onRefresh={reload}>
      {data && form.data ? <Person d={data} form={form.data} help /> : fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows count={8} />}
    </Screen>
  );
}

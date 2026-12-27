/** 個別指定容量的人（不看獎銜），和固定不能改的寰宇系統創辦人。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { Avatar, Button, EmptyState, ErrorView, FormBlock, lazyPart, ListRow, Pill, SkeletonRows, Text } from "@kit/ui";
import { gbText, type LockerExceptions } from "@shared/locker.ts";
import { whoText } from "../parts/person-pick.tsx";
import { Cols } from "../setting/cols.tsx";
import type { Given as Was } from "./quota-sheet";

const QuotaSheet = lazyPart(() => import("./quota-sheet"));
export default function Given() {
  const { data, fail, loading, reload } = useApi<LockerExceptions>("/admin/locker/exceptions", { fresh: 0 });
  const [open, setOpen] = useState<Was | "new" | null>(null);
  if (!data) return loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />;
  return (
    <>
      <Cols
        left={
          <FormBlock title="個別指定容量" hint="這幾位不照獎銜，照這裡寫的。">
            {data.given.length ? (
              <View>
                {data.given.map((x, i) => (
                  <ListRow key={x.person.id} line={i < data.given.length - 1} title={x.person.name} subtitle={whoText(x.person)} note={x.note || undefined} leading={<Avatar name={x.person.name} src={x.person.avatar} />} right={<Text bold tone="accent">{gbText(x.gb)}</Text>} onPress={() => setOpen(x)} />
                ))}
              </View>
            ) : (
              <EmptyState compact icon="people-outline" title="還沒有個別指定的人" />
            )}
            <Button fullWidth variant="secondary" icon="person-add-outline" label="指定某一位" onPress={() => setOpen("new")} />
          </FormBlock>
        }
        right={
          <FormBlock title="寰宇系統創辦人" hint="固定不能改：空間不限；他傳的任何檔案、連結都不問，一律「寰宇白金以上」看得到；他的 LINE 綁定也不能改。">
            <View>
              {data.founders.map((p, i) => (
                <ListRow key={p.id} line={i < data.founders.length - 1} title={p.name} subtitle={whoText(p)} leading={<Avatar name={p.name} src={p.avatar} />} right={<Pill icon="lock-closed" label="永久固定" />} />
              ))}
            </View>
          </FormBlock>
        }
      />
      {open ? <QuotaSheet was={open === "new" ? null : open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

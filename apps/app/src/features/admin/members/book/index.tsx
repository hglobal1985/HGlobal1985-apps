/** 人名簿：還沒註冊的人（上台的人、上手、配偶）。點一個人就到他的頁改資料；?id= 直接打開那一位。 */
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useMore } from "@kit/data";
import { go, useStay } from "@kit/layers";
import { Button, Chips, EmptyState, ErrorView, Field, List, SkeletonRows } from "@kit/ui";
import type { PersonRow } from "@shared/id-api.ts";
import { AdminScreen } from "../../screen.tsx";
import { PickRow, usePick } from "../bulk/pick.tsx";
import { idMore } from "../data.ts";
import { useSlow } from "../find.tsx";
import { MemberLine } from "../member-line.tsx";
import { lineOf, sorted } from "../people/filters.ts";
import { useMay } from "../person/data.ts";
import { Two } from "../two.tsx";
import { NameSheet } from "./name-sheet.tsx";
import { Tools } from "./sheet-tools.tsx";

const LACK = [{ key: "", label: "全部" }, { key: "avatar", label: "沒有大頭照" }, { key: "titles", label: "沒有傳統職業" }, { key: "rank", label: "沒有獎銜" }, { key: "center", label: "沒有中心" }, { key: "non_amway", label: "訪客" }] as const;
type Lack = (typeof LACK)[number]["key"];
export default function Book() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  useEffect(() => {
    if (id) go(`/admin/people/${id}`, "replace");
  }, [id]);
  const [lack, setLack] = useStay<Lack>("lack", "");
  const [text, setText] = useStay("text", "");
  const [open, setOpen] = useState<"" | "new" | "file">("");
  const q = useSlow(text);
  const what = lack === "non_amway" ? { identities: [lack] } : lack ? { lack } : {};
  const where = { book: true, names: true, ...(q ? { text: q } : {}), ...what };
  const { items, first, more, loading, fail, reload } = useMore<PersonRow, { items: PersonRow[]; next: string | null; total: number | null }>(id ? null : idMore("people/list", where));
  useEffect(() => more?.(), [more]);
  const pick = usePick({ where, items, total: first?.total ?? null, can: useMay().can(["who"]) });
  if (id) return <AdminScreen code="book">{null}</AdminScreen>;
  return (
    <AdminScreen code="book" count={first?.total ?? undefined} onRefresh={reload} top={pick.top} footer={pick.footer}>
      <Two>
        <Button fullWidth icon="add" label="新增一個人" onPress={() => setOpen("new")} />
        <Button fullWidth variant="secondary" icon="document-text-outline" label="試算表" onPress={() => setOpen("file")} />
      </Two>
      <Field kind="search" value={text} onChange={setText} placeholder="名字、其他寫法" clearable />
      <Chips<Lack> scroll options={[...LACK]} value={lack} onChange={setLack} />
      {pick.start}
      {loading ? (
        <SkeletonRows count={8} />
      ) : fail && !items.length ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : (
        <View>
          <List
            items={sorted(items, "name")} keyOf={(p) => p.id} rowHeight={72}
            empty={<EmptyState icon="book-outline" title={q || lack ? "沒有符合的人" : "人名簿是空的"} body="還沒註冊的講師、上手可以先放在這裡，註冊以後再合成一個。" />}
            render={(p) => (
              <PickRow pick={pick} id={p.id} name={p.name}>
                {(still) => <MemberLine m={p} still={still} line={!still} sub={lineOf(p)} note={p.aliases?.length ? `也寫成：${p.aliases.join("、")}` : undefined} />}
              </PickRow>
            )}
          />
        </View>
      )}
      {open === "new" ? <NameSheet onClose={() => setOpen("")} /> : open === "file" ? <Tools onClose={() => setOpen("")} /> : null}
      {pick.sheet}
    </AdminScreen>
  );
}

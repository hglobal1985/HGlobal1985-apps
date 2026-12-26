/** 後台一位會員（/admin/people/<編號>）：看到的和他自己的「基本資料」是同一套，按哪一列就改哪一列；改了馬上生效，他會收到通知。 */
import { useState } from "react";
import { Button, Card, ErrorView, SkeletonRows, Text } from "@kit/ui";
import type { FormView, PersonOne } from "@shared/id-api.ts";
import { useAdminParams } from "../../pages";
import { Cols } from "../../setting/cols.tsx";
import { AdminScreen } from "../../screen.tsx";
import { useForm } from "../../../account/data.ts";
import { Block } from "../../../account/profile/blocks.tsx";
import { Sheet } from "../../../account/profile/sheets.tsx";
import { WhoseIs } from "../../../account/whose.tsx";
import { pairOfProfile } from "../couples/pair.ts";
import { BindSheet, PairSheet } from "../couples/pair-sheet.tsx";
import { Account } from "./account.tsx";
import { Acts } from "./acts.tsx";
import { PRIVATE, useMay, useOne, whoseOf } from "./data.ts";
import { Head } from "./head.tsx";
import { Contact } from "./private.tsx";
import { Recent } from "./recent.tsx";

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
function Person({ d, form }: { d: PersonOne; form: FormView }) {
  const { hq, can } = useMay();
  const [open, setOpen] = useState<string | null>(null);
  const p = d.profile;
  const close = () => setOpen(null);
  // 電話、生日、信箱、介面語言只有本人改得到，這裡不列
  const shown = { ...form, fields: form.fields.filter((f) => !PRIVATE.has(f.key)) };
  const pair = open === "couple" ? pairOfProfile(p) : null;
  const left = (
    <>
      <Head d={d} onAvatar={hq && p.registered ? () => setOpen("avatar") : undefined} />
      {p.missing.length && p.registered ? (
        <Card>
          <Text tone="warning" bold>
            還有必填的沒填：{p.missing.map((k) => form.fields.find((f) => f.key === k)?.label ?? k).join("、")}
          </Text>
        </Card>
      ) : null}
      {form.blocks.map((b) => (
        <Block key={b.key} group={b.key} title={b.label} profile={p} form={shown} onOpen={setOpen} can={can} />
      ))}
    </>
  );
  const right = (
    <>
      {hq && p.registered ? <Contact id={p.id} /> : null}
      {p.registered ? <Account d={d} /> : null}
      {hq && p.registered ? <Acts d={d} /> : null}
      {hq && !p.registered ? <Button fullWidth variant="secondary" icon="book-outline" label="在人名簿裡打開" href={`/admin/book?id=${encodeURIComponent(p.id)}`} /> : null}
      {hq ? <Recent id={p.id} /> : null}
    </>
  );
  return (
    <WhoseIs value={whoseOf(p.id, p.name, hq)}>
      <Cols left={left} right={right} />
      {open === "couple" ? pair ? <PairSheet pair={pair} onClose={close} /> : <BindSheet a={{ id: p.id, name: p.name }} onClose={close} /> : <Sheet open={open} profile={p} form={shown} onOpen={setOpen} onClose={close} />}
    </WhoseIs>
  );
}

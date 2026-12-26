/** 一位會員的內容：上面名片、下面一塊一塊的資料，右邊是帳號和管理。後台和「我負責的會員」共用。 */
import { useState } from "react";
import { Card, Text } from "@kit/ui";
import type { FormView, PersonOne } from "@shared/id-api.ts";
import { Block } from "../../../account/profile/blocks.tsx";
import { Sheet } from "../../../account/profile/sheets.tsx";
import { WhoseIs } from "../../../account/whose.tsx";
import { Cols } from "../../setting/cols.tsx";
import { BookCard } from "../book/book-card.tsx";
import { pairOfProfile } from "../couples/pair.ts";
import { BindSheet, PairSheet } from "../couples/pair-sheet.tsx";
import { Account } from "./account.tsx";
import { Acts } from "./acts.tsx";
import { PRIVATE, useMay, whoseOf } from "./data.ts";
import { Head } from "./head.tsx";
import { Contact } from "./private.tsx";
import { Recent } from "./recent.tsx";

/** help＝從「我負責的會員」進來的：只有可以代改的那幾欄，沒有帳號、紀錄。 */
export function Person({ d, form, help }: { d: PersonOne; form: FormView; help?: boolean }) {
  const { hq: boss, can: may } = useMay();
  const can = (keys: readonly string[]) => may(keys) && (!help || keys.every((k) => k === "who" || k in d.profile.fields));
  const hq = boss && !help;
  const [open, setOpen] = useState<string | null>(null);
  const p = d.profile;
  const close = () => setOpen(null);
  // 電話、生日、信箱、介面語言只有本人改得到，這裡不列
  const shown = { ...form, fields: form.fields.filter((f) => !PRIVATE.has(f.key) && (!help || f.key in p.fields)).map((f) => ({ ...f, label: f.label.replace(/^我的/, "") })) };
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
        <Block key={b.key} group={b.key} title={help ? b.label.replace(/（.*）$/, "") : b.label} profile={p} form={shown} onOpen={setOpen} can={can} skip={help ? ["member_number"] : undefined} />
      ))}
    </>
  );
  const right = (
    <>
      {hq && p.registered ? <Contact id={p.id} /> : null}
      {p.registered && !help ? <Account d={d} /> : null}
      {hq && p.registered ? <Acts d={d} /> : null}
      {hq && !p.registered ? <BookCard id={p.id} name={p.name} aliases={d.aliases ?? []} /> : null}
      {hq ? <Recent id={p.id} /> : null}
    </>
  );
  return (
    <WhoseIs value={whoseOf(p.id, p.name, hq)}>
      {help ? left : <Cols left={left} right={right} />}
      {open === "couple" ? pair ? <PairSheet pair={pair} onClose={close} /> : <BindSheet a={{ id: p.id, name: p.name }} onClose={close} /> : <Sheet open={open} profile={p} form={shown} onOpen={setOpen} onClose={close} />}
    </WhoseIs>
  );
}

/**
 * 「批次修改」面板：打開要改的欄位、選好，下面就看得到會改幾位、哪幾位不改；按發布馬上生效，五秒內可以整批復原。
 * 人多時一段一段送；中途斷掉就停在這裡寫清楚做到哪裡，按「接著做」從還沒改的接下去。
 */
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { api, errorText, RequestError } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Card, EditSheet, ErrorView, ProgressBar, SkeletonRows, Text, undoBar } from "@kit/ui";
import type { BulkDone, BulkPlan, BulkSet } from "@shared/bulk.ts";
import { problemOf, useForm } from "../../../account/data.ts";
import { freshId } from "../data.ts";
import { useMay } from "../person/data.ts";
import { Fields, type Trouble } from "./fields.tsx";
import { doneSay, type Draft, headSay, lackOf, sendAll, setOf } from "./plan.ts";
import { Summary } from "./summary.tsx";

/** 選好了就先問伺服器會變成怎樣（不會寫進去）；停下來不動了才問。 */
function usePlan(ids: readonly string[], set: BulkSet | null) {
  const [got, setGot] = useState<{ sign: string; plan?: BulkPlan; bad?: Trouble } | null>(null);
  const [turn, setTurn] = useState(0);
  const sign = set ? JSON.stringify([turn, set]) : "";
  useEffect(() => {
    if (!sign) return;
    let live = true;
    const t = setTimeout(() => {
      api<BulkPlan>("POST", "/id/people/bulk/plan", { ids, set: (JSON.parse(sign) as [number, BulkSet])[1] }).then(
        (plan) => live && setGot({ sign, plan }),
        (e: unknown) => live && setGot({ sign, bad: { ...problemOf(e), text: errorText(e) } }),
      );
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [sign, ids]);
  const now = got && got.sign === sign ? got : null;
  return { plan: now?.plan ?? null, bad: now?.bad ?? null, busy: !!sign && !now, again: () => setTurn(turn + 1) };
}
/** 沒有連上、網站在忙、剛好兩邊同時送：再送一次就好。其他的（沒有權限…）再送也一樣。 */
const again = (e: unknown): boolean => e instanceof RequestError && (e.status === 0 || e.status >= 500 || e.code === "changed");
const rest = () => new Promise((done) => setTimeout(done, 1500));
/** 送到一半：已經改好幾位、還有誰沒改、為什麼停下來。 */
type Half = { batch: string; set: BulkSet; done: number; skip: number; left: string[]; all: number; why: string | null };

export default function BulkSheet({ ids, help, onDone, onClose }: { ids: readonly string[]; /** 從「我負責的會員」進來的。 */ help?: boolean; onDone: () => void; onClose: () => void }) {
  const { sp } = useTheme();
  const { data: form, fail, reload } = useForm();
  const { hq, can } = useMay();
  const [d, setD] = useState<Draft>({});
  const [half, setHalf] = useState<Half | null>(null);
  /** 送到哪裡了：關面板時要拿來寫「已改好幾位・復原」。 */
  const went = useRef<{ batch: string; done: number; skip: number; whole: boolean } | null>(null);
  const [sending, closed] = [useRef(false), useRef(false)];
  const lack = form ? lackOf(d, form) : "";
  const { plan, bad, busy, again: retry } = usePlan(ids, form && lack === null && !half ? setOf(d, form) : null);

  /** 關掉面板時（做完、或做到一半不做了）：已經改好的那幾位都可以復原。 */
  const say = () => {
    const w = went.current;
    if (!w?.done) return;
    undoBar({ id: `id.batch:${w.batch}`, label: doneSay(w.done, w.skip, w.whole) }, freshId);
    freshId();
  };
  const close = () => {
    closed.current = true;
    onClose();
    if (went.current?.whole) onDone();
    if (!sending.current) say();
  };
  const send = async (from: Half): Promise<boolean> => {
    if (sending.current) return false;
    sending.current = true;
    setHalf({ ...from, why: null });
    const r = await sendAll(from.left, (part) => api<BulkDone>("POST", "/id/people/bulk/save", { batch: from.batch, ids: part, set: from.set }), {
      again, rest, quit: () => closed.current, tick: (n) => setHalf((h) => h && { ...h, done: from.done + n, left: from.left.slice(n) }),
    });
    const [done, skip] = [from.done + r.done.length, from.skip + r.skip];
    sending.current = false;
    went.current = { batch: from.batch, done, skip, whole: !r.left.length };
    // 送到一半面板就被關掉：這一段送完才知道改好幾位，現在說。
    if (closed.current) say();
    else if (r.stop) setHalf({ ...from, done, skip, left: r.left, why: errorText(r.stop) });
    return !r.left.length;
  };
  const save = () => (half ? send(half) : plan && form ? send({ batch: plan.batch, set: setOf(d, form), done: 0, skip: 0, left: plan.ids, all: plan.ids.length, why: null }) : false);

  const inside = !!bad?.field;
  return (
    <EditSheet
      tall
      title="批次修改"
      subtitle={headSay(ids.length, plan)}
      dirty={!!half || Object.keys(d).length > 0}
      why={bad && !half ? (inside ? bad.text : "還沒看到結果，不能發布") : undefined}
      wait={half ? undefined : (lack ?? (busy ? "正在看會改到哪幾位…" : plan && !plan.ids.length ? "這幾位都不用改，原因寫在上面" : undefined)) || undefined}
      saveLabel={half ? (half.why ? "接著做" : "正在改") : plan?.ids.length ? `發布 ${plan.ids.length} 位` : "發布"}
      onSave={save}
      onClose={close}
    >
      {half ? (
        <Going h={half} />
      ) : !form ? (
        fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows count={6} />
      ) : (
        <View style={{ gap: sp(14) }}>
          <Fields form={form} d={d} onChange={setD} can={can} hq={hq && !help} bad={bad} />
          <Summary plan={plan} hq={hq} busy={busy} fail={bad && !inside ? bad.text : null} onRetry={retry} />
        </View>
      )}
    </EditSheet>
  );
}
function Going({ h }: { h: Half }) {
  const { sp } = useTheme();
  const did = h.all - h.left.length;
  return (
    <Card gap={12}>
      <Text variant="headline" role="status">
        {h.why ? `做到一半停下來了：改好 ${h.done} 位，還有 ${h.left.length} 位沒改` : `正在改 ${did}／${h.all} 位`}
      </Text>
      <ProgressBar value={h.all ? did / h.all : 0} label="改到第幾位" />
      {h.why ? (
        <View style={{ gap: sp(4) }}>
          <Text>{h.why}</Text>
          <Text tone="muted">按「接著做」會從還沒改的接下去，已經改好的不會再改一次。不做了就按「取消」，已經改好的可以復原。</Text>
        </View>
      ) : (
        <Text tone="muted">請先不要關掉這個畫面。</Text>
      )}
    </Card>
  );
}

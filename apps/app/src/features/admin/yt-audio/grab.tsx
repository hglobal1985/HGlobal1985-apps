/** 自己下載一支：貼網址，參數自己選，做好給下載按鈕（一小時內有效，不存在我們的空間）。 */
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { api, refresh } from "@kit/data";
import { openOutside } from "@kit/layers";
import { Button, Field, flashFail, Fold, ProgressBar, Select, Stepper, SwitchRow, Text } from "@kit/ui";
import { clockSec, VDA_ASK, VDA_FORMATS, VDA_MIN, type VdaAsk, type VdaFormat, type VdaStep, vdaWhy, vdaWrong } from "@shared/vda.ts";
import { KBPS, LANGS, minText } from "./rules.tsx";

const PATH = "/admin/yt-audio";
const FORMATS = (Object.keys(VDA_FORMATS) as VdaFormat[])
  .map((key) => ({ key, label: VDA_FORMATS[key].label, group: VDA_FORMATS[key].kind === "sound" ? "只要聲音" : "影片", ...(VDA_FORMATS[key].units > 1 ? { sub: "比較貴：一支算 2 次" } : {}) }))
  .sort((a, b) => Number(a.group === "影片") - Number(b.group === "影片"));
/** 問同一筆最多問幾次（一次大約二十秒）。 */
const ASKS = 45;
export function Grab() {
  const [a, setA] = useState<VdaAsk>(VDA_ASK);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [step, setStep] = useState<VdaStep | null>(null);
  const [busy, setBusy] = useState(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  const set = (o: Partial<VdaAsk>) => setA((x) => ({ ...x, ...o }));
  const [start, stop] = [clockSec(from), clockSec(to)];
  const ask: VdaAsk = { ...a, from: start ?? 0, to: stop ?? 0 };
  const why = vdaWhy(ask);
  const wrong = start === null || stop === null ? "時間請寫成 1:30 這樣" : vdaWrong(ask);
  const go = async () => {
    setBusy(true);
    setStep(null);
    try {
      let s = await api<VdaStep>("POST", `${PATH}/grab`, ask);
      for (let i = 0; !s.done && here.current && i < ASKS; i++) {
        setStep(s);
        s = { ...(await api<VdaStep>("POST", `${PATH}/grab/step`, { id: s.id, job: s.job })), title: s.title };
      }
      setStep(s.done ? s : { ...s, done: true, note: "等了很久還沒好，晚點再試" });
      void refresh(PATH);
    } catch (e) {
      flashFail(e);
      setStep(null);
    }
    setBusy(false);
  };
  return (
    <Fold title="自己下載一支" sub="聲音、影片都可以，格式和畫質自己選">
      <View style={{ gap: 14 }}>
        <Field kind="url" label="影片網址" value={a.url} onChange={(url) => set({ url })} placeholder="YouTube、TikTok、IG、臉書的影片" />
        <Select label="格式" value={a.format} options={FORMATS} onChange={(format) => set({ format })} />
        <Select label="音質" value={String(a.kbps)} options={KBPS} disabled={!!why.kbps} hint={why.kbps} onChange={(k) => set({ kbps: Number(k) })} />
        <Select label="聲音的語言" value={a.lang} options={LANGS} onChange={(lang) => set({ lang })} hint="影片有好幾種語言才有用。" />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field label="從哪裡開始" value={from} onChange={setFrom} placeholder="空白＝從頭" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="到哪裡結束" value={to} onChange={setTo} placeholder="例：12:30" />
          </View>
        </View>
        <SwitchRow label="長影片也要" sub="超過 3 小時（4K、8K 超過 30 分鐘），至少扣三倍的錢" value={a.long} onChange={(long) => set({ long })} />
        <Stepper label="最長多久" value={a.maxMin} min={VDA_MIN.lo} max={VDA_MIN.hi} step={30} say={minText} onChange={(maxMin) => set({ maxMin })} />
        <SwitchRow label="一定要這個畫質" sub={why.exact || "沒有這個畫質就不要，也不扣錢；關著會給比較低的"} value={a.exact && !why.exact} disabled={!!why.exact} onChange={(exact) => set({ exact })} />
        <SwitchRow label="畫面、聲音分開" sub={why.split || "分成兩個檔，包成一個壓縮檔"} value={a.split && !why.split} disabled={!!why.split} onChange={(split) => set({ split })} />
        {a.url.trim() && wrong ? <Text tone="danger">{wrong}</Text> : null}
        <Button fullWidth loading={busy} disabled={!!wrong} label="開始下載" onPress={() => void go()} />
        {step ? <Result s={step} /> : null}
        <Text variant="caption" tone="muted">
          一支不到 1 元，和自動拿的算在同一個次數上限裡。1080p 影片 30 分鐘以上扣兩倍、一小時以上扣三倍。
        </Text>
      </View>
    </Fold>
  );
}
function Result({ s }: { s: VdaStep }) {
  return (
    <View style={{ gap: 8 }}>
      {s.title ? (
        <Text bold lines={2}>
          {s.title}
        </Text>
      ) : null}
      {s.link ? (
        <>
          <Button fullWidth variant="secondary" icon="download-outline" label="下載檔案" onPress={() => openOutside(s.link)} />
          <Text variant="callout" tone="muted">
            做好了，一小時內有效。
          </Text>
        </>
      ) : s.done ? (
        <Text tone="danger">{s.note}</Text>
      ) : (
        <>
          <ProgressBar value={s.percent / 100} label="做到幾成" />
          <Text variant="callout" tone="muted">
            對方正在準備，請留在這一頁。
          </Text>
        </>
      )}
    </View>
  );
}

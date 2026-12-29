/** 看檔案的畫面：全站只有一個。上面一條有名字、下載、關閉；按返回也是關閉。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { apiUrl, errorText, keepDoc, keptDoc, mine, RequestError } from "@kit/data";
import { useLayer } from "@kit/layers";
import { ThemeProvider, useDeviceInsets, useTheme } from "@kit/theme";
import { Button, flashText, IconButton, Img, Overlay, Text, ZoomBox } from "@kit/ui";
import { saveUrl } from "./save";
import { maySave } from "./save-gate.tsx";
import { type ViewFile, viewing } from "./view.ts";
import { lookOf } from "./viewer/kind.ts";
import { OfficeView } from "./viewer/office.web.tsx";
import { paper } from "./viewer/paper.ts";
import { Note } from "./viewer/parts.tsx";
import { PdfView } from "./viewer/pdf.web.tsx";
import { SheetView } from "./viewer/excel.web.tsx";

const close = () => viewing.set(null);
export default function Viewer() {
  const f = viewing.use();
  return f ? <Shown file={f} /> : null;
}
function Shown({ file }: { file: ViewFile }) {
  useLayer(true, close);
  return (
    <Overlay label={`看檔案：${file.name}`}>
      <ThemeProvider mode="dark">
        <Page file={file} />
      </ThemeProvider>
    </Overlay>
  );
}
function Page({ file }: { file: ViewFile }) {
  const { c } = useTheme();
  const safe = useDeviceInsets();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!(await maySave(file.gate))) return;
    setBusy(true);
    try {
      await saveUrl(await file.save!());
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: paper.wall }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingTop: safe.top + 4, paddingBottom: 4, paddingHorizontal: 4, backgroundColor: paper.strip }}>
        <IconButton icon="close" label="關閉" color={c.textOnAccent} size={28} onPress={close} />
        <Text bold lines={1} style={{ flex: 1, color: c.textOnAccent }}>
          {file.name}
        </Text>
        {file.save ? <Button size="small" variant="secondary" icon="download-outline" label="下載" loading={busy} onPress={() => void save()} /> : null}
      </View>
      <Inside file={file} />
    </View>
  );
}
function Inside({ file }: { file: ViewFile }) {
  const look = lookOf(file);
  const [at, setAt] = useState<{ file: ViewFile; url?: string; error?: string } | null>(null);
  const can = !!look.how;
  useEffect(() => {
    let on = true;
    let own = "";
    if (can)
      urlOf(file).then(
        (url) => {
          if (url.startsWith("blob:")) own = url;
          if (on) setAt({ file, url });
          else URL.revokeObjectURL(own);
        },
        (e: unknown) => on && setAt({ file, error: errorText(e) }),
      );
    return () => {
      on = false;
      if (own) URL.revokeObjectURL(own);
    };
  }, [file, can]);
  if (!look.how) return <Note text={look.why} />;
  if (!at || at.file !== file) return <Note text="正在打開…" />;
  if (!at.url) return <Note text={at.error ?? "檔案打不開"} />;
  if (look.how === "pdf") return <PdfView url={at.url} />;
  if (look.how === "xlsx") return <SheetView url={at.url} />;
  if (look.how === "text") return <TextView url={at.url} />;
  if (look.how === "image")
    return (
      <View style={{ flex: 1 }}>
        <ZoomBox onDown={close}>
          <Img src={at.url} w={1600} fill fit="contain" eager clear alt={file.name} fallback="none" />
        </ZoomBox>
      </View>
    );
  return <OfficeView url={at.url} kind={look.how} />;
}
/** 看過的在背後存一份；連不上網路時拿存過的那一份（不能看了、下架了不算連不上）。 */
async function urlOf(f: ViewFile): Promise<string> {
  const who = mine() ?? "";
  try {
    const url = apiUrl((await f.ask()).url);
    if (f.id) setTimeout(() => void keepDoc(f.id!, who, url, f.size), KEEP_MS);
    return url;
  } catch (e) {
    const old = f.id && !(e instanceof RequestError && e.status >= 400 && e.status < 500) ? await keptDoc(f.id, who) : null;
    if (!old) throw e;
    flashText("現在連不上網路，這是手機裡存的那一份");
    return old;
  }
}
/** 先讓畫面把檔案讀完，再存一份，不和它搶網路。 */
const KEEP_MS = 4000;
/** 文字檔最多先讀這麼多，再長的請下載。 */
const TEXT_MAX = 400_000;
function TextView({ url }: { url: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    fetch(url, { credentials: "include" })
      .then(async (r) => (r.ok ? (await r.text()).slice(0, TEXT_MAX) : "檔案讀不到，請關掉再打開一次"))
      .then((t) => on && setText(t), () => on && setText("檔案讀不到，請檢查網路"));
    return () => {
      on = false;
    };
  }, [url]);
  if (text === null) return <Note text="正在打開…" />;
  return <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: 16, background: paper.sheet, color: paper.ink, whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 17, lineHeight: 1.7 }}>{text}</div>;
}

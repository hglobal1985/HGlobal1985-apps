/** 編輯工作室：/studio/<課程編號>（?lesson=、?block= 直接打開那一支、那一塊；?at= 捲到那一堂）、/studio/new?series=&brand=&copy=&kind=&unit=。 */
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { put, useApi, withQuery } from "@kit/data";
import { go, pressBack, useUnsaved } from "@kit/layers";
import { useSession } from "@kit/session";
import { AdminTheme, useTheme } from "@kit/theme";
import { ErrorView, flashText, Loading, LoginPrompt } from "@kit/ui";
import type { StudioCourse } from "@shared/studio.ts";
import { dropSending } from "./art-send.ts";
import { carry } from "./carry.ts";
import { Desk, DeskProvider, useChanges } from "./desk.ts";
import { Editor, type Kept } from "./editor.tsx";
import { pour } from "./imports/pour.ts";
import { lookAt } from "./look-at";
import { publish } from "./publish.ts";

const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);
export default function StudioPage() {
  const p = useLocalSearchParams();
  const id = one(p.id) ?? "";
  const fresh = id === "new";
  const path = fresh ? withQuery("/studio/new", { series: one(p.series), brand: one(p.brand), copy: one(p.copy), kind: one(p.kind), unit: one(p.unit) }) : `/studio/courses/${encodeURIComponent(id)}`;
  return (
    <AdminTheme>
      <Door key={path} path={path} fresh={fresh} lesson={one(p.lesson)} block={one(p.block)} at={one(p.at)} />
    </AdminTheme>
  );
}
/** 從別的地方（後台「全部內容」）點進來，要直接打開的那一支或那一塊。 */
type Start = { lesson?: string; block?: string; at?: string };
function Door({ path, fresh, ...start }: { path: string; fresh: boolean } & Start) {
  const { c } = useTheme();
  const { state, viewer } = useSession();
  const { data, fail, reload } = useApi<StudioCourse>(viewer ? path : null, { fresh: 0 });
  // 新的一張卡每次重抓都是另一個編號：只用第一次拿到的。
  if (data) return <Room now={data} fresh={fresh} me={viewer?.id ?? ""} {...start} />;
  return (
    <View style={{ flex: 1, justifyContent: "center", backgroundColor: c.background }}>
      {!viewer && state !== "unknown" ? <LoginPrompt title="登入後才能編輯" /> : fail ? <ErrorView fail={fail} onRetry={reload} /> : <Loading />}
    </View>
  );
}
function Room({ now, fresh, me, lesson, block, at }: { now: StudioCourse; fresh: boolean; me: string } & Start) {
  const [desk] = useState(() => {
    const d = new Desk(now, fresh, me);
    if (lesson && now.doc.lessons[lesson]) d.open.set({ on: "lesson", id: lesson });
    else if (block && now.doc.blocks[block]) d.open.set({ on: "block", id: block });
    const had = fresh ? carry.get() : null;
    if (had) {
      d.know(...had.media);
      d.set((doc) => {
        const got = pour(doc, had, "");
        d.after = got.after;
        return got.doc;
      });
    }
    return d;
  });
  useEffect(() => carry.set(null), []);
  useEffect(() => {
    desk.live = true;
    return () => void (desk.live = false);
  }, [desk]);
  useEffect(() => void (at && lookAt(at)), [at]);
  // 別人（或自己在另一台）發布了新的：接上去，自己還沒發布的修改留著。
  useEffect(() => {
    if (!fresh && now.ver > desk.course.get().ver) desk.take(now);
  }, [now, fresh, desk]);
  return (
    <DeskProvider value={desk}>
      <Work desk={desk} />
    </DeskProvider>
  );
}
function Work({ desk }: { desk: Desk }) {
  const { dirty } = useChanges();
  const up = desk.fresh ? "/find" : desk.course.get().path;
  const [had, setHad] = useState(() => desk.kept());
  // 新的卡發布好了，換成它自己的網址。要等「沒有還沒發布的修改」畫出來才能走，不然會被當成沒存就離開。
  const [made, setMade] = useState<StudioCourse | null>(null);
  useEffect(() => {
    if (!made || dirty) return;
    put(`/studio/courses/${made.id}`, made);
    go(`/studio/${made.id}`, "replace");
  }, [made, dirty]);
  useUnsaved(dirty, { save: () => publish(desk, { onMade: () => undefined }), discard: () => (dropSending(desk.id), desk.drop()), saveLabel: "發布", up });
  const kept = useMemo((): Kept | null => {
    if (!had) return null;
    return {
      n: had.n,
      at: had.at,
      take: () => {
        const skipped = had.take();
        setHad(null);
        if (skipped) flashText(`有 ${skipped} 項別人已經改過，沒有蓋回去`, "plain");
      },
      drop: () => {
        desk.forget();
        setHad(null);
      },
    };
  }, [had, desk]);
  // 已經開始改新的東西了，就不用再問上次的。
  return <Editor kept={dirty ? null : kept} onBack={() => pressBack(up)} onMade={setMade} />;
}

/** 短影音推薦後台：樣式共用的「子畫面管理」（哪一層開著、目前在調哪一色）。樣式只要放 <Stage …>，裡面用 go／adjust 打開。 */
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { LayerRoot, usePal } from "@/features/skin/kit";
import type { Studio } from "./use-studio";
import { AdjustPanel, BlockedList, EditGroup, LogList, PickTags, TryFeed, type Go, type View_ } from "./views";
import { AddWord, Keywords, VideoList, VideoTags, WordPage } from "./views-kw";

export type StageApi = { go: Go; adjust: string | null; setAdjust: (id: string | null) => void; /** 有子畫面蓋著。 */ covered: boolean };
export function Stage({ s, children, inlinePanel }: { s: Studio; children: (x: StageApi) => ReactNode; /** 樣式自己放調整面板（預設從下面升起來）。 */ inlinePanel?: boolean }) {
  const p = usePal();
  const [stack, setStack] = useState<View_[]>([]);
  const [adjust, setAdjust] = useState<string | null>(null);
  const go: Go = (v) => setStack((x) => [...x, v]);
  const color = (id: string) => {
    setStack([]);
    setAdjust(id);
  };
  return (
    <View style={{ flex: 1, backgroundColor: p.bg, overflow: "hidden" }}>
      <LayerRoot>
        {children({ go, adjust, setAdjust, covered: stack.length > 0 })}
        {adjust && !inlinePanel ? <AdjustPanel s={s} id={adjust} go={go} onClose={() => setAdjust(null)} /> : null}
        {stack.map((v, i) => {
          const base = { s, go, onClose: () => setStack((x) => x.slice(0, i)) };
          switch (v.k) {
            case "pick":
              return <PickTags key={i} {...base} into={v.into} onMade={color} />;
            case "edit":
              return <EditGroup key={i} {...base} id={v.id} />;
            case "kw":
              return <Keywords key={i} {...base} />;
            case "word":
              return <WordPage key={i} {...base} w={v.w} onColor={color} />;
            case "addword":
              return <AddWord key={i} {...base} w={v.w} />;
            case "videos":
              return <VideoList key={i} {...base} tag={v.tag} />;
            case "video":
              return <VideoTags key={i} {...base} id={v.id} />;
            case "try":
              return <TryFeed key={i} {...base} />;
            case "blocked":
              return <BlockedList key={i} {...base} who={v.who} />;
            case "log":
              return <LogList key={i} {...base} />;
          }
        })}
      </LayerRoot>
    </View>
  );
}

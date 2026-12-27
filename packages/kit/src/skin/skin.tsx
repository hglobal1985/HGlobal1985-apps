/**
 * 佈景。
 *   const { say, look } = useSkin();            // 文案、名稱
 *   <SkinPart part="continue" {...props} />     // 畫某一個插座；壞掉會自動換成經典校園的
 */
import { Component, createElement, type ComponentType, type ReactNode } from "react";
import { createStore } from "../store/store.ts";
import { reportCrash } from "../data/report.ts";
import { ErrorLine } from "../ui/error-view.tsx";
import { classic } from "./classic/index.ts";
import { skinLoader } from "./registry.ts";
import type { PartName, Skin, SkinParts } from "./types.ts";

const now = createStore<Skin>(classic);
/** 最後一次叫的是哪一款：先叫的比較慢才到，不可以蓋掉後叫的。 */
let want = "classic";
/** 換一款；載不到、沒有這一款，就留在經典校園。calm＝畫面已經在用了：看得到的那幾塊先下載好再換，不會空一下。 */
export async function wearSkin(id: string, calm = false): Promise<void> {
  want = id;
  if (id === now.get().id) return;
  const load = skinLoader(id);
  if (!load) return now.set(classic);
  try {
    const next = await load();
    if (calm) await loadParts(next, ["home", "today", "continue", "route", "profile", "player"]);
    if (want === id) now.set(next);
  } catch (e) {
    reportCrash(e, `skin:${id}`);
    if (want === id) now.set(classic);
  }
}
const loadParts = (skin: Skin, parts: readonly PartName[]): Promise<unknown> => Promise.all(parts.map((p) => (skin.parts[p] as { load?: () => Promise<unknown> }).load?.()));
export const useSkin = (): Skin => now.use();
export const currentSkin = (): Skin => now.get();

/** 這幾塊先下載好，等一下打開時直接畫得出來。 */
export const warmParts = (...parts: PartName[]): Promise<unknown> => loadParts(now.get(), parts);

export function SkinPart<K extends PartName>({ part, ...props }: { part: K } & SkinParts[K]) {
  const skin = useSkin();
  const Mine = skin.parts[part] as ComponentType<object>;
  const Safe = classic.parts[part] as ComponentType<object>;
  const inline = INLINE.has(part);
  // 經典校園的那一份自己也要包一層：連它都抓不到時，外面那一層會一直重畫、一直重抓，停不下來（2026-12-27 測到六秒抓了兩百多次）。
  const spare = Mine === Safe ? null : (
    <Guard name={`classic.${part}`} safe={null} inline={inline}>
      {createElement(Safe, props)}
    </Guard>
  );
  return (
    <Guard key={skin.id} name={`${skin.id}.${part}`} safe={spare} inline={inline}>
      <Mine {...props} />
    </Guard>
  );
}
/** 頁面裡的一小塊：壞了只有這一塊說「暫時打不開」。其他的（分頁列、短影音、大門）少了就不能用，交給整頁的錯誤畫面。 */
const INLINE = new Set<PartName>(["home", "today", "continue", "profile", "pass"]);
/** 某一款的某一塊畫壞了：換成經典校園的，不讓整頁跟著壞。 */
class Guard extends Component<{ name: string; safe: ReactNode; inline: boolean; children: ReactNode }, { bad: unknown }> {
  override state = { bad: null as unknown };
  static getDerivedStateFromError(bad: unknown) {
    return { bad: bad ?? new Error("unknown") };
  }
  override componentDidCatch(e: unknown) {
    reportCrash(e, `skin:${this.props.name}`);
  }
  override render() {
    if (!this.state.bad) return this.props.children;
    if (this.props.safe) return this.props.safe;
    if (this.props.inline) return <ErrorLine message="這裡暫時打不開" onRetry={() => this.setState({ bad: null })} />;
    throw this.state.bad;
  }
}

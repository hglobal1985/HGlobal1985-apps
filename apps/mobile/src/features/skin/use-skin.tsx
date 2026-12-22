/**
 * 一鍵更換介面（杜杜龍 2026-12-22，規範見 docs/rules/ui-templates.md）：同一個畫面有好幾種樣式，這裡決定現在畫哪一種。
 * 用法：`<SkinHost surface="reels-rec" skins={{ classic: Classic, hundred: Hundred }} data={共用的資料與動作} />`
 * - 樣式只收 data（共用 hook 算好的資料與動作），不自己抓資料、不自己存；所以換樣式不會動到資料，也不會掉草稿。
 * - 新樣式壞掉（畫面出錯）或被刪掉，自動退回原本樣式，並回報錯誤。
 */
import { Component, type ComponentType, type ReactNode } from "react";
import { CLASSIC, skinOf } from "@/api/client";
import { useSkinChoice } from "@/features/flags/use-feature";
import { reportClientError } from "@/lib/error-report";

export const useSkin = (surface: string): string => skinOf(useSkinChoice(), surface);

export type SkinMap<P> = { [CLASSIC]: ComponentType<{ data: P }> } & Record<string, ComponentType<{ data: P }>>;
export function SkinHost<P>({ surface, skins, data }: { surface: string; skins: SkinMap<P>; data: P }) {
  const key = useSkin(surface);
  const Classic = skins[CLASSIC];
  const Now = skins[key] ?? Classic;
  if (Now === Classic) return <Classic data={data} />;
  return (
    <BackToClassic key={key} fallback={<Classic data={data} />}>
      <Now data={data} />
    </BackToClassic>
  );
}

class BackToClassic extends Component<{ children: ReactNode; fallback: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  componentDidCatch(error: unknown) {
    reportClientError("skin", error);
  }
  render() {
    return this.state.bad ? this.props.fallback : this.props.children;
  }
}

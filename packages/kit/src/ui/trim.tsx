/** 佈景的小裝飾放在這裡面（theme/theme.tsx 的 Trims）：畫壞了就不畫，不可以讓整頁跟著壞。 */
import { Component, type ReactNode } from "react";
import { reportCrash } from "../data/report.ts";

export class Trim extends Component<{ children: ReactNode }, { bad: boolean }> {
  override state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  override componentDidCatch(e: unknown) {
    reportCrash(e, "skin:trim");
  }
  override render() {
    return this.state.bad ? null : this.props.children;
  }
}

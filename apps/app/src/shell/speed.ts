/** 量速度（手機 App 版）：還沒有量，先留著一樣的名字。說明看 speed.web.ts。 */
import type { MishapKind, SpeedKind } from "@shared/ops.ts";

export function speed(_k: SpeedKind | MishapKind, _ms: number): void {}
export function watchSpeed(): void {}
export function pageShown(): void {}

/** AI 中心各段共用：資料從哪裡來、改一項馬上生效。 */
import type { AiView } from "@shared/ai.ts";
import type { AskBy } from "@shared/ai-models.ts";

export const AI_AT = "/admin/ai";
export type AiChange = Partial<Pick<AiView, "mode" | "effort" | "autoReturn">> & { askBy?: AskBy; askChars?: number; askNotice?: string; models?: Record<string, string>; daily?: number; monthUsd?: number };
export type Part = { v: AiView; /** 改一項：馬上生效，五秒內可以復原。 */ change: (x: AiChange) => void; busy: boolean };

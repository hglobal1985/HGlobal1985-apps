/** 按了打不開的時候：沒登入的帶去登入（還不知道是誰的先等一下）；身分、獎銜、中心不合的說原因，並且帶他去可以處理的地方；其他的說原因。 */
import type { GateResult } from "@shared/gate.ts";
import type { CoursePage } from "@shared/watch/course.ts";
import { errorText, RequestError } from "@kit/data";
import { go } from "@kit/layers";
import { sessionStore } from "@kit/session";
import { flashText } from "@kit/ui";
import { explainShut } from "@/features/share/explain.ts";

export function denied(page: CoursePage, why: GateResult | unknown): void {
  const gate = typeof why === "object" && why !== null && "open" in why ? (why as GateResult) : null;
  if (gate ? gate.why === "login" : why instanceof RequestError && why.status === 401) return sessionStore.get().state === "unknown" ? flashText("正在認你是誰，等一下再按一次") : go(`/gate?back=${encodeURIComponent(page.card.path)}`);
  if (gate && explainShut(gate, page.info.kinds)) return;
  flashText(gate ? gate.text || "現在還不能看" : errorText(why), gate ? "plain" : "bad");
}

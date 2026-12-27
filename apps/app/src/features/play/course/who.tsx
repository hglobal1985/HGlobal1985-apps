/** 上台者那一行。有人傳統職業不只一個時，每秒換一個（杜杜龍 2026-12-10）。 */
import type { Who } from "@shared/content.ts";
import type { PagePerson } from "@shared/watch/course.ts";
import { hasTurns, speakersOf } from "@shared/watch/steps.ts";
import { useTurn } from "@kit/ui/turn.ts";

export function WhoLine({ list, names }: { list: readonly Who[]; names: ReadonlyMap<string, PagePerson> }) {
  return speakersOf(list, names, useTurn(hasTurns(list)));
}

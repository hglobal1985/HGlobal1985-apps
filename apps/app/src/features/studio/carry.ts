/** 在管理中心先收好的東西，帶去新開的那一張卡。 */
import { createStore } from "@kit/store";
import type { LessonDoc, MediaInfo } from "@shared/studio.ts";

export const carry = createStore<{ lessons: LessonDoc[]; media: MediaInfo[] } | null>(null);

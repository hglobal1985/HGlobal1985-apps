import type { Film } from "./lib.mjs";
export function trash(root: string, films: Map<string, Film>, done: Record<string, string>, kept: Record<string, [string, string][]>, o: { ask: (back: string[]) => Promise<{ trash: string[] }>; now?: number }): Promise<{ put: number; back: number; lost: string[] }>;

import type { Film } from "./lib.mjs";
export const MINE: string;
export function fileName(old: string, title: string): string;
export function edit(films: Map<string, Film>, list: readonly { id: string; title: string; caption: string; tags: string[]; name: boolean }[], now?: string): Promise<number>;

import type { IncomingMessage, ServerResponse } from "node:http";
import type { Film } from "./lib.mjs";
export function send(o: { key: string; site: string; fetcher?: unknown }, method: string, path: string, body: string | Uint8Array): Promise<any>;
export function handler(o: { key: string; root: string; films: () => Map<string, Film>; site: string }): (req: IncomingMessage, res: ServerResponse) => Promise<void>;
export function push(o: { key: string; site: string; fetcher?: unknown }, films: Map<string, Film>, done: Record<string, string>, more?: { shrink?: (file: string) => Promise<Uint8Array | undefined>; wait?: number }): Promise<number>;
export function lost(films: Map<string, Film>, done: Record<string, string>, missed: Map<string, number>): string[];
export function gone(o: { key: string; site: string; fetcher?: unknown }, films: Map<string, Film>, done: Record<string, string>, missed: Map<string, number>): Promise<{ n: number; hold: number }>;

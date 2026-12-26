import type { ShellAssets } from "../../learn/src/shell/types.ts";
export function buildStage(o?: { out?: string; v?: string; minify?: boolean; app?: ShellAssets["app"] }): Promise<ShellAssets & { sizes: Record<string, string> }>;

export declare const KEEP_DAYS: number;
export declare const KEEP_BUILDS: number;
export declare function buildFiles(files: Record<string, { type: string; data: string; br?: string }>): Map<string, string>;
export declare function toDelete(builds: { key: string; at: number; files: string[] }[], objects: { key: string; at: number }[], now: number): string[];
export declare function keepStatic(files: Record<string, { type: string; data: string; br?: string }>, label: string): void;
export declare function keepThisBuild(sha: string): Promise<void>;

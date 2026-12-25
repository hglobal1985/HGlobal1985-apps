export function smoke(o: { url: string; name: string; version?: string; sha: string; closed?: boolean; tries?: number; wait?: number; fetch?: typeof fetch }): Promise<string[]>;

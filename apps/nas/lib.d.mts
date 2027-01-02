/** 給行動大學的測試用的型別。 */
export const VER: number;
export type Film = { id: string; file: string; cover: string | null; json: string | null; mark: string; send: Record<string, unknown> };
export function scan(root: string, old?: Map<string, Film>): Promise<Map<string, Film>>;

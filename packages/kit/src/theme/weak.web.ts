/** 比較慢的手機（核心少、記憶體小）：裝飾用的動畫放少一點。 */
export const weak = (): boolean => (navigator.hardwareConcurrency ?? 8) <= 4 || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 3;

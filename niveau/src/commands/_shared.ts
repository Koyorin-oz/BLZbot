// DESTINATION: niveau/src/commands/_shared.ts  (ignoré par le loader : préfixe « _ »)
import { fmt } from '../utils/time';

export const money = (n: number): string => `${fmt(n)} starss`;
/** Timestamp Discord relatif (`R`), long (`f`) ou heure (`t`). */
export const ts = (ms: number, style: 'R' | 'f' | 't' = 'R'): string => `<t:${Math.floor(ms / 1000)}:${style}>`;
export const hexToInt = (hex: string): number => parseInt(hex.replace('#', ''), 16);

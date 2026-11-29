// DESTINATION: niveau/src/utils/time.ts  (remplace time.js)
const parisFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export interface ParisParts { date: string; hour: number; minute: number }

export function parisParts(d: Date = new Date()): ParisParts {
    const o: Record<string, string> = {};
    for (const p of parisFmt.formatToParts(d)) o[p.type] = p.value;
    return { date: `${o.year}-${o.month}-${o.day}`, hour: Number(o.hour), minute: Number(o.minute) };
}

export function parisDate(d: Date = new Date()): string {
    return parisParts(d).date;
}

/** Décale une date ISO (YYYY-MM-DD) de `days` jours. */
export function shiftDate(iso: string, days: number): string {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days));
    const p = (n: number) => String(n).padStart(2, '0');
    return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
}

/** Nombre de jours entre deux dates ISO (b - a). */
export function diffDays(a: string, b: string): number {
    const ms = (s: string) => {
        const [y, m, d] = s.split('-').map(Number);
        return Date.UTC(y, m - 1, d);
    };
    return Math.round((ms(b) - ms(a)) / 86_400_000);
}

export const fmt = (n: number): string => Math.floor(n).toLocaleString('fr-FR');

/** 8 400 000 ms -> « 2 h 20 » ; 2 520 000 -> « 42 min » ; < 1 min -> « moins d'1 min ». */
export function fmtDuration(ms: number): string {
    const total = Math.max(0, Math.round(ms / 60_000));
    if (total < 1) return 'moins d’1 min';
    const h = Math.floor(total / 60), m = total % 60;
    return h ? `${h} h${m ? ` ${String(m).padStart(2, '0')}` : ''}` : `${m} min`;
}
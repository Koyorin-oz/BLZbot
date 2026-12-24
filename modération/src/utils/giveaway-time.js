'use strict';

const chrono = require('chrono-node');

const TIMEZONE = 'Europe/Paris';
const DAY_MS = 24 * 60 * 60 * 1000;
const DURATION_UNITS = new Map([
    ['y', 365 * DAY_MS], ['yr', 365 * DAY_MS], ['yrs', 365 * DAY_MS],
    ['year', 365 * DAY_MS], ['years', 365 * DAY_MS],
    ['an', 365 * DAY_MS], ['ans', 365 * DAY_MS], ['annee', 365 * DAY_MS], ['annees', 365 * DAY_MS],
    ['mo', 30 * DAY_MS], ['mos', 30 * DAY_MS], ['month', 30 * DAY_MS], ['months', 30 * DAY_MS], ['mois', 30 * DAY_MS],
    ['w', 7 * DAY_MS], ['wk', 7 * DAY_MS], ['wks', 7 * DAY_MS],
    ['week', 7 * DAY_MS], ['weeks', 7 * DAY_MS], ['sem', 7 * DAY_MS], ['semaine', 7 * DAY_MS], ['semaines', 7 * DAY_MS],
    ['d', DAY_MS], ['day', DAY_MS], ['days', DAY_MS], ['j', DAY_MS], ['jour', DAY_MS], ['jours', DAY_MS],
    ['h', 60 * 60 * 1000], ['hr', 60 * 60 * 1000], ['hrs', 60 * 60 * 1000],
    ['hour', 60 * 60 * 1000], ['hours', 60 * 60 * 1000], ['heure', 60 * 60 * 1000], ['heures', 60 * 60 * 1000],
    ['m', 60 * 1000], ['min', 60 * 1000], ['mins', 60 * 1000],
    ['minute', 60 * 1000], ['minutes', 60 * 1000],
    ['s', 1000], ['sec', 1000], ['secs', 1000], ['second', 1000], ['seconds', 1000],
    ['seconde', 1000], ['secondes', 1000],
]);

function normalizeUnit(unit) {
    return unit.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function parseDuration(value, now) {
    const input = value
        .trim()
        .replace(/^(?:(?:dans|in|after)\s+)/i, '')
        .replace(/\s+(?:(?:from\s+now)|(?:a\s+partir\s+de\s+maintenant)|later)$/i, '');
    const tokens = [...input.matchAll(/(\d+(?:[.,]\d+)?)\s*([^\d\s,]+)/g)];
    if (!tokens.length) return null;

    let cursor = 0;
    let duration = 0;
    for (const token of tokens) {
        const gap = input.slice(cursor, token.index);
        if (!/^[\s,]*(?:(?:et|and|plus)\s*)?$/i.test(gap)) return null;
        const unit = DURATION_UNITS.get(normalizeUnit(token[2]));
        if (!unit) return null;
        const amount = Number(token[1].replace(',', '.'));
        if (!Number.isFinite(amount) || amount <= 0) return null;
        duration += amount * unit;
        cursor = token.index + token[0].length;
    }
    const remainder = input.slice(cursor);
    if (/^\d{1,2}$/.test(remainder) && tokens.length === 1 &&
        ['h', 'hr', 'hrs', 'hour', 'hours', 'heure', 'heures'].includes(normalizeUnit(tokens[0][2]))) {
        const minutes = Number(remainder);
        if (minutes > 59) return null;
        duration += minutes * DURATION_UNITS.get('m');
    } else if (!/^[\s,]*(?:(?:et|and|plus)\s*)?$/i.test(remainder)) {
        return null;
    }
    return now + duration;
}

function parseTimestamp(value) {
    const match = value.match(/^(?:<t:(\d{9,13})(?::[tTdDfFR])?>|(\d{10}|\d{13}))$/);
    if (!match) return null;
    const raw = match[1] || match[2];
    const numeric = Number(raw);
    return raw.length <= 10 ? numeric * 1000 : numeric;
}

function parseNaturalDate(value, now) {
    const reference = { instant: new Date(now), timezone: TIMEZONE };
    const locales = ['fr', 'en', 'de', 'es', 'pt', 'nl', 'it', 'ru', 'ja', 'fi', 'id', 'uk', 'vi'];
    const candidates = [];
    for (const locale of locales) {
        const parser = chrono[locale];
        if (!parser) continue;
        for (const result of parser.parse(value, reference, { forwardDate: true })) {
            const parsedDate = result.start.date();
            if (Number.isFinite(parsedDate.getTime())) {
                candidates.push({ timestamp: parsedDate.getTime(), coverage: result.text.trim().length });
            }
        }
    }

    candidates.sort((a, b) => b.coverage - a.coverage);
    const best = candidates.find((candidate) => candidate.coverage >= Math.min(value.length * 0.55, 8));
    if (best) return best.timestamp;

    if (/^\d{4}-\d{2}-\d{2}(?:[tT ].*(?:[zZ]|[+-]\d{2}:?\d{2}))?$/.test(value)) {
        const timestamp = Date.parse(value);
        if (Number.isFinite(timestamp)) return timestamp;
    }
    return null;
}

function parseGiveawayEndTime(value, now = Date.now()) {
    if (typeof value !== 'string' || !value.trim()) {
        throw new Error('Indique une durée ou une date de fin.');
    }

    const input = value.trim();
    let timestamp = parseTimestamp(input);
    if (timestamp === null) timestamp = parseDuration(input, now);
    if (timestamp === null) timestamp = parseNaturalDate(input, now);
    if (!Number.isFinite(timestamp)) {
        throw new Error('Date non comprise. Exemples : `1w`, `2 semaines`, `dans 3 jours`, `14 janvier 2027 à 17h` ou une date ISO.');
    }
    if (timestamp <= now) {
        throw new Error('La date de fin doit être dans le futur.');
    }
    if (timestamp > 8.64e15) {
        throw new Error('La date indiquée est trop éloignée.');
    }
    return timestamp;
}

module.exports = { parseGiveawayEndTime, TIMEZONE };

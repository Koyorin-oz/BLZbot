// DESTINATION: niveau/src/services/streak.ts
import { diffDays, parisDate, shiftDate } from '../utils/time';
import { grantStarss } from './economy';
import { getUser, setColumns, UserRow } from './users';

/** Messages / minutes de vocal nécessaires pour valider la journée. */
export const STREAK_MESSAGES_REQUIRED = 10;
export const STREAK_VOICE_MINUTES_REQUIRED = 10;

/** Starss par jour de streak (tranches). Récompense = montant de la tranche, versé chaque jour validé. */
const STREAK_REWARDS: Array<[number, number, number]> = [
    [11, 20, 1_000], [21, 30, 2_000], [31, 40, 3_000], [41, 50, 4_000], [51, 60, 5_000],
    [61, 70, 10_000], [71, 80, 20_000], [81, 90, 30_000], [91, 100, 50_000],
];

export function streakReward(day: number): number {
    for (const [from, to, amount] of STREAK_REWARDS) if (day >= from && day <= to) return amount;
    return day > 100 ? STREAK_REWARDS[STREAK_REWARDS.length - 1][2] : 0;
}

/** Streak réellement active (retombe à 0 si le dernier jour validé est plus vieux qu'hier). */
export function effectiveStreak(user: Pick<UserRow, 'streak' | 'streak_validated_date'>): number {
    if (!user.streak_validated_date) return 0;
    return diffDays(user.streak_validated_date, parisDate()) <= 1 ? user.streak : 0;
}

export interface StreakValidation { validated: boolean; streak: number; reward: number; lost: boolean }

export function recordStreakActivity(userId: string, add: { messages?: number; voiceMinutes?: number }): StreakValidation {
    const today = parisDate();
    const u = getUser(userId);
    let msgs = u.streak_today_date === today ? u.streak_today_messages : 0;
    let voice = u.streak_today_date === today ? u.streak_today_voice : 0;
    msgs += add.messages ?? 0;
    voice += add.voiceMinutes ?? 0;

    const result: StreakValidation = { validated: false, streak: effectiveStreak(u), reward: 0, lost: false };
    const base = { streak_today_date: today, streak_today_messages: msgs, streak_today_voice: voice };

    const alreadyDone = u.streak_validated_date === today;
    if (alreadyDone || (msgs < STREAK_MESSAGES_REQUIRED && voice < STREAK_VOICE_MINUTES_REQUIRED)) {
        setColumns(userId, base);
        return result;
    }

    const continued = u.streak_validated_date === shiftDate(today, -1);
    const streak = continued ? u.streak + 1 : 1;
    result.lost = !continued && u.streak > 1;
    const record = Math.max(u.streak_record, streak);
    setColumns(userId, { ...base, streak, streak_record: record, streak_validated_date: today });
    const reward = streakReward(streak);
    if (reward > 0) grantStarss(userId, reward);
    return { validated: true, streak, reward, lost: result.lost };
}

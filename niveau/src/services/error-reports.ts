import { randomBytes } from 'node:crypto';
import { inspect } from 'node:util';
import db from '../database/database';

export interface ErrorReportContext {
    userId?: string | null;
    username?: string | null;
    guildId?: string | null;
    guildName?: string | null;
    channelId?: string | null;
    channelName?: string | null;
    commandName?: string | null;
    source?: string | null;
}

export interface ErrorReport {
    id: string;
    created_at: number;
    level: string;
    error_name: string;
    message: string;
    stack: string;
    source_file: string | null;
    user_id: string | null;
    username: string | null;
    guild_id: string | null;
    guild_name: string | null;
    channel_id: string | null;
    channel_name: string | null;
    command_name: string | null;
    source: string | null;
}

function errorParts(error: unknown): { name: string; message: string; stack: string } {
    if (error instanceof Error) {
        return { name: error.name || 'Error', message: error.message || error.name || 'Erreur', stack: error.stack || `${error.name}: ${error.message}` };
    }
    if (error && typeof error === 'object') {
        const value = error as { name?: unknown; message?: unknown; stack?: unknown };
        const name = typeof value.name === 'string' ? value.name : 'Error';
        const message = typeof value.message === 'string' ? value.message : inspect(error, { depth: 8, colors: false });
        const stack = typeof value.stack === 'string' ? value.stack : message;
        return { name, message, stack };
    }
    const message = typeof error === 'string' ? error : inspect(error, { depth: 8, colors: false });
    return { name: 'Error', message, stack: message };
}

function sourceFileFromStack(stack: string): string | null {
    const match = stack.match(/((?:[A-Za-z]:[\\/]|\/)[^()\r\n]+):\d+:\d+\)?/);
    return match?.[1] ?? null;
}

function makeErrorId(createdAt: number): string {
    const base = `err-${createdAt.toString(36)}`;
    let id = base;
    while (db.prepare('SELECT 1 FROM error_reports WHERE id = ?').get(id)) {
        id = `${base}-${randomBytes(3).toString('hex')}`;
    }
    return id;
}

export function recordErrorReport(error: unknown, context: ErrorReportContext = {}): ErrorReport {
    const createdAt = Date.now();
    const id = makeErrorId(createdAt);
    const parts = errorParts(error);
    const report: ErrorReport = {
        id,
        created_at: createdAt,
        level: 'ERROR',
        error_name: parts.name,
        message: parts.message,
        stack: parts.stack,
        source_file: sourceFileFromStack(parts.stack),
        user_id: context.userId ?? null,
        username: context.username ?? null,
        guild_id: context.guildId ?? null,
        guild_name: context.guildName ?? null,
        channel_id: context.channelId ?? null,
        channel_name: context.channelName ?? null,
        command_name: context.commandName ?? null,
        source: context.source ?? null,
    };

    db.prepare(`
        INSERT INTO error_reports (
            id, created_at, level, error_name, message, stack, source_file,
            user_id, username, guild_id, guild_name, channel_id, channel_name, command_name, source
        ) VALUES (
            @id, @created_at, @level, @error_name, @message, @stack, @source_file,
            @user_id, @username, @guild_id, @guild_name, @channel_id, @channel_name, @command_name, @source
        )
    `).run(report);
    return report;
}

export function listErrorReports(limit: number, offset: number): { total: number; reports: ErrorReport[] } {
    const count = db.prepare('SELECT COUNT(*) AS count FROM error_reports').get() as { count: number };
    const reports = db.prepare(`
        SELECT * FROM error_reports
        ORDER BY created_at DESC, id DESC
        LIMIT ? OFFSET ?
    `).all(Math.max(1, Math.floor(limit)), Math.max(0, Math.floor(offset))) as ErrorReport[];
    return { total: count.count, reports };
}

export function getErrorReport(id: string): ErrorReport | null {
    const normalized = id.trim().replace(/^err-/i, '').toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-f0-9]+)?$/.test(normalized)) return null;
    return (db.prepare('SELECT * FROM error_reports WHERE id = ?').get(`err-${normalized}`) as ErrorReport | undefined) ?? null;
}

export function suggestErrorReports(query: string, limit = 25): ErrorReport[] {
    const normalized = query.trim().replace(/^err-/i, '').toLowerCase();
    const needle = normalized ? `err-${normalized}%` : 'err-%';
    return db.prepare(`
        SELECT * FROM error_reports
        WHERE id LIKE ?
        ORDER BY created_at DESC, id DESC
        LIMIT ?
    `).all(needle, Math.min(25, Math.max(1, Math.floor(limit)))) as ErrorReport[];
}

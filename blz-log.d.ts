// DESTINATION: blz-log.d.ts   (typage du module JS partagé blz-log.js — le runtime reste blz-log.js)
export function isPebbleHost(): boolean;
export function isCompact(): boolean;
export function applyGlobalLogPolicy(): void;
export function timeTag(): string;
export function blzLine(tag: string, message: string): void;
export function blzDot(tag: string, moduleName: string, message: string): void;
export function blzWarn(tag: string, message: string): void;
export function blzError(tag: string, message: string, err?: unknown): void;
export function shortScriptName(scriptPath: string): string;
export function normalizeChildBody(line: string): string;
export function shouldEmitChildLine(scriptName: string, line: string): boolean;
export function emitChildLine(scriptName: string, text: string): void;
export function logTestModeBanner(guildId: string, mainGuildId: string): void;

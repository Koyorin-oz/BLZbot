// DESTINATION: blzbot-env.d.ts   (typage du module JS partagé blzbot-env.js — le runtime reste blzbot-env.js)
export const PEBBLE_HOST_ENV_PATH: string;
export const BLZ_DEFAULT_TEST_GUILD_ID: string;
export function resolveDotenvPath(...candidates: string[]): string;
export function loadBlzbotEnvFiles(repoRoot: string): void;
export function validateRequiredEnv(keys: string[]): void;
export function applyProductionGuildDefaults(): void;
export function isTestBotProfile(): boolean;
export function applyTestGuildOverride(): void;
export function getSlashDeployGuildIds(): string[];
export function getTestGuildId(): string;
export function isBlzTestGuild(guildId: string): boolean;
export function isOrchestratorSlashDeployEnabled(): boolean;

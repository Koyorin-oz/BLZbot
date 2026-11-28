// DESTINATION: niveau/src/loader/command-loader.ts  (remplace utils/command-loader.js)
import fs from 'node:fs';
import path from 'node:path';
import { isInsiderMode } from '../utils/insider-access';
import logger = require('../utils/logger');
import { commands, componentHandlers, CommandModule } from './registry';

const COMMANDS_DIR = path.join(__dirname, '..', 'commands');
const COMPONENTS_DIR = path.join(__dirname, '..', 'components');
const LOADABLE = /\.(ts|js)$/;
const IGNORED_DIRS = new Set(['archive', 'archives', 'node_modules']);

function* walk(dir: string): Generator<string> {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
            if (!IGNORED_DIRS.has(entry.name.toLowerCase())) yield* walk(path.join(dir, entry.name));
        } else if (LOADABLE.test(entry.name) && !entry.name.startsWith('_') && !entry.name.endsWith('.d.ts')) {
            yield path.join(dir, entry.name);
        }
    }
}

/** Charge toutes les commandes (TS ou JS conservé) dans le registre. */
export function loadCommands(): number {
    commands.clear();
    componentHandlers.length = 0;
    const insider = isInsiderMode();
    for (const file of walk(COMMANDS_DIR)) {
        try {
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const mod = require(file) as Partial<CommandModule>;
            if (!mod?.data?.name || typeof mod.execute !== 'function') continue;
            if (mod.insiderOnly && !insider) continue;
            commands.set(mod.data.name, mod as CommandModule);
            for (const prefix of mod.componentPrefixes ?? []) {
                if (mod.handleComponent) componentHandlers.push({ prefix, handler: mod.handleComponent.bind(mod) });
            }
        } catch (e) {
            logger.error(`[loader] ${path.relative(COMMANDS_DIR, file)} : ${(e as Error).message}`);
        }
    }
    // Composants autonomes (sans commande) : panneau Temp Voice, etc.
    if (fs.existsSync(COMPONENTS_DIR)) {
        for (const file of walk(COMPONENTS_DIR)) {
            try {
                // eslint-disable-next-line @typescript-eslint/no-require-imports
                const mod = require(file) as Partial<CommandModule>;
                for (const prefix of mod.componentPrefixes ?? []) {
                    if (mod.handleComponent) componentHandlers.push({ prefix, handler: mod.handleComponent.bind(mod) });
                }
            } catch (e) {
                logger.error(`[loader] components/${path.relative(COMPONENTS_DIR, file)} : ${(e as Error).message}`);
            }
        }
    }
    return commands.size;
}

export function commandPayloads() {
    return [...commands.values()].map((c) => c.data.toJSON());
}

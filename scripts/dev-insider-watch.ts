// DESTINATION: scripts/dev-insider-watch.ts  (remplace dev-insider-watch.js)
import fs from 'node:fs';
import path from 'node:path';
import { ChildProcess, spawn } from 'node:child_process';

const repoRoot = path.join(__dirname, '..');
const startScript = path.join(__dirname, 'start-insider.ts');
const insiderEnvPath = path.join(repoRoot, '.insider.env');
const sourceDirectories = [path.join(repoRoot, 'niveau', 'src'), path.join(repoRoot, 'utils'), __dirname];
const rootSourceFiles = [path.join(repoRoot, 'blzbot-env.js'), path.join(repoRoot, 'blz-log.js')];
const WATCHED_EXTENSIONS = new Set(['.ts', '.js']);

let child: ChildProcess | null = null;
let restartTimer: NodeJS.Timeout | null = null;
let restartRequested = false;
let stopping = false;
const watchers: fs.FSWatcher[] = [];

function restart(reason: string): void {
    if (stopping) return;
    if (restartTimer) clearTimeout(restartTimer);
    restartTimer = setTimeout(() => {
        restartTimer = null;
        console.log(`[insider] Changement détecté (${reason}), redémarrage…`);
        if (child) {
            restartRequested = true;
            child.kill();
        } else {
            startBot();
        }
    }, 250);
}

function startBot(): void {
    if (stopping || child) return;
    // `--import tsx` : exécute le TypeScript sans étape de build.
    child = spawn(process.execPath, ['--import', 'tsx', startScript], { cwd: repoRoot, env: process.env, stdio: 'inherit' });
    child.once('error', (error) => console.error(`[insider] Impossible de démarrer le bot : ${error.message}`));
    child.once('exit', (code, signal) => {
        child = null;
        if (stopping) return;
        if (restartRequested) {
            restartRequested = false;
            startBot();
            return;
        }
        console.warn(`[insider] Le bot s’est arrêté (code ${code ?? 'inconnu'}${signal ? `, signal ${signal}` : ''}). Le watcher reste actif.`);
    });
}

function watchSourceDirectory(directory: string): void {
    if (!fs.existsSync(directory)) return;
    try {
        watchers.push(fs.watch(directory, { recursive: true }, (_eventType, filename) => {
            if (!filename || !WATCHED_EXTENSIONS.has(path.extname(String(filename)).toLowerCase())) return;
            if (String(filename).endsWith('.sqlite') || String(filename).includes('node_modules')) return;
            restart(String(filename));
        }));
    } catch (error) {
        console.error(`[insider] Surveillance impossible pour ${directory} : ${(error as Error).message}`);
    }
}

function watchRootSourceFile(filePath: string): void {
    try {
        watchers.push(fs.watch(filePath, () => restart(path.basename(filePath))));
    } catch (error) {
        console.error(`[insider] Surveillance impossible pour ${filePath} : ${(error as Error).message}`);
    }
}

function stop(): void {
    if (stopping) return;
    stopping = true;
    if (restartTimer) clearTimeout(restartTimer);
    for (const watcher of watchers) watcher.close();
    fs.unwatchFile(insiderEnvPath);
    if (child) child.kill();
}

for (const directory of sourceDirectories) watchSourceDirectory(directory);
for (const filePath of rootSourceFiles) watchRootSourceFile(filePath);
fs.watchFile(insiderEnvPath, { interval: 500 }, (current, previous) => {
    if (current.mtimeMs !== previous.mtimeMs || current.size !== previous.size) restart('.insider.env');
});

process.once('SIGINT', stop);
process.once('SIGTERM', stop);

console.log('[insider] Watch actif : fichiers .ts / .js et .insider.env.');
startBot();

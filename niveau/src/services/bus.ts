// DESTINATION: niveau/src/services/bus.ts
import { EventEmitter } from 'node:events';

export interface BusEvents {
    levelUp: [{ userId: string; gained: number; level: number }];
    rankUp: [{ userId: string; rankIndex: number }];
    questDone: [{ userId: string; questKey: string; rarity: string }];
    minigameWin: [{ userId: string }];
}

class TypedBus extends EventEmitter {
    emitT<K extends keyof BusEvents>(event: K, ...args: BusEvents[K]): boolean { return this.emit(event, ...args); }
    onT<K extends keyof BusEvents>(event: K, fn: (...args: BusEvents[K]) => void): this { return this.on(event, fn as (...a: unknown[]) => void); }
}

/** Bus interne : évite les imports circulaires entre progression, quêtes, Noël et notifications. */
export const bus = new TypedBus();

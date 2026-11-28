// DESTINATION: niveau/src/services/minigames.ts
/** Logique pure des mini-jeux (aucune dépendance Discord) — facile à tester. */

export type Cell = 0 | 1 | 2; // 0 vide, 1 joueur A, 2 joueur B

// ───────────── Morpion ─────────────
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

export const newTicTacToe = (): Cell[] => Array<Cell>(9).fill(0);

export function tttWinner(board: Cell[]): Cell | 'draw' | null {
    for (const [a, b, c] of LINES) if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
    return board.every((c) => c !== 0) ? 'draw' : null;
}

// ───────────── Puissance 4 ─────────────
export const C4_COLS = 7;
export const C4_ROWS = 6;
export const newConnect4 = (): Cell[] => Array<Cell>(C4_COLS * C4_ROWS).fill(0); // index = row * 7 + col, row 0 = haut

/** Fait tomber un pion. Renvoie la ligne d'arrivée ou -1 si la colonne est pleine. */
export function c4Drop(board: Cell[], col: number, player: 1 | 2): number {
    for (let row = C4_ROWS - 1; row >= 0; row--) {
        if (board[row * C4_COLS + col] === 0) { board[row * C4_COLS + col] = player; return row; }
    }
    return -1;
}

export function c4Winner(board: Cell[]): Cell | 'draw' | null {
    const at = (r: number, c: number): Cell => (r < 0 || r >= C4_ROWS || c < 0 || c >= C4_COLS ? 0 : board[r * C4_COLS + c]);
    for (let r = 0; r < C4_ROWS; r++) {
        for (let c = 0; c < C4_COLS; c++) {
            const p = at(r, c);
            if (!p) continue;
            for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
                if (at(r + dr, c + dc) === p && at(r + 2 * dr, c + 2 * dc) === p && at(r + 3 * dr, c + 3 * dc) === p) return p;
            }
        }
    }
    return board.every((c) => c !== 0) ? 'draw' : null;
}

export const c4ColumnFull = (board: Cell[], col: number): boolean => board[col] !== 0;

/** Which cheats are on. Kept apart from the systems so that any of them can read it. */
export type Cheat = 'god' | 'ammo' | 'car' | 'peace' | 'stamina' | 'speed' | 'jump' | 'power' | 'turbo' | 'slow' | 'clock';
const K = 'palmera.cheats.v1';
export const C: Record<Cheat, boolean> = { god: false, ammo: false, car: false, peace: false, stamina: false, speed: false, jump: false, power: false, turbo: false, slow: false, clock: false };
try { const s = JSON.parse(localStorage.getItem(K) ?? '{}'); for (const k of Object.keys(C) as Cheat[]) C[k] = s?.[k] === true; } catch { /* no storage: start with everything off */ }
export const saveCheats = () => { try { localStorage.setItem(K, JSON.stringify(C)); } catch { /* private mode */ } };

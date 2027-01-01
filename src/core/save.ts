export interface Settings { quality: 'low' | 'mid' | 'high'; volume: number; music: number; sens: number; invert: boolean; /** Touch: button size, their opacity, look speed. */ btn?: number; alpha?: number; look?: number; steer?: 'stick' | 'buttons'; assist?: boolean; buzz?: boolean }
export interface SaveData { money: number; done: string[]; ammo: number[]; armor: number; gulls: number[]; hour: number; x: number; z: number; bestRace: number; look?: object }
const K = 'palmera.save.v1', S = 'palmera.settings.v1';
const read = <T>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: play without saving */ } };
const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
export const loadSettings = (): Settings => ({ quality: touch ? 'low' : 'high', volume: .7, music: .5, sens: 1, invert: false, ...read<Settings>(S) });
export const saveSettings = (s: Settings) => write(S, s);
export const loadGame = () => read<SaveData>(K);
export const saveGame = (d: SaveData) => write(K, d);

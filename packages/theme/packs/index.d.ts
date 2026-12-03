import type { ThemePack } from '../pack';

export const DEFAULT_PACK: string;
export const THEME_PACKS: Readonly<Record<string, ThemePack>>;
export const PACK_KEYS: string[];

export function getThemePack(id?: string): ThemePack;
export function isThemePack(id: unknown): id is string;
export function requireThemePack(id: string): ThemePack;

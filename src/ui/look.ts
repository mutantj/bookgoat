// The player's goat: the parts picked in the goat creator, her voice and her name. Rapunzel is the starting look.
import { DEFAULT_FUR, DEFAULT_PARTS, FUR, PARTS, SLOTS, type Parts } from './goatParts';

export const DEFAULT_NAME = 'Rapunzel';
/** Longest name the creator takes; long names would crowd the Feed button and Adventure's health bar. */
export const NAME_MAX = 12;

/**
 * Voices: how fast her voice lines play. Faster is higher and slower is deeper, like a tape sped up or slowed down, and
 * her jaw keeps in step. Normal is Rapunzel's.
 */
export const VOICES = [
  { id: 'high', label: 'High', rate: 1.25 },
  { id: 'normal', label: 'Normal', rate: 1 },
  { id: 'low', label: 'Low', rate: 0.8 },
] as const;
export type VoiceId = (typeof VOICES)[number]['id'];
export const voiceRate = (id: string | undefined) => VOICES.find((v) => v.id === id)?.rate ?? 1;

export type GoatLook = Parts & { name: string; voice: VoiceId };
export const DEFAULT_LOOK: GoatLook = { ...DEFAULT_PARTS, fur: DEFAULT_FUR, voice: 'normal', name: DEFAULT_NAME };

const KEY = 'bookgoat.goat.look.v1';

export function cleanName(name: unknown): string {
  const n = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim() : '';
  return n || DEFAULT_NAME;
}

/** A saved look with anything unknown (a part that was removed, a bad value) put back to Rapunzel's. */
export function cleanLook(raw: unknown): GoatLook {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const look = { ...DEFAULT_LOOK, name: cleanName(r.name) };
  for (const slot of SLOTS) if (PARTS[slot].some((p) => p.id === r[slot])) look[slot] = r[slot] as string;
  if (FUR.some((f) => f.id === r.fur)) look.fur = r.fur as string;
  if (VOICES.some((v) => v.id === r.voice)) look.voice = r.voice as VoiceId;
  return look;
}

let current: GoatLook | null = null;
const listeners = new Set<(look: GoatLook) => void>();

export function loadLook(): GoatLook {
  if (current) return current;
  let raw: unknown = null;
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    /* private mode or bad data: Rapunzel it is */
  }
  return (current = cleanLook(raw));
}

export function saveLook(look: GoatLook) {
  current = cleanLook(look);
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage full or blocked: the look still holds until the page closes */
  }
  for (const fn of listeners) fn(current);
}

/** Call fn whenever the look changes. Returns a function that stops it. */
export function onLookChange(fn: (look: GoatLook) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The goat's name for player-facing text. */
export const goatName = () => loadLook().name;

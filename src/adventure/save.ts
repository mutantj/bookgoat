// Adventure's saved state on this device: the run in progress, and the artifacts Rapunzel keeps between runs.
import type { Bests, Board, PlacedGem } from './rules';
import type { ArtifactId, OwnedArtifact } from './artifacts';
import type { Difficulty } from './tuning';

const RUN_KEY = 'bookgoat.adventure.run.v1';
const ARTIFACTS_KEY = 'bookgoat.adventure.artifacts.v1';
const BEATEN_KEY = 'bookgoat.adventure.beaten.v1';

/** Where the run is: the battle, and how Rapunzel started it (so a retry can start it the same way). */
export interface RunSave {
  /** Index into STAGES (missing in saves from before there was more than one). */
  stage?: number;
  /** Chosen when the run began (missing in older saves, which were Easy). */
  difficulty?: Difficulty;
  battle: number;
  startHp: number;
  /** Health when the stage began, for Restart chapter (missing in older saves). */
  chapterHp?: number;
  /** Artifacts when the stage began, for Restart chapter (missing in older saves). */
  chapterArtifacts?: OwnedArtifact[];
  startArtifacts: OwnedArtifact[];
  /** Gems carried into this battle and into the stage (Medium and Hard), for a retry and Restart chapter. */
  startGems?: PlacedGem[];
  chapterGems?: PlacedGem[];
  /** The best words when this battle and this stage began, for a retry and Restart chapter (missing in older saves). */
  startBests?: Bests;
  chapterBests?: Bests;
  /** The battle as it stands, if it's under way. Without it, the battle starts fresh. */
  live?: {
    heroHp: number;
    enemyHp: number;
    enemyTurns: number;
    board: Board;
    step: number;
    refills: string[];
    /** The artifacts switched on (older saves kept one, or null). */
    armed: ArtifactId[] | ArtifactId | null;
    /** The best words so far (missing in older saves). */
    bests?: Bests;
  };
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: Adventure still plays, it just won't resume */
  }
}

export const loadRun = () => read<RunSave>(RUN_KEY);
export const saveRun = (run: RunSave | null) => write(RUN_KEY, run);
export const loadArtifacts = () => read<OwnedArtifact[]>(ARTIFACTS_KEY) ?? [];
export const saveArtifacts = (owned: OwnedArtifact[]) => write(ARTIFACTS_KEY, owned);
/** The difficulties the adventure has been won on, kept for good: each one unlocks the next. */
export const loadBeaten = () => read<Difficulty[]>(BEATEN_KEY) ?? [];
export const saveBeaten = (beaten: Difficulty[]) => write(BEATEN_KEY, beaten);

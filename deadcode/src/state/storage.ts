import type { Profile } from '../types'
import { DEFAULT_SETTINGS, DEFAULT_UPGRADES, createDefaultProfile } from './defaultProfile'

const SAVE_KEY = 'deadcode.save.v1'

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return createDefaultProfile()
    const parsed = JSON.parse(raw) as Partial<Profile>
    const base = createDefaultProfile()
    return {
      ...base,
      ...parsed,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      upgrades: { ...DEFAULT_UPGRADES, ...(parsed.upgrades ?? {}) },
      levelStars: parsed.levelStars ?? {},
      bestWpm: parsed.bestWpm ?? {},
      weapons: parsed.weapons?.length ? parsed.weapons : ['pistol'],
      completedLevels: parsed.completedLevels ?? [],
      bossesDefeated: parsed.bossesDefeated ?? [],
      arcade: {
        bestWave: parsed.arcade?.bestWave ?? 0,
        bestScore: parsed.arcade?.bestScore ?? 0,
        bestCombo: parsed.arcade?.bestCombo ?? 0,
        bossesFelled: parsed.arcade?.bossesFelled ?? 0,
        runs: parsed.arcade?.runs ?? 0,
      },
      sessions: parsed.sessions ?? [],
      recentResults: parsed.recentResults ?? [],
      version: 1,
    }
  } catch {
    return createDefaultProfile()
  }
}

export function saveProfile(profile: Profile): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(profile))
  } catch {
    // Storage can be full or disabled. The run still works for this session.
  }
}

export function resetProfile(): Profile {
  const profile = createDefaultProfile()
  saveProfile(profile)
  return profile
}

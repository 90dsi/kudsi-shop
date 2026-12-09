import type { Profile, Settings, UpgradeId } from '../types'

export const DEFAULT_SETTINGS: Settings = {
  masterVolume: 0.7,
  musicVolume: 0.35,
  sfxVolume: 0.8,
  typingSound: true,
  screenShake: true,
  reducedMotion: false,
  crt: true,
  highContrast: false,
  fontScale: 1,
  difficulty: 'standard',
  autoTarget: true,
  showHints: true,
  pauseOnBlur: true,
  debugHitbox: false,
}

export const DEFAULT_UPGRADES: Record<UpgradeId, number> = {
  vitality: 0,
  overclock: 0,
  ghost: 0,
  comboBank: 0,
  scholar: 0,
  scavenger: 0,
  quickcharge: 0,
}

export function createDefaultProfile(): Profile {
  return {
    version: 1,
    callsign: 'DRIFTER',
    language: 'python',
    xp: 0,
    credits: 80,
    completedLevels: [],
    levelStars: {},
    bestWpm: {},
    bossesDefeated: [],
    arcade: {
      bestWave: 0,
      bestScore: 0,
      bestCombo: 0,
      bossesFelled: 0,
      runs: 0,
    },
    weapons: ['pistol'],
    equippedWeapon: 'pistol',
    upgrades: { ...DEFAULT_UPGRADES },
    title: 'drift',
    settings: { ...DEFAULT_SETTINGS },
    sessions: [],
    deaths: 0,
    totalKills: 0,
    totalTimeMs: 0,
    totalMistakes: 0,
    maxCombo: 0,
    tutorialSeen: false,
    recentResults: [],
    createdAt: Date.now(),
    lastPlayedAt: Date.now(),
  }
}

import type { Boss, CombatMode, District, Level, Profile, TopicId } from '../types'
import { LEVELS } from '../data/levels'

export const MAX_RANK = 50

export function xpToReachRank(rank: number): number {
  if (rank <= 1) return 0
  return Math.floor(95 * Math.pow(rank - 1, 1.62))
}

export function rankFromXp(xp: number): number {
  let rank = 1
  while (rank < MAX_RANK && xp >= xpToReachRank(rank + 1)) rank += 1
  return rank
}

export function rankProgress(xp: number): { rank: number; current: number; needed: number; ratio: number } {
  const rank = rankFromXp(xp)
  const start = xpToReachRank(rank)
  const end = xpToReachRank(Math.min(rank + 1, MAX_RANK))
  const current = xp - start
  const needed = Math.max(1, end - start)
  return { rank, current, needed, ratio: Math.min(1, current / needed) }
}

const RANK_NAMES = [
  'DRIFTER',
  'WIRE RAT',
  'SCAVENGER',
  'GUNSLINGER',
  'SYNTAX KILLER',
  'GHOST',
  'DEBUGGER',
  'NULL RUNNER',
  'CODEBREAKER',
  'DEADCODE',
]

export function rankName(rank: number): string {
  const index = Math.min(RANK_NAMES.length - 1, Math.floor((rank - 1) / 2))
  return RANK_NAMES[index]
}

export function isLevelUnlocked(level: Level, profile: Profile): boolean {
  const index = LEVELS.findIndex((entry) => entry.id === level.id)
  if (index <= 0) return true
  return profile.completedLevels.includes(LEVELS[index - 1].id)
}

export function isDistrictUnlocked(district: District, profile: Profile): boolean {
  return district.levelIds.some((id) => profile.completedLevels.includes(id)) || isLevelUnlocked(LEVELS.find((level) => level.id === district.levelIds[0])!, profile)
}

export function isBossUnlocked(boss: Boss, profile: Profile): boolean {
  return profile.completedLevels.includes(boss.requiredLevelId)
}

export function starsForRun(params: {
  won: boolean
  mode: CombatMode
  accuracy: number
  wpm: number
  maxCombo: number
  targetWpm?: number
  escaped: number
  hpRatio: number
}): number {
  if (!params.won) return 0
  const { mode, accuracy, wpm, maxCombo, targetWpm = 25, escaped, hpRatio } = params
  if (mode === 'survival' || mode === 'quickplay') {
    if (accuracy >= 92 && maxCombo >= 25) return 2
    return 1
  }
  let stars = 1
  if (accuracy >= 90 && escaped <= 1) stars = 2
  if (accuracy >= 97 && wpm >= targetWpm && maxCombo >= 20) stars = 3
  if (mode === 'boss') {
    stars = 1
    if (accuracy >= 90 && hpRatio >= 0.35) stars = 2
    if (accuracy >= 97 && hpRatio >= 0.55 && maxCombo >= 25) stars = 3
  }
  return stars
}

export function adaptivePressure(profile: Profile): number {
  const recent = profile.recentResults.slice(-6)
  if (recent.length < 3) return 1
  const losses = recent.filter((won) => !won).length
  const wins = recent.filter((won) => won).length
  if (losses >= 3) return 0.88
  if (wins >= 5) return 1.07
  return 1
}

export function titleUnlocked(titleRank: number, profile: Profile): boolean {
  return rankFromXp(profile.xp) >= titleRank
}

export function totalStars(profile: Profile): number {
  return Object.values(profile.levelStars).reduce((sum, stars) => sum + stars, 0)
}

export function conceptMastery(profile: Profile, topic: TopicId): { attempts: number; accuracy: number } {
  const relevant = profile.sessions.filter((session) => session.topics.includes(topic))
  if (relevant.length === 0) return { attempts: 0, accuracy: 0 }
  return {
    attempts: relevant.length,
    accuracy: relevant.reduce((sum, session) => sum + session.accuracy, 0) / relevant.length,
  }
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('en-US')
}

export function xpMultiplierFromStars(stars: number): number {
  return stars >= 3 ? 1.3 : stars === 2 ? 1.15 : 1
}

export function weaponDamageMultiplier(profile: Profile): number {
  return 1 + profile.upgrades.overclock * 0.07
}

export function enemySpeedMultiplier(profile: Profile): number {
  const difficulty = profile.settings.difficulty
  const base = difficulty === 'recruit' ? 0.82 : difficulty === 'veteran' ? 1.22 : 1
  return base * (1 - profile.upgrades.ghost * 0.06) * adaptivePressure(profile)
}

export function damageTakenMultiplier(profile: Profile): number {
  const difficulty = profile.settings.difficulty
  return difficulty === 'recruit' ? 0.72 : difficulty === 'veteran' ? 1.28 : 1
}

export function maxIntegrity(profile: Profile): number {
  return 100 + profile.upgrades.vitality * 20
}

export function xpMultiplier(profile: Profile): number {
  return 1 + profile.upgrades.scholar * 0.1
}

export function creditMultiplier(profile: Profile): number {
  return 1 + profile.upgrades.scavenger * 0.12
}

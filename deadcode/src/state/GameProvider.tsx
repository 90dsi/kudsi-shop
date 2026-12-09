import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Profile, RunResult, Settings, Title, UpgradeId, WeaponId } from '../types'
import { createDefaultProfile } from './defaultProfile'
import { loadProfile, resetProfile, saveProfile } from './storage'
import { UPGRADE_BY_ID, upgradeCost } from '../data/upgrades'
import { WEAPON_BY_ID } from '../data/weapons'
import { rankFromXp } from '../engine/progression'

interface GameContextValue {
  profile: Profile
  commitRun: (result: RunResult) => RunResult
  updateSettings: (patch: Partial<Settings>) => void
  setLanguage: (language: Profile['language']) => void
  setCallsign: (callsign: string) => void
  purchaseWeapon: (id: WeaponId) => boolean
  equipWeapon: (id: WeaponId) => void
  purchaseUpgrade: (id: UpgradeId) => boolean
  equipTitle: (title: Title) => void
  markTutorialSeen: () => void
  resetProgress: () => void
}

const GameContext = createContext<GameContextValue | null>(null)

export function GameProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile>(() => loadProfile())

  useEffect(() => {
    saveProfile(profile)
  }, [profile])

  const commitRun = useCallback((result: RunResult): RunResult => {
    const previousRank = rankFromXp(profile.xp)
    const nextXp = Math.max(0, profile.xp + result.xp)
    const nextRank = rankFromXp(nextXp)
    const finalResult: RunResult = {
      ...result,
      previousRank,
      rankUp: nextRank > previousRank,
    }

    setProfile((current) => {
      const session = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        date: Date.now(),
        mode: result.mode,
        won: result.won,
        label: result.label,
        language: result.language,
        topics: result.topics,
        wpm: result.wpm,
        accuracy: result.accuracy,
        maxCombo: result.maxCombo,
        score: result.score,
        xp: result.xp,
        credits: result.credits,
        durationMs: result.durationMs,
        mistakes: result.mistakes,
        kills: result.kills,
        deaths: result.won ? 0 : 1,
        stars: result.stars,
        wave: result.wave,
        bosses: result.bosses,
      }
      const completed = [...current.completedLevels]
      if (result.won && result.levelId && !completed.includes(result.levelId)) {
        completed.push(result.levelId)
      }
      const levelStars = { ...current.levelStars }
      if (result.won && result.levelId) {
        levelStars[result.levelId] = Math.max(levelStars[result.levelId] ?? 0, result.stars)
      }
      const bestWpm = { ...current.bestWpm }
      const bestKey =
        result.levelId ??
        (result.mode === 'boss' && result.bossId
          ? `boss-${result.bossId}`
          : result.mode === 'survival'
            ? 'survival'
            : result.mode === 'quickplay'
              ? 'quickplay'
              : result.mode === 'arcade'
                ? 'arcade'
                : undefined)
      if (bestKey) {
        bestWpm[bestKey] = Math.max(bestWpm[bestKey] ?? 0, result.wpm)
      }
      const bossesDefeated = [...current.bossesDefeated]
      if (result.won && result.bossId && !bossesDefeated.includes(result.bossId)) {
        bossesDefeated.push(result.bossId)
      }
      const arcade = { ...current.arcade }
      if (result.mode === 'arcade') {
        arcade.runs += 1
        arcade.bestWave = Math.max(arcade.bestWave, result.wave ?? 0)
        arcade.bestScore = Math.max(arcade.bestScore, result.score)
        arcade.bestCombo = Math.max(arcade.bestCombo, result.maxCombo)
        arcade.bossesFelled += result.bosses ?? 0
      }
      return {
        ...current,
        xp: nextXp,
        credits: current.credits + result.credits,
        completedLevels: completed,
        levelStars,
        bestWpm,
        bossesDefeated,
        arcade,
        sessions: [session, ...current.sessions].slice(0, 120),
        deaths: current.deaths + (result.won ? 0 : 1),
        totalKills: current.totalKills + result.kills,
        totalTimeMs: current.totalTimeMs + result.durationMs,
        totalMistakes: current.totalMistakes + result.mistakes,
        maxCombo: Math.max(current.maxCombo, result.maxCombo),
        tutorialSeen: current.tutorialSeen || result.levelId === 'outskirts-1',
        recentResults:
          result.mode === 'arcade'
            ? current.recentResults
            : [...current.recentResults, result.won].slice(-10),
        lastPlayedAt: Date.now(),
      }
    })

    return finalResult
  }, [profile.xp])

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setProfile((current) => ({
      ...current,
      settings: { ...current.settings, ...patch },
    }))
  }, [])

  const setLanguage = useCallback((language: Profile['language']) => {
    setProfile((current) => ({ ...current, language }))
  }, [])

  const setCallsign = useCallback((callsign: string) => {
    setProfile((current) => ({ ...current, callsign: callsign.slice(0, 16) || 'DRIFTER' }))
  }, [])

  const purchaseWeapon = useCallback((id: WeaponId): boolean => {
    const weapon = WEAPON_BY_ID[id]
    let purchased = false
    setProfile((current) => {
      if (current.weapons.includes(id) || current.credits < weapon.unlockCost) return current
      purchased = true
      return {
        ...current,
        credits: current.credits - weapon.unlockCost,
        weapons: [...current.weapons, id],
      }
    })
    return purchased
  }, [])

  const equipWeapon = useCallback((id: WeaponId) => {
    setProfile((current) => (current.weapons.includes(id) ? { ...current, equippedWeapon: id } : current))
  }, [])

  const purchaseUpgrade = useCallback((id: UpgradeId): boolean => {
    const upgrade = UPGRADE_BY_ID[id]
    let purchased = false
    setProfile((current) => {
      const rank = current.upgrades[id] ?? 0
      if (rank >= upgrade.maxRank) return current
      const cost = upgradeCost(upgrade, rank)
      if (current.credits < cost) return current
      purchased = true
      return {
        ...current,
        credits: current.credits - cost,
        upgrades: { ...current.upgrades, [id]: rank + 1 },
      }
    })
    return purchased
  }, [])

  const equipTitle = useCallback((title: Title) => {
    setProfile((current) => ({ ...current, title: title.id }))
  }, [])

  const markTutorialSeen = useCallback(() => {
    setProfile((current) => (current.tutorialSeen ? current : { ...current, tutorialSeen: true }))
  }, [])

  const resetProgress = useCallback(() => {
    const fresh = resetProfile()
    setProfile(fresh)
  }, [])

  const value = useMemo<GameContextValue>(
    () => ({
      profile,
      commitRun,
      updateSettings,
      setLanguage,
      setCallsign,
      purchaseWeapon,
      equipWeapon,
      purchaseUpgrade,
      equipTitle,
      markTutorialSeen,
      resetProgress,
    }),
    [
      profile,
      commitRun,
      updateSettings,
      setLanguage,
      setCallsign,
      purchaseWeapon,
      equipWeapon,
      purchaseUpgrade,
      equipTitle,
      markTutorialSeen,
      resetProgress,
    ],
  )

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>
}

export function useGame(): GameContextValue {
  const context = useContext(GameContext)
  if (!context) throw new Error('useGame must be used inside GameProvider')
  return context
}

export function useFreshProfile(): Profile {
  return createDefaultProfile()
}

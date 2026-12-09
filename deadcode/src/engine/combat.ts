import type {
  Boss,
  BossPhase,
  Challenge,
  CombatEvent,
  CombatState,
  EnemyInstance,
  EnemyKind,
  GameConfig,
  Level,
  Profile,
  RunResult,
  SpawnEvent,
  TopicId,
  Weapon,
} from '../types'
import { BOSS_BY_ID } from '../data/bosses'
import { LEVEL_BY_ID } from '../data/levels'
import { TOPICS } from '../data/languages'
import { WEAPON_BY_ID } from '../data/weapons'
import { pickChallenge, challengeKindForEnemy } from './challengePicker'
import {
  creditMultiplier,
  damageTakenMultiplier,
  enemySpeedMultiplier,
  maxIntegrity,
  starsForRun,
  weaponDamageMultiplier,
  xpMultiplier,
  xpMultiplierFromStars,
} from './progression'

const BASE_HP: Record<EnemyKind, number> = {
  grunt: 7,
  runner: 5,
  armored: 20,
  hacker: 18,
  elite: 22,
}

const TRAVEL_MS: Record<EnemyKind, number> = {
  grunt: 14500,
  runner: 8200,
  armored: 20500,
  hacker: 18500,
  elite: 25000,
}

const ESCAPE_DAMAGE: Record<EnemyKind, number> = {
  grunt: 7,
  runner: 5,
  armored: 13,
  hacker: 11,
  elite: 16,
}

export type CombatAction =
  | { type: 'tick'; dt: number }
  | { type: 'key'; char: string }
  | { type: 'switch-target' }
  | { type: 'pause' }
  | { type: 'resume' }

function nextRandom(seed: number): [number, number] {
  const next = (seed * 1664525 + 1013904223) >>> 0
  return [next / 4294967296, next]
}

function pushEvent(state: CombatState, event: Omit<CombatEvent, 'id'>): void {
  state.eventSeq += 1
  state.events = [...state.events, { ...event, id: state.eventSeq }].slice(-24)
}

function challengeTopicsForLevel(level?: Level, district?: string): TopicId[] {
  if (level?.topics.length) return level.topics
  if (district === 'outskirts') return ['syntax', 'variables']
  if (district === 'rust') return ['variables', 'conditions']
  if (district === 'neon') return ['conditions', 'loops']
  if (district === 'dead-sector') return ['loops', 'functions']
  if (district === 'blacksite') return ['collections', 'logic']
  return ['logic', 'collections', 'functions']
}

function survivalTopics(tier: number): TopicId[] {
  if (tier <= 1) return ['syntax', 'variables']
  if (tier === 2) return ['variables', 'conditions']
  if (tier === 3) return ['conditions', 'loops', 'functions']
  if (tier === 4) return ['functions', 'collections']
  return ['collections', 'logic']
}

function survivalTier(elapsed: number): number {
  return Math.min(6, 1 + Math.floor(elapsed / 28000))
}

function survivalEnemyType(tier: number, seed: number): [EnemyKind, number] {
  const [roll, next] = nextRandom(seed)
  if (tier <= 1) return [roll < 0.66 ? 'grunt' : 'runner', next]
  if (tier === 2) return [roll < 0.4 ? 'grunt' : roll < 0.66 ? 'runner' : roll < 0.86 ? 'armored' : 'hacker', next]
  if (tier === 3) return [roll < 0.28 ? 'grunt' : roll < 0.48 ? 'runner' : roll < 0.7 ? 'armored' : roll < 0.9 ? 'hacker' : 'elite', next]
  if (tier === 4) return [roll < 0.24 ? 'runner' : roll < 0.48 ? 'armored' : roll < 0.76 ? 'hacker' : 'elite', next]
  return [roll < 0.18 ? 'runner' : roll < 0.4 ? 'armored' : roll < 0.65 ? 'hacker' : 'elite', next]
}

function buildSpawnPlan(level: Level): SpawnEvent[] {
  const plan: SpawnEvent[] = []
  let cursor = 0
  for (const wave of level.waves) {
    cursor += wave.delay
    let waveEnd = cursor
    for (const spec of wave.spawns) {
      for (let index = 0; index < spec.count; index += 1) {
        plan.push({ at: cursor, type: spec.type, label: wave.label })
        cursor += spec.gap
        waveEnd = Math.max(waveEnd, cursor)
      }
    }
    cursor = waveEnd
  }
  return plan.sort((a, b) => a.at - b.at)
}

function makeEnemy(state: CombatState, type: EnemyKind, label: string, forcedDifficulty?: number): EnemyInstance {
  const difficulty = forcedDifficulty ?? (state.level?.difficulty ?? survivalTier(state.elapsed))
  const topics =
    state.mode === 'survival' ? survivalTopics(survivalTier(state.elapsed)) : challengeTopicsForLevel(state.level, state.district?.id)
  const maxLength = type === 'runner' ? 5 : type === 'grunt' ? 8 : undefined
  const pick = pickChallenge({
    language: state.language,
    kind: challengeKindForEnemy(type),
    topics,
    difficulty,
    used: state.usedChallengeIds,
    seed: state.rngSeed,
    maxLength,
  })
  state.rngSeed = pick.seed
  state.usedChallengeIds = [...state.usedChallengeIds, pick.challenge.id].slice(-80)

  const [laneRoll, laneSeed] = nextRandom(state.rngSeed)
  state.rngSeed = laneSeed
  const lane = Math.floor(laneRoll * 3) % 3
  const survivalScale = state.mode === 'survival' ? 1 + state.elapsed / 150000 : 1
  const hpScale = (0.86 + difficulty * 0.12) * survivalScale
  const maxHp = Math.max(3, Math.round(BASE_HP[type] * hpScale))
  const speed = state.modifiers.speed * (state.mode === 'survival' ? 1 + state.elapsed / 600000 : 1)
  const travelTime = (TRAVEL_MS[type] * (1 - Math.max(0, difficulty - 1) * 0.05)) / Math.max(0.55, speed)

  return {
    id: `${type}-${state.eventSeq}-${Math.round(state.elapsed)}-${lane}`,
    kind: type,
    challenge: pick.challenge,
    hp: maxHp,
    maxHp,
    age: 0,
    travelTime,
    lane,
    status: 'alive',
    deathTimer: 0,
    hitAt: 0,
    spawnedAt: state.elapsed,
  }
}

function selectNearestTarget(state: CombatState): void {
  if (state.mode === 'boss') {
    state.targetId = state.boss && state.boss.transitionMs <= 0 ? 'boss' : null
    return
  }
  const alive = state.enemies.filter((enemy) => enemy.status === 'alive')
  if (alive.length === 0) {
    state.targetId = null
    return
  }
  alive.sort((a, b) => b.age / b.travelTime - a.age / a.travelTime)
  state.targetId = alive[0].id
}

function targetEnemy(state: CombatState): EnemyInstance | undefined {
  if (!state.targetId || state.targetId === 'boss') return undefined
  return state.enemies.find((enemy) => enemy.id === state.targetId && enemy.status === 'alive')
}

export function getTargetChallenge(state: CombatState): Challenge | null {
  if (state.mode === 'boss') {
    if (!state.boss || state.boss.transitionMs > 0) return null
    return state.boss.challenge
  }
  return targetEnemy(state)?.challenge ?? null
}

export function getTargetEnemy(state: CombatState): EnemyInstance | undefined {
  return targetEnemy(state)
}

export function currentWpm(state: CombatState): number {
  const minutes = Math.max(state.elapsed, 1000) / 60000
  return state.correctChars / 5 / minutes
}

export function currentAccuracy(state: CombatState): number {
  if (state.totalKeystrokes === 0) return 100
  return (state.correctChars / state.totalKeystrokes) * 100
}

function killEnemy(state: CombatState, enemy: EnemyInstance, source: string): void {
  if (enemy.status !== 'alive') return
  enemy.status = 'dying'
  enemy.deathTimer = 430
  state.kills += 1
  state.score += 65 + Math.min(90, state.combo * 2)
  pushEvent(state, { type: 'kill', at: state.elapsed, enemyId: enemy.id, amount: Math.round(enemy.maxHp), text: source })
  if (state.targetId === enemy.id) {
    state.targetId = null
    state.typed = ''
    if (state.autoTarget) selectNearestTarget(state)
  }
}

function damageEnemy(state: CombatState, enemy: EnemyInstance, amount: number, source = 'shot'): void {
  if (enemy.status !== 'alive') return
  enemy.hp -= amount
  enemy.hitAt = state.elapsed
  pushEvent(state, { type: 'shot', at: state.elapsed, enemyId: enemy.id, amount: Math.round(amount * 10) / 10, text: source })
  if (enemy.hp <= 0) killEnemy(state, enemy, source)
}

function splashDamage(state: CombatState, amount: number, source: string): void {
  const others = state.enemies.filter((enemy) => enemy.status === 'alive' && enemy.id !== state.targetId)
  if (others.length === 0) return
  const target = others.sort((a, b) => b.age / b.travelTime - a.age / a.travelTime)[0]
  damageEnemy(state, target, amount, source)
}

function rerollEnemyChallenge(state: CombatState, enemy: EnemyInstance): void {
  const topics = state.mode === 'survival' ? survivalTopics(survivalTier(state.elapsed)) : challengeTopicsForLevel(state.level, state.district?.id)
  const pick = pickChallenge({
    language: state.language,
    kind: challengeKindForEnemy(enemy.kind),
    topics,
    difficulty: state.level?.difficulty ?? survivalTier(state.elapsed),
    used: state.usedChallengeIds,
    seed: state.rngSeed,
    maxLength: enemy.kind === 'runner' ? 5 : enemy.kind === 'grunt' ? 8 : undefined,
  })
  state.rngSeed = pick.seed
  state.usedChallengeIds = [...state.usedChallengeIds, pick.challenge.id].slice(-80)
  enemy.challenge = pick.challenge
}

function applyBossPhaseComplete(state: CombatState): void {
  if (!state.boss) return
  const boss = state.boss
  const phase = boss.boss.phases[boss.phaseIndex]
  state.score += 450
  state.typed = ''
  state.targetId = null
  boss.phaseIndex += 1
  boss.transitionMs = 1700
  pushEvent(state, {
    type: 'bossPhase',
    at: state.elapsed,
    text: phase ? `${phase.name} // BROKEN` : 'CORE BREACHED',
    amount: boss.phaseIndex,
  })
}

function nextBossPhase(state: CombatState): void {
  if (!state.boss) return
  const boss = state.boss
  if (boss.phaseIndex >= boss.boss.phases.length) {
    state.kills += 1
    state.status = 'won'
    state.targetId = null
    state.typed = ''
    return
  }
  const phase = boss.boss.phases[boss.phaseIndex]
  const pick = pickChallenge({
    language: state.language,
    kind: phase.kind,
    topics: [phase.topic],
    exactTopic: phase.topic,
    difficulty: phase.difficulty,
    used: state.usedChallengeIds,
    seed: state.rngSeed,
  })
  state.rngSeed = pick.seed
  state.usedChallengeIds = [...state.usedChallengeIds, pick.challenge.id].slice(-80)
  boss.challenge = pick.challenge
  boss.phaseTimeTotal = phase.timeLimit * 1000
  boss.phaseTimeLeft = phase.timeLimit * 1000
  boss.transitionMs = 0
  state.targetId = 'boss'
}

function handleBossKey(state: CombatState, char: string): CombatState {
  const boss = state.boss!
  const target = boss.challenge.target
  if (char !== target[state.typed.length]) {
    state.totalKeystrokes += 1
    state.mistakes += 1
    state.combo = Math.floor(state.combo * state.modifiers.comboRetain)
    state.charge = Math.max(0, state.charge - 8)
    pushEvent(state, { type: 'wrong', at: state.elapsed, text: char })
    return state
  }

  state.typed += char
  state.correctChars += 1
  state.totalKeystrokes += 1
  state.combo += 1
  state.maxCombo = Math.max(state.maxCombo, state.combo)
  state.shotCount += 1
  state.score += 3
  state.charge += 3.8 * state.modifiers.chargeRate
  if (state.charge >= 100 && state.overdriveMs <= 0) {
    state.charge = 0
    state.overdriveMs = 7000
    pushEvent(state, { type: 'overdrive', at: state.elapsed, text: 'OVERDRIVE' })
  } else if (state.charge > 100) {
    state.charge = 100
  }
  pushEvent(state, { type: 'shot', at: state.elapsed, enemyId: 'boss', amount: 1, text: 'boss' })

  if (state.typed.length >= target.length) {
    applyBossPhaseComplete(state)
  }
  return state
}

function handleCombatKey(state: CombatState, char: string): CombatState {
  if (state.status !== 'active') return state
  if (state.mode === 'boss') {
    if (!state.boss || state.boss.transitionMs > 0) return state
    return handleBossKey(state, char)
  }

  const enemy = targetEnemy(state)
  if (!enemy) return state
  const challenge = enemy.challenge
  if (char !== challenge.target[state.typed.length]) {
    state.totalKeystrokes += 1
    state.mistakes += 1
    state.combo = Math.floor(state.combo * state.modifiers.comboRetain)
    state.charge = Math.max(0, state.charge - 8)
    pushEvent(state, { type: 'wrong', at: state.elapsed, text: char })
    return state
  }

  state.typed += char
  state.correctChars += 1
  state.totalKeystrokes += 1
  state.combo += 1
  state.maxCombo = Math.max(state.maxCombo, state.combo)
  state.shotCount += 1
  state.charge += 3.8 * state.modifiers.chargeRate
  if (state.charge >= 100 && state.overdriveMs <= 0) {
    state.charge = 0
    state.overdriveMs = 7000
    pushEvent(state, { type: 'overdrive', at: state.elapsed, text: 'OVERDRIVE' })
  } else if (state.charge > 100) {
    state.charge = 100
  }

  const weapon = WEAPON_BY_ID[state.weaponId]
  const overdrive = state.overdriveMs > 0 ? 1.6 : 1
  let damage = weapon.damage * state.modifiers.damage * overdrive
  if (weapon.id === 'rifle') damage *= 1 + Math.min(80, state.combo) * 0.012

  damageEnemy(state, enemy, damage)
  if (state.shotCount % 3 === 0 && weapon.id === 'shotgun') {
    splashDamage(state, damage * 0.55, 'splash')
  }
  if (state.shotCount % 8 === 0 && weapon.id === 'arc') {
    splashDamage(state, damage * 0.8, 'chain')
  }

  if (enemy.status === 'alive' && state.typed.length >= challenge.target.length) {
    const completion = weapon.completion * (2.8 + challenge.target.length * 0.55) * state.modifiers.damage * overdrive
    state.score += 18 + state.combo * 2
    damageEnemy(state, enemy, completion, 'completion')
    pushEvent(state, { type: 'complete', at: state.elapsed, enemyId: enemy.id, amount: Math.round(completion) })
    if (enemy.status === 'alive') {
      rerollEnemyChallenge(state, enemy)
    }
    state.typed = ''
  }

  if (state.targetId && !state.enemies.some((entry) => entry.id === state.targetId && entry.status === 'alive')) {
    state.targetId = null
    state.typed = ''
    if (state.autoTarget) selectNearestTarget(state)
  }
  return state
}

function spawnFromPlan(state: CombatState): void {
  while (state.spawnCursor < state.plan.length && state.plan[state.spawnCursor].at <= state.elapsed) {
    const event = state.plan[state.spawnCursor]
    const enemy = makeEnemy(state, event.type, event.label)
    state.enemies.push(enemy)
    state.lastWaveLabel = event.label
    pushEvent(state, { type: 'spawn', at: state.elapsed, enemyId: enemy.id, lane: enemy.lane, text: event.label })
    state.spawnCursor += 1
    if (!state.targetId && state.autoTarget) selectNearestTarget(state)
  }
}

function spawnSurvival(state: CombatState): void {
  if (state.elapsed < state.survivalSpawnAt) return
  const tier = survivalTier(state.elapsed)
  const active = state.enemies.filter((enemy) => enemy.status === 'alive').length
  if (active < 5) {
    const [type, nextSeed] = survivalEnemyType(tier, state.rngSeed)
    state.rngSeed = nextSeed
    const enemy = makeEnemy(state, type, `WAVE ${String(tier).padStart(2, '0')}`)
    state.enemies.push(enemy)
    state.lastWaveLabel = `WAVE ${String(tier).padStart(2, '0')}`
    pushEvent(state, { type: 'spawn', at: state.elapsed, enemyId: enemy.id, lane: enemy.lane, text: state.lastWaveLabel })
    if (!state.targetId && state.autoTarget) selectNearestTarget(state)
  }
  const interval = Math.max(1250, 3100 - tier * 280)
  state.survivalSpawnAt = state.elapsed + interval
}

function escapeEnemy(state: CombatState, enemy: EnemyInstance): void {
  const damage = ESCAPE_DAMAGE[enemy.kind] * state.modifiers.damageTaken
  state.playerHp = Math.max(0, state.playerHp - damage)
  state.escaped += 1
  state.combo = 0
  pushEvent(state, { type: 'escape', at: state.elapsed, enemyId: enemy.id, amount: Math.round(damage), lane: enemy.lane })
  state.enemies = state.enemies.filter((entry) => entry.id !== enemy.id)
  if (state.targetId === enemy.id) {
    state.targetId = null
    state.typed = ''
    if (state.autoTarget) selectNearestTarget(state)
  }
  if (state.playerHp <= 0) {
    state.status = 'lost'
    state.targetId = null
  }
}

export function createCombat(config: GameConfig, profile: Profile): CombatState {
  const level = config.level
  const boss = config.boss
  const modifiers = {
    damage: weaponDamageMultiplier(profile),
    speed: enemySpeedMultiplier(profile),
    damageTaken: damageTakenMultiplier(profile),
    comboRetain: profile.upgrades.comboBank * 0.2,
    chargeRate: 1 + profile.upgrades.quickcharge * 0.2,
  }
  const plan = level && config.mode !== 'survival' && config.mode !== 'boss' ? buildSpawnPlan(level) : []
  const initialSeed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0
  const state: CombatState = {
    mode: boss ? 'boss' : config.mode,
    language: config.language,
    level,
    district: config.district,
    status: 'active',
    elapsed: 0,
    playerHp: maxIntegrity(profile),
    maxHp: maxIntegrity(profile),
    enemies: [],
    plan,
    spawnCursor: 0,
    survivalSpawnAt: 900,
    targetId: null,
    typed: '',
    combo: 0,
    maxCombo: 0,
    correctChars: 0,
    totalKeystrokes: 0,
    mistakes: 0,
    score: 0,
    kills: 0,
    escaped: 0,
    charge: 0,
    overdriveMs: 0,
    shotCount: 0,
    usedChallengeIds: [],
    rngSeed: initialSeed,
    bossTransitionMs: 0,
    eventSeq: 0,
    events: [],
    lastWaveLabel: config.mode === 'survival' ? 'WAVE 01' : 'STANDBY',
    survivedMs: 0,
    weaponId: profile.equippedWeapon,
    modifiers,
    autoTarget: profile.settings.autoTarget,
    targetWpm: level?.targetWpm ?? 28,
  }

  if (boss) {
    const firstPhase = boss.phases[0]
    const pick = pickChallenge({
      language: config.language,
      kind: firstPhase.kind,
      topics: [firstPhase.topic],
      exactTopic: firstPhase.topic,
      difficulty: firstPhase.difficulty,
      used: [],
      seed: state.rngSeed,
    })
    state.rngSeed = pick.seed
    state.usedChallengeIds = [pick.challenge.id]
    state.boss = {
      boss,
      phaseIndex: 0,
      challenge: pick.challenge,
      phaseTimeLeft: firstPhase.timeLimit * 1000,
      phaseTimeTotal: firstPhase.timeLimit * 1000,
      transitionMs: 0,
      attacks: 0,
    }
    state.targetId = 'boss'
  }

  return state
}

export function combatReducer(state: CombatState, action: CombatAction): CombatState {
  switch (action.type) {
    case 'key': {
      if (state.status !== 'active') return state
      const draft: CombatState = {
        ...state,
        enemies: state.enemies.map((enemy) => ({ ...enemy })),
        boss: state.boss ? { ...state.boss } : undefined,
        events: [...state.events],
      }
      return handleCombatKey(draft, action.char)
    }
    case 'switch-target': {
      if (state.status !== 'active' || state.mode === 'boss') return state
      const alive = state.enemies.filter((enemy) => enemy.status === 'alive').sort((a, b) => b.age / b.travelTime - a.age / a.travelTime)
      if (alive.length === 0) return state
      const currentIndex = alive.findIndex((enemy) => enemy.id === state.targetId)
      if (alive.length === 1 && currentIndex >= 0) return state
      const next = alive[(currentIndex + 1) % alive.length]
      const draft: CombatState = { ...state, events: [...state.events], targetId: next.id, typed: '' }
      pushEvent(draft, { type: 'switch', at: draft.elapsed, enemyId: next.id })
      return draft
    }
    case 'pause':
      return state.status === 'active' ? { ...state, status: 'paused' } : state
    case 'resume':
      return state.status === 'paused' ? { ...state, status: 'active' } : state
    case 'tick': {
      if (state.status !== 'active') return state
      const draft: CombatState = {
        ...state,
        enemies: state.enemies.map((enemy) => ({ ...enemy })),
        boss: state.boss ? { ...state.boss } : undefined,
        events: [...state.events],
      }
      const dt = Math.min(120, action.dt)
      draft.elapsed += dt
      draft.survivedMs = draft.elapsed
      if (draft.overdriveMs > 0) draft.overdriveMs = Math.max(0, draft.overdriveMs - dt)

      for (const enemy of draft.enemies) {
        if (enemy.status === 'dying') {
          enemy.deathTimer -= dt
          continue
        }
        enemy.age += dt
        if (enemy.age >= enemy.travelTime) {
          escapeEnemy(draft, enemy)
          if (draft.status !== 'active') break
        }
      }
      draft.enemies = draft.enemies.filter((enemy) => enemy.status === 'alive' || enemy.deathTimer > 0)

      if (draft.status !== 'active') return draft

      if (draft.mode === 'survival') {
        spawnSurvival(draft)
      } else if (draft.mode === 'boss' && draft.boss) {
        const boss = draft.boss
        if (boss.transitionMs > 0) {
          boss.transitionMs = Math.max(0, boss.transitionMs - dt)
          if (boss.transitionMs === 0) nextBossPhase(draft)
        } else if (draft.status === 'active') {
          boss.phaseTimeLeft -= dt
          if (boss.phaseTimeLeft <= 0) {
            const damage = 18 * draft.modifiers.damageTaken
            draft.playerHp = Math.max(0, draft.playerHp - damage)
            draft.combo = 0
            boss.attacks += 1
            boss.phaseTimeLeft = boss.phaseTimeTotal * 0.86
            pushEvent(draft, { type: 'bossAttack', at: draft.elapsed, amount: Math.round(damage), text: boss.challenge.instruction })
            if (draft.playerHp <= 0) {
              draft.status = 'lost'
              draft.targetId = null
            }
          }
        }
      } else {
        spawnFromPlan(draft)
      }

      if (draft.status === 'active' && draft.mode !== 'survival' && draft.mode !== 'boss') {
        const resolved = draft.spawnCursor >= draft.plan.length && draft.enemies.length === 0
        if (resolved && draft.elapsed > 500) {
          const requiredKills = Math.max(1, Math.ceil(draft.plan.length * 0.6))
          draft.status = draft.kills >= requiredKills ? 'won' : 'lost'
          draft.targetId = null
          draft.typed = ''
        }
      }

      if (draft.targetId && draft.targetId !== 'boss' && !draft.enemies.some((enemy) => enemy.id === draft.targetId && enemy.status === 'alive')) {
        draft.targetId = null
        draft.typed = ''
        if (draft.autoTarget) selectNearestTarget(draft)
      }
      return draft
    }
    default:
      return state
  }
}

export function buildRunResult(state: CombatState, profile: Profile, won: boolean): RunResult {
  const accuracy = currentAccuracy(state)
  const wpm = currentWpm(state)
  const level = state.level
  const boss = state.boss?.boss
  const stars = starsForRun({
    won,
    mode: state.mode,
    accuracy,
    wpm,
    maxCombo: state.maxCombo,
    targetWpm: level?.targetWpm,
    escaped: state.escaped,
    hpRatio: state.playerHp / state.maxHp,
  })
  const starMultiplier = xpMultiplierFromStars(stars)
  const performance = 0.55 + (accuracy / 100) * 0.62
  const comboBonus = 1 + Math.min(0.35, state.maxCombo * 0.005)
  const noMistakeBonus = state.mistakes === 0 ? 1.08 : 1
  let baseXp = 50
  let baseCredits = 24
  let label = 'QUICK DRAW'
  let topics = level?.topics ?? ['syntax']
  let levelId: string | undefined
  let bossId: string | undefined

  if (state.mode === 'campaign' && level) {
    baseXp = level.rewards.xp
    baseCredits = level.rewards.credits
    label = level.name
    topics = level.topics
    levelId = level.id
    if (level.bossId) bossId = level.bossId
  } else if (state.mode === 'boss' && boss) {
    baseXp = boss.rewards.xp
    baseCredits = boss.rewards.credits
    label = boss.name
    topics = boss.phases.map((phase) => phase.topic)
    bossId = boss.id
    if (level?.bossId) levelId = level.id
  } else if (state.mode === 'survival') {
    baseXp = 35 + state.kills * 5 + Math.floor(state.score / 110)
    baseCredits = 18 + Math.floor(state.kills * 1.6) + Math.floor(state.elapsed / 25000) * 8
    label = 'SURVIVAL'
    topics = ['syntax', 'variables', 'conditions', 'loops', 'functions', 'collections', 'logic']
  } else if (level) {
    baseXp = 60
    baseCredits = 26
    label = 'QUICK DRAW'
    topics = level.topics
  }

  const winFactor = won ? 1 : 0.22
  let xp = Math.round(baseXp * performance * comboBonus * noMistakeBonus * xpMultiplier(profile) * starMultiplier * winFactor)
  let credits = Math.round(baseCredits * (0.6 + (accuracy / 100) * 0.7) * creditMultiplier(profile) * starMultiplier * (won ? 1 : 0.25))
  if (state.mode === 'survival') {
    xp = Math.round(baseXp * (0.6 + accuracy / 200) * xpMultiplier(profile))
    credits = Math.round(baseCredits * (0.65 + accuracy / 250) * creditMultiplier(profile))
  }

  const bestKey =
    levelId ??
    (state.mode === 'boss' && boss ? `boss-${boss.id}` : state.mode === 'survival' ? 'survival' : 'quickplay')
  const previousBest = profile.bestWpm[bestKey] ?? 0
  const newBestWpm = wpm > previousBest

  return {
    won,
    failure: won ? undefined : state.playerHp <= 0 ? 'integrity' : 'breach',
    mode: state.mode,
    label,
    language: state.language,
    topics,
    wpm: Math.round(wpm * 10) / 10,
    accuracy: Math.round(accuracy * 10) / 10,
    maxCombo: state.maxCombo,
    score: state.score,
    durationMs: state.elapsed,
    mistakes: state.mistakes,
    kills: state.kills,
    escaped: state.escaped,
    stars,
    xp,
    credits,
    levelId,
    bossId,
    newBestWpm,
  }
}

export function makeBossState(bossId: string, language: GameConfig['language'], profile: Profile): CombatState | null {
  const boss = BOSS_BY_ID[bossId]
  if (!boss) return null
  return createCombat({ mode: 'boss', language, boss }, profile)
}

export function levelFromId(levelId: string): Level | undefined {
  return LEVEL_BY_ID[levelId]
}

export function allTopics(): TopicId[] {
  return TOPICS.map((topic) => topic.id)
}

import type { ArcadeEnemyKind, Profile, RunResult } from '../types'
import {
  ARCADE_BOSSES,
  ARCADE_ENEMIES,
  ARCADE_HP,
  bossClearReward,
  bossCycleForWave,
  bossForWave,
  bossHealthForWave,
  isBossWave,
  rollEnemyKind,
  waveClearReward,
  waveEnemyCount,
  waveHealthScale,
  waveSpawnInterval,
  waveSpeedScale,
} from '../data/arcade'
import { pickWord, wordTierFor, type WordTier } from '../data/words'
import { creditMultiplier, xpMultiplier } from './progression'

/**
 * Words of War arena geometry, expressed in percent of the arena box.
 *
 * The player's collision core is intentionally tiny compared with the sprite.
 * The sprite is roughly 8% of the arena width; the hitbox is 5.2% wide and 9%
 * tall and is centred on the operative's torso. Contact is tested against this
 * core, never against the rendered sprite bounds.
 */
export const PLAYER_CORE = { x: 11, y: 84 }
/**
 * Collision core in percent of the arena box. This is deliberately much
 * smaller than the rendered operative: the sprite is roughly 7% of the arena
 * width and 18% of its height, while the hitbox is 4.4% wide and 7.2% tall.
 * Tune these two numbers to make contact more or less forgiving without
 * touching the art or the movement code.
 */
export const PLAYER_HITBOX = { halfW: 2.2, halfH: 3.6 }
export const ARCADE_LANES = [30, 37, 44, 51, 58, 65, 72]

/**
 * Keystrokes typed this long after a target dies (or a word completes) are
 * ignored. Fast typists often carry a letter or two past the kill — typing
 * "terrifying" when the hostile only carried "terrify" — and those tail
 * letters would otherwise land on the next target as misses, killing combo
 * and accuracy. The window is intentionally short so it never hides input
 * the player could reasonably be aiming at a freshly acquired target.
 */
export const ARCADE_INPUT_GRACE_MS = 200

export interface ArcadeEnemy {
  id: string
  kind: ArcadeEnemyKind
  word: string
  hp: number
  maxHp: number
  x: number
  y: number
  speed: number
  radius: number
  initialDistance: number
  spawnedAt: number
  status: 'alive' | 'dying'
  deathTimer: number
  hitAt: number
}

export interface ArcadeBossRuntime {
  id: string
  name: string
  title: string
  tagline: string
  accent: string
  wave: number
  hp: number
  maxHp: number
  word: string
  x: number
  y: number
  attackInterval: number
  attackTimer: number
  attackDamage: number
  enraged: boolean
  minionsSummoned: boolean
  hitAt: number
}

export type ArcadeStage = 'intermission' | 'combat' | 'boss' | 'bossClear'

export interface ArcadeBanner {
  id: number
  title: string
  sub: string
  until: number
  tone: 'good' | 'bad' | 'gold'
}

export type ArcadeEventType =
  | 'shot'
  | 'wrong'
  | 'kill'
  | 'escape'
  | 'complete'
  | 'wave'
  | 'bossSpawn'
  | 'bossHit'
  | 'bossAttack'
  | 'bossEnraged'
  | 'bossDefeated'

export interface ArcadeEvent {
  id: number
  type: ArcadeEventType
  at: number
  x?: number
  y?: number
  amount?: number
  text?: string
}

export interface ArcadeState {
  status: 'active' | 'paused' | 'lost'
  stage: ArcadeStage
  wave: number
  elapsed: number
  hp: number
  maxHp: number
  combo: number
  maxCombo: number
  correctChars: number
  totalKeystrokes: number
  mistakes: number
  score: number
  kills: number
  escaped: number
  bosses: number
  enemies: ArcadeEnemy[]
  boss?: ArcadeBossRuntime
  targetId: string | null
  typed: string
  stageTimer: number
  pending: number
  spawnTimer: number
  waveKills: number
  waveEscapes: number
  lastReward: number
  lastSpawnLane: number
  banner?: ArcadeBanner
  events: ArcadeEvent[]
  eventSeq: number
  enemySeq: number
  rngSeed: number
  usedWords: string[]
  autoTarget: boolean
  debugHitbox: boolean
  modifiers: { speed: number; damageTaken: number }
  playerHitAt: number
  inputLockUntil: number
  bannerSeq: number
}

export type ArcadeAction =
  | { type: 'tick'; dt: number }
  | { type: 'key'; char: string }
  | { type: 'switch-target' }
  | { type: 'pause' }
  | { type: 'resume' }

function nextRandom(seed: number): [number, number] {
  const next = (seed * 1664525 + 1013904223) >>> 0
  return [next / 4294967296, next]
}

function pushEvent(state: ArcadeState, event: Omit<ArcadeEvent, 'id'>): void {
  state.eventSeq += 1
  state.events = [...state.events, { ...event, id: state.eventSeq }].slice(-30)
}

function lockInput(state: ArcadeState): void {
  state.inputLockUntil = Math.max(state.inputLockUntil, state.elapsed + ARCADE_INPUT_GRACE_MS)
}

/** True while tail keystrokes from a just-finished word should be swallowed. */
export function arcadeInputLocked(state: ArcadeState): boolean {
  return state.status === 'active' && state.elapsed < state.inputLockUntil
}

function setBanner(state: ArcadeState, title: string, sub: string, tone: ArcadeBanner['tone'] = 'good', duration = 2600): void {
  state.bannerSeq += 1
  state.banner = { id: state.bannerSeq, title, sub, until: state.elapsed + duration, tone }
}

function difficultySpeed(profile: Profile): number {
  if (profile.settings.difficulty === 'recruit') return 0.86
  if (profile.settings.difficulty === 'veteran') return 1.16
  return 1
}

function difficultyDamage(profile: Profile): number {
  if (profile.settings.difficulty === 'recruit') return 0.82
  if (profile.settings.difficulty === 'veteran') return 1.18
  return 1
}

function wordLimits(kind: ArcadeEnemyKind, boss = false): { minLength?: number; maxLength?: number } {
  if (boss) return { minLength: 8 }
  if (kind === 'runner' || kind === 'swarm') return { maxLength: 5 }
  if (kind === 'tank') return { minLength: 6 }
  if (kind === 'elite') return { minLength: 8 }
  return {}
}

function rollWordTier(state: ArcadeState, kind: ArcadeEnemyKind): WordTier {
  const [roll, nextSeed] = nextRandom(state.rngSeed)
  state.rngSeed = nextSeed
  return wordTierFor(state.wave, kind, roll)
}

function pickEnemyWord(state: ArcadeState, kind: ArcadeEnemyKind, boss = false): string {
  const tier = boss ? 'hard' : rollWordTier(state, kind)
  const limits = wordLimits(kind, boss)
  const pick = pickWord({
    tier,
    seed: state.rngSeed,
    used: state.usedWords,
    minLength: limits.minLength,
    maxLength: limits.maxLength,
  })
  state.rngSeed = pick.seed
  state.usedWords = [...state.usedWords, pick.word].slice(-70)
  return pick.word
}

function hpForWord(state: ArcadeState, kind: ArcadeEnemyKind, word: string): number {
  const spec = ARCADE_ENEMIES[kind]
  return Math.max(2, Math.round((spec.hpFactor * word.length + spec.hpBonus) * waveHealthScale(state.wave)))
}

function createEnemy(state: ArcadeState, kind: ArcadeEnemyKind): ArcadeEnemy {
  const word = pickEnemyWord(state, kind)
  const spec = ARCADE_ENEMIES[kind]

  const [laneRoll, laneSeed] = nextRandom(state.rngSeed)
  state.rngSeed = laneSeed
  let laneIndex = Math.floor(laneRoll * ARCADE_LANES.length) % ARCADE_LANES.length
  if (laneIndex === state.lastSpawnLane) laneIndex = (laneIndex + 1) % ARCADE_LANES.length
  state.lastSpawnLane = laneIndex

  const [jitterRoll, jitterSeed] = nextRandom(state.rngSeed)
  state.rngSeed = jitterSeed
  const jitter = jitterRoll * 6 - 3

  const [xRoll, xSeed] = nextRandom(state.rngSeed)
  state.rngSeed = xSeed

  const x = 93 + xRoll * 2
  const y = Math.max(12, Math.min(70, ARCADE_LANES[laneIndex] + jitter))
  const maxHp = hpForWord(state, kind, word)

  state.enemySeq += 1

  return {
    id: `arcade-${state.enemySeq}-${Math.round(state.elapsed)}`,
    kind,
    word,
    hp: maxHp,
    maxHp,
    x,
    y,
    speed: spec.speed * waveSpeedScale(state.wave) * state.modifiers.speed,
    radius: spec.contactRadius,
    initialDistance: Math.hypot(PLAYER_CORE.x - x, PLAYER_CORE.y - y),
    spawnedAt: state.elapsed,
    status: 'alive',
    deathTimer: 0,
    hitAt: 0,
  }
}

function aliveEnemies(state: ArcadeState): ArcadeEnemy[] {
  return state.enemies.filter((enemy) => enemy.status === 'alive')
}

function distanceToPlayer(point: { x: number; y: number }): number {
  return Math.hypot(PLAYER_CORE.x - point.x, PLAYER_CORE.y - point.y)
}

/**
 * The closest living hostile (or the boss) whose word starts with the typed
 * prefix. Arcade targeting is led by the player's keystrokes: there is no
 * pre-selected "nearest enemy" that silently eats the first letter.
 */
function closestWordMatch(state: ArcadeState, prefix: string): { id: string } | null {
  if (!prefix) return null
  let best: { id: string; distance: number } | null = null
  for (const enemy of state.enemies) {
    if (enemy.status !== 'alive' || !enemy.word.startsWith(prefix)) continue
    const distance = distanceToPlayer(enemy)
    if (!best || distance < best.distance) best = { id: enemy.id, distance }
  }
  if (state.stage === 'boss' && state.boss && state.boss.hp > 0 && state.boss.word.startsWith(prefix)) {
    const distance = distanceToPlayer(state.boss)
    if (!best || distance < best.distance) best = { id: 'boss', distance }
  }
  return best ? { id: best.id } : null
}

function currentTargetWord(state: ArcadeState): string | null {
  if (state.targetId === 'boss' && state.boss && state.boss.hp > 0) return state.boss.word
  return getArcadeTarget(state)?.word ?? null
}

export function getArcadeTarget(state: ArcadeState): ArcadeEnemy | undefined {
  if (!state.targetId || state.targetId === 'boss') return undefined
  return state.enemies.find((enemy) => enemy.id === state.targetId && enemy.status === 'alive')
}

export function getArcadeWord(state: ArcadeState): { word: string; typed: number; kind: ArcadeEnemyKind | 'boss' } | null {
  if (state.targetId === 'boss' && state.boss && state.boss.hp > 0) {
    return { word: state.boss.word, typed: state.typed.length, kind: 'boss' }
  }
  const enemy = getArcadeTarget(state)
  if (!enemy) return null
  return { word: enemy.word, typed: state.typed.length, kind: enemy.kind }
}

export function arcadeRemaining(state: ArcadeState): number {
  if (state.stage === 'boss') return 1 + aliveEnemies(state).length
  return state.pending + aliveEnemies(state).length
}

export function arcadeAccuracy(state: ArcadeState): number {
  if (state.totalKeystrokes === 0) return 100
  return (state.correctChars / state.totalKeystrokes) * 100
}

export function arcadeWpm(state: ArcadeState): number {
  const minutes = Math.max(state.elapsed, 1000) / 60000
  return state.correctChars / 5 / minutes
}

function rerollEnemyWord(state: ArcadeState, enemy: ArcadeEnemy): void {
  // Survivors keep their wounds when the next word appears. Tanks and elites
  // are meant to be worn down across several words, not healed back to a full
  // bar every time the player finishes one.
  enemy.word = pickEnemyWord(state, enemy.kind)
}

function rerollBossWord(state: ArcadeState): void {
  if (!state.boss) return
  state.boss.word = pickEnemyWord(state, 'elite', true)
}

function damageEnemy(state: ArcadeState, enemy: ArcadeEnemy, amount: number): void {
  if (enemy.status !== 'alive') return
  enemy.hp -= amount
  enemy.hitAt = state.elapsed
  if (enemy.hp <= 0) {
    enemy.hp = 0
    enemy.status = 'dying'
    enemy.deathTimer = 520
    state.kills += 1
    state.waveKills += 1
    const spec = ARCADE_ENEMIES[enemy.kind]
    state.score += spec.score + Math.floor(state.combo * 1.5)
    pushEvent(state, { type: 'kill', at: state.elapsed, x: enemy.x, y: enemy.y, amount: spec.score })
    if (state.targetId === enemy.id) {
      state.targetId = null
      state.typed = ''
      lockInput(state)
    }
  }
}

function damageBoss(state: ArcadeState, amount: number): void {
  const boss = state.boss
  if (!boss || boss.hp <= 0) return
  boss.hp -= amount
  boss.hitAt = state.elapsed
  if (boss.hp <= 0) {
    boss.hp = 0
    defeatBoss(state)
    return
  }
  if (!boss.enraged && boss.hp <= boss.maxHp * bossForWave(boss.wave).enrageAt) {
    boss.enraged = true
    boss.minionsSummoned = true
    boss.attackInterval = Math.max(2200, boss.attackInterval * 0.62)
    boss.attackTimer = Math.min(boss.attackTimer, 1200)
    const def = bossForWave(boss.wave)
    for (let index = 0; index < def.minionCount; index += 1) {
      state.enemies.push(createEnemy(state, def.minionKind))
    }
    setBanner(state, 'ENRAGED', `${boss.name} CALLS FOR BACKUP`, 'bad', 2400)
    pushEvent(state, { type: 'bossEnraged', at: state.elapsed, text: boss.name })
  }
}

function defeatBoss(state: ArcadeState): void {
  const boss = state.boss
  if (!boss) return
  const reward = bossClearReward(state.wave)
  state.bosses += 1
  state.score += reward
  state.lastReward = reward
  state.stage = 'bossClear'
  state.stageTimer = 3400
  state.hp = Math.min(state.maxHp, state.hp + 15)
  state.enemies = []
  state.targetId = null
  state.typed = ''
  setBanner(state, `${boss.name} DOWN`, `+${reward} PTS // +15 VITALS`, 'gold', 3400)
  pushEvent(state, { type: 'bossDefeated', at: state.elapsed, x: boss.x, y: boss.y, amount: reward, text: boss.name })
}

function startWave(state: ArcadeState): void {
  if (isBossWave(state.wave)) {
    const def = bossForWave(state.wave)
    const cycle = bossCycleForWave(state.wave)
    const hp = bossHealthForWave(state.wave)
    state.stage = 'boss'
    state.pending = 0
    state.spawnTimer = 0
    state.waveKills = 0
    state.waveEscapes = 0
    state.enemies = []
    state.boss = {
      id: def.id,
      name: def.name,
      title: def.title,
      tagline: def.tagline,
      accent: def.accent,
      wave: state.wave,
      hp,
      maxHp: hp,
      word: pickEnemyWord(state, 'elite', true),
      x: 84,
      y: 70,
      attackInterval: Math.max(2800, def.attackInterval - cycle * 220),
      attackTimer: 2300,
      attackDamage: Math.round((def.attackDamage + cycle * 1.2) * state.modifiers.damageTaken * 10) / 10,
      enraged: false,
      minionsSummoned: false,
      hitAt: 0,
    }
    state.targetId = null
    state.typed = ''
    setBanner(state, def.name, `BOSS WAVE ${state.wave} // ${def.title}`, 'bad', 3200)
    pushEvent(state, { type: 'bossSpawn', at: state.elapsed, x: 84, y: 70, text: def.name })
    return
  }

  state.stage = 'combat'
  state.pending = waveEnemyCount(state.wave)
  state.spawnTimer = 260
  state.waveKills = 0
  state.waveEscapes = 0
  state.enemies = []
  state.boss = undefined
  state.targetId = null
  state.typed = ''
  setBanner(state, `WAVE ${String(state.wave).padStart(2, '0')}`, `${state.pending} HOSTILES INBOUND`, 'gold', 2400)
  pushEvent(state, { type: 'wave', at: state.elapsed, text: `WAVE ${state.wave}` })
}

function moveEnemies(state: ArcadeState, dt: number): void {
  for (const enemy of state.enemies) {
    if (enemy.status !== 'alive') continue
    const dx = PLAYER_CORE.x - enemy.x
    const dy = PLAYER_CORE.y - enemy.y
    const distance = Math.hypot(dx, dy)
    if (distance < 0.001) continue
    const step = enemy.speed * (dt / 1000)
    enemy.x += (dx / distance) * step
    enemy.y += (dy / distance) * step
  }
}

function resolveContacts(state: ArcadeState): void {
  const surviving: ArcadeEnemy[] = []
  for (const enemy of state.enemies) {
    if (enemy.status !== 'alive') {
      surviving.push(enemy)
      continue
    }
    const nx = (enemy.x - PLAYER_CORE.x) / PLAYER_HITBOX.halfW
    const ny = (enemy.y - PLAYER_CORE.y) / PLAYER_HITBOX.halfH
    if (nx * nx + ny * ny > 1) {
      surviving.push(enemy)
      continue
    }
    const spec = ARCADE_ENEMIES[enemy.kind]
    const damage = Math.round(spec.contactDamage * (1 + (state.wave - 1) * 0.03) * state.modifiers.damageTaken)
    state.hp = Math.max(0, state.hp - damage)
    state.escaped += 1
    state.waveEscapes += 1
    state.combo = 0
    state.playerHitAt = state.elapsed
    pushEvent(state, { type: 'escape', at: state.elapsed, x: enemy.x, y: enemy.y, amount: damage, text: enemy.kind })
    if (state.targetId === enemy.id) {
      state.targetId = null
      state.typed = ''
      lockInput(state)
    }
  }
  state.enemies = surviving
}

function completeWave(state: ArcadeState): void {
  const reward = waveClearReward(state.wave)
  state.score += reward
  state.lastReward = reward
  state.stage = 'intermission'
  state.stageTimer = 2800
  state.wave += 1
  state.boss = undefined
  state.targetId = null
  state.typed = ''
  setBanner(
    state,
    `WAVE ${String(state.wave - 1).padStart(2, '0')} CLEARED`,
    `+${reward} PTS // WAVE ${String(state.wave).padStart(2, '0')} INCOMING`,
    'good',
    2800,
  )
  pushEvent(state, { type: 'wave', at: state.elapsed, amount: reward, text: 'CLEARED' })
}

function tickBoss(state: ArcadeState, dt: number): void {
  const boss = state.boss
  if (!boss || boss.hp <= 0) return
  boss.attackTimer -= dt
  if (boss.attackTimer > 0) return
  boss.attackTimer = boss.attackInterval
  const damage = Math.round(boss.attackDamage * (boss.enraged ? 1.3 : 1))
  state.hp = Math.max(0, state.hp - damage)
  state.combo = 0
  state.playerHitAt = state.elapsed
  pushEvent(state, { type: 'bossAttack', at: state.elapsed, x: boss.x, y: boss.y, amount: damage, text: boss.name })
  if (state.hp <= 0) {
    state.status = 'lost'
    state.targetId = null
    state.typed = ''
  }
}

export function createArcade(profile: Profile): ArcadeState {
  const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0
  const state: ArcadeState = {
    status: 'active',
    stage: 'intermission',
    wave: 1,
    elapsed: 0,
    hp: ARCADE_HP,
    maxHp: ARCADE_HP,
    combo: 0,
    maxCombo: 0,
    correctChars: 0,
    totalKeystrokes: 0,
    mistakes: 0,
    score: 0,
    kills: 0,
    escaped: 0,
    bosses: 0,
    enemies: [],
    targetId: null,
    typed: '',
    stageTimer: 2400,
    pending: 0,
    spawnTimer: 0,
    waveKills: 0,
    waveEscapes: 0,
    lastReward: 0,
    lastSpawnLane: -1,
    events: [],
    eventSeq: 0,
    enemySeq: 0,
    rngSeed: seed,
    usedWords: [],
    autoTarget: profile.settings.autoTarget,
    debugHitbox: profile.settings.debugHitbox,
    modifiers: { speed: difficultySpeed(profile), damageTaken: difficultyDamage(profile) },
    playerHitAt: 0,
    inputLockUntil: 0,
    bannerSeq: 0,
  }
  setBanner(state, 'WAVE 01', 'WORDS OF WAR // GET READY', 'gold', 2400)
  return state
}

function cloneState(state: ArcadeState): ArcadeState {
  return {
    ...state,
    enemies: state.enemies.map((enemy) => ({ ...enemy })),
    boss: state.boss ? { ...state.boss } : undefined,
    events: [...state.events],
  }
}

function handleArcadeKey(state: ArcadeState, char: string): ArcadeState {
  if (state.status !== 'active') return state
  if (state.stage === 'intermission' || state.stage === 'bossClear') return state
  if (state.elapsed < state.inputLockUntil) return state

  // Type-to-target: while the typed prefix still fits the current hostile,
  // stay on it. Once it diverges, hand the prefix to the closest hostile
  // whose word also starts with what has been typed. With no prefix, the
  // first keystroke chooses the closest matching hostile.
  if (state.autoTarget) {
    const prefix = state.typed + char
    const current = currentTargetWord(state)
    if (!current || !current.startsWith(prefix)) {
      const match = closestWordMatch(state, prefix)
      if (match) state.targetId = match.id
    }
  }

  const bossTarget = state.targetId === 'boss' && state.boss && state.boss.hp > 0 ? state.boss : null
  const enemyTarget = bossTarget ? null : getArcadeTarget(state)
  const word = bossTarget ? bossTarget.word : enemyTarget?.word
  if (!word) return state

  if (char !== word[state.typed.length]) {
    state.totalKeystrokes += 1
    state.mistakes += 1
    state.combo = Math.floor(state.combo * 0.6)
    const x = bossTarget ? bossTarget.x : enemyTarget!.x
    const y = bossTarget ? bossTarget.y : enemyTarget!.y
    pushEvent(state, { type: 'wrong', at: state.elapsed, x, y, text: char })
    return state
  }

  state.typed += char
  state.correctChars += 1
  state.totalKeystrokes += 1
  state.combo += 1
  state.maxCombo = Math.max(state.maxCombo, state.combo)
  state.score += 4 + Math.floor(state.combo * 0.08)

  const multiplier = 1 + Math.min(1.6, state.combo * 0.01)
  const damage = multiplier

  if (bossTarget) {
    damageBoss(state, damage)
    pushEvent(state, { type: 'shot', at: state.elapsed, x: bossTarget.x, y: bossTarget.y, text: 'boss' })
    if (state.boss && state.boss.hp > 0 && state.typed.length >= word.length) {
      const bonus = Math.ceil(word.length * 0.6) * multiplier * 1.4
      state.score += 24 + word.length * 3
      damageBoss(state, bonus)
      pushEvent(state, { type: 'complete', at: state.elapsed, x: bossTarget.x, y: bossTarget.y, amount: Math.round(bonus) })
      state.typed = ''
      if (state.boss && state.boss.hp > 0) {
        rerollBossWord(state)
        lockInput(state)
      }
    }
    return state
  }

  const enemy = enemyTarget!
  damageEnemy(state, enemy, damage)
  pushEvent(state, { type: 'shot', at: state.elapsed, x: enemy.x, y: enemy.y, text: 'shot' })

  if (enemy.status === 'alive' && state.typed.length >= word.length) {
    const bonus = Math.ceil(word.length * 0.6) * multiplier
    state.score += 20 + word.length * 3
    damageEnemy(state, enemy, bonus)
    pushEvent(state, { type: 'complete', at: state.elapsed, x: enemy.x, y: enemy.y, amount: Math.round(bonus) })
    state.typed = ''
    if (enemy.status === 'alive') {
      rerollEnemyWord(state, enemy)
      lockInput(state)
    }
  }

  return state
}

export function arcadeReducer(state: ArcadeState, action: ArcadeAction): ArcadeState {
  switch (action.type) {
    case 'key': {
      if (state.status !== 'active') return state
      return handleArcadeKey(cloneState(state), action.char)
    }
    case 'switch-target': {
      if (state.status !== 'active') return state
      if (state.stage !== 'combat' && state.stage !== 'boss') return state
      const alive = aliveEnemies(state).sort((a, b) => distanceToPlayer(a) - distanceToPlayer(b))
      const includeBoss = state.stage === 'boss' && state.boss && state.boss.hp > 0
      const ids = includeBoss ? ['boss', ...alive.map((enemy) => enemy.id)] : alive.map((enemy) => enemy.id)
      if (ids.length <= 1) return state
      const index = ids.indexOf(state.targetId ?? '')
      const next = ids[(index + 1) % ids.length]
      const draft = cloneState(state)
      draft.targetId = next
      draft.typed = ''
      pushEvent(draft, { type: 'shot', at: draft.elapsed, text: 'switch' })
      return draft
    }
    case 'pause':
      return state.status === 'active' ? { ...state, status: 'paused' } : state
    case 'resume':
      return state.status === 'paused' ? { ...state, status: 'active' } : state
    case 'tick': {
      if (state.status !== 'active') return state
      const draft = cloneState(state)
      const dt = Math.min(120, action.dt)
      draft.elapsed += dt
      if (draft.playerHitAt > 0 && draft.elapsed - draft.playerHitAt > 320) draft.playerHitAt = 0
      if (draft.boss && draft.boss.hitAt > 0 && draft.elapsed - draft.boss.hitAt > 180) draft.boss.hitAt = 0

      for (const enemy of draft.enemies) {
        if (enemy.status === 'dying') {
          enemy.deathTimer -= dt
          continue
        }
        if (enemy.hitAt > 0 && draft.elapsed - enemy.hitAt > 140) enemy.hitAt = 0
      }
      draft.enemies = draft.enemies.filter((enemy) => enemy.status === 'alive' || enemy.deathTimer > 0)

      if (draft.stage === 'intermission') {
        draft.stageTimer -= dt
        if (draft.stageTimer <= 0) startWave(draft)
        return draft
      }

      if (draft.stage === 'bossClear') {
        draft.stageTimer -= dt
        if (draft.stageTimer <= 0) {
          draft.wave += 1
          draft.stage = 'intermission'
          draft.stageTimer = 2200
          draft.boss = undefined
          setBanner(draft, `WAVE ${String(draft.wave).padStart(2, '0')}`, 'INCOMING // GET READY', 'gold', 2200)
        }
        return draft
      }

      if (draft.stage === 'combat') {
        if (draft.pending > 0) {
          draft.spawnTimer -= dt
          if (draft.spawnTimer <= 0) {
            const [roll, nextSeed] = nextRandom(draft.rngSeed)
            draft.rngSeed = nextSeed
            draft.enemies.push(createEnemy(draft, rollEnemyKind(draft.wave, roll)))
            draft.pending -= 1
            draft.spawnTimer = waveSpawnInterval(draft.wave)
          }
        }
      }

      moveEnemies(draft, dt)
      resolveContacts(draft)

      if (draft.hp <= 0) {
        draft.status = 'lost'
        draft.targetId = null
        draft.typed = ''
        return draft
      }

      if (draft.stage === 'boss') {
        tickBoss(draft, dt)
        if (draft.status !== 'active') return draft
      }

      if (draft.stage === 'combat' && draft.pending === 0 && aliveEnemies(draft).length === 0) {
        completeWave(draft)
        return draft
      }

      if (draft.targetId && draft.targetId !== 'boss') {
        const target = draft.enemies.find((enemy) => enemy.id === draft.targetId && enemy.status === 'alive')
        if (!target) {
          draft.targetId = null
          draft.typed = ''
          lockInput(draft)
        }
      }
      return draft
    }
    default:
      return state
  }
}

export function buildArcadeResult(state: ArcadeState, profile: Profile): RunResult {
  const accuracy = arcadeAccuracy(state)
  const wpm = arcadeWpm(state)
  const baseXp = state.kills * 4 + state.bosses * 140 + state.wave * 28 + Math.floor(state.score / 120)
  const baseCredits = state.kills * 1.1 + state.bosses * 34 + state.wave * 5
  const xp = Math.round(baseXp * (0.65 + accuracy / 220) * xpMultiplier(profile))
  const credits = Math.round(baseCredits * (0.7 + accuracy / 260) * creditMultiplier(profile))
  const previousBest = profile.bestWpm.arcade ?? 0

  return {
    won: false,
    mode: 'arcade',
    label: `WAVE ${String(state.wave).padStart(2, '0')}`,
    language: profile.language,
    topics: [],
    wpm: Math.round(wpm * 10) / 10,
    accuracy: Math.round(accuracy * 10) / 10,
    maxCombo: state.maxCombo,
    score: state.score,
    durationMs: state.elapsed,
    mistakes: state.mistakes,
    kills: state.kills,
    escaped: state.escaped,
    stars: 0,
    xp,
    credits,
    newBestWpm: wpm > previousBest,
    wave: state.wave,
    bosses: state.bosses,
  }
}

export const ARCADE_BOSS_COUNT = ARCADE_BOSSES.length

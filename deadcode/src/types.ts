export type LanguageId = 'python' | 'javascript' | 'c' | 'java'
export type TopicId =
  | 'syntax'
  | 'variables'
  | 'conditions'
  | 'loops'
  | 'functions'
  | 'collections'
  | 'logic'

export type DifficultyId = 'recruit' | 'standard' | 'veteran'
export type EnemyKind = 'grunt' | 'runner' | 'armored' | 'hacker' | 'elite'
export type ChallengeKind = 'type' | 'complete' | 'debug' | 'logic'
export type WeaponId = 'pistol' | 'revolver' | 'shotgun' | 'rifle' | 'arc'
export type GameMode = 'campaign' | 'quickplay' | 'survival' | 'boss' | 'arcade'
export type CombatMode = Exclude<GameMode, 'arcade'>
export type ArcadeEnemyKind = 'grunt' | 'runner' | 'tank' | 'swarm' | 'elite'
export type ScreenId =
  | 'menu'
  | 'campaign'
  | 'game'
  | 'arcade'
  | 'arcade-game'
  | 'practice'
  | 'bosses'
  | 'arsenal'
  | 'stats'
  | 'settings'

export interface Challenge {
  id: string
  kind: ChallengeKind
  topic: TopicId
  language: LanguageId
  difficulty: number
  instruction: string
  target: string
  code?: string
  hint?: string
}

export interface Language {
  id: LanguageId
  name: string
  short: string
  extension: string
  accent: string
  blurb: string
}

export interface SpawnSpec {
  type: EnemyKind
  count: number
  gap: number
}

export interface Wave {
  label: string
  delay: number
  spawns: SpawnSpec[]
}

export interface LevelReward {
  xp: number
  credits: number
}

export interface Level {
  id: string
  districtId: string
  order: number
  name: string
  codename: string
  summary: string
  briefing: string
  topics: TopicId[]
  difficulty: number
  targetWpm: number
  waves: Wave[]
  rewards: LevelReward
  bossId?: string
}

export interface District {
  id: string
  order: number
  name: string
  subtitle: string
  description: string
  threat: string
  accent: string
  levelIds: string[]
  unlockHint: string
}

export interface BossPhase {
  name: string
  subtitle: string
  kind: ChallengeKind
  topic: TopicId
  difficulty: number
  timeLimit: number
}

export interface Boss {
  id: string
  name: string
  title: string
  description: string
  districtId: string
  requiredLevelId: string
  phases: BossPhase[]
  rewards: LevelReward
  threat: string
}

export interface Weapon {
  id: WeaponId
  name: string
  class: string
  description: string
  damage: number
  completion: number
  fireRate: number
  unlockCost: number
  perk: string
  accent: string
}

export interface Upgrade {
  id: UpgradeId
  name: string
  description: string
  effect: string
  maxRank: number
  baseCost: number
  costStep: number
}

export type UpgradeId =
  | 'vitality'
  | 'overclock'
  | 'ghost'
  | 'comboBank'
  | 'scholar'
  | 'scavenger'
  | 'quickcharge'

export interface Title {
  id: string
  name: string
  requirement: string
  unlockRank: number
}

export interface Settings {
  masterVolume: number
  musicVolume: number
  sfxVolume: number
  typingSound: boolean
  screenShake: boolean
  reducedMotion: boolean
  crt: boolean
  highContrast: boolean
  fontScale: number
  difficulty: DifficultyId
  autoTarget: boolean
  showHints: boolean
  pauseOnBlur: boolean
  debugHitbox: boolean
}

export interface SessionRecord {
  id: string
  date: number
  mode: GameMode | 'practice'
  won?: boolean
  label: string
  language: LanguageId
  topics: TopicId[]
  wpm: number
  accuracy: number
  maxCombo: number
  score: number
  xp: number
  credits: number
  durationMs: number
  mistakes: number
  kills: number
  deaths: number
  stars: number
  wave?: number
  bosses?: number
}

export interface RunResult {
  won: boolean
  failure?: 'integrity' | 'breach'
  mode: GameMode | 'practice'
  label: string
  language: LanguageId
  topics: TopicId[]
  wpm: number
  accuracy: number
  maxCombo: number
  score: number
  durationMs: number
  mistakes: number
  kills: number
  escaped: number
  stars: number
  xp: number
  credits: number
  levelId?: string
  bossId?: string
  newBestWpm?: boolean
  rankUp?: boolean
  previousRank?: number
  wave?: number
  bosses?: number
}

export interface ArcadeRecord {
  bestWave: number
  bestScore: number
  bestCombo: number
  bossesFelled: number
  runs: number
}

export interface Profile {
  version: number
  callsign: string
  language: LanguageId
  xp: number
  credits: number
  completedLevels: string[]
  levelStars: Record<string, number>
  bestWpm: Record<string, number>
  bossesDefeated: string[]
  arcade: ArcadeRecord
  weapons: WeaponId[]
  equippedWeapon: WeaponId
  upgrades: Record<UpgradeId, number>
  title: string
  settings: Settings
  sessions: SessionRecord[]
  deaths: number
  totalKills: number
  totalTimeMs: number
  totalMistakes: number
  maxCombo: number
  tutorialSeen: boolean
  recentResults: boolean[]
  createdAt: number
  lastPlayedAt: number
}

export interface GameConfig {
  mode: CombatMode
  language: LanguageId
  level?: Level
  boss?: Boss
  district?: District
}

export interface SpawnEvent {
  at: number
  type: EnemyKind
  label: string
}

export interface EnemyInstance {
  id: string
  kind: EnemyKind
  challenge: Challenge
  hp: number
  maxHp: number
  age: number
  travelTime: number
  lane: number
  status: 'alive' | 'dying'
  deathTimer: number
  hitAt: number
  spawnedAt: number
}

export interface BossRuntime {
  boss: Boss
  phaseIndex: number
  challenge: Challenge
  phaseTimeLeft: number
  phaseTimeTotal: number
  transitionMs: number
  attacks: number
}

export interface CombatEvent {
  id: number
  type:
    | 'shot'
    | 'wrong'
    | 'kill'
    | 'complete'
    | 'escape'
    | 'spawn'
    | 'overdrive'
    | 'bossHit'
    | 'bossPhase'
    | 'bossAttack'
    | 'switch'
  at: number
  enemyId?: string
  amount?: number
  text?: string
  lane?: number
}

export interface CombatModifiers {
  damage: number
  speed: number
  damageTaken: number
  comboRetain: number
  chargeRate: number
}

export interface CombatState {
  mode: CombatMode
  language: LanguageId
  level?: Level
  district?: District
  status: 'active' | 'paused' | 'won' | 'lost'
  elapsed: number
  playerHp: number
  maxHp: number
  enemies: EnemyInstance[]
  plan: SpawnEvent[]
  spawnCursor: number
  survivalSpawnAt: number
  targetId: string | null
  typed: string
  combo: number
  maxCombo: number
  correctChars: number
  totalKeystrokes: number
  mistakes: number
  score: number
  kills: number
  escaped: number
  charge: number
  overdriveMs: number
  shotCount: number
  usedChallengeIds: string[]
  rngSeed: number
  boss?: BossRuntime
  bossTransitionMs: number
  eventSeq: number
  events: CombatEvent[]
  lastWaveLabel: string
  survivedMs: number
  weaponId: WeaponId
  modifiers: CombatModifiers
  autoTarget: boolean
  targetWpm: number
}

export interface PracticeChallengeResult {
  challengeId: string
  correct: boolean
  accuracy: number
  timeMs: number
}

export interface PracticeSummary {
  language: LanguageId
  topics: TopicId[]
  wpm: number
  accuracy: number
  mistakes: number
  maxCombo: number
  durationMs: number
  challenges: PracticeChallengeResult[]
  difficulty: number
}

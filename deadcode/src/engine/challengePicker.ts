import type { Challenge, ChallengeKind, LanguageId, TopicId } from '../types'
import { CHALLENGE_SEEDS, WORD_BANK } from '../data/challenges'

export interface PickOptions {
  language: LanguageId
  kind: ChallengeKind
  topics: TopicId[]
  difficulty: number
  used: string[]
  seed: number
  maxLength?: number
  exactTopic?: TopicId
}

export interface PickResult {
  challenge: Challenge
  seed: number
}

function random(seed: number): [number, number] {
  const next = (seed * 1664525 + 1013904223) >>> 0
  return [next / 4294967296, next]
}

function pickFrom<T>(items: T[], seed: number): [T, number] {
  if (items.length === 0) throw new Error('Cannot pick from an empty list')
  const [value, next] = random(seed)
  return [items[Math.floor(value * items.length) % items.length], next]
}

export function pickChallenge(options: PickOptions): PickResult {
  let seed = options.seed
  const topics = options.exactTopic ? [options.exactTopic] : options.topics
  const used = new Set(options.used)

  if (options.kind === 'type') {
    let pool: string[] = []
    for (const topic of topics) {
      pool.push(...(WORD_BANK[options.language][topic] ?? []))
    }
    if (pool.length === 0) pool = WORD_BANK[options.language].syntax
    if (options.maxLength) {
      const short = pool.filter((word) => word.length <= options.maxLength!)
      if (short.length > 0) pool = short
    }
    const fresh = pool.filter((word) => !used.has(`type-${word}`))
    if (fresh.length > 0) pool = fresh
    let word: string
    ;[word, seed] = pickFrom(pool, seed)
    const topic = topics.find((entry) => WORD_BANK[options.language][entry]?.includes(word)) ?? topics[0] ?? 'syntax'
    return {
      seed,
      challenge: {
        id: `type-${word}`,
        kind: 'type',
        topic,
        language: options.language,
        difficulty: options.difficulty,
        instruction: options.maxLength && options.maxLength <= 5 ? 'REACTION SHOT' : 'TYPE TO FIRE',
        target: word,
      },
    }
  }

  const allSeeds = CHALLENGE_SEEDS[options.language].filter((entry) => entry.kind === options.kind)
  let candidates = allSeeds.filter((entry) => topics.includes(entry.topic))
  if (candidates.length === 0) candidates = allSeeds
  const closestDifficulty = candidates.reduce((best, entry) => {
    return Math.abs(entry.difficulty - options.difficulty) < Math.abs(best - options.difficulty)
      ? entry.difficulty
      : best
  }, candidates[0]?.difficulty ?? options.difficulty)
  const exact = candidates.filter((entry) => entry.difficulty === closestDifficulty)
  if (exact.length > 0) candidates = exact
  const fresh = candidates.filter((entry) => !used.has(entry.instruction + entry.target))
  if (fresh.length > 0) candidates = fresh

  const [chosen, nextSeed] = pickFrom(candidates, seed)
  seed = nextSeed
  return {
    seed,
    challenge: {
      id: `${options.kind}-${chosen.topic}-${chosen.target}-${seed}`,
      kind: chosen.kind,
      topic: chosen.topic,
      language: options.language,
      difficulty: chosen.difficulty,
      instruction: chosen.instruction,
      target: chosen.target,
      code: chosen.code,
      hint: chosen.hint,
    },
  }
}

export function challengeKindForEnemy(kind: string): ChallengeKind {
  switch (kind) {
    case 'armored':
      return 'complete'
    case 'hacker':
      return 'debug'
    case 'elite':
      return 'logic'
    default:
      return 'type'
  }
}

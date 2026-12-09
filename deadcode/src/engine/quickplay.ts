import type { District, LanguageId, Level, TopicId } from '../types'
import { DISTRICTS } from '../data/districts'

const TOPIC_POOLS: Record<string, TopicId[]> = {
  outskirts: ['syntax', 'variables'],
  rust: ['variables', 'conditions'],
  neon: ['conditions', 'loops'],
  'dead-sector': ['loops', 'functions'],
  blacksite: ['collections', 'logic'],
  core: ['logic', 'functions', 'collections'],
}

const WAVE_POOL = [
  { label: 'CONTACT', spawns: [{ type: 'grunt' as const, count: 3, gap: 1000 }, { type: 'runner' as const, count: 1, gap: 1000 }] },
  { label: 'CROSSFIRE', spawns: [{ type: 'armored' as const, count: 1, gap: 1000 }, { type: 'grunt' as const, count: 2, gap: 900 }] },
  { label: 'GHOST SIGNAL', spawns: [{ type: 'hacker' as const, count: 1, gap: 1000 }, { type: 'runner' as const, count: 2, gap: 900 }] },
  { label: 'BOUNTY', spawns: [{ type: 'elite' as const, count: 1, gap: 1000 }, { type: 'grunt' as const, count: 2, gap: 900 }] },
  { label: 'SWEEP', spawns: [{ type: 'runner' as const, count: 3, gap: 750 }, { type: 'hacker' as const, count: 1, gap: 1000 }] },
]

export function buildQuickplay(language: LanguageId): { level: Level; district: District } {
  const district = DISTRICTS[Math.floor(Math.random() * DISTRICTS.length)]
  const pool = [...WAVE_POOL].sort(() => Math.random() - 0.5).slice(0, 3)
  const level: Level = {
    id: 'quickplay',
    districtId: district.id,
    order: 1,
    name: 'QUICK DRAW',
    codename: 'OP. FREEFIRE',
    summary: 'A short, high-pressure contract. No progression at stake. Just survival.',
    briefing: 'Mixed hostiles. Read fast, type clean, stay alive.',
    topics: TOPIC_POOLS[district.id] ?? ['syntax'],
    difficulty: 2,
    targetWpm: 30,
    waves: pool.map((wave, index) => ({
      ...wave,
      delay: index === 0 ? 700 : 2700,
    })),
    rewards: { xp: 60, credits: 26 },
  }
  return { level, district }
}

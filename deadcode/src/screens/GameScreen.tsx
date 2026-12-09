import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from 'react'
import type { Boss, Challenge, CombatState, GameConfig, GameMode, Level, RunResult } from '../types'
import { combatReducer, createCombat, currentAccuracy, currentWpm, getTargetChallenge, getTargetEnemy, buildRunResult } from '../engine/combat'
import { BOSS_BY_ID } from '../data/bosses'
import { DISTRICT_BY_ID } from '../data/districts'
import { LEVEL_BY_ID, nextLevelAfter } from '../data/levels'
import { TOPIC_BY_ID } from '../data/languages'
import { WEAPON_BY_ID } from '../data/weapons'
import { useGame } from '../state/GameProvider'
import { audio } from '../engine/audio'
import { formatDuration } from '../engine/progression'
import { WorldBackdrop } from '../components/WorldBackdrop'
import { PlayerSprite, EnemySprite, BossSprite } from '../components/Sprites'
import { TypingConsole } from '../components/TypingConsole'
import { ResultOverlay } from '../components/ResultOverlay'
import { FieldManualModal } from '../components/FieldManual'
import { GameButton } from '../components/UI'
import {
  BoltIcon,
  CheckIcon,
  ClockIcon,
  CrosshairIcon,
  KeyboardIcon,
  PauseIcon,
  PlayIcon,
  SkullIcon,
  TargetIcon,
  WeaponIcon,
  WarningIcon,
} from '../components/Icons'

interface GameScreenProps {
  config: GameConfig
  onExit: () => void
  onCampaign: () => void
  onMenu: () => void
  onLaunch: (config: GameConfig) => void
}

interface Visual {
  id: number
  kind: 'tracer' | 'impact' | 'kill' | 'damage' | 'muzzle'
  x: number
  y: number
  text?: string
}

function modeLabel(mode: GameMode): string {
  if (mode === 'campaign') return 'CAMPAIGN CONTRACT'
  if (mode === 'quickplay') return 'QUICK DRAW'
  if (mode === 'survival') return 'SURVIVAL'
  return 'BOSS ENCOUNTER'
}

function clock(ms: number): string {
  const total = Math.floor(ms / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function enemyPoint(enemy: { lane: number; age: number; travelTime: number }): { x: number; y: number } {
  const travel = Math.min(1, enemy.age / enemy.travelTime)
  return {
    x: 91 - travel * 55,
    y: 29 + enemy.lane * 15,
  }
}

function makeNextConfig(config: GameConfig): GameConfig | null {
  if (config.mode !== 'campaign' || !config.level) return null
  const next = nextLevelAfter(config.level.id)
  if (!next) return null
  return {
    mode: 'campaign',
    language: config.language,
    level: next,
    district: DISTRICT_BY_ID[next.districtId],
    boss: next.bossId ? BOSS_BY_ID[next.bossId] : undefined,
  }
}

export function GameScreen(props: GameScreenProps) {
  const [runId, setRunId] = useState(0)
  return <CombatSession key={runId} {...props} onRestart={() => setRunId((value) => value + 1)} />
}

function CombatSession({
  config,
  onExit,
  onCampaign,
  onMenu,
  onLaunch,
  onRestart,
}: GameScreenProps & { onRestart: () => void }) {
  const { profile, commitRun } = useGame()
  const [state, dispatch] = useReducer(combatReducer, undefined, () => createCombat(config, profile))
  const [phase, setPhase] = useState<'briefing' | 'active'>('briefing')
  const [result, setResult] = useState<RunResult | null>(null)
  const [visuals, setVisuals] = useState<Visual[]>([])
  const [shaking, setShaking] = useState(false)
  const [wrongFlash, setWrongFlash] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState<{ id: number; text: string; sub: string } | null>(null)
  const [showManual, setShowManual] = useState(false)
  const [confirmQuit, setConfirmQuit] = useState(false)
  const stateRef = useRef(state)
  stateRef.current = state
  const seenEventRef = useRef(0)
  const committedRef = useRef(false)
  const visualIdRef = useRef(0)
  const lastShotSoundRef = useRef(0)
  const shakeTimerRef = useRef<number | null>(null)
  const announceTimerRef = useRef<number | null>(null)
  const cleanupTimersRef = useRef<number[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const comboMilestoneRef = useRef(0)

  const challenge = getTargetChallenge(state)
  const targetEnemy = getTargetEnemy(state)
  const wpm = currentWpm(state)
  const accuracy = currentAccuracy(state)
  const weapon = WEAPON_BY_ID[state.weaponId]
  const level = config.level
  const boss = config.boss
  const district = config.district ?? (level ? DISTRICT_BY_ID[level.districtId] : undefined)
  const accent = boss?.id === 'architect' ? '#FF6B6B' : district?.accent ?? '#39FF88'
  const hpRatio = state.playerHp / state.maxHp
  const aliveEnemies = state.enemies.filter((enemy) => enemy.status === 'alive')
  const totalPlanned = state.plan.length
  const spawned = state.spawnCursor
  const remaining = Math.max(0, totalPlanned - spawned) + aliveEnemies.length
  const isBoss = state.mode === 'boss'
  const title = boss?.name ?? level?.name ?? (state.mode === 'survival' ? 'SURVIVAL' : 'QUICK DRAW')
  const modeName = modeLabel(state.mode)
  const nextConfig = useMemo(() => makeNextConfig(config), [config])
  const nextLabel = nextConfig?.level?.name ?? ''

  const pushVisual = useCallback((visual: Omit<Visual, 'id'>) => {
    visualIdRef.current += 1
    const id = visualIdRef.current
    setVisuals((current) => [...current.slice(-24), { ...visual, id }])
    const timer = window.setTimeout(() => {
      setVisuals((current) => current.filter((entry) => entry.id !== id))
    }, visual.kind === 'kill' ? 620 : visual.kind === 'damage' ? 700 : 260)
    cleanupTimersRef.current.push(timer)
  }, [])

  const shake = useCallback(
    (strength = 1) => {
      if (!profile.settings.screenShake) return
      setShaking(true)
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current)
      shakeTimerRef.current = window.setTimeout(() => setShaking(false), 120 + strength * 50)
    },
    [profile.settings.screenShake],
  )

  const announce = useCallback((text: string, sub: string) => {
    setAnnouncement({ id: Date.now(), text, sub })
    if (announceTimerRef.current) window.clearTimeout(announceTimerRef.current)
    announceTimerRef.current = window.setTimeout(() => setAnnouncement(null), 1350)
  }, [])

  const startRun = useCallback(() => {
    audio.unlock()
    setPhase('active')
    window.setTimeout(() => inputRef.current?.focus(), 20)
  }, [])

  useEffect(() => {
    const cleanup = cleanupTimersRef.current
    return () => {
      cleanup.forEach((timer) => window.clearTimeout(timer))
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current)
      if (announceTimerRef.current) window.clearTimeout(announceTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (phase !== 'active' || state.status !== 'active') return
    let frame = 0
    let last = performance.now()
    let accumulator = 0
    const loop = (now: number) => {
      const delta = Math.min(200, now - last)
      last = now
      accumulator += delta
      if (accumulator >= 50) {
        dispatch({ type: 'tick', dt: accumulator })
        accumulator = 0
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [phase, state.status])

  useEffect(() => {
    if (phase !== 'active' || !profile.settings.pauseOnBlur) return
    const onBlur = () => {
      if (stateRef.current.status === 'active') dispatch({ type: 'pause' })
    }
    const onVisibility = () => {
      if (document.hidden && stateRef.current.status === 'active') dispatch({ type: 'pause' })
    }
    window.addEventListener('blur', onBlur)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [phase, profile.settings.pauseOnBlur])

  useEffect(() => {
    if (showManual && stateRef.current.status === 'active') dispatch({ type: 'pause' })
  }, [showManual])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (showManual) return
      if (event.key === 'Escape') {
        if (phase === 'briefing') return
        event.preventDefault()
        if (stateRef.current.status === 'active') dispatch({ type: 'pause' })
        else if (stateRef.current.status === 'paused') dispatch({ type: 'resume' })
        return
      }
      if (phase === 'briefing') {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          startRun()
        }
        return
      }
      if (stateRef.current.status !== 'active') return
      if (event.key === 'Tab') {
        event.preventDefault()
        dispatch({ type: 'switch-target' })
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key.length !== 1) return
      event.preventDefault()
      const current = stateRef.current
      const currentChallenge = getTargetChallenge(current)
      if (!currentChallenge) return
      const expected = currentChallenge.target[current.typed.length]
      if (event.key === expected) {
        audio.type()
      }
      dispatch({ type: 'key', char: event.key })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [phase, showManual, startRun])

  useEffect(() => {
    if (state.status !== 'won' && state.status !== 'lost') return
    if (committedRef.current) return
    committedRef.current = true
    const won = state.status === 'won'
    const finalResult = commitRun(buildRunResult(state, profile, won))
    setResult(finalResult)
    if (won) {
      audio.victory()
      announce('CONTRACT COMPLETE', 'DEBRIEF READY')
    } else {
      audio.defeat()
      announce('SIGNAL LOST', 'FLATLINE')
    }
  }, [state.status])

  useEffect(() => {
    const newEvents = state.events.filter((event) => event.id > seenEventRef.current)
    if (newEvents.length === 0) return
    seenEventRef.current = newEvents[newEvents.length - 1].id
    const additions: Omit<Visual, 'id'>[] = []
    for (const event of newEvents) {
      const enemy = event.enemyId ? state.enemies.find((entry) => entry.id === event.enemyId) : undefined
      const point = enemy
        ? enemyPoint(enemy)
        : event.enemyId === 'boss'
          ? { x: 82, y: 48 }
          : { x: 62, y: 50 }
      if (event.type === 'shot') {
        if (event.text !== 'splash' && event.text !== 'chain') {
          additions.push({ kind: 'tracer', x: point.x, y: point.y })
          additions.push({ kind: 'muzzle', x: 18, y: 57 })
        }
        additions.push({ kind: 'impact', x: point.x, y: point.y })
        if (event.text === 'completion') {
          additions.push({ kind: 'damage', x: point.x, y: point.y - 7, text: `-${event.amount ?? 0}` })
          audio.complete()
        } else if (event.text === 'shot' || event.text === 'boss') {
          const now = performance.now()
          if (now - lastShotSoundRef.current > 32) {
            audio.shot(state.weaponId)
            lastShotSoundRef.current = now
          }
        }
      } else if (event.type === 'complete') {
        additions.push({ kind: 'damage', x: point.x, y: point.y - 10, text: `-${event.amount ?? 0}` })
        audio.complete()
      } else if (event.type === 'kill') {
        additions.push({ kind: 'kill', x: point.x, y: point.y })
        additions.push({ kind: 'damage', x: point.x, y: point.y - 12, text: 'ERASED' })
        audio.kill()
        shake(0.7)
      } else if (event.type === 'wrong') {
        setWrongFlash(event.text ?? '?')
        const timer = window.setTimeout(() => setWrongFlash(null), 190)
        cleanupTimersRef.current.push(timer)
        audio.error()
        shake(0.35)
      } else if (event.type === 'escape') {
        additions.push({ kind: 'damage', x: point.x, y: point.y - 8, text: `-${event.amount ?? 0} HP` })
        audio.hurt()
        shake(1.5)
      } else if (event.type === 'overdrive') {
        audio.overdrive()
        announce('OVERDRIVE', 'DOUBLE DAMAGE // 7S')
      } else if (event.type === 'bossPhase') {
        audio.bossPhase()
        announce('PHASE BROKEN', event.text ?? '')
        shake(1.1)
      } else if (event.type === 'bossAttack') {
        audio.hurt()
        announce('COUNTERMEASURE', `-${event.amount ?? 0} INTEGRITY`)
        shake(1.8)
      }
    }
    if (additions.length > 0) {
      additions.forEach((visual) => pushVisual(visual))
    }
  }, [state.events, state.enemies, state.weaponId, pushVisual, shake, announce])

  useEffect(() => {
    const milestones = [10, 25, 50, 75, 100, 150, 200]
    const next = milestones.find((milestone) => state.combo >= milestone && comboMilestoneRef.current < milestone)
    if (next) {
      comboMilestoneRef.current = next
      if (next >= 25) announce(`COMBO ${next}`, 'MOMENTUM RISING')
    }
    if (state.combo === 0) comboMilestoneRef.current = 0
  }, [state.combo, announce])

  const handlePause = () => {
    if (state.status === 'active') dispatch({ type: 'pause' })
  }

  const handleResume = () => {
    if (state.status === 'paused') dispatch({ type: 'resume' })
    inputRef.current?.focus()
  }

  const bossHud = state.boss
  const bossPhase = bossHud ? bossHud.boss.phases[bossHud.phaseIndex] : undefined
  const phaseTimeRatio = bossHud ? Math.max(0, bossHud.phaseTimeLeft / bossHud.phaseTimeTotal) : 1

  return (
    <div
      className={`game-screen ${shaking ? 'is-shaking' : ''} ${state.overdriveMs > 0 ? 'is-overdrive' : ''}`}
      style={{ '--accent': accent } as CSSProperties}
    >
      <WorldBackdrop accent={accent} variant="map" />
      <div className="arena-fog" aria-hidden="true" />
      <input
        ref={inputRef}
        className="typing-capture"
        inputMode="text"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-label="Typing input"
        onInput={(event) => {
          event.currentTarget.value = ''
        }}
      />

      <header className="hud-top">
        <div className="hud-mission">
          <button className="hud-pause" onClick={handlePause} aria-label="Pause">
            <PauseIcon size={15} />
          </button>
          <div>
            <span className="eyebrow">{modeName} // {state.lastWaveLabel}</span>
            <h1>{title}</h1>
            <div className="hud-mission__sub">
              <span>{district?.name ?? 'THE WASTES'}</span>
              <span className="hud-dot" />
              <span>{state.language.toUpperCase()}</span>
              {state.mode === 'survival' && <><span className="hud-dot" /><span>SCORE {state.score.toLocaleString('en-US')}</span></>}
            </div>
          </div>
        </div>

        <div className="hud-center">
          <div className="hud-health">
            <div className="hud-health__labels">
              <span><ShieldMark /> INTEGRITY</span>
              <strong className={hpRatio < 0.3 ? 'error' : hpRatio < 0.6 ? 'gold' : ''}>{Math.ceil(state.playerHp)} / {state.maxHp}</strong>
            </div>
            <div className="hud-health__bar">
              <span style={{ width: `${Math.max(0, hpRatio) * 100}%`, background: hpRatio < 0.3 ? '#ff5252' : hpRatio < 0.6 ? '#d8b45a' : accent }} />
            </div>
          </div>
          <div className="hud-combo">
            <span className="eyebrow">Combo</span>
            <strong className={state.combo >= 25 ? 'combo-hot' : ''}>{state.combo}</strong>
            <span className="hud-combo__best">BEST {state.maxCombo}</span>
          </div>
        </div>

        <div className="hud-right">
          <div className="hud-stat">
            <span>WPM</span>
            <strong>{Math.round(wpm)}</strong>
          </div>
          <div className="hud-stat">
            <span>ACC</span>
            <strong className={accuracy < 85 ? 'gold' : ''}>{accuracy.toFixed(0)}%</strong>
          </div>
          <div className="hud-stat">
            <span>TIME</span>
            <strong>{clock(state.elapsed)}</strong>
          </div>
          <div className="hud-stat hud-stat--score">
            <span>SCORE</span>
            <strong>{state.score.toLocaleString('en-US')}</strong>
          </div>
        </div>
      </header>

      {isBoss && bossHud && bossPhase && (
        <div className="boss-hud">
          <div className="boss-hud__head">
            <span className="eyebrow">BOSS // {bossHud.boss.name}</span>
            <span className="mono">PHASE {bossHud.phaseIndex + 1}/{bossHud.boss.phases.length} // {bossPhase.name}</span>
          </div>
          <div className="boss-hud__pips">
            {bossHud.boss.phases.map((phase, index) => (
              <span key={phase.name} className={index < bossHud.phaseIndex ? 'is-broken' : index === bossHud.phaseIndex ? 'is-active' : ''} />
            ))}
          </div>
          <div className="boss-hud__timer">
            <span style={{ width: `${phaseTimeRatio * 100}%`, background: phaseTimeRatio < 0.25 ? '#ff5252' : accent }} />
          </div>
        </div>
      )}

      <main className="arena" onPointerDown={() => inputRef.current?.focus()}>
        <div className="arena__horizon" aria-hidden="true" />
        <div className="arena__grid" aria-hidden="true" />
        <div className="arena__scan" aria-hidden="true" />

        <div className="arena-player">
          <PlayerSprite />
          <span className="arena-player__tag">YOU</span>
        </div>

        {state.enemies.map((enemy) => {
          const point = enemyPoint(enemy)
          const travel = Math.min(1, enemy.age / enemy.travelTime)
          const isTarget = enemy.id === state.targetId
          return (
            <div
              key={enemy.id}
              className={`enemy-unit enemy-unit--${enemy.kind} ${isTarget ? 'enemy-unit--target' : ''} ${travel > 0.82 ? 'enemy-unit--danger' : ''} ${enemy.status === 'dying' ? 'enemy-unit--dying' : ''}`}
              style={{ left: `${point.x}%`, top: `${point.y}%`, zIndex: Math.round(100 - point.x) }}
            >
              {isTarget && <span className="target-reticle" aria-hidden="true" />}
              <div className="enemy-unit__label">
                <span className="enemy-unit__name">{enemy.kind.toUpperCase()}</span>
                <span className="enemy-unit__word">
                  {enemy.challenge.kind === 'type' ? enemy.challenge.target : enemy.challenge.kind.toUpperCase()}
                </span>
              </div>
              <div className="enemy-unit__hp">
                <span style={{ width: `${Math.max(0, enemy.hp / enemy.maxHp) * 100}%` }} />
              </div>
              <div className="enemy-sprite">
                <EnemySprite kind={enemy.kind} accent={accent} />
              </div>
              <span className="enemy-unit__shadow" aria-hidden="true" />
            </div>
          )
        })}

        {isBoss && bossHud && (
          <div className="arena-boss">
            <BossSprite variant={bossHud.boss.id} accent={accent} />
            <div className="arena-boss__tag">
              <span>{bossHud.boss.title}</span>
              <strong>{bossHud.boss.name}</strong>
            </div>
          </div>
        )}

        <svg className="tracer-layer" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {visuals.filter((visual) => visual.kind === 'tracer').map((visual) => (
            <line key={visual.id} className="tracer-line" x1="18" y1="57" x2={visual.x} y2={visual.y} />
          ))}
        </svg>

        {visuals.map((visual) => {
          if (visual.kind === 'tracer') return null
          if (visual.kind === 'kill') {
            return (
              <span key={visual.id} className="death-burst" style={{ left: `${visual.x}%`, top: `${visual.y}%` }}>
                {Array.from({ length: 10 }).map((_, index) => (
                  <i key={index} style={{ '--i': index } as CSSProperties} />
                ))}
              </span>
            )
          }
          if (visual.kind === 'damage') {
            return (
              <span key={visual.id} className="damage-float" style={{ left: `${visual.x}%`, top: `${visual.y}%` }}>
                {visual.text}
              </span>
            )
          }
          if (visual.kind === 'muzzle') {
            return <span key={visual.id} className="muzzle-flash" style={{ left: `${visual.x}%`, top: `${visual.y}%` }} />
          }
          return <span key={visual.id} className="impact-spark" style={{ left: `${visual.x}%`, top: `${visual.y}%` }} />
        })}

        {announcement && (
          <div key={announcement.id} className="combat-announce">
            <strong>{announcement.text}</strong>
            <span>{announcement.sub}</span>
          </div>
        )}

        {wrongFlash && <div className="wrong-flash">REJECTED // {wrongFlash}</div>}
        {state.overdriveMs > 0 && <div className="overdrive-vignette" aria-hidden="true" />}
      </main>

      <section className="combat-dock">
        <div className="combat-statusbar">
          <div className="weapon-readout">
            <WeaponIcon size={15} />
            <div>
              <span>{weapon.class}</span>
              <strong>{weapon.name}</strong>
            </div>
          </div>
          <div className="charge-readout">
            <div className="charge-readout__labels">
              <span>{state.overdriveMs > 0 ? 'OVERDRIVE ACTIVE' : 'OVERDRIVE CHARGE'}</span>
              <strong>{state.overdriveMs > 0 ? `${(state.overdriveMs / 1000).toFixed(1)}S` : `${Math.round(state.charge)}%`}</strong>
            </div>
            <div className="charge-readout__bar">
              <span
                style={{
                  width: state.overdriveMs > 0 ? `${Math.max(0, state.overdriveMs / 70)}%` : `${state.charge}%`,
                }}
              />
            </div>
          </div>
          <div className="dock-objective">
            {isBoss ? (
              <>
                <TargetIcon size={14} />
                <span>BREAK ALL PHASES</span>
              </>
            ) : (
              <>
                <CrosshairIcon size={14} />
                <span>{remaining} HOSTILES REMAIN</span>
              </>
            )}
          </div>
          <div className="dock-weapon-perk">{weapon.perk}</div>
        </div>

        {challenge ? (
          <TypingConsole
            challenge={challenge}
            typed={state.typed}
            hint={challenge.hint}
            showHint={profile.settings.showHints && (state.mistakes > 0 || state.elapsed > 9000)}
          />
        ) : (
          <div className="typing-console typing-console--idle">
            <div className="typing-console__idle">
              <span className="eyebrow">NO TARGET LOCKED</span>
              <h3>{state.status === 'active' ? 'ACQUIRING SIGNAL' : 'STANDBY'}</h3>
              <p>Press <kbd>Tab</kbd> to cycle targets or wait for the next hostile to enter the arena.</p>
            </div>
          </div>
        )}

        <div className="combat-controls">
          <span><KeyboardIcon size={12} /> TYPE TO FIRE</span>
          <span><kbd>TAB</kbd> SWITCH TARGET</span>
          <span><kbd>ESC</kbd> PAUSE</span>
          <span className="combat-controls__hint">NO BACKSPACE // STAY SHARP</span>
        </div>
      </section>

      {phase === 'briefing' && (
        <div className="briefing-overlay">
          <div className="briefing-card">
            <div className="briefing-card__top">
              <span className="eyebrow">{modeName} // {district?.name ?? 'THE WASTES'}</span>
              <span className="chip chip--active">{state.language.toUpperCase()}</span>
            </div>
            <h2>{title}</h2>
            <p className="briefing-card__summary">
              {boss?.description ?? level?.briefing ?? (state.mode === 'survival' ? 'Endless hostiles. Difficulty escalates every 28 seconds. Stay alive as long as you can.' : 'A random contract. Mixed hostiles. No campaign stakes.')}
            </p>
            <div className="briefing-card__meta">
              {(boss ? boss.phases.map((phase) => phase.topic) : level?.topics ?? ['syntax']).slice(0, 4).map((topic) => (
                <span key={topic} className="chip">{TOPIC_BY_ID[topic]?.short}</span>
              ))}
              {level && <span className="chip chip--gold">{level.targetWpm} WPM TARGET</span>}
              {boss && <span className="chip chip--danger">{boss.phases.length} PHASES</span>}
            </div>
            {!profile.tutorialSeen && config.mode === 'campaign' && config.level?.id === 'outskirts-1' && (
              <div className="briefing-tutorial">
                <div><span>01</span><p>Type the word above the active hostile. Every correct key fires.</p></div>
                <div><span>02</span><p>Misses break your combo. Let a hostile reach you and you lose integrity.</p></div>
                <div><span>03</span><p>Press Tab to switch targets. Clear the arena to survive.</p></div>
              </div>
            )}
            <div className="briefing-card__actions">
              <GameButton variant="primary" size="lg" icon={<PlayIcon size={14} />} onClick={startRun}>
                DEPLOY
              </GameButton>
              <GameButton variant="ghost" onClick={() => setShowManual(true)}>
                FIELD MANUAL
              </GameButton>
              <GameButton variant="ghost" onClick={onExit}>
                ABORT
              </GameButton>
              <span className="briefing-card__key">PRESS <kbd>ENTER</kbd> TO DEPLOY</span>
            </div>
          </div>
        </div>
      )}

      {state.status === 'paused' && phase === 'active' && !result && (
        <div className="pause-overlay">
          <div className="pause-card">
            <span className="eyebrow">TACTICAL HOLD</span>
            <h2>PAUSED</h2>
            <p>The wasteland can wait. Your combo can't.</p>
            <div className="pause-card__stats">
              <div><span>WPM</span><strong>{Math.round(wpm)}</strong></div>
              <div><span>ACCURACY</span><strong>{accuracy.toFixed(1)}%</strong></div>
              <div><span>COMBO</span><strong>{state.combo}</strong></div>
            </div>
            <div className="pause-card__actions">
              <GameButton variant="primary" onClick={handleResume} icon={<PlayIcon size={13} />}>RESUME</GameButton>
              <GameButton variant="ghost" onClick={() => setShowManual(true)}>FIELD MANUAL</GameButton>
              <GameButton variant="ghost" onClick={onRestart}>RESTART</GameButton>
              <GameButton
                variant="danger"
                onClick={() => {
                  if (confirmQuit) onExit()
                  else setConfirmQuit(true)
                }}
              >
                {confirmQuit ? 'CONFIRM ABANDON' : 'ABANDON RUN'}
              </GameButton>
            </div>
          </div>
        </div>
      )}

      {result && (
        <ResultOverlay
          result={result}
          nextLabel={nextLabel}
          onReplay={onRestart}
          onNext={nextConfig ? () => onLaunch(nextConfig) : undefined}
          onCampaign={onCampaign}
          onMenu={onMenu}
        />
      )}

      {showManual && <FieldManualModal onClose={() => setShowManual(false)} />}
    </div>
  )
}

function ShieldMark() {
  return <span className="shield-mark" aria-hidden="true" />
}

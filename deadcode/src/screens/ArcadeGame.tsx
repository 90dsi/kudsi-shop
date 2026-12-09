import { useCallback, useEffect, useReducer, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { ArcadeEnemyKind, RunResult } from '../types'
import {
  PLAYER_CORE,
  PLAYER_HITBOX,
  arcadeAccuracy,
  arcadeInputLocked,
  arcadeReducer,
  arcadeRemaining,
  arcadeWpm,
  buildArcadeResult,
  createArcade,
  getArcadeWord,
  type ArcadeEnemy,
} from '../engine/arcade'
import { ARCADE_ENEMIES, bossForWave, isBossWave } from '../data/arcade'
import { useGame } from '../state/GameProvider'
import { audio } from '../engine/audio'
import { WorldBackdrop } from '../components/WorldBackdrop'
import { PlayerSprite } from '../components/Sprites'
import { ArcadeBossSprite, ArcadeEnemySprite } from '../components/ArcadeSprites'
import { ArcadeResultOverlay } from '../components/ArcadeResultOverlay'
import { GameButton } from '../components/UI'
import { KeyboardIcon, PauseIcon, SkullIcon, TrophyIcon } from '../components/Icons'

const ENEMY_ACCENT: Record<ArcadeEnemyKind, string> = {
  grunt: '#D8B45A',
  runner: '#7CC7B2',
  tank: '#84988B',
  swarm: '#39FF88',
  elite: '#C9A0FF',
}

interface ArcadeGameProps {
  mobile: boolean
  onArcade: () => void
  onStats: () => void
  onMenu: () => void
}

interface Visual {
  id: number
  kind: 'tracer' | 'impact' | 'kill' | 'damage' | 'muzzle' | 'bossBurst'
  x: number
  y: number
  text?: string
  tone?: 'gold' | 'red' | 'green'
}

function clock(ms: number): string {
  const total = Math.floor(ms / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function edgeShift(x: number): number {
  if (x > 88) return -Math.min(38, (x - 88) * 7)
  if (x < 13) return Math.min(38, (13 - x) * 7)
  return 0
}

function WordText({
  word,
  typed,
  active = false,
  boss = false,
}: {
  word: string
  typed: number
  active?: boolean
  boss?: boolean
}) {
  return (
    <span className={`arcade-word ${boss ? 'arcade-word--boss' : ''}`}>
      {word.split('').map((char, index) => (
        <span
          key={`${char}-${index}`}
          className={
            index < typed
              ? 'arcade-word__char is-typed'
              : active && index === typed
                ? 'arcade-word__char is-current'
                : 'arcade-word__char'
          }
        >
          {char}
        </span>
      ))}
    </span>
  )
}

export function ArcadeGame(props: ArcadeGameProps) {
  const [runId, setRunId] = useState(0)
  return <ArcadeSession key={runId} {...props} onRetry={() => setRunId((value) => value + 1)} />
}

function ArcadeSession({
  mobile,
  onArcade,
  onStats,
  onMenu,
  onRetry,
}: ArcadeGameProps & { onRetry: () => void }) {
  const { profile, commitRun } = useGame()
  const [state, dispatch] = useReducer(arcadeReducer, undefined, () => {
    const initial = createArcade(profile)
    // A phone starts paused so the player can raise the keyboard before the
    // first hostile moves. The resume button focuses the hidden typing field.
    return mobile ? { ...initial, status: 'paused' as const } : initial
  })
  const [result, setResult] = useState<RunResult | null>(null)
  const [debugHitbox, setDebugHitbox] = useState(profile.settings.debugHitbox)
  const [visuals, setVisuals] = useState<Visual[]>([])
  const [shaking, setShaking] = useState(false)
  const [wrongFlash, setWrongFlash] = useState<string | null>(null)
  const [confirmQuit, setConfirmQuit] = useState(false)
  const [keyboardActive, setKeyboardActive] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const stateRef = useRef(state)
  stateRef.current = state
  const seenEventRef = useRef(0)
  const committedRef = useRef(false)
  const visualIdRef = useRef(0)
  const lastShotSoundRef = useRef(0)
  const shakeTimerRef = useRef<number | null>(null)
  const cleanupTimersRef = useRef<number[]>([])
  const bestAtStartRef = useRef({
    wave: profile.arcade.bestWave,
    score: profile.arcade.bestScore,
  })

  const wordInfo = getArcadeWord(state)
  const wpm = arcadeWpm(state)
  const accuracy = arcadeAccuracy(state)
  const remaining = arcadeRemaining(state)
  const hpRatio = state.hp / state.maxHp
  const boss = state.boss
  const inBossWave = isBossWave(state.wave)
  const accent = boss?.accent ?? '#D8B45A'
  const bossDef = boss ? bossForWave(boss.wave) : undefined

  const pushVisual = useCallback((visual: Omit<Visual, 'id'>) => {
    visualIdRef.current += 1
    const id = visualIdRef.current
    setVisuals((current) => [...current.slice(-26), { ...visual, id }])
    const timer = window.setTimeout(
      () => {
        setVisuals((current) => current.filter((entry) => entry.id !== id))
      },
      visual.kind === 'kill' || visual.kind === 'bossBurst' ? 720 : visual.kind === 'damage' ? 760 : 280,
    )
    cleanupTimersRef.current.push(timer)
  }, [])

  const shake = useCallback(
    (strength = 1) => {
      if (!profile.settings.screenShake) return
      setShaking(true)
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current)
      shakeTimerRef.current = window.setTimeout(() => setShaking(false), 110 + strength * 55)
    },
    [profile.settings.screenShake],
  )

  useEffect(() => {
    audio.unlock()
  }, [])

  // Feed text from the phone's virtual keyboard into the same reducer the
  // physical keyboard uses. Only letters reach the engine: spaces, emoji and
  // predictive-text punctuation are ignored.
  const typeMobileText = useCallback((text: string) => {
    if (stateRef.current.status !== 'active') return
    const currentWord = getArcadeWord(stateRef.current)
    for (const raw of text) {
      const char = raw.toLowerCase()
      if (!/^[a-z]$/.test(char)) continue
      if (currentWord && char === currentWord.word[currentWord.typed]) audio.type()
      dispatch({ type: 'key', char })
    }
  }, [])

  const handleBeforeInput = (event: FormEvent<HTMLInputElement>) => {
    const native = event.nativeEvent as InputEvent
    event.preventDefault()
    if (native.data) typeMobileText(native.data)
  }

  const handleInput = (event: FormEvent<HTMLInputElement>) => {
    const value = event.currentTarget.value
    if (!value) return
    event.currentTarget.value = ''
    typeMobileText(value)
  }

  const handleInputFocus = () => {
    setKeyboardActive(true)
    if (stateRef.current.status === 'paused') {
      setConfirmQuit(false)
      dispatch({ type: 'resume' })
    }
  }

  const handleInputBlur = () => {
    setKeyboardActive(false)
    // Closing the keyboard mid-run pauses instead of letting hostiles walk
    // into a player who can no longer type.
    if (stateRef.current.status === 'active') dispatch({ type: 'pause' })
  }

  const handleInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Tab') {
      event.preventDefault()
      dispatch({ type: 'switch-target' })
    }
  }

  // The keyboard shrinks the visual viewport on phones but not the layout
  // viewport, so track the visible height directly and let CSS use it.
  useEffect(() => {
    if (!mobile) return
    const viewport = window.visualViewport
    const update = () => {
      const height = Math.round(viewport?.height ?? window.innerHeight)
      document.documentElement.style.setProperty('--game-height', `${height}px`)
    }
    update()
    viewport?.addEventListener('resize', update)
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      viewport?.removeEventListener('resize', update)
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
      document.documentElement.style.removeProperty('--game-height')
    }
  }, [mobile])

  useEffect(() => {
    if (mobile && result) inputRef.current?.blur()
  }, [mobile, result])

  useEffect(() => {
    const cleanup = cleanupTimersRef.current
    return () => {
      cleanup.forEach((timer) => window.clearTimeout(timer))
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (state.status !== 'active') return
    let frame = 0
    let last = performance.now()
    const loop = (now: number) => {
      // Step every frame so movement renders at display refresh instead of
      // snapping in 50ms jumps. The engine still clamps huge deltas after a
      // stall, so a backgrounded tab never teleports the wave.
      const delta = Math.min(120, now - last)
      last = now
      if (delta > 0) dispatch({ type: 'tick', dt: delta })
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [state.status])

  useEffect(() => {
    if (!profile.settings.pauseOnBlur || result) return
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
  }, [profile.settings.pauseOnBlur, result])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'F2') {
        event.preventDefault()
        setDebugHitbox((value) => !value)
        return
      }
      if (result) {
        if (event.key === 'r' || event.key === 'R') {
          event.preventDefault()
          onRetry()
        } else if (event.key === 'Escape') {
          event.preventDefault()
          onArcade()
        }
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        if (stateRef.current.status === 'active') {
          dispatch({ type: 'pause' })
          if (mobile) inputRef.current?.blur()
        } else if (stateRef.current.status === 'paused') {
          setConfirmQuit(false)
          if (mobile) {
            setKeyboardActive(true)
            inputRef.current?.focus({ preventScroll: true })
          }
          dispatch({ type: 'resume' })
        }
        return
      }
      // The phone input reports letters through beforeinput/input. Its Tab is
      // handled on the field itself, so the window listener stays out of the
      // way and never double-types.
      if (mobile && event.target === inputRef.current && (event.key.length === 1 || event.key === 'Tab')) {
        return
      }
      if (stateRef.current.status !== 'active') {
        if (event.key === 'Enter' && stateRef.current.status === 'paused') {
          event.preventDefault()
          setConfirmQuit(false)
          if (mobile) {
            setKeyboardActive(true)
            inputRef.current?.focus({ preventScroll: true })
          }
          dispatch({ type: 'resume' })
        }
        return
      }
      if (event.key === 'Tab') {
        event.preventDefault()
        dispatch({ type: 'switch-target' })
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key.length !== 1) return
      event.preventDefault()
      const current = stateRef.current
      // Swallow tail keystrokes for a beat after a kill/word completion so
      // finishing a word in your head does not shred the next target's combo.
      if (arcadeInputLocked(current)) return
      const char = event.key.toLowerCase()
      const currentWord = getArcadeWord(current)
      if (currentWord && char === currentWord.word[currentWord.typed]) audio.type()
      // Dispatch even with no current target: the reducer uses the typed
      // prefix to lock the closest matching hostile.
      dispatch({ type: 'key', char })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mobile, result, onRetry, onArcade])

  useEffect(() => {
    if (state.status !== 'lost' || committedRef.current) return
    committedRef.current = true
    const finalResult = commitRun(buildArcadeResult(state, profile))
    setResult(finalResult)
    audio.defeat()
  }, [state.status])

  useEffect(() => {
    const newEvents = state.events.filter((event) => event.id > seenEventRef.current)
    if (newEvents.length === 0) return
    seenEventRef.current = newEvents[newEvents.length - 1].id
    const additions: Omit<Visual, 'id'>[] = []

    for (const event of newEvents) {
      const x = event.x ?? PLAYER_CORE.x
      const y = event.y ?? PLAYER_CORE.y
      if (event.type === 'shot') {
        additions.push({ kind: 'tracer', x, y })
        additions.push({ kind: 'muzzle', x: PLAYER_CORE.x + 1, y: PLAYER_CORE.y - 3 })
        additions.push({ kind: 'impact', x, y })
        const now = performance.now()
        if (now - lastShotSoundRef.current > 32) {
          audio.shot('pistol')
          lastShotSoundRef.current = now
        }
      } else if (event.type === 'complete') {
        additions.push({ kind: 'damage', x, y: y - 5, text: `-${event.amount ?? 0}`, tone: 'gold' })
        audio.complete()
      } else if (event.type === 'kill') {
        additions.push({ kind: 'kill', x, y })
        additions.push({ kind: 'damage', x, y: y - 8, text: `+${event.amount ?? 0}`, tone: 'gold' })
        audio.kill()
        shake(0.7)
      } else if (event.type === 'wrong') {
        setWrongFlash(event.text ?? '?')
        const timer = window.setTimeout(() => setWrongFlash(null), 190)
        cleanupTimersRef.current.push(timer)
        audio.error()
        shake(0.25)
      } else if (event.type === 'escape') {
        additions.push({ kind: 'damage', x, y: y - 6, text: `-${event.amount ?? 0} HP`, tone: 'red' })
        audio.hurt()
        shake(1.4)
      } else if (event.type === 'wave') {
        if (event.text === 'CLEARED' && event.amount) {
          additions.push({ kind: 'damage', x: 50, y: 42, text: `WAVE BONUS +${event.amount}`, tone: 'gold' })
        }
      } else if (event.type === 'bossSpawn') {
        additions.push({ kind: 'damage', x, y: y - 6, text: 'BOSS', tone: 'red' })
        audio.bossPhase()
        shake(1.2)
      } else if (event.type === 'bossEnraged') {
        additions.push({ kind: 'damage', x, y: y - 6, text: 'ENRAGED', tone: 'red' })
        audio.bossPhase()
        shake(1.2)
      } else if (event.type === 'bossAttack') {
        additions.push({ kind: 'damage', x: PLAYER_CORE.x, y: PLAYER_CORE.y - 5, text: `-${event.amount ?? 0}`, tone: 'red' })
        audio.hurt()
        shake(1.7)
      } else if (event.type === 'bossDefeated') {
        additions.push({ kind: 'bossBurst', x, y })
        audio.victory()
        shake(2)
      }
    }

    additions.forEach((visual) => pushVisual(visual))
  }, [state.events, pushVisual, shake])

  const handlePause = () => {
    if (state.status === 'active') {
      dispatch({ type: 'pause' })
      if (mobile) {
        setKeyboardActive(false)
        inputRef.current?.blur()
      }
    }
  }

  const handleResume = () => {
    setConfirmQuit(false)
    // Focus inside the click gesture so iOS opens the keyboard reliably.
    if (mobile) {
      setKeyboardActive(true)
      inputRef.current?.focus({ preventScroll: true })
    }
    if (state.status === 'paused') dispatch({ type: 'resume' })
  }

  return (
    <div
      className={`arcade-screen ${mobile ? 'is-mobile' : ''} ${shaking ? 'is-shaking' : ''} ${state.playerHitAt ? 'is-player-hit' : ''}`}
      style={{ '--accent': accent, '--boss-accent': boss?.accent ?? '#D8B45A' } as CSSProperties}
    >
      <WorldBackdrop accent={accent} variant="map" />
      <div className="arcade-fog" aria-hidden="true" />

      <header className="arcade-hud">
        <div className="arcade-hud__brand">
          <button className="hud-pause" onClick={handlePause} aria-label="Pause run">
            <PauseIcon size={15} />
          </button>
          <div>
            <span className="eyebrow">Words of War // Arcade</span>
            <div className="arcade-wave">
              <strong>WAVE {String(state.wave).padStart(2, '0')}</strong>
              {inBossWave && <span className="arcade-wave__boss"><SkullIcon size={10} /> BOSS</span>}
              {state.stage === 'intermission' && <span className="arcade-wave__next">INCOMING</span>}
              {state.stage === 'bossClear' && <span className="arcade-wave__next">CLEARED</span>}
            </div>
          </div>
        </div>

        <div className="arcade-hud__center">
          <div className="arcade-health">
            <div className="arcade-health__labels">
              <span><ShieldMark /> VITALS</span>
              <strong className={hpRatio < 0.3 ? 'is-critical' : hpRatio < 0.6 ? 'is-warn' : ''}>
                {Math.ceil(state.hp)} / {state.maxHp}
              </strong>
            </div>
            <div className="arcade-health__track">
              <span
                style={{
                  width: `${Math.max(0, hpRatio) * 100}%`,
                  background: hpRatio < 0.3 ? '#FF5252' : hpRatio < 0.6 ? '#D8B45A' : accent,
                }}
              />
            </div>
          </div>
          <div className="arcade-combo">
            <span>COMBO</span>
            <strong className={state.combo >= 25 ? 'is-hot' : ''}>{state.combo}</strong>
            <small>BEST {state.maxCombo}</small>
          </div>
        </div>

        <div className="arcade-hud__stats">
          <div className="arcade-stat">
            <span>WPM</span>
            <strong>{Math.round(wpm)}</strong>
          </div>
          <div className="arcade-stat">
            <span>ACC</span>
            <strong className={accuracy < 85 ? 'is-warn' : ''}>{accuracy.toFixed(0)}%</strong>
          </div>
          <div className="arcade-stat">
            <span>LEFT</span>
            <strong>{remaining}</strong>
          </div>
          <div className="arcade-stat arcade-stat--score">
            <span>SCORE</span>
            <strong>{state.score.toLocaleString('en-US')}</strong>
          </div>
          <div className="arcade-stat arcade-stat--reward">
            <span>WAVE BONUS</span>
            <strong className={state.lastReward > 0 ? 'is-gold' : ''}>+{state.lastReward}</strong>
          </div>
        </div>
      </header>

      {boss && state.stage !== 'bossClear' && (
        <div className={`arcade-bossbar ${boss.enraged ? 'is-enraged' : ''}`}>
          <div className="arcade-bossbar__head">
            <span className="eyebrow"><SkullIcon size={11} /> Boss wave {boss.wave}</span>
            <strong>{boss.name}</strong>
            <span className="arcade-bossbar__title">{boss.title}</span>
            {boss.enraged && <span className="arcade-bossbar__rage">ENRAGED</span>}
            <span className="arcade-bossbar__hp">{Math.ceil(boss.hp)} / {boss.maxHp}</span>
          </div>
          <div className="arcade-bossbar__track">
            <span style={{ width: `${Math.max(0, boss.hp / boss.maxHp) * 100}%` }} />
            <i className="arcade-bossbar__mark" style={{ left: `${(bossDef?.enrageAt ?? 0.5) * 100}%` }} />
          </div>
        </div>
      )}

      <main className="arcade-arena" onPointerDown={() => audio.unlock()}>
        <div className="arcade-arena__horizon" aria-hidden="true" />
        <div className="arcade-arena__grid" aria-hidden="true" />
        <div className="arcade-arena__scan" aria-hidden="true" />
        <div className="arcade-arena__lane" aria-hidden="true" />

        <div
          className="arcade-player"
          style={{ left: `${PLAYER_CORE.x}%`, top: `${PLAYER_CORE.y}%` }}
        >
          <PlayerSprite />
          <span className="arcade-player__tag">YOU</span>
        </div>

        {debugHitbox && (
          <span
            className="arcade-hitbox"
            style={{
              left: `${PLAYER_CORE.x}%`,
              top: `${PLAYER_CORE.y}%`,
              width: `${PLAYER_HITBOX.halfW * 2}%`,
              height: `${PLAYER_HITBOX.halfH * 2}%`,
            }}
            aria-hidden="true"
          >
            <i />
            <b>HITBOX</b>
          </span>
        )}

        {state.enemies.map((enemy) => (
          <EnemyUnit
            key={enemy.id}
            enemy={enemy}
            elapsed={state.elapsed}
            target={enemy.id === state.targetId}
            typed={enemy.id === state.targetId ? state.typed.length : 0}
            wrong={enemy.id === state.targetId && wrongFlash !== null}
          />
        ))}

        {boss && (
          <div
            className={`arcade-boss ${boss.hitAt > 0 && state.elapsed - boss.hitAt < 150 ? 'is-hit' : ''} ${boss.enraged ? 'is-enraged' : ''} ${state.stage === 'bossClear' ? 'is-defeated' : ''}`}
            style={{ left: `${boss.x}%`, top: `${boss.y}%` }}
          >
            <div className="arcade-boss__word">
              <span className="arcade-boss__label">BOSS // {boss.title}</span>
              <WordText
                word={boss.word}
                typed={state.targetId === 'boss' ? state.typed.length : 0}
                active={state.targetId === 'boss' && state.stage === 'boss'}
                boss
              />
            </div>
            <div className="arcade-boss__sprite">
              <ArcadeBossSprite variant={boss.id} accent={boss.accent} />
            </div>
            {state.targetId === 'boss' && state.stage === 'boss' && (
              <span className="arcade-reticle arcade-reticle--boss" aria-hidden="true" />
            )}
          </div>
        )}

        <svg className="arcade-tracers" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {visuals.filter((visual) => visual.kind === 'tracer').map((visual) => (
            <line
              key={visual.id}
              className="tracer-line"
              x1={PLAYER_CORE.x}
              y1={PLAYER_CORE.y - 3}
              x2={visual.x}
              y2={visual.y}
            />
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
          if (visual.kind === 'bossBurst') {
            return (
              <span key={visual.id} className="arcade-boss-burst" style={{ left: `${visual.x}%`, top: `${visual.y}%` }}>
                {Array.from({ length: 18 }).map((_, index) => (
                  <i key={index} style={{ '--i': index } as CSSProperties} />
                ))}
              </span>
            )
          }
          if (visual.kind === 'damage') {
            return (
              <span
                key={visual.id}
                className={`damage-float ${visual.tone === 'red' ? 'damage-float--red' : visual.tone === 'green' ? 'damage-float--green' : ''}`}
                style={{ left: `${visual.x}%`, top: `${visual.y}%` }}
              >
                {visual.text}
              </span>
            )
          }
          if (visual.kind === 'muzzle') {
            return <span key={visual.id} className="muzzle-flash" style={{ left: `${visual.x}%`, top: `${visual.y}%` }} />
          }
          return <span key={visual.id} className="impact-spark" style={{ left: `${visual.x}%`, top: `${visual.y}%` }} />
        })}

        {state.banner && state.elapsed < state.banner.until && (
          <div key={state.banner.id} className={`arcade-banner arcade-banner--${state.banner.tone}`} role="status">
            <strong>{state.banner.title}</strong>
            <span>{state.banner.sub}</span>
          </div>
        )}

        {wrongFlash && <div className="arcade-wrong">MISS // {wrongFlash}</div>}

        {state.stage === 'intermission' && (
          <div className="arcade-intermission">
            <span className="eyebrow">Breather</span>
            <strong>WAVE {String(state.wave).padStart(2, '0')} IN {Math.max(1, Math.ceil(state.stageTimer / 1000))}</strong>
            <span className="arcade-intermission__hint">
              {inBossWave ? 'BOSS SIGNATURE DETECTED' : `${remaining} HOSTILES QUEUED`}
            </span>
          </div>
        )}

        {state.stage === 'bossClear' && boss && (
          <div className="arcade-victory" style={{ '--boss-accent': boss.accent } as CSSProperties}>
            <span className="arcade-victory__rays" aria-hidden="true" />
            <span className="eyebrow">BOSS WAVE {boss.wave} CLEARED</span>
            <h2>{boss.name} DOWN</h2>
            <p><TrophyIcon size={14} /> +{state.lastReward} PTS // +15 VITALS RECOVERED</p>
          </div>
        )}

        {state.status === 'paused' && !result && (
          <div className="arcade-pause" role="dialog" aria-modal="true" aria-label="Run paused">
            <div className="arcade-pause__card">
              <span className="eyebrow">{mobile ? 'Phone protocol' : 'Arcade hold'}</span>
              <h2>{mobile ? 'READY TO TYPE' : 'PAUSED'}</h2>
              <p>
                {mobile
                  ? 'Tap below to raise the keyboard. The wave waits until you can type.'
                  : 'The wave waits. Your score does not.'}
              </p>
              <div className="arcade-pause__stats">
                <div><span>WAVE</span><strong>{String(state.wave).padStart(2, '0')}</strong></div>
                <div><span>COMBO</span><strong>{state.combo}</strong></div>
                <div><span>SCORE</span><strong>{state.score.toLocaleString('en-US')}</strong></div>
              </div>
              <div className="arcade-pause__actions">
                <GameButton variant="primary" icon={<KeyboardIcon size={14} />} onClick={handleResume}>
                  {mobile ? 'TAP TO TYPE' : 'RESUME'}
                </GameButton>
                <GameButton variant="ghost" onClick={onRetry}>
                  RESTART RUN
                </GameButton>
                <GameButton
                  variant="danger"
                  onClick={() => {
                    if (confirmQuit) onArcade()
                    else setConfirmQuit(true)
                  }}
                >
                  {confirmQuit ? 'CONFIRM QUIT' : 'QUIT TO ARCADE'}
                </GameButton>
              </div>
              <span className="arcade-pause__hint">
                {mobile
                  ? 'TYPE THE TARGET WORD // TAP NEXT TO SWITCH TARGET'
                  : <><kbd>ESC</kbd> RESUME // <kbd>F2</kbd> HITBOX DEBUG</>}
              </span>
            </div>
          </div>
        )}
      </main>

      <section className={`arcade-dock ${mobile ? 'arcade-dock--mobile' : ''}`}>
        <div className="arcade-dock__target">
          <span className="eyebrow">
            {wordInfo
              ? wordInfo.kind === 'boss'
                ? 'Boss lock'
                : `${String(wordInfo.kind).toUpperCase()} LOCK`
              : state.stage === 'intermission'
                ? 'Next wave'
                : state.stage === 'bossClear'
                  ? 'Signal cleared'
                  : 'Type to lock'}
          </span>
          {wordInfo ? (
            <div className={`arcade-dock__word ${wordInfo.kind === 'boss' ? 'is-boss' : ''}`}>
              <WordText word={wordInfo.word} typed={wordInfo.typed} active boss={wordInfo.kind === 'boss'} />
            </div>
          ) : (
            <strong className="arcade-dock__idle">
              {state.stage === 'intermission'
                ? `WAVE ${String(state.wave).padStart(2, '0')} INCOMING`
                : state.stage === 'bossClear'
                  ? 'SIGNAL CLEARED'
                  : 'TYPE A WORD TO LOCK'}
            </strong>
          )}
        </div>

        {mobile ? (
          <div className={`arcade-typebar ${keyboardActive ? 'is-active' : ''}`}>
            <label className="arcade-typebar__surface">
              <input
                ref={inputRef}
                className="arcade-typebar__input"
                type="text"
                inputMode="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="done"
                aria-label="Type the target word"
                onBeforeInput={handleBeforeInput}
                onInput={handleInput}
                onFocus={handleInputFocus}
                onBlur={handleInputBlur}
                onKeyDown={handleInputKeyDown}
              />
              <span className="arcade-typebar__prompt">
                <KeyboardIcon size={16} />
                {keyboardActive ? 'TYPE THE WORD' : 'TAP TO TYPE'}
              </span>
            </label>
            <button
              type="button"
              className="arcade-typebar__switch"
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => {
                if (stateRef.current.status === 'paused') {
                  setKeyboardActive(true)
                  inputRef.current?.focus({ preventScroll: true })
                  dispatch({ type: 'resume' })
                }
                dispatch({ type: 'switch-target' })
              }}
            >
              NEXT
            </button>
          </div>
        ) : (
          <>
            <div className="arcade-dock__hint">
              <span><KeyboardIcon size={12} /> TYPE A WORD TO LOCK A HOSTILE</span>
              <span><kbd>TAB</kbd> SWITCH TARGET</span>
              <span><kbd>F2</kbd> HITBOX</span>
              <span><kbd>ESC</kbd> PAUSE</span>
            </div>

            <div className="arcade-dock__meta">
              <div>
                <span>TIME</span>
                <strong>{clock(state.elapsed)}</strong>
              </div>
              <div>
                <span>WAVE</span>
                <strong className="is-gold">{String(state.wave).padStart(2, '0')}</strong>
              </div>
              <div>
                <span>LEFT</span>
                <strong>{remaining}</strong>
              </div>
            </div>
          </>
        )}
      </section>

      {result && (
        <ArcadeResultOverlay
          mobile={mobile}
          result={result}
          bestWave={bestAtStartRef.current.wave}
          bestScore={bestAtStartRef.current.score}
          onRetry={onRetry}
          onArcade={onArcade}
          onStats={onStats}
          onMenu={onMenu}
        />
      )}
    </div>
  )
}

function EnemyUnit({
  enemy,
  elapsed,
  target,
  typed,
  wrong,
}: {
  enemy: ArcadeEnemy
  elapsed: number
  target: boolean
  typed: number
  wrong: boolean
}) {
  const hit = enemy.hitAt > 0 && elapsed - enemy.hitAt < 140
  const shift = edgeShift(enemy.x)
  return (
    <div
      className={`arcade-enemy arcade-enemy--${enemy.kind} ${target ? 'is-target' : ''} ${hit ? 'is-hit' : ''} ${wrong ? 'is-wrong' : ''} ${enemy.status === 'dying' ? 'is-dying' : ''}`}
      style={{
        left: `${enemy.x}%`,
        top: `${enemy.y}%`,
        // Coarse z buckets stop labels from reshuffling stacking order on
        // every sub-pixel of vertical drift (which reads as flicker).
        zIndex: 30 + Math.round(enemy.y / 4),
        '--enemy-accent': ENEMY_ACCENT[enemy.kind],
      } as CSSProperties}
    >
      <div className="arcade-enemy__word" style={{ transform: `translate(calc(-50% + ${shift}px), -100%)` }}>
        <span className="arcade-enemy__kind">{ARCADE_ENEMIES[enemy.kind].label}</span>
        <WordText word={enemy.word} typed={typed} active={target} />
        <span className="arcade-enemy__hp">
          <span style={{ width: `${Math.max(0, enemy.hp / enemy.maxHp) * 100}%` }} />
        </span>
      </div>
      <div className="arcade-enemy__sprite">
        <ArcadeEnemySprite kind={enemy.kind} accent={ENEMY_ACCENT[enemy.kind]} />
      </div>
      {target && <span className="arcade-reticle" aria-hidden="true" />}
    </div>
  )
}

function ShieldMark() {
  return <span className="shield-mark" aria-hidden="true" />
}

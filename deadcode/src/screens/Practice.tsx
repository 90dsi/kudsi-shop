import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useGame } from '../state/GameProvider'
import { LANGUAGES, TOPICS } from '../data/languages'
import { pickChallenge } from '../engine/challengePicker'
import { audio } from '../engine/audio'
import { creditMultiplier, xpMultiplier } from '../engine/progression'
import type { Challenge, ChallengeKind, LanguageId, RunResult, TopicId } from '../types'
import { WorldBackdrop } from '../components/WorldBackdrop'
import { GameButton, PanelHeader, ProgressBar, StatLine } from '../components/UI'
import { TypingConsole } from '../components/TypingConsole'
import { BackIcon, CheckIcon, ChipIcon, ClockIcon, CrosshairIcon, PlayIcon, TargetIcon, TerminalIcon } from '../components/Icons'

type PracticeTopic = TopicId | 'mixed'
type PracticeMode = ChallengeKind | 'mixed'

const MODE_OPTIONS: { id: PracticeMode; label: string; desc: string }[] = [
  { id: 'mixed', label: 'Mixed Drill', desc: 'All challenge types.' },
  { id: 'type', label: 'Fast Typing', desc: 'Keywords and tokens.' },
  { id: 'complete', label: 'Code Completion', desc: 'Fill the missing fragment.' },
  { id: 'debug', label: 'Code Repair', desc: 'Type the corrected code.' },
  { id: 'logic', label: 'Logic Output', desc: 'Read code. Type the result.' },
]

const KIND_ORDER: ChallengeKind[] = ['type', 'complete', 'debug', 'logic']
const DRILL_LENGTH = 8

function buildChallenges(language: LanguageId, topic: PracticeTopic, difficulty: number, mode: PracticeMode): Challenge[] {
  const topics = topic === 'mixed' ? TOPICS.map((entry) => entry.id) : [topic]
  const used: string[] = []
  let seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0
  const challenges: Challenge[] = []
  for (let index = 0; index < DRILL_LENGTH; index += 1) {
    const kind: ChallengeKind = mode === 'mixed' ? KIND_ORDER[Math.floor(Math.random() * KIND_ORDER.length)] : mode
    const pick = pickChallenge({
      language,
      kind,
      topics,
      difficulty,
      used,
      seed,
    })
    seed = pick.seed
    used.push(pick.challenge.id)
    challenges.push(pick.challenge)
  }
  return challenges
}

export function Practice({ onBack }: { onBack: () => void }) {
  const { profile, commitRun, setLanguage } = useGame()
  const [language, setLocalLanguage] = useState<LanguageId>(profile.language)
  const [topic, setTopic] = useState<PracticeTopic>('syntax')
  const [difficulty, setDifficulty] = useState(1)
  const [mode, setMode] = useState<PracticeMode>('mixed')
  const [started, setStarted] = useState(false)
  const [challenges, setChallenges] = useState<Challenge[]>([])
  const [challengeIndex, setChallengeIndex] = useState(0)
  const [typed, setTyped] = useState('')
  const [correctChars, setCorrectChars] = useState(0)
  const [totalKeys, setTotalKeys] = useState(0)
  const [mistakes, setMistakes] = useState(0)
  const [combo, setCombo] = useState(0)
  const [maxCombo, setMaxCombo] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [completed, setCompleted] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [summary, setSummary] = useState<RunResult | null>(null)
  const [wrongFlash, setWrongFlash] = useState(false)
  const stateRef = useRef({ challenges, challengeIndex, typed, started, clearing, summary })
  stateRef.current = { challenges, challengeIndex, typed, started, clearing, summary }
  const startedAtRef = useRef(0)
  const advanceRef = useRef(false)
  const summaryRef = useRef(false)
  const wrongTimerRef = useRef<number | null>(null)

  const practiceSessions = useMemo(() => profile.sessions.filter((session) => session.mode === 'practice'), [profile.sessions])
  const practiceBestWpm = practiceSessions.length ? Math.max(...practiceSessions.map((session) => session.wpm)) : 0
  const practiceAccuracy = practiceSessions.length
    ? practiceSessions.reduce((sum, session) => sum + session.accuracy, 0) / practiceSessions.length
    : 0
  const practiceTime = practiceSessions.reduce((sum, session) => sum + session.durationMs, 0)

  const wpm = elapsed > 0 ? correctChars / 5 / (elapsed / 60000) : 0
  const accuracy = totalKeys > 0 ? (correctChars / totalKeys) * 100 : 100
  const current = challenges[challengeIndex]

  useEffect(() => {
    if (!started || summary) return
    const interval = window.setInterval(() => {
      setElapsed(Date.now() - startedAtRef.current)
    }, 120)
    return () => window.clearInterval(interval)
  }, [started, summary])

  useEffect(() => {
    return () => {
      if (wrongTimerRef.current) window.clearTimeout(wrongTimerRef.current)
    }
  }, [])

  const finish = useCallback(
    (finalCorrect: number, finalTotal: number, finalMistakes: number, finalMaxCombo: number) => {
      if (summaryRef.current) return
      summaryRef.current = true
      const duration = Math.max(1000, Date.now() - startedAtRef.current)
      const finalWpm = finalCorrect / 5 / (duration / 60000)
      const finalAccuracy = finalTotal > 0 ? (finalCorrect / finalTotal) * 100 : 100
      const xp = Math.round((20 + finalCorrect * 0.12 + finalAccuracy * 0.22 + DRILL_LENGTH * 2) * xpMultiplier(profile))
      const credits = Math.round((6 + finalAccuracy * 0.07 + DRILL_LENGTH * 1.5) * creditMultiplier(profile))
      const result = commitRun({
        won: true,
        mode: 'practice',
        label: `PRACTICE // ${topic === 'mixed' ? 'MIXED' : topic.toUpperCase()}`,
        language,
        topics: topic === 'mixed' ? TOPICS.map((entry) => entry.id) : [topic],
        wpm: Math.round(finalWpm * 10) / 10,
        accuracy: Math.round(finalAccuracy * 10) / 10,
        maxCombo: finalMaxCombo,
        score: 0,
        durationMs: duration,
        mistakes: finalMistakes,
        kills: 0,
        escaped: 0,
        stars: 0,
        xp,
        credits,
      })
      setSummary(result)
      setStarted(false)
      audio.complete()
    },
    [commitRun, language, profile, topic],
  )

  useEffect(() => {
    if (!started || !current || summary) return
    if (typed.length < current.target.length) return
    setClearing(true)
    setCompleted(true)
    const timer = window.setTimeout(() => {
      if (challengeIndex + 1 >= challenges.length) {
        finish(correctChars, totalKeys, mistakes, maxCombo)
      } else {
        setChallengeIndex((index) => index + 1)
        setTyped('')
        setClearing(false)
        setCompleted(false)
      }
      advanceRef.current = false
    }, 360)
    return () => window.clearTimeout(timer)
  }, [typed, current, started, summary, challengeIndex, challenges.length, correctChars, totalKeys, mistakes, maxCombo, finish])

  useEffect(() => {
    if (!started || summary) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key.length !== 1) return
      if (advanceRef.current) return
      event.preventDefault()
      const snapshot = stateRef.current
      const challenge = snapshot.challenges[snapshot.challengeIndex]
      if (!challenge || snapshot.clearing || snapshot.summary) return
      const expected = challenge.target[snapshot.typed.length]
      if (event.key === expected) {
        audio.type()
        const nextTyped = snapshot.typed + event.key
        setTyped(nextTyped)
        setCorrectChars((value) => value + 1)
        setTotalKeys((value) => value + 1)
        setCombo((value) => {
          const next = value + 1
          setMaxCombo((best) => Math.max(best, next))
          return next
        })
        if (nextTyped.length >= challenge.target.length) {
          advanceRef.current = true
        }
      } else {
        audio.error()
        setTotalKeys((value) => value + 1)
        setMistakes((value) => value + 1)
        setCombo(0)
        setWrongFlash(true)
        if (wrongTimerRef.current) window.clearTimeout(wrongTimerRef.current)
        wrongTimerRef.current = window.setTimeout(() => setWrongFlash(false), 170)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [started, summary])

  const startSession = () => {
    audio.unlock()
    setLanguage(language)
    const generated = buildChallenges(language, topic, difficulty, mode)
    setChallenges(generated)
    setChallengeIndex(0)
    setTyped('')
    setCorrectChars(0)
    setTotalKeys(0)
    setMistakes(0)
    setCombo(0)
    setMaxCombo(0)
    setElapsed(0)
    setSummary(null)
    setStarted(true)
    setCompleted(false)
    setClearing(false)
    summaryRef.current = false
    advanceRef.current = false
    startedAtRef.current = Date.now()
  }

  if (started && current) {
    return (
      <div className="screen practice-screen practice-screen--active">
        <WorldBackdrop accent="#7CC7B2" variant="panel" />
        <div className="practice-active">
          <header className="practice-hud">
            <div className="practice-hud__title">
              <span className="eyebrow">PRACTICE TERMINAL // {language.toUpperCase()}</span>
              <h1>{mode === 'mixed' ? 'MIXED DRILL' : MODE_OPTIONS.find((entry) => entry.id === mode)?.label}</h1>
            </div>
            <div className="practice-hud__progress">
              {challenges.map((challenge, index) => (
                <span key={challenge.id} className={index < challengeIndex ? 'is-done' : index === challengeIndex ? 'is-active' : ''} />
              ))}
            </div>
            <div className="practice-hud__stats">
              <div><span>WPM</span><strong>{Math.round(wpm)}</strong></div>
              <div><span>ACC</span><strong>{accuracy.toFixed(0)}%</strong></div>
              <div><span>COMBO</span><strong>{combo}</strong></div>
              <div><span>TIME</span><strong>{Math.floor(elapsed / 1000)}s</strong></div>
              <GameButton variant="ghost" size="sm" onClick={() => finish(correctChars, totalKeys, mistakes, maxCombo)}>
                END
              </GameButton>
            </div>
          </header>

          <main className="practice-terminal">
            <div className="practice-terminal__meta">
              <span className="eyebrow">SEQUENCE {String(challengeIndex + 1).padStart(2, '0')} / {String(challenges.length).padStart(2, '0')}</span>
              <span className="chip">{TOPICS.find((entry) => entry.id === current.topic)?.name ?? current.topic}</span>
              <span className="chip chip--gold">DIFF {current.difficulty}</span>
            </div>
            <div className={`practice-terminal__console ${completed ? 'is-complete' : ''} ${wrongFlash ? 'is-wrong' : ''}`}>
              <TypingConsole
                challenge={current}
                typed={typed}
                hint={current.hint}
                showHint={profile.settings.showHints && (mistakes > 0 || elapsed > 8000)}
              />
            </div>
            <div className="practice-terminal__footer">
              <span><TargetIcon size={12} /> TYPE EXACTLY. MISTAKES RESET COMBO.</span>
              <span>{clearing ? 'SEQUENCE CLEARED // LOADING NEXT' : 'PRESS END TO FINISH EARLY'}</span>
            </div>
            {completed && <div className="practice-complete"><CheckIcon size={18} /> SEQUENCE CLEAR</div>}
          </main>
        </div>
      </div>
    )
  }

  return (
    <div className="screen screen--scroll practice-screen">
      <WorldBackdrop accent="#7CC7B2" variant="map" />
      <div className="screen__inner">
        <header className="screen-header">
          <div className="screen-header__left">
            <button className="back-btn" onClick={onBack}>
              <BackIcon size={14} /> Menu
            </button>
            <div>
              <span className="eyebrow">No combat // no pressure</span>
              <h1>Coding Practice</h1>
            </div>
          </div>
          <div className="screen-header__meta">
            <span><TerminalIcon size={13} /> {practiceSessions.length} DRILLS</span>
            <span><TargetIcon size={13} /> BEST {Math.round(practiceBestWpm)} WPM</span>
          </div>
        </header>

        <div className="practice-layout">
          <section className="panel practice-setup">
            <PanelHeader eyebrow="Drill configuration" title="Build a rep" right={<span className="chip chip--active">{DRILL_LENGTH} CHALLENGES</span>} />
            <div className="practice-setup__body">
              <div className="practice-field">
                <span className="eyebrow">01 // Language</span>
                <div className="practice-language-grid">
                  {LANGUAGES.map((entry) => (
                    <button
                      key={entry.id}
                      className={`practice-language ${language === entry.id ? 'is-active' : ''}`}
                      style={{ '--lang-accent': entry.accent } as CSSProperties}
                      onClick={() => setLocalLanguage(entry.id)}
                    >
                      <span>{entry.short}</span>
                      <strong>{entry.name}</strong>
                    </button>
                  ))}
                </div>
              </div>

              <div className="practice-field">
                <span className="eyebrow">02 // Topic</span>
                <div className="practice-topic-grid">
                  <button className={`practice-topic ${topic === 'mixed' ? 'is-active' : ''}`} onClick={() => setTopic('mixed')}>
                    <strong>Mixed</strong>
                    <small>All concepts</small>
                  </button>
                  {TOPICS.map((entry) => (
                    <button key={entry.id} className={`practice-topic ${topic === entry.id ? 'is-active' : ''}`} onClick={() => setTopic(entry.id)}>
                      <strong>{entry.name}</strong>
                      <small>{entry.description}</small>
                    </button>
                  ))}
                </div>
              </div>

              <div className="practice-row">
                <div className="practice-field">
                  <span className="eyebrow">03 // Difficulty</span>
                  <div className="segmented">
                    {[1, 2, 3].map((value) => (
                      <button key={value} className={difficulty === value ? 'is-active' : ''} onClick={() => setDifficulty(value)}>
                        {value === 1 ? 'Cadet' : value === 2 ? 'Operator' : 'Ghost'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="practice-field">
                  <span className="eyebrow">04 // Challenge type</span>
                  <div className="practice-mode-grid">
                    {MODE_OPTIONS.map((entry) => (
                      <button key={entry.id} className={mode === entry.id ? 'is-active' : ''} onClick={() => setMode(entry.id)}>
                        <strong>{entry.label}</strong>
                        <small>{entry.desc}</small>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="practice-start">
                <div>
                  <span className="eyebrow">Drill ready</span>
                  <p>{topic === 'mixed' ? 'Mixed concepts' : TOPICS.find((entry) => entry.id === topic)?.name} // {DRILL_LENGTH} sequences // no hostiles</p>
                </div>
                <GameButton variant="primary" size="lg" icon={<PlayIcon size={14} />} onClick={startSession}>
                  START DRILL
                </GameButton>
              </div>
            </div>
          </section>

          <aside className="practice-side">
            <section className="panel side-panel">
              <PanelHeader eyebrow="Practice telemetry" title="Career" />
              <div className="side-panel__body">
                <div className="practice-stat-grid">
                  <div><span>DRILLS</span><strong>{practiceSessions.length}</strong></div>
                  <div><span>BEST WPM</span><strong>{Math.round(practiceBestWpm)}</strong></div>
                  <div><span>AVG ACC</span><strong>{Math.round(practiceAccuracy)}%</strong></div>
                  <div><span>TIME</span><strong>{Math.round(practiceTime / 60000)}m</strong></div>
                </div>
                {practiceSessions.length === 0 ? (
                  <p className="side-note" style={{ marginTop: 16 }}>No practice telemetry yet. Run a drill to start tracking your reps.</p>
                ) : (
                  <div style={{ marginTop: 12 }}>
                    {practiceSessions.slice(0, 4).map((session) => (
                      <StatLine key={session.id} label={session.label.replace('PRACTICE // ', '')} value={`${Math.round(session.wpm)} WPM // ${session.accuracy.toFixed(0)}%`} />
                    ))}
                  </div>
                )}
              </div>
            </section>

            <div className="practice-tip">
              <ChipIcon size={20} />
              <div>
                <span className="eyebrow">Trainer note</span>
                <p>Accuracy builds rank faster than raw speed. A clean 40 WPM beats a sloppy 70.</p>
              </div>
            </div>

            <div className="practice-tip practice-tip--gold">
              <ClockIcon size={20} />
              <div>
                <span className="eyebrow">No penalty</span>
                <p>Practice mistakes cost nothing. Use it to warm up before a contract or learn a new language.</p>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {summary && (
        <div className="practice-summary-overlay">
          <div className="practice-summary">
            <span className="eyebrow">DRILL COMPLETE // DEBRIEF</span>
            <h2>REPS LOGGED</h2>
            <p>Practice doesn't make perfect. Clean practice does.</p>
            <div className="result-metrics">
              <div><span>WPM</span><strong>{summary.wpm.toFixed(1)}</strong></div>
              <div><span>ACCURACY</span><strong>{summary.accuracy.toFixed(1)}%</strong></div>
              <div><span>MAX COMBO</span><strong>{summary.maxCombo}</strong></div>
              <div><span>MISTAKES</span><strong>{summary.mistakes}</strong></div>
              <div><span>XP</span><strong className="green">+{summary.xp}</strong></div>
              <div><span>CREDITS</span><strong className="gold">+{summary.credits}</strong></div>
            </div>
            <div className="practice-summary__actions">
              <GameButton variant="primary" onClick={startSession} icon={<CrosshairIcon size={14} />}>RUN ANOTHER</GameButton>
              <GameButton variant="ghost" onClick={() => setSummary(null)}>SETUP</GameButton>
              <GameButton variant="ghost" onClick={onBack}>MAIN MENU</GameButton>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

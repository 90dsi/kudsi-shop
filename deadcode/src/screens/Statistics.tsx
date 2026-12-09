import { useMemo, useState } from 'react'
import { useGame } from '../state/GameProvider'
import { LANGUAGES, TOPICS, TOPIC_BY_ID } from '../data/languages'
import { LEVELS } from '../data/levels'
import { conceptMastery, formatDuration, rankFromXp, rankName, rankProgress, totalStars } from '../engine/progression'
import type { SessionRecord } from '../types'
import { WorldBackdrop } from '../components/WorldBackdrop'
import { GameButton, PanelHeader, ProgressBar, StatLine } from '../components/UI'
import {
  BackIcon,
  BoltIcon,
  ChartIcon,
  ClockIcon,
  CrosshairIcon,
  SkullIcon,
  StarIcon,
  TargetIcon,
  TerminalIcon,
  TrophyIcon,
} from '../components/Icons'

const MODE_LABEL: Record<SessionRecord['mode'], string> = {
  campaign: 'CONTRACT',
  quickplay: 'QUICK DRAW',
  survival: 'SURVIVAL',
  boss: 'BOSS',
  practice: 'PRACTICE',
  arcade: 'WORDS OF WAR',
}

type Metric = 'wpm' | 'accuracy'

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: '2-digit' })
}

function PerformanceChart({ sessions, metric }: { sessions: SessionRecord[]; metric: Metric }) {
  const width = 760
  const height = 250
  const padding = { top: 20, right: 18, bottom: 32, left: 44 }
  const innerWidth = width - padding.left - padding.right
  const innerHeight = height - padding.top - padding.bottom
  const values = sessions.map((session) => (metric === 'wpm' ? session.wpm : session.accuracy))
  const rawMax = Math.max(metric === 'wpm' ? 40 : 100, ...values)
  const max = metric === 'wpm' ? Math.ceil(rawMax / 20) * 20 : 100
  const stepX = sessions.length > 1 ? innerWidth / (sessions.length - 1) : 0
  const points = sessions.map((session, index) => {
    const value = metric === 'wpm' ? session.wpm : session.accuracy
    return {
      x: padding.left + (sessions.length > 1 ? index * stepX : innerWidth / 2),
      y: padding.top + innerHeight - (value / max) * innerHeight,
      value,
      session,
    }
  })
  const line = points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')
  const area = points.length
    ? `${padding.left},${padding.top + innerHeight} ${line} ${points[points.length - 1].x.toFixed(1)},${padding.top + innerHeight}`
    : ''
  const gridLines = [0, 0.25, 0.5, 0.75, 1]

  return (
    <div className="stats-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${metric === 'wpm' ? 'Words per minute' : 'Accuracy'} trend over the last ${sessions.length} sessions`}>
        {gridLines.map((ratio) => {
          const y = padding.top + innerHeight - ratio * innerHeight
          return (
            <g key={ratio}>
              <line x1={padding.left} y1={y} x2={width - padding.right} y2={y} className="stats-chart__grid" />
              <text x={padding.left - 9} y={y + 3} textAnchor="end" className="stats-chart__axis">
                {Math.round(max * ratio)}
              </text>
            </g>
          )
        })}
        {area && <polygon points={area} className="stats-chart__area" />}
        {line && <polyline points={line} className="stats-chart__line" />}
        {points.map((point, index) => (
          <g key={point.session.id}>
            <circle cx={point.x} cy={point.y} r={index === points.length - 1 ? 4.5 : 2.6} className="stats-chart__dot">
              <title>
                {formatDate(point.session.date)} // {point.session.label} // {metric === 'wpm' ? `${point.value.toFixed(1)} WPM` : `${point.value.toFixed(1)}%`}
              </title>
            </circle>
            {(sessions.length <= 12 || index === 0 || index === points.length - 1) && (
              <text x={point.x} y={height - 10} textAnchor="middle" className="stats-chart__axis">
                {formatDate(point.session.date)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  )
}

function ModeBars({ sessions }: { sessions: SessionRecord[] }) {
  const counts = useMemo(() => {
    const map: Record<string, number> = {}
    for (const session of sessions) map[session.mode] = (map[session.mode] ?? 0) + 1
    return Object.entries(map).sort((a, b) => b[1] - a[1])
  }, [sessions])
  const max = Math.max(1, ...counts.map(([, count]) => count))
  return (
    <div className="mode-bars">
      {counts.map(([mode, count]) => (
        <div key={mode} className="mode-bar">
          <div className="mode-bar__label">
            <span>{MODE_LABEL[mode as SessionRecord['mode']] ?? mode.toUpperCase()}</span>
            <strong>{count}</strong>
          </div>
          <div className="mode-bar__track">
            <span style={{ width: `${(count / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

export function Statistics({
  onBack,
  onPractice,
  onCampaign,
  mobile = false,
  onArcade,
}: {
  onBack: () => void
  onPractice: () => void
  onCampaign: () => void
  mobile?: boolean
  onArcade: () => void
}) {
  const { profile } = useGame()
  const [metric, setMetric] = useState<Metric>('wpm')
  const [range, setRange] = useState(25)
  const sessions = profile.sessions
  const chartSessions = useMemo(() => sessions.slice(0, range).reverse(), [sessions, range])
  const rank = rankFromXp(profile.xp)
  const progress = rankProgress(profile.xp)
  const stars = totalStars(profile)
  const bestWpm = sessions.length ? Math.max(...sessions.map((session) => session.wpm)) : 0
  const bestAccuracy = sessions.length ? Math.max(...sessions.map((session) => session.accuracy)) : 0
  const averageAccuracy = sessions.length
    ? sessions.reduce((sum, session) => sum + session.accuracy, 0) / sessions.length
    : 0
  const totalKills = profile.totalKills
  const practiceCount = sessions.filter((session) => session.mode === 'practice').length
  const wins = sessions.filter((session) => session.won ?? session.stars > 0).length
  const recentForm = profile.recentResults.slice(-8)
  const cleanStreak = useMemo(() => {
    let best = 0
    let current = 0
    for (const won of profile.recentResults) {
      current = won ? current + 1 : 0
      best = Math.max(best, current)
    }
    return best
  }, [profile.recentResults])

  return (
    <div className="screen screen--scroll stats-screen">
      <WorldBackdrop accent="#7CC7B2" variant="map" />
      <div className="screen__inner">
        <header className="screen-header">
          <div className="screen-header__left">
            <button className="back-btn" onClick={onBack}>
              <BackIcon size={14} /> {mobile ? 'Arcade' : 'Menu'}
            </button>
            <div>
              <span className="eyebrow">Performance telemetry // archived runs</span>
              <h1>Statistics</h1>
            </div>
          </div>
          <div className="screen-header__meta">
            <span><ChartIcon size={13} /> {sessions.length} RUNS LOGGED</span>
            <span><TrophyIcon size={13} /> RANK {rank}</span>
            {mobile
              ? <span><CrosshairIcon size={13} /> {profile.arcade.runs} ARCADE RUNS</span>
              : <span><StarIcon size={13} /> {stars} STARS</span>}
          </div>
        </header>

        {sessions.length === 0 ? (
          <div className="empty-state stats-empty">
            <ChartIcon size={40} />
            <h3>No telemetry yet</h3>
            <p>
              {mobile
                ? 'Words of War sessions write a record here. Finish a run and this terminal will start building your performance profile.'
                : 'Every contract, drill, survival run and Words of War session writes a record. Complete one run and this terminal will start building your performance profile.'}
            </p>
            <div className="stats-empty__actions">
              {mobile ? (
                <GameButton variant="primary" icon={<CrosshairIcon size={14} />} onClick={onArcade}>
                  PLAY WORDS OF WAR
                </GameButton>
              ) : (
                <>
                  <GameButton variant="primary" icon={<CrosshairIcon size={14} />} onClick={onCampaign}>
                    OPEN CAMPAIGN
                  </GameButton>
                  <GameButton variant="ghost" icon={<TerminalIcon size={14} />} onClick={onPractice}>
                    RUN A DRILL
                  </GameButton>
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            <section className="stats-overview">
              <div className="stats-kpi">
                <span>BEST WPM</span>
                <strong>{Math.round(bestWpm)}</strong>
                <small>{bestAccuracy.toFixed(0)}% peak accuracy</small>
              </div>
              <div className="stats-kpi">
                <span>AVG ACCURACY</span>
                <strong>{averageAccuracy.toFixed(1)}%</strong>
                <small>{sessions.length} sessions sampled</small>
              </div>
              <div className="stats-kpi">
                <span>CLEAN RUNS</span>
                <strong>{wins}</strong>
                <small>{sessions.length - wins} flatlines logged</small>
              </div>
              <div className="stats-kpi">
                <span>TOTAL KILLS</span>
                <strong>{totalKills.toLocaleString('en-US')}</strong>
                <small>{profile.deaths} deaths // {profile.totalMistakes} mistakes</small>
              </div>
              <div className="stats-kpi">
                <span>TIME IN WASTES</span>
                <strong>{formatDuration(profile.totalTimeMs)}</strong>
                <small>{practiceCount} practice drills</small>
              </div>
              <div className="stats-kpi">
                <span>BEST STREAK</span>
                <strong>{Math.max(cleanStreak, profile.maxCombo > 0 ? 1 : 0)}</strong>
                <small>{recentForm.filter(Boolean).length}/{recentForm.length} recent wins</small>
              </div>
            </section>

            <div className="stats-layout">
              <section className="panel stats-chart-panel">
                <PanelHeader
                  eyebrow="Signal history"
                  title={metric === 'wpm' ? 'Speed trend' : 'Accuracy trend'}
                  right={
                    <div className="stats-chart-controls">
                      <div className="segmented segmented--sm">
                        <button className={metric === 'wpm' ? 'is-active' : ''} onClick={() => setMetric('wpm')}>
                          WPM
                        </button>
                        <button className={metric === 'accuracy' ? 'is-active' : ''} onClick={() => setMetric('accuracy')}>
                          ACC
                        </button>
                      </div>
                      <div className="segmented segmented--sm">
                        {[10, 25, 50].map((value) => (
                          <button key={value} className={range === value ? 'is-active' : ''} onClick={() => setRange(value)}>
                            {value}
                          </button>
                        ))}
                      </div>
                    </div>
                  }
                />
                <PerformanceChart sessions={chartSessions} metric={metric} />
                <div className="stats-chart-legend">
                  <span><i className="legend-line legend-line--green" /> {metric === 'wpm' ? 'WORDS PER MINUTE' : 'KEYSTROKE ACCURACY'}</span>
                  <span>{chartSessions.length} OF {sessions.length} RUNS SHOWN</span>
                </div>
              </section>

              <aside className="stats-side">
                <section className="panel side-panel">
                  <PanelHeader eyebrow="Operator record" title="Career" />
                  <div className="side-panel__body">
                    <div className="rank-large">
                      <div>
                        <span className="rank-large__number">{String(rank).padStart(2, '0')}</span>
                        <span className="rank-large__name">{rankName(rank)}</span>
                      </div>
                      <TrophyIcon size={28} />
                    </div>
                    <div className="xp-block">
                      <div className="xp-block__labels">
                        <span>XP {profile.xp.toLocaleString('en-US')}</span>
                        <strong>{progress.current}/{progress.needed}</strong>
                      </div>
                      <ProgressBar value={progress.current} max={progress.needed} />
                    </div>
                    {!mobile && (
                      <>
                        <StatLine label="Campaign contracts" value={`${profile.completedLevels.length}/${LEVELS.length}`} />
                        <StatLine label="Bosses broken" value={`${profile.bossesDefeated.length}/3`} />
                        <StatLine label="Stars earned" value={`${stars}/${LEVELS.length * 3}`} tone="good" />
                        <StatLine label="Practice drills" value={practiceCount} />
                      </>
                    )}
                    <StatLine label="Max combo" value={profile.maxCombo} tone="warn" />
                    <StatLine label="Arcade runs" value={profile.arcade.runs} />
                    <StatLine label="Arcade best wave" value={profile.arcade.bestWave} tone="warn" />
                    <StatLine label="Arcade high score" value={profile.arcade.bestScore.toLocaleString('en-US')} />
                    <StatLine label="Arcade bosses" value={profile.arcade.bossesFelled} tone="good" />
                  </div>
                </section>

                <section className="panel side-panel">
                  <PanelHeader eyebrow="Distribution" title="Run types" />
                  <div className="side-panel__body">
                    <ModeBars sessions={sessions} />
                  </div>
                </section>

                <section className="panel side-panel">
                  <PanelHeader eyebrow="Recent form" title="Last 8 runs" />
                  <div className="side-panel__body">
                    <div className="form-track">
                      {recentForm.length === 0
                        ? <span className="side-note">No runs recorded.</span>
                        : recentForm.map((won, index) => (
                            <span key={index} className={won ? 'is-win' : 'is-loss'} title={won ? 'Cleared' : 'Flatlined'}>
                              {won ? 'W' : 'L'}
                            </span>
                          ))}
                    </div>
                    <p className="side-note" style={{ marginTop: 12, marginBottom: 0 }}>
                      {recentForm.length === 0
                        ? 'Complete a run to start the form tracker.'
                        : recentForm.filter(Boolean).length >= 6
                          ? 'Pressure is adapting upward. Expect faster hostiles.'
                          : recentForm.filter(Boolean).length <= 2
                            ? 'Pressure is easing. Use the window to rebuild.'
                            : 'Pressure is stable. Keep the combo clean.'}
                    </p>
                  </div>
                </section>
              </aside>
            </div>

            <div className="stats-lower">
              <section className="panel stats-mastery-panel">
                <PanelHeader eyebrow="Concept telemetry" title="Mastery by topic" right={<span className="mono muted" style={{ fontSize: 10 }}>ACCURACY ACROSS MATCHING RUNS</span>} />
                <div className="mastery-grid">
                  {TOPICS.map((topic) => {
                    const mastery = conceptMastery(profile, topic.id)
                    return (
                      <div key={topic.id} className="mastery-row">
                        <div className="mastery-row__head">
                          <span className="mastery-row__short">{topic.short}</span>
                          <div>
                            <strong>{topic.name}</strong>
                            <small>{mastery.attempts === 0 ? 'NO DATA' : `${mastery.attempts} RUN${mastery.attempts === 1 ? '' : 'S'}`}</small>
                          </div>
                          <span className={`mastery-row__value ${mastery.attempts === 0 ? 'muted' : mastery.accuracy >= 92 ? 'green' : mastery.accuracy < 80 ? 'error' : 'gold'}`}>
                            {mastery.attempts === 0 ? '--' : `${mastery.accuracy.toFixed(0)}%`}
                          </span>
                        </div>
                        <ProgressBar value={mastery.attempts === 0 ? 0 : mastery.accuracy} max={100} thin accent={mastery.accuracy >= 92 ? '#39FF88' : mastery.accuracy < 80 ? '#FF5252' : '#D8B45A'} />
                      </div>
                    )
                  })}
                </div>
              </section>

              <section className="panel stats-log-panel">
                <PanelHeader eyebrow="Black box" title="Session log" right={<span className="mono muted" style={{ fontSize: 10 }}>NEWEST FIRST</span>} />
                <div className="session-log">
                  <div className="session-log__head">
                    <span>DATE</span>
                    <span>RUN</span>
                    <span>LANG</span>
                    <span>WPM</span>
                    <span>ACC</span>
                    <span>COMBO</span>
                    <span>RESULT</span>
                  </div>
                  {sessions.slice(0, 12).map((session) => {
                    const won = session.won ?? session.stars > 0
                    return (
                      <div key={session.id} className="session-log__row">
                        <span className="mono muted">{formatDate(session.date)}</span>
                        <span className="session-log__label">
                          <strong>{session.label}</strong>
                          <small>
                            {MODE_LABEL[session.mode] ?? session.mode.toUpperCase()} //{' '}
                            {session.mode === 'arcade'
                              ? `WAVE ${session.wave ?? 0}${session.bosses ? ` // ${session.bosses} BOSS` : ''}`
                              : TOPIC_BY_ID[session.topics[0]]?.short ?? 'MIX'}
                          </small>
                        </span>
                        <span className="mono">
                          {session.mode === 'arcade'
                            ? 'EN'
                            : LANGUAGES.find((language) => language.id === session.language)?.short ?? session.language}
                        </span>
                        <span className="mono">{Math.round(session.wpm)}</span>
                        <span className={`mono ${session.accuracy >= 95 ? 'green' : session.accuracy < 80 ? 'error' : ''}`}>{session.accuracy.toFixed(0)}%</span>
                        <span className="mono">{session.maxCombo}</span>
                        <span className={`session-log__result ${session.mode === 'arcade' ? 'is-arcade' : won ? 'is-win' : 'is-loss'}`}>
                          {session.mode === 'arcade' ? (
                            <><SkullIcon size={10} /> WAVE {session.wave ?? 0}</>
                          ) : won ? (
                            <><StarIcon size={10} filled /> {session.stars > 0 ? `${session.stars}★` : 'CLEAR'}</>
                          ) : (
                            <><SkullIcon size={10} /> LOST</>
                          )}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </section>
            </div>

            <div className="stats-footnote">
              <div><BoltIcon size={14} /> <span>Speed is recorded from correct keystrokes only. Accuracy counts every key press, including rejected inputs.</span></div>
              <div><ClockIcon size={14} /> <span>Active combat time excludes pauses and briefings.</span></div>
              <div><TargetIcon size={14} /> <span>Concept mastery is the rolling average accuracy of every run tagged with that topic.</span></div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

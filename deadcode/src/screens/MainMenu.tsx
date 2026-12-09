import { useMemo } from 'react'
import { useGame } from '../state/GameProvider'
import { firstIncompleteLevel, LEVELS, LEVEL_BY_ID } from '../data/levels'
import { DISTRICT_BY_ID } from '../data/districts'
import { rankFromXp, rankName, rankProgress, totalStars } from '../engine/progression'
import { Logo } from '../components/Logo'
import { WorldBackdrop } from '../components/WorldBackdrop'
import { GameButton } from '../components/UI'
import {
  ArrowIcon,
  BoltIcon,
  ChartIcon,
  CrosshairIcon,
  MapIcon,
  PlayIcon,
  SettingsIcon,
  ShieldIcon,
  SkullIcon,
  StarIcon,
  TerminalIcon,
  TrophyIcon,
  WeaponIcon,
} from '../components/Icons'
import type { ScreenId } from '../types'

interface MainMenuProps {
  onNavigate: (screen: ScreenId) => void
  onContinue: () => void
  onQuickplay: () => void
  onSurvival: () => void
  onArcade: () => void
  onOpenManual: () => void
}

export function MainMenu({ onNavigate, onContinue, onQuickplay, onSurvival, onArcade, onOpenManual }: MainMenuProps) {
  const { profile } = useGame()
  const rank = rankFromXp(profile.xp)
  const progress = rankProgress(profile.xp)
  const stars = totalStars(profile)
  const nextLevel = firstIncompleteLevel(profile.completedLevels)
  const completed = profile.completedLevels.length >= LEVELS.length
  const contractLevel = nextLevel ?? LEVEL_BY_ID['core-3']
  const district = DISTRICT_BY_ID[contractLevel.districtId]
  const bestWpm = useMemo(
    () => (profile.sessions.length ? Math.max(...profile.sessions.map((session) => session.wpm)) : 0),
    [profile.sessions],
  )
  const averageAccuracy = useMemo(
    () =>
      profile.sessions.length
        ? profile.sessions.reduce((sum, session) => sum + session.accuracy, 0) / profile.sessions.length
        : 0,
    [profile.sessions],
  )
  const language = profile.language.toUpperCase()

  return (
    <div className="menu-screen">
      <WorldBackdrop accent={district?.accent} variant="menu" />
      <header className="menu-top">
        <div className="menu-top__left">
          <Logo compact />
          <span className="menu-status">
            <span className="menu-status__dot" />
            SIGNAL ACTIVE // {language}
          </span>
        </div>
        <div className="menu-top__right">
          <span className="menu-credits">
            <span>CR</span> {profile.credits.toLocaleString('en-US')}
          </span>
          <span className="menu-status">{profile.callsign} // LVL {rank}</span>
          <button className="menu-icon-btn" onClick={() => onNavigate('settings')} aria-label="Settings">
            <SettingsIcon size={17} />
          </button>
        </div>
      </header>

      <main className="menu-main">
        <section className="menu-hero">
          <Logo />
          <p className="menu-tagline">
            The wasteland speaks in broken code. <strong>Type it back.</strong> Every key is a bullet. Every mistake
            is a chance for the dark to close in.
          </p>

          <div className="menu-primary-actions">
            <GameButton
              variant="primary"
              size="lg"
              icon={<PlayIcon size={17} />}
              onClick={onContinue}
              trailing={<span className="mono" style={{ fontSize: 9, opacity: 0.7 }}>{completed ? 'COMPLETE' : contractLevel.codename}</span>}
            >
              {profile.completedLevels.length === 0 ? 'ENLIST' : completed ? 'FINAL DOSSIER' : 'CONTINUE'}
            </GameButton>
            <GameButton variant="ghost" size="lg" icon={<TerminalIcon size={16} />} onClick={onOpenManual}>
              HOW TO PLAY
            </GameButton>
          </div>

          <nav className="menu-nav" aria-label="Main menu">
            <button className="menu-nav-item menu-nav-item--wide menu-nav-item--arcade" onClick={onArcade}>
              <span className="menu-nav-item__icon"><CrosshairIcon size={17} /></span>
              <span className="menu-nav-item__text">
                <span className="menu-nav-item__label">
                  Words of War <span className="menu-nav-item__tag">ARCADE</span>
                </span>
                <span className="menu-nav-item__desc">
                  English vocabulary, endless waves, boss every 5th wave. Best wave {profile.arcade.bestWave || '—'}
                </span>
              </span>
              <ArrowIcon size={15} className="menu-nav-item__arrow" />
            </button>
            <button className="menu-nav-item" onClick={() => onNavigate('campaign')}>
              <span className="menu-nav-item__icon"><MapIcon size={17} /></span>
              <span className="menu-nav-item__text">
                <span className="menu-nav-item__label">Campaign</span>
                <span className="menu-nav-item__desc">{completed ? 'All districts cleared' : `${profile.completedLevels.length}/${LEVELS.length} contracts cleared`}</span>
              </span>
              <ArrowIcon size={15} className="menu-nav-item__arrow" />
            </button>
            <button className="menu-nav-item" onClick={onQuickplay}>
              <span className="menu-nav-item__icon"><CrosshairIcon size={17} /></span>
              <span className="menu-nav-item__text">
                <span className="menu-nav-item__label">Quick Play</span>
                <span className="menu-nav-item__desc">Random contract. No stakes.</span>
              </span>
              <ArrowIcon size={15} className="menu-nav-item__arrow" />
            </button>
            <button className="menu-nav-item" onClick={() => onNavigate('practice')}>
              <span className="menu-nav-item__icon"><TerminalIcon size={17} /></span>
              <span className="menu-nav-item__text">
                <span className="menu-nav-item__label">Coding Practice</span>
                <span className="menu-nav-item__desc">No combat. Pure reps.</span>
              </span>
              <ArrowIcon size={15} className="menu-nav-item__arrow" />
            </button>
            <button className="menu-nav-item" onClick={onSurvival}>
              <span className="menu-nav-item__icon"><SkullIcon size={17} /></span>
              <span className="menu-nav-item__text">
                <span className="menu-nav-item__label">Survival</span>
                <span className="menu-nav-item__desc">Endless pressure. One life.</span>
              </span>
              <ArrowIcon size={15} className="menu-nav-item__arrow" />
            </button>
            <button className="menu-nav-item" onClick={() => onNavigate('bosses')}>
              <span className="menu-nav-item__icon"><ShieldIcon size={17} /></span>
              <span className="menu-nav-item__text">
                <span className="menu-nav-item__label">Boss Challenges</span>
                <span className="menu-nav-item__desc">{profile.bossesDefeated.length}/3 defeated</span>
              </span>
              <ArrowIcon size={15} className="menu-nav-item__arrow" />
            </button>
            <button className="menu-nav-item" onClick={() => onNavigate('arsenal')}>
              <span className="menu-nav-item__icon"><WeaponIcon size={17} /></span>
              <span className="menu-nav-item__text">
                <span className="menu-nav-item__label">Arsenal</span>
                <span className="menu-nav-item__desc">Weapons, rig and titles</span>
              </span>
              <ArrowIcon size={15} className="menu-nav-item__arrow" />
            </button>
            <button className="menu-nav-item" onClick={() => onNavigate('stats')}>
              <span className="menu-nav-item__icon"><ChartIcon size={17} /></span>
              <span className="menu-nav-item__text">
                <span className="menu-nav-item__label">Statistics</span>
                <span className="menu-nav-item__desc">Performance telemetry</span>
              </span>
              <ArrowIcon size={15} className="menu-nav-item__arrow" />
            </button>
            <button className="menu-nav-item" onClick={() => onNavigate('settings')}>
              <span className="menu-nav-item__icon"><SettingsIcon size={17} /></span>
              <span className="menu-nav-item__text">
                <span className="menu-nav-item__label">Settings</span>
                <span className="menu-nav-item__desc">Audio, visuals, access</span>
              </span>
              <ArrowIcon size={15} className="menu-nav-item__arrow" />
            </button>
          </nav>
        </section>

        <aside className="menu-dossier" aria-label="Operative dossier">
          <div className="operative-card">
            <div className="operative-card__top">
              <div className="operative-id">
                <div className="operative-avatar">{profile.callsign.slice(0, 2).toUpperCase()}</div>
                <div>
                  <h3>{profile.callsign}</h3>
                  <p>{rankName(rank)} // {language}</p>
                </div>
              </div>
              <div className="rank-badge">
                <strong>{rank}</strong>
                <span>RANK</span>
              </div>
            </div>
            <div className="xp-block">
              <div className="xp-block__labels">
                <span>Neural load</span>
                <strong>{Math.round(progress.ratio * 100)}%</strong>
              </div>
              <div className="progress">
                <div className="progress__fill" style={{ width: `${progress.ratio * 100}%` }} />
              </div>
            </div>
            <div className="operative-stats">
              <div className="operative-stat">
                <span>Best WPM</span>
                <strong>{Math.round(bestWpm)}</strong>
              </div>
              <div className="operative-stat">
                <span>Accuracy</span>
                <strong>{Math.round(averageAccuracy)}%</strong>
              </div>
              <div className="operative-stat">
                <span>Stars</span>
                <strong className="gold" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <StarIcon size={13} filled /> {stars}
                </strong>
              </div>
            </div>
          </div>

          <div className="contract-card">
            <div className="contract-card__head">
              <span className="eyebrow">Active contract</span>
              <span className="contract-card__status">
                <span className="menu-status__dot" />
                {completed ? 'ARCHIVED' : district?.threat}
              </span>
            </div>
            <h3>{completed ? 'THE WASTELAND IS QUIET' : contractLevel.name}</h3>
            <p>{completed ? 'Every district is clear. Replay contracts or hunt the bosses again.' : contractLevel.summary}</p>
            <div className="contract-meta">
              <span>{completed ? 'ALL CLEAR' : district?.name}</span>
              <span><strong>{contractLevel.topics.length}</strong> CONCEPTS</span>
              <span><strong>{contractLevel.targetWpm}</strong> WPM TARGET</span>
            </div>
            <GameButton
              variant={completed ? 'ghost' : 'primary'}
              full
              icon={<BoltIcon size={14} />}
              onClick={onContinue}
            >
              {completed ? 'VIEW CAMPAIGN' : profile.completedLevels.length === 0 ? 'START FIRST BLOOD' : 'DEPLOY'}
            </GameButton>
          </div>

          <div className="manual-card">
            <p>
              <strong>First time in the wastes?</strong>
              The manual is short. The learning curve is not.
            </p>
            <GameButton variant="ghost" size="sm" onClick={onOpenManual}>
              OPEN
            </GameButton>
          </div>
        </aside>
      </main>

      <footer className="menu-footer">
        <div className="menu-footer__ticker">
          <span>///</span>
          <span>DEADCODE FIELD TERMINAL</span>
          <span>//</span>
          <span>{profile.deaths} DEATHS</span>
          <span>//</span>
          <span>{profile.totalKills} HOSTILES ERASED</span>
          <span>//</span>
          <span>{profile.sessions.length} RUNS LOGGED</span>
        </div>
        <span className="menu-footer__version">BUILD 0.1.0 // {new Date().getFullYear()}</span>
      </footer>
    </div>
  )
}

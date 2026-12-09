import { type CSSProperties } from 'react'
import { useGame } from '../state/GameProvider'
import { ARCADE_BOSSES } from '../data/arcade'
import { WORD_TIER_SAMPLE } from '../data/words'
import { WorldBackdrop } from '../components/WorldBackdrop'
import { GameButton } from '../components/UI'
import {
  ArrowIcon,
  BackIcon,
  BoltIcon,
  ChartIcon,
  CrosshairIcon,
  PlayIcon,
  SkullIcon,
  TargetIcon,
  TrophyIcon,
} from '../components/Icons'

export function ArcadeMenu({
  mobile = false,
  onBack,
  onStart,
  onStats,
}: {
  mobile?: boolean
  onBack: () => void
  onStart: () => void
  onStats: () => void
}) {
  const { profile } = useGame()
  const arcade = profile.arcade
  const bestWpm = profile.bestWpm.arcade ?? 0
  const bossWaves = [5, 10, 15, 20]

  return (
    <div className="screen screen--scroll arcade-menu-screen">
      <WorldBackdrop accent="#D8B45A" variant="map" />
      <div className="screen__inner">
        <header className="screen-header">
          <div className="screen-header__left">
            {!mobile && (
              <button className="back-btn" onClick={onBack}>
                <BackIcon size={14} /> Menu
              </button>
            )}
            <div>
              <span className="eyebrow">Arcade protocol // English vocabulary</span>
              <h1>Words of War</h1>
            </div>
          </div>
          <div className="screen-header__meta">
            <span><TrophyIcon size={13} /> BEST WAVE {arcade.bestWave}</span>
            <span><BoltIcon size={13} /> {arcade.runs} RUNS</span>
            <span><SkullIcon size={13} /> {arcade.bossesFelled} BOSSES</span>
          </div>
        </header>

        <section className="arcade-hero">
          <div className="arcade-hero__copy">
            <span className="eyebrow">No code. No compiler. No mercy.</span>
            <h2>Type fast. Hold the line.</h2>
            <p>
              Hostiles carry ordinary English words. Type each word to put them down. Clear wave after wave, chase a
              higher score, and break a boss every fifth wave. Nothing here is a programming exercise — this is pure
              arcade typing.
            </p>
            <div className="arcade-hero__actions">
              <GameButton variant="primary" size="lg" icon={<PlayIcon size={16} />} onClick={onStart}>
                {arcade.runs === 0 ? 'START RUN' : 'DEPLOY AGAIN'}
              </GameButton>
              <GameButton variant="ghost" icon={<ChartIcon size={15} />} onClick={onStats}>
                STATISTICS
              </GameButton>
            </div>
            {mobile && (
              <p className="arcade-mobile-note">
                Phone mode: tap <strong>START RUN</strong>, then tap the typing bar to raise your keyboard.
                Campaign and coding practice need a physical keyboard, so Words of War is the mode here.
              </p>
            )}
            <div className="arcade-hero__meta">
              <span><CrosshairIcon size={12} /> ENDLESS WAVES</span>
              <span><SkullIcon size={12} /> BOSS EVERY 5TH WAVE</span>
              <span><TargetIcon size={12} /> {profile.settings.autoTarget ? 'TYPE TO TARGET' : 'MANUAL TARGET'}</span>
            </div>
          </div>
          <div className="arcade-hero__board" aria-label="Arcade records">
            <div className="arcade-record arcade-record--primary">
              <span className="eyebrow">Best wave</span>
              <strong>{String(arcade.bestWave).padStart(2, '0')}</strong>
              <small>PERSONAL RECORD</small>
            </div>
            <div className="arcade-record">
              <span className="eyebrow">Best score</span>
              <strong>{arcade.bestScore.toLocaleString('en-US')}</strong>
              <small>HIGH SCORE</small>
            </div>
            <div className="arcade-record">
              <span className="eyebrow">Best combo</span>
              <strong>{arcade.bestCombo}</strong>
              <small>CHAIN RECORD</small>
            </div>
            <div className="arcade-record">
              <span className="eyebrow">Best WPM</span>
              <strong>{Math.round(bestWpm)}</strong>
              <small>ARCADE SPEED</small>
            </div>
          </div>
        </section>

        <div className="arcade-grid">
          <section className="panel arcade-panel">
            <div className="panel-header">
              <div>
                <span className="eyebrow">Run structure</span>
                <h2>How it plays</h2>
              </div>
            </div>
            <div className="arcade-steps">
              <div className="arcade-step">
                <span>01</span>
                <div>
                  <strong>Type the word</strong>
                  <p>Start typing any hostile's word to lock the closest match. Every correct letter fires; finish the word for a damage burst. Misses break your combo but never stun you.</p>
                </div>
              </div>
              <div className="arcade-step">
                <span>02</span>
                <div>
                  <strong>Clear the wave</strong>
                  <p>Enemies advance from the right. Stop them before they reach your core. Each cleared wave pays a score bonus.</p>
                </div>
              </div>
              <div className="arcade-step">
                <span>03</span>
                <div>
                  <strong>Break the boss</strong>
                  <p>Wave 5, 10, 15 and 20 are boss waves. Bosses hit harder, summon backup at half health and demand long words.</p>
                </div>
              </div>
            </div>
            <div className="arcade-note">
              <BoltIcon size={15} />
              <span>Word length scales with the wave. Runners carry short words, tanks carry long ones, elites carry the worst.</span>
            </div>
          </section>

          <section className="panel arcade-panel">
            <div className="panel-header">
              <div>
                <span className="eyebrow">Threat ladder</span>
                <h2>Boss waves</h2>
              </div>
              <span className="mono muted" style={{ fontSize: 9 }}>REPEATS EVERY 4 BOSSES</span>
            </div>
            <div className="arcade-boss-list">
              {ARCADE_BOSSES.map((boss, index) => (
                <div key={boss.id} className="arcade-boss-row" style={{ '--row-accent': boss.accent } as CSSProperties}>
                  <span className="arcade-boss-row__wave">W{bossWaves[index]}</span>
                  <span className="arcade-boss-row__name">
                    <strong>{boss.name}</strong>
                    <small>{boss.title}</small>
                  </span>
                  <span className="arcade-boss-row__tag">{boss.minionCount}× {boss.minionKind.toUpperCase()}</span>
                </div>
              ))}
            </div>
            <p className="arcade-panel__foot">
              Boss health, attack speed and word length climb each cycle. There is no final wave — only the one that
              finally stops you.
            </p>
          </section>
        </div>

        <section className="panel arcade-vocab">
          <div className="panel-header">
            <div>
              <span className="eyebrow">Vocabulary curve</span>
              <h2>Ordinary words, escalating pressure</h2>
            </div>
            <span className="mono muted" style={{ fontSize: 9 }}>NO PROGRAMMING TERMS</span>
          </div>
          <div className="arcade-vocab__rows">
            {(['easy', 'medium', 'hard'] as const).map((tier) => (
              <div key={tier} className={`arcade-vocab__row arcade-vocab__row--${tier}`}>
                <span className="arcade-vocab__tier">{tier.toUpperCase()}</span>
                <div className="arcade-vocab__words">
                  {WORD_TIER_SAMPLE[tier].map((word) => (
                    <span key={word}>{word}</span>
                  ))}
                </div>
                <span className="arcade-vocab__wave">
                  {tier === 'easy' ? 'WAVES 1–4' : tier === 'medium' ? 'WAVES 3–11' : 'WAVES 8+'}
                </span>
              </div>
            ))}
          </div>
          <div className="arcade-vocab__foot">
            <TargetIcon size={14} />
            <span>Difficulty and interface scale come from Settings. The hitbox debug overlay is also in Settings.</span>
            {!mobile && (
              <button className="arcade-inline-link" onClick={onBack}>
                MAIN MENU <ArrowIcon size={12} />
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

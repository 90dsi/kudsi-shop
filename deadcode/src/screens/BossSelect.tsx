import type { CSSProperties } from 'react'
import { useGame } from '../state/GameProvider'
import { BOSSES } from '../data/bosses'
import { DISTRICT_BY_ID } from '../data/districts'
import { LEVEL_BY_ID } from '../data/levels'
import { isBossUnlocked } from '../engine/progression'
import { TOPIC_BY_ID } from '../data/languages'
import type { Boss } from '../types'
import { WorldBackdrop } from '../components/WorldBackdrop'
import { BossSprite } from '../components/Sprites'
import { GameButton } from '../components/UI'
import { BackIcon, CheckIcon, LockIcon, PlayIcon, ShieldIcon, SkullIcon, TrophyIcon } from '../components/Icons'

export function BossSelect({ onBack, onLaunch }: { onBack: () => void; onLaunch: (boss: Boss) => void }) {
  const { profile } = useGame()
  return (
    <div className="screen screen--scroll boss-screen">
      <WorldBackdrop accent="#FF6B6B" variant="map" />
      <div className="screen__inner">
        <header className="screen-header">
          <div className="screen-header__left">
            <button className="back-btn" onClick={onBack}>
              <BackIcon size={14} /> Menu
            </button>
            <div>
              <span className="eyebrow">High-value targets // multi-phase</span>
              <h1>Boss Challenges</h1>
            </div>
          </div>
          <div className="screen-header__meta">
            <span><SkullIcon size={13} /> {profile.bossesDefeated.length}/3 BROKEN</span>
            <span><TrophyIcon size={13} /> {profile.bossesDefeated.length === 3 ? 'WASTELAND CLEAR' : 'HUNT ACTIVE'}</span>
          </div>
        </header>

        <div className="boss-grid">
          {BOSSES.map((boss, index) => {
            const unlocked = isBossUnlocked(boss, profile)
            const defeated = profile.bossesDefeated.includes(boss.id)
            const district = DISTRICT_BY_ID[boss.districtId]
            const requirement = LEVEL_BY_ID[boss.requiredLevelId]
            const accent = boss.id === 'architect' ? '#FF6B6B' : district?.accent ?? '#39FF88'
            return (
              <article
                key={boss.id}
                className={`boss-card ${unlocked ? '' : 'boss-card--locked'} ${defeated ? 'boss-card--defeated' : ''}`}
                style={{ '--boss-accent': accent } as CSSProperties}
              >
                <div className="boss-card__art">
                  <BossSprite variant={boss.id} accent={accent} />
                  <span className="boss-card__index">0{index + 1}</span>
                  {!unlocked && (
                    <div className="boss-card__lock">
                      <LockIcon size={26} />
                      <span>ENCRYPTED</span>
                    </div>
                  )}
                  {defeated && (
                    <div className="boss-card__defeated">
                      <CheckIcon size={18} /> ERASED
                    </div>
                  )}
                </div>
                <div className="boss-card__body">
                  <span className="eyebrow">{boss.threat} // {district?.name}</span>
                  <h2>{boss.name}</h2>
                  <p className="boss-card__title">{boss.title}</p>
                  <p className="boss-card__desc">{boss.description}</p>
                  <div className="boss-card__phases">
                    {boss.phases.map((phase, phaseIndex) => (
                      <div key={phase.name}>
                        <span>{String(phaseIndex + 1).padStart(2, '0')}</span>
                        <strong>{phase.name}</strong>
                        <small>{TOPIC_BY_ID[phase.topic]?.short} // {phase.timeLimit}s</small>
                      </div>
                    ))}
                  </div>
                  <div className="boss-card__footer">
                    <div>
                      <span className="eyebrow">Bounty</span>
                      <strong className="gold">{boss.rewards.credits} CR // {boss.rewards.xp} XP</strong>
                    </div>
                    {unlocked ? (
                      <GameButton variant={defeated ? 'ghost' : 'primary'} size="sm" icon={<PlayIcon size={12} />} onClick={() => onLaunch(boss)}>
                        {defeated ? 'REMATCH' : 'ENGAGE'}
                      </GameButton>
                    ) : (
                      <div className="boss-card__requirement">
                        <ShieldIcon size={12} />
                        <span>CLEAR {requirement?.name ?? 'PRIOR CONTRACT'}</span>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>

        <div className="boss-footnote">
          <span className="eyebrow">Tactical note</span>
          <p>
            Bosses do not wait. Each phase has its own timer. If it expires, the boss counters and you lose integrity.
            Read the code, type the exact fix, and break every phase.
          </p>
        </div>
      </div>
    </div>
  )
}

import { useMemo, useState, type CSSProperties } from 'react'
import { useGame } from '../state/GameProvider'
import { DISTRICTS } from '../data/districts'
import { LEVELS_BY_DISTRICT, LEVELS, firstIncompleteLevel } from '../data/levels'
import { LANGUAGES, TOPIC_BY_ID } from '../data/languages'
import { BOSS_BY_ID } from '../data/bosses'
import { isDistrictUnlocked, isLevelUnlocked, rankFromXp, rankName, rankProgress, totalStars } from '../engine/progression'
import type { LanguageId, Level } from '../types'
import { WorldBackdrop } from '../components/WorldBackdrop'
import { GameButton, PanelHeader, ProgressBar, StatLine } from '../components/UI'
import { BackIcon, CheckIcon, CrosshairIcon, LockIcon, MapIcon, PlayIcon, StarIcon, TrophyIcon } from '../components/Icons'

interface CampaignProps {
  onBack: () => void
  onLaunch: (level: Level) => void
}

function Stars({ count, size = 13 }: { count: number; size?: number }) {
  return (
    <span className="stars">
      {[1, 2, 3].map((value) => (
        <StarIcon key={value} size={size} filled={value <= count} className={value <= count ? 'star--filled' : ''} />
      ))}
    </span>
  )
}

export function Campaign({ onBack, onLaunch }: CampaignProps) {
  const { profile, setLanguage } = useGame()
  const next = firstIncompleteLevel(profile.completedLevels)
  const [selectedDistrictId, setSelectedDistrictId] = useState(next?.districtId ?? 'outskirts')
  const selectedDistrict = DISTRICTS.find((district) => district.id === selectedDistrictId) ?? DISTRICTS[0]
  const districtLevels = LEVELS_BY_DISTRICT[selectedDistrict.id]
  const rank = rankFromXp(profile.xp)
  const progress = rankProgress(profile.xp)
  const completedCount = profile.completedLevels.length
  const stars = totalStars(profile)
  const allComplete = completedCount >= LEVELS.length

  const nextLevel = useMemo(() => next ?? LEVELS[LEVELS.length - 1], [next])
  const districtLocked = !isDistrictUnlocked(selectedDistrict, profile)
  const completedInDistrict = districtLevels.filter((level) => profile.completedLevels.includes(level.id)).length

  const selectDistrict = (id: string) => {
    setSelectedDistrictId(id)
  }

  return (
    <div className="screen screen--scroll campaign-screen">
      <WorldBackdrop accent={selectedDistrict.accent} variant="map" />
      <div className="screen__inner">
        <header className="screen-header">
          <div className="screen-header__left">
            <button className="back-btn" onClick={onBack}>
              <BackIcon size={14} /> Menu
            </button>
            <div>
              <span className="eyebrow">Field operations // campaign</span>
              <h1>The Long Road</h1>
            </div>
          </div>
          <div className="screen-header__meta">
            <span><MapIcon size={13} /> {completedCount}/{LEVELS.length} CLEARED</span>
            <span><StarIcon size={13} /> {stars} STARS</span>
            <span><TrophyIcon size={13} /> RANK {rank}</span>
          </div>
        </header>

        <div className="campaign-layout">
          <section className="campaign-map-panel panel">
            <div className="campaign-map" style={{ '--accent': selectedDistrict.accent } as CSSProperties}>
              <div className="campaign-map__grid" aria-hidden="true" />
              <div className="campaign-map__route" aria-hidden="true" />
              {DISTRICTS.map((district) => {
                const unlocked = isDistrictUnlocked(district, profile)
                const districtDone = district.levelIds.every((id) => profile.completedLevels.includes(id))
                const districtActive = district.id === selectedDistrict.id
                return (
                  <button
                    key={district.id}
                    className={`map-node ${districtActive ? 'map-node--active' : ''} ${unlocked ? '' : 'map-node--locked'} ${districtDone ? 'map-node--done' : ''}`}
                    style={{ '--node-accent': district.accent } as CSSProperties}
                    onClick={() => selectDistrict(district.id)}
                    aria-pressed={districtActive}
                  >
                    <span className="map-node__index">{String(district.order).padStart(2, '0')}</span>
                    <span className="map-node__marker">
                      {!unlocked ? <LockIcon size={14} /> : districtDone ? <CheckIcon size={15} /> : <span className="map-node__dot" />}
                    </span>
                    <span className="map-node__name">{district.name}</span>
                    <span className="map-node__status">
                      {!unlocked ? 'LOCKED' : districtDone ? 'CLEAR' : `${district.levelIds.filter((id) => profile.completedLevels.includes(id)).length}/3`}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="district-brief">
              <div className="district-brief__main">
                <span className="eyebrow">District {String(selectedDistrict.order).padStart(2, '0')} // {selectedDistrict.threat}</span>
                <h2>{selectedDistrict.name}</h2>
                <p>{selectedDistrict.description}</p>
              </div>
              <div className="district-brief__meta">
                <div>
                  <span>CONTRACTS</span>
                  <strong>{completedInDistrict}/{districtLevels.length}</strong>
                </div>
                <div>
                  <span>CONCEPTS</span>
                  <strong>{new Set(districtLevels.flatMap((level) => level.topics)).size}</strong>
                </div>
                <div>
                  <span>ACCESS</span>
                  <strong className={districtLocked ? 'error' : 'green'}>{districtLocked ? 'DENIED' : 'GRANTED'}</strong>
                </div>
              </div>
            </div>

            <div className="level-list">
              {districtLevels.map((level, index) => {
                const unlocked = isLevelUnlocked(level, profile)
                const complete = profile.completedLevels.includes(level.id)
                const levelStars = profile.levelStars[level.id] ?? 0
                const best = profile.bestWpm[level.id]
                const boss = level.bossId ? BOSS_BY_ID[level.bossId] : undefined
                return (
                  <article key={level.id} className={`level-row ${complete ? 'level-row--complete' : ''} ${!unlocked ? 'level-row--locked' : ''}`}>
                    <div className="level-row__index">
                      <span>{String(level.order).padStart(2, '0')}</span>
                      <i />
                    </div>
                    <div className="level-row__main">
                      <div className="level-row__head">
                        <span className="eyebrow">{level.codename} // {boss ? 'BOSS ENCOUNTER' : `CONTRACT ${index + 1}`}</span>
                        <h3>{level.name}</h3>
                      </div>
                      <p>{level.summary}</p>
                      <div className="level-row__tags">
                        {level.topics.map((topic) => (
                          <span key={topic} className="chip">{TOPIC_BY_ID[topic]?.short}</span>
                        ))}
                        <span className="chip chip--gold">{level.targetWpm} WPM</span>
                        {boss && <span className="chip chip--danger">{boss.phases.length} PHASES</span>}
                      </div>
                    </div>
                    <div className="level-row__score">
                      {complete ? (
                        <>
                          <Stars count={levelStars} />
                          <span className="mono">{best ? `${Math.round(best)} WPM` : 'CLEARED'}</span>
                        </>
                      ) : unlocked ? (
                        <span className="mono green">READY</span>
                      ) : (
                        <span className="mono muted"><LockIcon size={11} /> LOCKED</span>
                      )}
                    </div>
                    <div className="level-row__action">
                      {unlocked ? (
                        <GameButton
                          size="sm"
                          variant={complete ? 'ghost' : 'primary'}
                          icon={<PlayIcon size={11} />}
                          onClick={() => onLaunch(level)}
                        >
                          {complete ? 'REPLAY' : boss ? 'ENGAGE' : 'DEPLOY'}
                        </GameButton>
                      ) : (
                        <GameButton size="sm" variant="ghost" disabled icon={<LockIcon size={11} />}>
                          LOCKED
                        </GameButton>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          </section>

          <aside className="campaign-side">
            <section className="panel side-panel">
              <PanelHeader eyebrow="Operative" title="Rank" />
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
                <StatLine label="Campaign cleared" value={`${completedCount}/${LEVELS.length}`} />
                <StatLine label="Stars earned" value={stars} tone="good" />
                <StatLine label="Bosses broken" value={`${profile.bossesDefeated.length}/3`} />
                <StatLine label="Deaths" value={profile.deaths} tone={profile.deaths > 0 ? 'bad' : undefined} />
              </div>
            </section>

            <section className="panel side-panel">
              <PanelHeader eyebrow="Language core" title="Loadout" />
              <div className="side-panel__body">
                <p className="side-note">
                  Campaign progress is shared across languages. Challenges adapt to your selected syntax.
                </p>
                <div className="language-grid">
                  {LANGUAGES.map((language) => (
                    <button
                      key={language.id}
                      className={`language-option ${profile.language === language.id ? 'language-option--active' : ''}`}
                      onClick={() => setLanguage(language.id as LanguageId)}
                      style={{ '--lang-accent': language.accent } as CSSProperties}
                    >
                      <span className="language-option__short">{language.short}</span>
                      <span>
                        <strong>{language.name}</strong>
                        <small>{language.blurb}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="next-contract">
              <span className="eyebrow">Next transmission</span>
              <h3>{allComplete ? 'All contracts complete' : nextLevel.name}</h3>
              <p>{allComplete ? 'The campaign is clear. Replay for stars or enter Survival.' : nextLevel.summary}</p>
              <div className="next-contract__meta">
                <span>{allComplete ? 'ARCHIVED' : nextLevel.codename}</span>
                <span>{allComplete ? `${stars} STARS` : `${nextLevel.targetWpm} WPM TARGET`}</span>
              </div>
              {!allComplete && (
                <GameButton
                  variant="primary"
                  full
                  size="sm"
                  icon={<CrosshairIcon size={13} />}
                  onClick={() => onLaunch(nextLevel)}
                >
                  NEXT CONTRACT
                </GameButton>
              )}
            </section>
          </aside>
        </div>
      </div>
    </div>
  )
}

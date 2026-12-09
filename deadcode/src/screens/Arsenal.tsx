import { useMemo, useState, type CSSProperties } from 'react'
import { useGame } from '../state/GameProvider'
import { WEAPONS, WEAPON_BY_ID } from '../data/weapons'
import { TITLES, UPGRADES, upgradeCost } from '../data/upgrades'
import { rankFromXp, rankName } from '../engine/progression'
import type { UpgradeId } from '../types'
import { WorldBackdrop } from '../components/WorldBackdrop'
import { WeaponArt } from '../components/WeaponArt'
import { GameButton, PanelHeader, ProgressBar } from '../components/UI'
import {
  BackIcon,
  BoltIcon,
  CheckIcon,
  ChipIcon,
  CrosshairIcon,
  EyeIcon,
  LockIcon,
  ShieldIcon,
  TargetIcon,
  TrophyIcon,
  WeaponIcon,
} from '../components/Icons'

type Tab = 'weapons' | 'rig' | 'titles'

const UPGRADE_ICONS: Record<UpgradeId, typeof ShieldIcon> = {
  vitality: ShieldIcon,
  overclock: BoltIcon,
  ghost: EyeIcon,
  comboBank: TargetIcon,
  quickcharge: ChipIcon,
  scholar: TrophyIcon,
  scavenger: CrosshairIcon,
}

function StatMeter({ label, value, max, accent }: { label: string; value: number; max: number; accent: string }) {
  return (
    <div className="weapon-meter">
      <span>{label}</span>
      <div className="weapon-meter__bar">
        <span style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: accent }} />
      </div>
      <strong>{value.toFixed(1)}</strong>
    </div>
  )
}

export function Arsenal({ onBack }: { onBack: () => void }) {
  const { profile, purchaseWeapon, equipWeapon, purchaseUpgrade, equipTitle } = useGame()
  const [tab, setTab] = useState<Tab>('weapons')
  const [notice, setNotice] = useState<string | null>(null)
  const rank = rankFromXp(profile.xp)
  const equipped = WEAPON_BY_ID[profile.equippedWeapon]
  const unlockedTitles = useMemo(() => TITLES.filter((title) => rank >= title.unlockRank), [rank])

  const flash = (text: string) => {
    setNotice(text)
    window.setTimeout(() => setNotice(null), 1800)
  }

  const handleWeapon = (id: typeof WEAPONS[number]['id']) => {
    const weapon = WEAPON_BY_ID[id]
    if (profile.weapons.includes(id)) {
      equipWeapon(id)
      flash(`${weapon.name} EQUIPPED`)
      return
    }
    if (profile.credits < weapon.unlockCost) {
      flash(`INSUFFICIENT CREDITS // NEED ${weapon.unlockCost - profile.credits} MORE`)
      return
    }
    purchaseWeapon(id)
    flash(`${weapon.name} ACQUIRED`)
  }

  const handleUpgrade = (id: UpgradeId) => {
    const upgrade = UPGRADES.find((entry) => entry.id === id)!
    const currentRank = profile.upgrades[id]
    if (currentRank >= upgrade.maxRank) return
    const cost = upgradeCost(upgrade, currentRank)
    if (profile.credits < cost) {
      flash(`INSUFFICIENT CREDITS // NEED ${cost - profile.credits} MORE`)
      return
    }
    purchaseUpgrade(id)
    flash(`${upgrade.name} UPGRADED TO RANK ${currentRank + 1}`)
  }

  return (
    <div className="screen screen--scroll arsenal-screen">
      <WorldBackdrop accent={equipped.accent} variant="map" />
      <div className="screen__inner">
        <header className="screen-header">
          <div className="screen-header__left">
            <button className="back-btn" onClick={onBack}>
              <BackIcon size={14} /> Menu
            </button>
            <div>
              <span className="eyebrow">Loadout // rig // identity</span>
              <h1>Arsenal</h1>
            </div>
          </div>
          <div className="screen-header__meta">
            <span className="gold"><BoltIcon size={13} /> {profile.credits.toLocaleString('en-US')} CR</span>
            <span><TrophyIcon size={13} /> RANK {rank}</span>
            <span><WeaponIcon size={13} /> {profile.weapons.length}/{WEAPONS.length} WEAPONS</span>
          </div>
        </header>

        <div className="arsenal-tabs" role="tablist" aria-label="Arsenal sections">
          <button className={tab === 'weapons' ? 'is-active' : ''} onClick={() => setTab('weapons')} role="tab" aria-selected={tab === 'weapons'}>
            <WeaponIcon size={15} /> WEAPONS
          </button>
          <button className={tab === 'rig' ? 'is-active' : ''} onClick={() => setTab('rig')} role="tab" aria-selected={tab === 'rig'}>
            <ChipIcon size={15} /> RIG
          </button>
          <button className={tab === 'titles' ? 'is-active' : ''} onClick={() => setTab('titles')} role="tab" aria-selected={tab === 'titles'}>
            <TrophyIcon size={15} /> TITLES
          </button>
        </div>

        {tab === 'weapons' && (
          <div className="arsenal-layout">
            <section className="weapon-grid">
              {WEAPONS.map((weapon) => {
                const owned = profile.weapons.includes(weapon.id)
                const isEquipped = profile.equippedWeapon === weapon.id
                const affordable = profile.credits >= weapon.unlockCost
                return (
                  <article
                    key={weapon.id}
                    className={`weapon-card ${isEquipped ? 'weapon-card--equipped' : ''} ${owned ? '' : 'weapon-card--locked'}`}
                    style={{ '--weapon-accent': weapon.accent } as CSSProperties}
                  >
                    <div className="weapon-card__art">
                      <WeaponArt id={weapon.id} accent={weapon.accent} />
                      <span className="weapon-card__class">{weapon.class}</span>
                      {isEquipped && <span className="weapon-card__equipped"><CheckIcon size={11} /> EQUIPPED</span>}
                      {!owned && <span className="weapon-card__lock"><LockIcon size={12} /> LOCKED</span>}
                    </div>
                    <div className="weapon-card__body">
                      <h3>{weapon.name}</h3>
                      <p>{weapon.description}</p>
                      <div className="weapon-meters">
                        <StatMeter label="DMG" value={weapon.damage} max={2.2} accent={weapon.accent} />
                        <StatMeter label="RATE" value={weapon.fireRate} max={12} accent={weapon.accent} />
                        <StatMeter label="FINISH" value={weapon.completion} max={1.4} accent={weapon.accent} />
                      </div>
                      <div className="weapon-perk">
                        <span>PERK</span>
                        <p>{weapon.perk}</p>
                      </div>
                    </div>
                    <div className="weapon-card__footer">
                      <span className="mono">{owned ? 'OWNED' : `${weapon.unlockCost} CR`}</span>
                      <GameButton
                        size="sm"
                        variant={isEquipped ? 'ghost' : owned ? 'secondary' : 'primary'}
                        disabled={isEquipped || (!owned && !affordable)}
                        onClick={() => handleWeapon(weapon.id)}
                      >
                        {isEquipped ? 'ACTIVE' : owned ? 'EQUIP' : affordable ? 'UNLOCK' : 'NEED CR'}
                      </GameButton>
                    </div>
                  </article>
                )
              })}
            </section>

            <aside className="arsenal-side">
              <section className="panel loadout-panel">
                <PanelHeader eyebrow="Active loadout" title="Current sidearm" />
                <div className="loadout-panel__art">
                  <WeaponArt id={equipped.id} accent={equipped.accent} />
                </div>
                <div className="loadout-panel__body">
                  <h3>{equipped.name}</h3>
                  <p>{equipped.perk}</p>
                  <div className="stat-line"><span>CLASS</span><strong>{equipped.class}</strong></div>
                  <div className="stat-line"><span>DAMAGE</span><strong>{equipped.damage.toFixed(1)}</strong></div>
                  <div className="stat-line"><span>COMPLETION BONUS</span><strong>×{equipped.completion.toFixed(2)}</strong></div>
                  <div className="stat-line"><span>FIRE RATE</span><strong>{equipped.fireRate}/s</strong></div>
                </div>
              </section>
              <div className="arsenal-tip">
                <BoltIcon size={18} />
                <p><strong>Weapons change combat.</strong> Shotguns splash, rifles scale with combo, and the Arc-9 chains lightning every eighth shot.</p>
              </div>
            </aside>
          </div>
        )}

        {tab === 'rig' && (
          <div className="rig-layout">
            <section className="panel rig-panel">
              <PanelHeader
                eyebrow="Permanent upgrades"
                title="Survival rig"
                right={<span className="gold mono" style={{ fontSize: 11 }}>{profile.credits} CR AVAILABLE</span>}
              />
              <div className="rig-grid">
                {UPGRADES.map((upgrade) => {
                  const currentRank = profile.upgrades[upgrade.id]
                  const maxed = currentRank >= upgrade.maxRank
                  const cost = upgradeCost(upgrade, currentRank)
                  const Icon = UPGRADE_ICONS[upgrade.id]
                  const affordable = profile.credits >= cost
                  return (
                    <article key={upgrade.id} className={`rig-node ${maxed ? 'rig-node--maxed' : ''}`}>
                      <div className="rig-node__head">
                        <span className="rig-node__icon"><Icon size={18} /></span>
                        <div>
                          <h3>{upgrade.name}</h3>
                          <span className="rig-node__effect">{upgrade.effect}</span>
                        </div>
                        <span className="rig-node__rank">R{currentRank}/{upgrade.maxRank}</span>
                      </div>
                      <p>{upgrade.description}</p>
                      <div className="rig-node__pips">
                        {Array.from({ length: upgrade.maxRank }).map((_, index) => (
                          <span key={index} className={index < currentRank ? 'is-filled' : ''} />
                        ))}
                      </div>
                      <div className="rig-node__footer">
                        <span className="mono">{maxed ? 'MAX RANK' : `${cost} CR`}</span>
                        <GameButton
                          size="sm"
                          variant={maxed ? 'ghost' : 'secondary'}
                          disabled={maxed || !affordable}
                          onClick={() => handleUpgrade(upgrade.id)}
                        >
                          {maxed ? 'COMPLETE' : affordable ? 'INSTALL' : 'NEED CR'}
                        </GameButton>
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>
            <aside className="arsenal-side">
              <section className="panel loadout-panel">
                <PanelHeader eyebrow="Rig integrity" title="Build summary" />
                <div className="loadout-panel__body">
                  <div className="stat-line"><span>MAX INTEGRITY</span><strong>{100 + profile.upgrades.vitality * 20}</strong></div>
                  <div className="stat-line"><span>DAMAGE BONUS</span><strong>+{profile.upgrades.overclock * 7}%</strong></div>
                  <div className="stat-line"><span>ENEMY SLOW</span><strong>-{profile.upgrades.ghost * 6}%</strong></div>
                  <div className="stat-line"><span>COMBO RETENTION</span><strong>{profile.upgrades.comboBank * 20}%</strong></div>
                  <div className="stat-line"><span>CHARGE RATE</span><strong>+{profile.upgrades.quickcharge * 20}%</strong></div>
                  <div className="stat-line"><span>XP BONUS</span><strong>+{profile.upgrades.scholar * 10}%</strong></div>
                  <div className="stat-line"><span>CREDIT BONUS</span><strong>+{profile.upgrades.scavenger * 12}%</strong></div>
                </div>
              </section>
              <div className="arsenal-tip">
                <ShieldIcon size={18} />
                <p><strong>Upgrades are permanent.</strong> They apply to every contract, boss and survival run. Spend credits where your build is weakest.</p>
              </div>
            </aside>
          </div>
        )}

        {tab === 'titles' && (
          <div className="title-layout">
            <section className="panel title-panel">
              <PanelHeader eyebrow="Identity // earned not bought" title="Titles" right={<span className="mono muted" style={{ fontSize: 10 }}>{unlockedTitles.length}/{TITLES.length} UNLOCKED</span>} />
              <div className="title-list">
                {TITLES.map((title) => {
                  const unlocked = rank >= title.unlockRank
                  const active = profile.title === title.id
                  return (
                    <div key={title.id} className={`title-row ${unlocked ? '' : 'title-row--locked'} ${active ? 'title-row--active' : ''}`}>
                      <span className="title-row__rank">R{String(title.unlockRank).padStart(2, '0')}</span>
                      <div className="title-row__main">
                        <h3>{title.name}</h3>
                        <p>{title.requirement}</p>
                      </div>
                      <div className="title-row__state">
                        {active ? <span className="chip chip--active"><CheckIcon size={10} /> ACTIVE</span> : unlocked ? <span className="chip">UNLOCKED</span> : <span className="chip"><LockIcon size={10} /> LOCKED</span>}
                      </div>
                      <GameButton size="sm" variant={active ? 'ghost' : 'secondary'} disabled={!unlocked || active} onClick={() => { equipTitle(title); flash(`${title.name} EQUIPPED`) }}>
                        {active ? 'EQUIPPED' : 'EQUIP'}
                      </GameButton>
                    </div>
                  )
                })}
              </div>
            </section>
            <aside className="arsenal-side">
              <section className="panel loadout-panel">
                <PanelHeader eyebrow="Operative" title="Identity" />
                <div className="loadout-panel__body">
                  <div className="identity-block">
                    <div className="identity-avatar">{profile.callsign.slice(0, 2).toUpperCase()}</div>
                    <div>
                      <h3>{profile.callsign}</h3>
                      <p>{rankName(rank)} // RANK {rank}</p>
                    </div>
                  </div>
                  <div className="stat-line"><span>ACTIVE TITLE</span><strong>{TITLES.find((title) => title.id === profile.title)?.name ?? 'NONE'}</strong></div>
                  <div className="stat-line"><span>XP</span><strong>{profile.xp.toLocaleString('en-US')}</strong></div>
                  <div className="stat-line"><span>BOSSES BROKEN</span><strong>{profile.bossesDefeated.length}/3</strong></div>
                  <div className="stat-line"><span>STARS</span><strong>{Object.values(profile.levelStars).reduce((sum, stars) => sum + stars, 0)}</strong></div>
                </div>
              </section>
              <div className="arsenal-tip">
                <TrophyIcon size={18} />
                <p><strong>Titles are milestones.</strong> They show what you survived, not what you bought. Reach the required rank to unlock each one.</p>
              </div>
            </aside>
          </div>
        )}
      </div>

      {notice && <div className={`toast ${notice.includes('INSUFFICIENT') ? 'toast--bad' : 'toast--good'}`}>{notice}</div>}
    </div>
  )
}

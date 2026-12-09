import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useGame } from '../state/GameProvider'
import { LANGUAGES } from '../data/languages'
import { rankFromXp, rankName } from '../engine/progression'
import { audio } from '../engine/audio'
import type { DifficultyId, LanguageId, Settings } from '../types'
import { WorldBackdrop } from '../components/WorldBackdrop'
import { GameButton, PanelHeader, ProgressBar } from '../components/UI'
import {
  BackIcon,
  BoltIcon,
  CheckIcon,
  ChipIcon,
  EyeIcon,
  KeyboardIcon,
  ShieldIcon,
  SoundIcon,
  TargetIcon,
  TerminalIcon,
  TrophyIcon,
  WarningIcon,
} from '../components/Icons'

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string
  description: string
  checked: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <button
      type="button"
      className={`setting-toggle ${checked ? 'is-on' : ''}`}
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <span className="setting-toggle__text">
        <strong>{label}</strong>
        <small>{description}</small>
      </span>
      <span className="setting-toggle__switch" aria-hidden="true">
        <span />
      </span>
    </button>
  )
}

function VolumeRow({
  label,
  description,
  value,
  onChange,
  accent = '#39FF88',
}: {
  label: string
  description: string
  value: number
  onChange: (value: number) => void
  accent?: string
}) {
  return (
    <div className="volume-row">
      <div className="volume-row__head">
        <div>
          <strong>{label}</strong>
          <small>{description}</small>
        </div>
        <span className="mono">{Math.round(value * 100)}</span>
      </div>
      <input
        className="range"
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={value}
        aria-label={label}
        style={{ '--range-color': accent, '--range-value': `${value * 100}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  )
}

const DIFFICULTY: { id: DifficultyId; name: string; description: string }[] = [
  { id: 'recruit', name: 'Recruit', description: 'Hostiles move 18% slower. Damage taken reduced.' },
  { id: 'standard', name: 'Operator', description: 'The intended DEADCODE experience.' },
  { id: 'veteran', name: 'Veteran', description: 'Faster hostiles. Heavier punishment. No mercy.' },
]

const FONT_SCALES = [
  { value: 0.9, label: 'Compact' },
  { value: 1, label: 'Normal' },
  { value: 1.1, label: 'Large' },
  { value: 1.2, label: 'Maximum' },
]

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const { profile, updateSettings, setCallsign, setLanguage, resetProgress } = useGame()
  const [callsign, setLocalCallsign] = useState(profile.callsign)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const noticeTimer = useRef<number | null>(null)
  const rank = rankFromXp(profile.xp)
  const settings = profile.settings

  useEffect(() => {
    setLocalCallsign(profile.callsign)
  }, [profile.callsign])

  useEffect(() => {
    return () => {
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    }
  }, [])

  const flash = (text: string) => {
    setNotice(text)
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(null), 1800)
  }

  const patch = (next: Partial<Settings>) => {
    updateSettings(next)
  }

  const saveCallsign = () => {
    const cleaned = callsign.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16)
    setCallsign(cleaned || 'DRIFTER')
    setLocalCallsign(cleaned || 'DRIFTER')
    flash('CALLSIGN UPDATED')
  }

  const testAudio = () => {
    audio.unlock()
    audio.ui()
    audio.shot(profile.equippedWeapon)
    flash('AUDIO TEST FIRED')
  }

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true)
      flash('PRESS RESET AGAIN TO CONFIRM')
      return
    }
    resetProgress()
    setConfirmReset(false)
    flash('PROFILE WIPED // FRESH START')
  }

  return (
    <div className="screen screen--scroll settings-screen">
      <WorldBackdrop accent="#A9B7FF" variant="map" />
      <div className="screen__inner">
        <header className="screen-header">
          <div className="screen-header__left">
            <button className="back-btn" onClick={onBack}>
              <BackIcon size={14} /> Menu
            </button>
            <div>
              <span className="eyebrow">Terminal configuration // local save</span>
              <h1>Settings</h1>
            </div>
          </div>
          <div className="screen-header__meta">
            <span><TrophyIcon size={13} /> RANK {rank}</span>
            <span><ShieldIcon size={13} /> {profile.callsign}</span>
            <span><ChipIcon size={13} /> SAVED LOCALLY</span>
          </div>
        </header>

        <div className="settings-layout">
          <div className="settings-main">
            <section className="panel settings-panel">
              <PanelHeader eyebrow="Identity" title="Operative profile" right={<span className="chip chip--active">{rankName(rank)}</span>} />
              <div className="settings-panel__body">
                <div className="settings-field">
                  <label className="settings-label" htmlFor="callsign">Callsign</label>
                  <div className="callsign-row">
                    <div className="callsign-preview">{callsign.trim().slice(0, 2).toUpperCase() || 'DR'}</div>
                    <input
                      id="callsign"
                      className="text-input"
                      value={callsign}
                      maxLength={16}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => setLocalCallsign(event.target.value)}
                      onBlur={saveCallsign}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.currentTarget.blur()
                        }
                      }}
                    />
                    <GameButton size="sm" variant="secondary" onClick={saveCallsign}>SAVE</GameButton>
                  </div>
                  <p className="settings-hint">2-16 characters. Letters, numbers, underscores and dashes. Shown on your dossier and results.</p>
                </div>

                <div className="settings-field">
                  <span className="settings-label">Default language core</span>
                  <div className="settings-language-grid">
                    {LANGUAGES.map((language) => (
                      <button
                        key={language.id}
                        className={`settings-language ${profile.language === language.id ? 'is-active' : ''}`}
                        style={{ '--lang-accent': language.accent } as CSSProperties}
                        onClick={() => {
                          setLanguage(language.id as LanguageId)
                          flash(`${language.name.toUpperCase()} CORE SELECTED`)
                        }}
                      >
                        <span>{language.short}</span>
                        <strong>{language.name}</strong>
                        <small>{language.extension}</small>
                      </button>
                    ))}
                  </div>
                  <p className="settings-hint">Campaign progress is shared. Challenges regenerate in the selected syntax on the next run.</p>
                </div>

                <div className="settings-field">
                  <span className="settings-label">Difficulty</span>
                  <div className="difficulty-grid">
                    {DIFFICULTY.map((entry) => (
                      <button
                        key={entry.id}
                        className={`difficulty-option ${settings.difficulty === entry.id ? 'is-active' : ''}`}
                        onClick={() => {
                          patch({ difficulty: entry.id })
                          flash(`DIFFICULTY SET // ${entry.name.toUpperCase()}`)
                        }}
                      >
                        <span className="difficulty-option__mark">{settings.difficulty === entry.id ? <CheckIcon size={13} /> : null}</span>
                        <strong>{entry.name}</strong>
                        <small>{entry.description}</small>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="settings-field">
                  <span className="settings-label">Interface scale</span>
                  <div className="segmented">
                    {FONT_SCALES.map((entry) => (
                      <button
                        key={entry.value}
                        className={settings.fontScale === entry.value ? 'is-active' : ''}
                        onClick={() => patch({ fontScale: entry.value })}
                      >
                        {entry.label}
                      </button>
                    ))}
                  </div>
                  <p className="settings-hint">Scales the entire terminal. Combat targets scale with the interface.</p>
                </div>
              </div>
            </section>

            <section className="panel settings-panel">
              <PanelHeader eyebrow="Audio bus" title="Sound" right={<GameButton size="sm" variant="ghost" icon={<SoundIcon size={13} />} onClick={testAudio}>TEST</GameButton>} />
              <div className="settings-panel__body">
                <VolumeRow
                  label="Master volume"
                  description="Global output ceiling."
                  value={settings.masterVolume}
                  onChange={(value) => patch({ masterVolume: value })}
                />
                <VolumeRow
                  label="Music"
                  description="Low drone and pulse bed."
                  value={settings.musicVolume}
                  accent="#7CC7B2"
                  onChange={(value) => patch({ musicVolume: value })}
                />
                <VolumeRow
                  label="Effects"
                  description="Weapons, impacts and alerts."
                  value={settings.sfxVolume}
                  accent="#D8B45A"
                  onChange={(value) => patch({ sfxVolume: value })}
                />
                <Toggle
                  label="Typing feedback"
                  description="Play a short click on every correct keystroke."
                  checked={settings.typingSound}
                  onChange={(value) => patch({ typingSound: value })}
                />
                <div className="settings-note">
                  <SoundIcon size={15} />
                  <span>Audio starts after your first interaction. Browser autoplay rules require it.</span>
                </div>
              </div>
            </section>

            <section className="panel settings-panel">
              <PanelHeader eyebrow="Accessibility and feel" title="Visuals" />
              <div className="settings-panel__body settings-toggles">
                <Toggle
                  label="Reduced motion"
                  description="Disables ambient animation, screen shake and most transitions."
                  checked={settings.reducedMotion}
                  onChange={(value) => patch({ reducedMotion: value, screenShake: value ? false : settings.screenShake })}
                />
                <Toggle
                  label="Screen shake"
                  description="Impact feedback on kills, escapes and boss counters."
                  checked={settings.screenShake}
                  onChange={(value) => patch({ screenShake: value })}
                />
                <Toggle
                  label="CRT scanlines"
                  description="Adds a subtle horizontal scan overlay."
                  checked={settings.crt}
                  onChange={(value) => patch({ crt: value })}
                />
                <Toggle
                  label="High contrast"
                  description="Raises text and border contrast across the terminal."
                  checked={settings.highContrast}
                  onChange={(value) => patch({ highContrast: value })}
                />
                <Toggle
                  label="Auto target"
                  description="Campaign locks the nearest hostile; Words of War locks the closest hostile whose word matches what you type. Turn off for manual target control."
                  checked={settings.autoTarget}
                  onChange={(value) => patch({ autoTarget: value })}
                />
                <Toggle
                  label="Show hints"
                  description="Reveal hints after a mistake or a slow start."
                  checked={settings.showHints}
                  onChange={(value) => patch({ showHints: value })}
                />
                <Toggle
                  label="Pause on focus loss"
                  description="Automatically pauses an active run when the window loses focus."
                  checked={settings.pauseOnBlur}
                  onChange={(value) => patch({ pauseOnBlur: value })}
                />
                <Toggle
                  label="Hitbox debug"
                  description="Outlines the small Words of War collision core. F2 toggles it during an arcade run."
                  checked={settings.debugHitbox}
                  onChange={(value) => patch({ debugHitbox: value })}
                />
              </div>
            </section>

            <section className="panel settings-panel">
              <PanelHeader eyebrow="Input" title="Keyboard protocol" />
              <div className="settings-panel__body">
                <div className="keymap">
                  <div><kbd>ANY KEY</kbd><span>Type the active target. Every correct key fires.</span></div>
                  <div><kbd>TAB</kbd><span>Cycle to the next hostile. Clears partial input.</span></div>
                  <div><kbd>ESC</kbd><span>Pause or resume an active run.</span></div>
                  <div><kbd>ENTER</kbd><span>Deploy from the mission briefing.</span></div>
                  <div><kbd>F2</kbd><span>Toggle the Words of War hitbox overlay.</span></div>
                </div>
                <div className="settings-note">
                  <KeyboardIcon size={15} />
                  <span>DEADCODE is keyboard-first. No mouse input is required during combat.</span>
                </div>
              </div>
            </section>
          </div>

          <aside className="settings-side">
            <section className="panel side-panel">
              <PanelHeader eyebrow="Live preview" title="Target console" />
              <div className="side-panel__body">
                <div className="settings-preview">
                  <span className="eyebrow">FAST TYPING // PYTHON</span>
                  <p>TYPE TO FIRE</p>
                  <div className="settings-preview__target">
                    <span className="is-typed">ret</span><span className="is-current">u</span><span>rn</span>
                  </div>
                  <div className="settings-preview__meta">
                    <span>3/6 CHARS</span>
                    <span>COMBO ×14</span>
                  </div>
                </div>
                <div className="settings-preview__bars">
                  <div><span>INTEGRITY</span><ProgressBar value={78} max={100} thin /></div>
                  <div><span>OVERDRIVE</span><ProgressBar value={42} max={100} thin accent="#D8B45A" /></div>
                </div>
                <p className="side-note" style={{ marginTop: 14, marginBottom: 0 }}>
                  Changes apply immediately and persist to this browser. The preview reflects scale, contrast and motion settings.
                </p>
              </div>
            </section>

            <section className="panel side-panel">
              <PanelHeader eyebrow="Save data" title="Profile control" />
              <div className="side-panel__body">
                <div className="stat-line"><span>SAVE KEY</span><strong className="mono">deadcode.save.v1</strong></div>
                <div className="stat-line"><span>RUNS STORED</span><strong>{profile.sessions.length}/120</strong></div>
                <div className="stat-line"><span>CREATED</span><strong>{new Date(profile.createdAt).toLocaleDateString()}</strong></div>
                <div className="reset-block">
                  <div>
                    <WarningIcon size={16} />
                    <p><strong>Wipe profile</strong>Deletes XP, credits, weapons, upgrades, titles, campaign progress and every session record. This cannot be undone.</p>
                  </div>
                  <GameButton variant="danger" size="sm" onClick={handleReset}>
                    {confirmReset ? 'CONFIRM RESET' : 'RESET PROGRESS'}
                  </GameButton>
                </div>
              </div>
            </section>

            <div className="settings-tip">
              <BoltIcon size={20} />
              <div>
                <span className="eyebrow">Tuning note</span>
                <p>If hostiles feel unfair, lower difficulty before turning off auto target. Speed and damage are tuned together.</p>
              </div>
            </div>

            <div className="settings-tip settings-tip--gold">
              <TargetIcon size={20} />
              <div>
                <span className="eyebrow">Manual</span>
                <p>Open the Field Manual from the main menu or any briefing if you forget a control.</p>
              </div>
            </div>

            <div className="settings-build">
              <TerminalIcon size={14} />
              <span>DEADCODE BUILD 0.1.0</span>
              <span className="settings-build__dot" />
              <span>LOCAL PROFILE</span>
            </div>
          </aside>
        </div>
      </div>

      {notice && <div className={`toast ${notice.includes('WIPE') || notice.includes('CONFIRM') ? 'toast--bad' : 'toast--good'}`}>{notice}</div>}
    </div>
  )
}

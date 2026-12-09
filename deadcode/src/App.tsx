import { useEffect, useState } from 'react'
import type { Boss, GameConfig, Level, ScreenId } from './types'
import { useGame } from './state/GameProvider'
import { DISTRICT_BY_ID } from './data/districts'
import { BOSS_BY_ID } from './data/bosses'
import { firstIncompleteLevel, LEVELS } from './data/levels'
import { buildQuickplay } from './engine/quickplay'
import { audio } from './engine/audio'
import { MainMenu } from './screens/MainMenu'
import { Campaign } from './screens/Campaign'
import { GameScreen } from './screens/GameScreen'
import { ArcadeMenu } from './screens/ArcadeMenu'
import { ArcadeGame } from './screens/ArcadeGame'
import { Practice } from './screens/Practice'
import { BossSelect } from './screens/BossSelect'
import { Arsenal } from './screens/Arsenal'
import { Statistics } from './screens/Statistics'
import { SettingsScreen } from './screens/Settings'
import { FieldManualModal } from './components/FieldManual'
import { useIsMobile } from './hooks/useIsMobile'

// Phones only run the English-vocabulary arcade. The campaign, practice and
// boss screens assume a physical keyboard and a wide arena.
const MOBILE_SCREENS: ScreenId[] = ['arcade', 'arcade-game', 'stats', 'settings']

const SCREEN_TITLES: Record<ScreenId, string> = {
  menu: 'DEADCODE // Type or Die',
  campaign: 'DEADCODE // Campaign',
  game: 'DEADCODE // Combat',
  arcade: 'DEADCODE // Words of War',
  'arcade-game': 'DEADCODE // Words of War — Combat',
  practice: 'DEADCODE // Coding Practice',
  bosses: 'DEADCODE // Boss Challenges',
  arsenal: 'DEADCODE // Arsenal',
  stats: 'DEADCODE // Statistics',
  settings: 'DEADCODE // Settings',
}

export default function App() {
  const { profile, markTutorialSeen } = useGame()
  const mobile = useIsMobile()
  const [screen, setScreen] = useState<ScreenId>(() => (mobile ? 'arcade' : 'menu'))
  const [config, setConfig] = useState<GameConfig | null>(null)
  const [gameKey, setGameKey] = useState(0)
  const [manualOpen, setManualOpen] = useState(false)
  const [firstRunManual, setFirstRunManual] = useState(false)

  const settings = profile.settings
  // A phone can never land on the keyboard-only screens, even if an old link
  // or a stray navigation sets one.
  const resolvedScreen = mobile && !MOBILE_SCREENS.includes(screen) ? 'arcade' : screen

  useEffect(() => {
    document.body.classList.toggle('is-mobile', mobile)
    return () => document.body.classList.remove('is-mobile')
  }, [mobile])

  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--ui-zoom', String(settings.fontScale))
    document.body.classList.toggle('reduced-motion', settings.reducedMotion)
    document.body.classList.toggle('crt', settings.crt)
    document.body.classList.toggle('high-contrast', settings.highContrast)
    audio.setSettings({
      masterVolume: settings.masterVolume,
      musicVolume: settings.musicVolume,
      sfxVolume: settings.sfxVolume,
      typingSound: settings.typingSound,
    })
  }, [settings])

  useEffect(() => {
    document.title = SCREEN_TITLES[resolvedScreen]
  }, [resolvedScreen])

  useEffect(() => {
    if (mobile || profile.tutorialSeen || profile.sessions.length > 0) return
    setFirstRunManual(true)
    setManualOpen(true)
  }, [mobile, profile.tutorialSeen, profile.sessions.length])

  const openManual = () => {
    setFirstRunManual(false)
    setManualOpen(true)
  }

  const closeManual = () => {
    setManualOpen(false)
    if (firstRunManual) {
      markTutorialSeen()
      setFirstRunManual(false)
    }
  }

  const launch = (next: GameConfig) => {
    setConfig(next)
    setGameKey((key) => key + 1)
    setScreen('game')
  }

  const launchLevel = (level: Level) => {
    launch({
      mode: 'campaign',
      language: profile.language,
      level,
      district: DISTRICT_BY_ID[level.districtId],
      boss: level.bossId ? BOSS_BY_ID[level.bossId] : undefined,
    })
  }

  const launchBoss = (boss: Boss) => {
    launch({
      mode: 'boss',
      language: profile.language,
      boss,
      district: DISTRICT_BY_ID[boss.districtId],
    })
  }

  const continueCampaign = () => {
    if (profile.completedLevels.length >= LEVELS.length) {
      setScreen('campaign')
      return
    }
    const next = firstIncompleteLevel(profile.completedLevels)
    if (next) launchLevel(next)
    else setScreen('campaign')
  }

  const launchQuickplay = () => {
    const quickplay = buildQuickplay(profile.language)
    launch({
      mode: 'quickplay',
      language: profile.language,
      level: quickplay.level,
      district: quickplay.district,
    })
  }

  const launchSurvival = () => {
    launch({
      mode: 'survival',
      language: profile.language,
      district: DISTRICT_BY_ID.rust,
    })
  }

  const launchArcade = () => {
    audio.unlock()
    setScreen('arcade-game')
  }

  const exitGame = () => {
    if (!config) {
      setScreen('menu')
      return
    }
    if (config.mode === 'boss') setScreen('bosses')
    else if (config.mode === 'campaign') setScreen('campaign')
    else setScreen('menu')
  }

  return (
    <div className="app">
      <div className="app__screen" key={resolvedScreen}>
        {resolvedScreen === 'menu' && (
          <MainMenu
            onNavigate={setScreen}
            onContinue={continueCampaign}
            onQuickplay={launchQuickplay}
            onSurvival={launchSurvival}
            onArcade={() => setScreen('arcade')}
            onOpenManual={openManual}
          />
        )}

        {resolvedScreen === 'campaign' && (
          <Campaign onBack={() => setScreen('menu')} onLaunch={launchLevel} />
        )}

        {resolvedScreen === 'game' && config && (
          <GameScreen
            key={gameKey}
            config={config}
            onExit={exitGame}
            onCampaign={() => setScreen('campaign')}
            onMenu={() => setScreen('menu')}
            onLaunch={launch}
          />
        )}

        {resolvedScreen === 'arcade' && (
          <ArcadeMenu
            mobile={mobile}
            onBack={() => setScreen(mobile ? 'arcade' : 'menu')}
            onStart={launchArcade}
            onStats={() => setScreen('stats')}
          />
        )}

        {resolvedScreen === 'arcade-game' && (
          <ArcadeGame
            mobile={mobile}
            onArcade={() => setScreen('arcade')}
            onStats={() => setScreen('stats')}
            onMenu={() => setScreen(mobile ? 'arcade' : 'menu')}
          />
        )}

        {resolvedScreen === 'practice' && <Practice onBack={() => setScreen('menu')} />}

        {resolvedScreen === 'bosses' && <BossSelect onBack={() => setScreen('menu')} onLaunch={launchBoss} />}

        {resolvedScreen === 'arsenal' && <Arsenal onBack={() => setScreen('menu')} />}

        {resolvedScreen === 'stats' && (
          <Statistics
            mobile={mobile}
            onBack={() => setScreen(mobile ? 'arcade' : 'menu')}
            onPractice={() => setScreen(mobile ? 'arcade' : 'practice')}
            onCampaign={() => setScreen(mobile ? 'arcade' : 'campaign')}
            onArcade={() => setScreen('arcade')}
          />
        )}

        {resolvedScreen === 'settings' && (
          <SettingsScreen onBack={() => setScreen(mobile ? 'arcade' : 'menu')} />
        )}
      </div>

      {manualOpen && <FieldManualModal onClose={closeManual} />}
    </div>
  )
}

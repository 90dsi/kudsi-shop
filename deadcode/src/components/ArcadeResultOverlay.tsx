import type { RunResult } from '../types'
import { GameButton } from './UI'
import { ArrowIcon, BoltIcon, ChartIcon, CrosshairIcon, SkullIcon, TrophyIcon } from './Icons'
import { formatDuration } from '../engine/progression'

interface ArcadeResultOverlayProps {
  mobile?: boolean
  result: RunResult
  bestWave: number
  bestScore: number
  onRetry: () => void
  onArcade: () => void
  onStats: () => void
  onMenu: () => void
}

export function ArcadeResultOverlay({
  mobile = false,
  result,
  bestWave,
  bestScore,
  onRetry,
  onArcade,
  onStats,
  onMenu,
}: ArcadeResultOverlayProps) {
  const newBestScore = result.score > bestScore
  const newBestWave = (result.wave ?? 0) > bestWave
  return (
    <div className="result-overlay arcade-result" role="dialog" aria-modal="true" aria-label="Words of War run ended">
      <div className="result-card result-card--loss arcade-result__card">
        <div className="result-card__top">
          <div>
            <span className="eyebrow">WORDS OF WAR // RUN TERMINATED</span>
            <h2>{newBestScore || newBestWave ? 'NEW RECORD' : 'GAME OVER'}</h2>
            <p>
              The line broke at wave {result.wave ?? 0}. {newBestScore || newBestWave
                ? 'The board has your name on it. Now go higher.'
                : 'Every wave is a score. Every score is a reason to run it back.'}
            </p>
          </div>
          <div className="result-emblem result-emblem--loss">
            <SkullIcon size={30} />
          </div>
        </div>

        <div className="arcade-result__score">
          <span className="eyebrow">Final score</span>
          <strong>{result.score.toLocaleString('en-US')}</strong>
          {(newBestScore || newBestWave) && (
            <span className="arcade-result__record">
              <TrophyIcon size={13} /> {newBestScore ? 'SCORE RECORD' : 'WAVE RECORD'}
            </span>
          )}
        </div>

        <div className="result-metrics arcade-result__metrics">
          <div>
            <span>FINAL WAVE</span>
            <strong className="gold">{String(result.wave ?? 0).padStart(2, '0')}</strong>
          </div>
          <div>
            <span>ENEMIES</span>
            <strong>{result.kills}</strong>
          </div>
          <div>
            <span>BOSSES</span>
            <strong>{result.bosses ?? 0}</strong>
          </div>
          <div>
            <span>MAX COMBO</span>
            <strong>{result.maxCombo}</strong>
          </div>
          <div>
            <span>WPM</span>
            <strong>{result.wpm.toFixed(1)}</strong>
          </div>
          <div>
            <span>ACCURACY</span>
            <strong className={result.accuracy >= 95 ? 'green' : result.accuracy < 80 ? 'error' : ''}>
              {result.accuracy.toFixed(1)}%
            </strong>
          </div>
          <div>
            <span>TIME</span>
            <strong>{formatDuration(result.durationMs)}</strong>
          </div>
          <div>
            <span>MISTAKES</span>
            <strong className={result.mistakes > 0 ? 'gold' : 'green'}>{result.mistakes}</strong>
          </div>
        </div>

        <div className="result-rewards">
          <div className="result-reward">
            <span className="eyebrow">Experience</span>
            <strong>+{result.xp.toLocaleString('en-US')} XP</strong>
          </div>
          <div className="result-reward">
            <span className="eyebrow">Credits</span>
            <strong className="gold">+{result.credits.toLocaleString('en-US')} CR</strong>
          </div>
          {result.rankUp && (
            <div className="result-reward result-reward--rank">
              <TrophyIcon size={14} />
              <span>RANK UP // {result.previousRank} → {(result.previousRank ?? 1) + 1}</span>
            </div>
          )}
        </div>

        <div className="result-actions">
          <GameButton variant="primary" icon={<CrosshairIcon size={15} />} onClick={onRetry}>
            RETRY
          </GameButton>
          <GameButton variant="ghost" icon={<ArrowIcon size={14} />} onClick={onArcade}>
            ARCADE MENU
          </GameButton>
          <GameButton variant="ghost" icon={<ChartIcon size={14} />} onClick={onStats}>
            STATISTICS
          </GameButton>
          {!mobile && (
            <GameButton variant="ghost" icon={<BoltIcon size={14} />} onClick={onMenu}>
              MAIN MENU
            </GameButton>
          )}
        </div>
        <p className="arcade-result__hint">
          {mobile
            ? 'TAP RETRY TO RUN IT BACK'
            : <>PRESS <kbd>R</kbd> TO RETRY // <kbd>ESC</kbd> FOR ARCADE MENU</>}
        </p>
      </div>
    </div>
  )
}

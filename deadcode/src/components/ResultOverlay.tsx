import type { RunResult } from '../types'
import { GameButton } from './UI'
import { ArrowIcon, BoltIcon, CrosshairIcon, PlayIcon, SkullIcon, StarIcon, TrophyIcon } from './Icons'
import { formatDuration } from '../engine/progression'

interface ResultOverlayProps {
  result: RunResult
  nextLabel?: string
  onReplay: () => void
  onNext?: () => void
  onCampaign: () => void
  onMenu: () => void
}

export function ResultOverlay({ result, nextLabel, onReplay, onNext, onCampaign, onMenu }: ResultOverlayProps) {
  const success = result.won
  const breach = !success && result.failure === 'breach'
  return (
    <div className="result-overlay" role="dialog" aria-modal="true" aria-label={success ? 'Mission complete' : 'Run failed'}>
      <div className={`result-card ${success ? 'result-card--win' : 'result-card--loss'}`}>
        <div className="result-card__top">
          <div>
            <span className="eyebrow">
              {success ? 'CONTRACT COMPLETE // DEBRIEF' : breach ? 'CONTRACT FAILED // BREACH' : 'SIGNAL LOST // DEBRIEF'}
            </span>
            <h2>{success ? result.label : breach ? 'LINE BREACHED' : 'FLATLINE'}</h2>
            <p>
              {success
                ? result.mode === 'survival'
                  ? `You held the line for ${formatDuration(result.durationMs)}.`
                  : 'The wasteland remembers. Your name is still on the board.'
                : breach
                  ? 'Too many hostiles slipped through. A contract only counts when the arena is actually cleared.'
                  : 'The wasteland does not forgive hesitation. The next run is already loading.'}
            </p>
          </div>
          <div className={`result-emblem ${success ? '' : 'result-emblem--loss'}`}>
            {success ? <TrophyIcon size={30} /> : <SkullIcon size={30} />}
          </div>
        </div>

        {success && result.mode !== 'survival' && (
          <div className="result-stars">
            {[1, 2, 3].map((star) => (
              <StarIcon
                key={star}
                size={30}
                filled={star <= result.stars}
                className={star <= result.stars ? 'star--filled' : ''}
              />
            ))}
            <span>{result.stars === 3 ? 'FLAWLESS CONTRACT' : result.stars === 2 ? 'CLEAN EXECUTION' : 'CONTRACT CLEARED'}</span>
          </div>
        )}

        <div className="result-metrics">
          <div>
            <span>WPM</span>
            <strong>{result.wpm.toFixed(1)}</strong>
          </div>
          <div>
            <span>ACCURACY</span>
            <strong className={result.accuracy >= 95 ? 'green' : result.accuracy < 80 ? 'error' : ''}>{result.accuracy.toFixed(1)}%</strong>
          </div>
          <div>
            <span>MAX COMBO</span>
            <strong>{result.maxCombo}</strong>
          </div>
          <div>
            <span>MISTAKES</span>
            <strong className={result.mistakes > 0 ? 'gold' : 'green'}>{result.mistakes}</strong>
          </div>
          <div>
            <span>KILLS</span>
            <strong>{result.kills}</strong>
          </div>
          <div>
            <span>TIME</span>
            <strong>{formatDuration(result.durationMs)}</strong>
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
          {result.newBestWpm && (
            <div className="result-reward result-reward--note">
              <BoltIcon size={14} />
              <span>NEW PERSONAL BEST</span>
            </div>
          )}
          {result.rankUp && (
            <div className="result-reward result-reward--rank">
              <TrophyIcon size={14} />
              <span>RANK UP // {result.previousRank} → {(result.previousRank ?? 1) + 1}</span>
            </div>
          )}
        </div>

        <div className="result-actions">
          {success && onNext && (
            <GameButton variant="primary" icon={<ArrowIcon size={15} />} onClick={onNext}>
              NEXT: {nextLabel}
            </GameButton>
          )}
          {!success && (
            <GameButton variant="primary" icon={<CrosshairIcon size={15} />} onClick={onReplay}>
              REDEPLOY
            </GameButton>
          )}
          {success && (
            <GameButton variant="ghost" icon={<PlayIcon size={13} />} onClick={onReplay}>
              REPLAY
            </GameButton>
          )}
          <GameButton variant="ghost" onClick={onCampaign}>
            CAMPAIGN
          </GameButton>
          <GameButton variant="ghost" onClick={onMenu}>
            MAIN MENU
          </GameButton>
        </div>
      </div>
    </div>
  )
}

// src/oracleshift.ts — Core Fusion Engine
// Combines all three signals into a MispriceResult.

import { getInjurySignal } from './injuryWatcher'
import { getSentimentSignal } from './sentimentParser'
import { getChokeSignal } from './chokePatternScorer'
import { getAdvancedStatsSignal } from './advancedStatsScorer'
import { MarketOdds, MispriceResult } from './types'

export const TRADE_THRESHOLD = 60 // misprice score above this triggers a signal

export async function analyseMarket(market: MarketOdds, teamName: string): Promise<MispriceResult> {
  // Fetch all signals in parallel
  const [injury, sentiment, choke] = await Promise.all([
    getInjurySignal(teamName),
    getSentimentSignal(teamName),
    Promise.resolve(getChokeSignal(teamName))
  ])

  const impliedOdds = teamName === market.teamA ? market.oddsA : market.oddsB
  const signalD = getAdvancedStatsSignal(teamName, impliedOdds)

  let mispriceScore = 0

  // SIGNAL A: Injury (0–40 points)
  // Star player out or questionable in last 90 min = strongest signal
  if (injury.found) {
    if (injury.status === 'out') {
      mispriceScore += injury.impact * 4.5     // max 40.5 for impact 9
    } else if (injury.status === 'questionable') {
      mispriceScore += injury.impact * 2.5     // max 22.5 for impact 9
    } else if (injury.status === 'probable') {
      mispriceScore += injury.impact * 0.5     // max 4.5
    }
    mispriceScore = Math.min(mispriceScore, 40) // cap at 40
  }

  // SIGNAL B: Sentiment drift (0–30 points)
  // Large negative drift = crowd turning bearish faster than market
  const absDrift = Math.abs(sentiment.driftLast2h)
  const sentimentPoints = Math.min(absDrift * 0.3, 30)
  mispriceScore += sentimentPoints

  // SIGNAL C: Choke pattern (0–30 points)
  if (choke.meaningful) {
    const chokePoints = Math.min((choke.chokeRate - 0.5) * 60, 30)
    mispriceScore += chokePoints
  }

  // SIGNAL D: Advanced Stats (0-10 points)
  if (signalD.isUndervalued || signalD.isOvervalued) {
    mispriceScore += 10
  }

  // DIVERGENCE DETECTION: Compare priceTrend vs sentimentDrift
  let divergenceDetected = false
  if (market.priceTrend !== undefined && sentiment.driftLast2h !== 0) {
    // If odds are dropping (< -0.01) but sentiment is rising (> 5)
    // Or if odds are rising (> 0.01) but sentiment is dropping (< -5)
    const priceDown = market.priceTrend < -0.01
    const priceUp = market.priceTrend > 0.01
    const sentimentUp = sentiment.driftLast2h > 5
    const sentimentDown = sentiment.driftLast2h < -5

    if ((priceDown && sentimentUp) || (priceUp && sentimentDown)) {
      divergenceDetected = true
      mispriceScore += 15
    }
  }

  mispriceScore = Math.round(Math.min(mispriceScore, 100))
  const confidence = mispriceScore / 100

  // Direction: bearish signals point to UNDER (team will underperform odds)
  const bearishCount = [
    injury.found && (injury.status === 'out' || injury.status === 'questionable'),
    sentiment.score < -15 || sentiment.driftLast2h < -10,
    choke.meaningful,
    signalD.isOvervalued
  ].filter(Boolean).length

  const direction: 'UNDER' | 'OVER' | 'NEUTRAL' =
    bearishCount >= 2 ? 'UNDER' :
    bearishCount === 0 && mispriceScore > 50 ? 'OVER' :
    'NEUTRAL'

  // Build rationale string
  const parts: string[] = []
  if (injury.found) {
    parts.push(`${injury.player} listed as ${injury.status} (impact ${injury.impact}/10)`)
  }
  if (sentiment.sampleSize > 0) {
    const drift = sentiment.driftLast2h !== 0
      ? ` | drift ${sentiment.driftLast2h > 0 ? '+' : ''}${Math.round(sentiment.driftLast2h)}pts in ~2h`
      : ''
    parts.push(`Reddit sentiment: ${Math.round(sentiment.score)}/100 (${sentiment.sampleSize} posts${drift})`)
  }
  if (choke.meaningful) {
    parts.push(`Historical ATS: ${choke.atsRecord} when favored - choke rate ${Math.round(choke.chokeRate * 100)}%`)
  }
  if (signalD.isUndervalued) {
    parts.push(`Undervalued: Elite Net Rating (+${signalD.netRating}) but priced as underdog`)
  } else if (signalD.isOvervalued) {
    parts.push(`Overvalued: Poor Net Rating (+${signalD.netRating}) but priced as favorite`)
  }
  if (divergenceDetected) {
    parts.push(`Divergence Alert: Price trend (${market.priceTrend ? market.priceTrend * 100 : 0}%) opposes sentiment drift`)
  }

  const oddsDisplay = teamName === market.teamA
    ? Math.round(market.oddsA * 100)
    : Math.round(market.oddsB * 100)

  const rationale = parts.length > 0
    ? `${teamName} at ${oddsDisplay}% on market. ${parts.join('. ')}.`
    : `${teamName} at ${oddsDisplay}% on market. No strong signals detected.`

  return {
    team: teamName,
    marketId: market.marketId,
    currentOdds: impliedOdds,
    mispriceScore,
    confidence,
    direction,
    rationale,
    signals: { injury, sentiment, choke, signalD },
    timestamp: new Date(),
    shouldTrade: mispriceScore >= TRADE_THRESHOLD,
    divergenceDetected
  }
}

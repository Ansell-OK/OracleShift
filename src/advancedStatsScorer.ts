// src/advancedStatsScorer.ts — Signal D: Advanced Stats Scorer
// Uses a static lookup table of true Net Ratings to find undervalued teams.

import { AdvancedStatsSignal } from './types'

// Static lookup table of Net Ratings (Point Differential per 100 possessions)
// Positive is better. Elite is > 5.0.
const ADVANCED_STATS_TABLE: Record<string, { netRating: number; offensiveRating: number; defensiveRating: number }> = {
  'Celtics':      { netRating: 11.7, offensiveRating: 122.2, defensiveRating: 110.5 },
  'Thunder':      { netRating: 7.3,  offensiveRating: 118.3, defensiveRating: 111.0 },
  'Timberwolves': { netRating: 6.4,  offensiveRating: 114.6, defensiveRating: 108.2 },
  'Knicks':       { netRating: 4.9,  offensiveRating: 117.3, defensiveRating: 112.4 },
  'Nuggets':      { netRating: 5.3,  offensiveRating: 117.8, defensiveRating: 112.5 },
  'Spurs':        { netRating: 2.1,  offensiveRating: 112.1, defensiveRating: 110.0 },
  'Pacers':       { netRating: 3.1,  offensiveRating: 120.5, defensiveRating: 117.4 },
  'Cavaliers':    { netRating: 2.3,  offensiveRating: 114.7, defensiveRating: 112.4 },
  'Lakers':       { netRating: 0.6,  offensiveRating: 115.4, defensiveRating: 114.8 },
  'Heat':         { netRating: 1.2,  offensiveRating: 113.3, defensiveRating: 112.1 },
  'Warriors':     { netRating: 2.6,  offensiveRating: 116.9, defensiveRating: 114.3 },
}

export function getAdvancedStatsSignal(teamName: string, impliedOdds: number): AdvancedStatsSignal {
  let entry = ADVANCED_STATS_TABLE[teamName]

  if (!entry) {
    const key = Object.keys(ADVANCED_STATS_TABLE).find((k) =>
      teamName.toLowerCase().includes(k.toLowerCase()) ||
      k.toLowerCase().includes(teamName.toLowerCase())
    )
    if (key) entry = ADVANCED_STATS_TABLE[key]
  }

  if (entry) {
    // A team is highly undervalued if they have an elite Net Rating (>4.0) but are the underdog (odds < 0.5)
    const isUndervalued = entry.netRating >= 4.0 && impliedOdds < 0.5
    
    // Conversely, a team is overvalued if they have a low Net Rating (<2.0) but are the favorite (odds >= 0.5)
    const isOvervalued = entry.netRating < 2.0 && impliedOdds >= 0.5

    return {
      team: teamName,
      netRating: entry.netRating,
      isUndervalued,
      isOvervalued
    }
  }

  return {
    team: teamName,
    netRating: 0,
    isUndervalued: false,
    isOvervalued: false
  }
}

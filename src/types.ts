// src/types.ts — OracleShift shared interfaces
// Build this file first. Every other file imports from it.

// A team's current market odds on the prediction market
export interface MarketOdds {
  marketId: string
  teamA: string
  teamB: string
  oddsA: number          // implied probability 0–1 (e.g. 0.68)
  oddsB: number          // implied probability 0–1 (e.g. 0.32)
  priceTrend?: number    // 24h price trend (e.g. +0.03 = +3%)
  seriesGame: number     // which game in the series (1–7)
  lastUpdated: Date
}

// Result of scanning the injury RSS feed for one team
export interface InjurySignal {
  found: boolean
  player: string
  team: string
  status: 'out' | 'questionable' | 'probable' | 'none'
  impact: number         // 0–10; star player = 8–9, bench = 2–3
  detectedAt: Date
}

// Result of scoring Reddit r/nba sentiment for one team
export interface SentimentSignal {
  team: string
  score: number          // -100 to +100 (negative = bearish crowd)
  driftLast2h: number    // change from stored baseline
  sampleSize: number     // number of posts scored
  fetchedAt: Date
}

// Result of checking historical ATS choke patterns
export interface ChokeSignal {
  team: string
  atsRecord: string      // e.g. "3-8"
  chokeRate: number      // 0–1; above 0.55 is meaningful
  context: string        // human-readable scenario description
  meaningful: boolean    // true if chokeRate > 0.55
}

// Result of checking advanced metrics
export interface AdvancedStatsSignal {
  team: string
  netRating: number
  isUndervalued: boolean
  isOvervalued: boolean
}

// Final output for a single team/market analysis
export interface MispriceResult {
  marketId: string
  team: string
  currentOdds: number
  mispriceScore: number      // 0–100
  confidence: number         // 0–1
  direction: 'UNDER' | 'OVER' | 'NEUTRAL'
  rationale: string          // plain-English explanation
  signals: {
    injury: InjurySignal
    sentiment: SentimentSignal
    choke: ChokeSignal
    signalD: AdvancedStatsSignal
  }
  timestamp: Date
  shouldTrade: boolean       // true if mispriceScore > THRESHOLD
  divergenceDetected: boolean
}

// Simulated trade log entry
export interface TradeLog {
  runId: string
  cycleNumber: number
  timestamp: string
  results: MispriceResult[]
  tradesSignalled: number
}

// Paper Trading Interfaces
export interface Position {
  id: string
  marketId: string
  team: string
  buyOdds: number
  shares: number
  costBasis: number
  timestamp: string
}

export interface Portfolio {
  balance: number
  positions: Position[]
  totalValue: number
}

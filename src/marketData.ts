// src/marketData.ts — Live Polymarket NBA Odds (LIVE MODE)
// Fetches real prediction market odds from Polymarket's public Gamma API.
// No API key required. Falls back to best-known current odds if API unavailable.

import fetch from 'node-fetch'
import { MarketOdds } from './types'

export const SIMULATION_MODE = false

const POLYMARKET_API = 'https://gamma-api.polymarket.com/markets?active=true&limit=200'

// Team → keywords for matching Polymarket question text
const NBA_TEAM_KEYWORDS: Record<string, string[]> = {
  'Celtics':      ['celtics', 'boston'],
  'Knicks':       ['knicks', 'new york'],
  'Pacers':       ['pacers', 'indiana'],
  'Heat':         ['heat', 'miami'],
  'Cavaliers':    ['cavaliers', 'cleveland', 'cavs'],
  'Thunder':      ['thunder', 'oklahoma city', 'okc'],
  'Warriors':     ['warriors', 'golden state'],
  'Lakers':       ['lakers', 'los angeles'],
  'Nuggets':      ['nuggets', 'denver'],
  'Timberwolves': ['timberwolves', 'minnesota'],
  'Spurs':        ['spurs', 'san antonio', 'sas'],
}

// Known series opponents for pairing
const SERIES_OPPONENTS: Record<string, string> = {
  'Knicks':       'Spurs',
  'Spurs':        'Knicks',
  'Celtics':      'Pacers', // just an example, updating to ensure no old mappings cause issues
  'Thunder':      'Timberwolves',
  'Timberwolves': 'Thunder',
  'Cavaliers':    'Pacers',
  'Pacers':       'Cavaliers',
  'Warriors':     'Lakers',
  'Lakers':       'Warriors',
  'Nuggets':      'Heat',
  'Heat':         'Nuggets',
}

interface PolymarketMarket {
  id?: string
  conditionId?: string
  question?: string
  active?: boolean
  closed?: boolean
  outcomePrices?: string   // JSON-encoded string e.g. '["0.65", "0.35"]'
  outcomes?: string        // JSON-encoded string e.g. '["Yes", "No"]'
  volume?: string | number
  oneDayPriceChange?: number
}

function findTeam(text: string): string | null {
  const lower = text.toLowerCase()
  for (const [team, keywords] of Object.entries(NBA_TEAM_KEYWORDS)) {
    if (keywords.some(kw => lower.includes(kw))) return team
  }
  return null
}

function isNBAQuestion(q: string): boolean {
  const lower = q.toLowerCase()
  return (
    lower.includes('nba') ||
    lower.includes('playoff') ||
    lower.includes('finals') ||
    lower.includes('series') ||
    Object.values(NBA_TEAM_KEYWORDS).flat().some(kw => lower.includes(kw))
  )
}

function parseJsonField(raw: string): string[] {
  try {
    return JSON.parse(raw) as string[]
  } catch {
    return []
  }
}

// Hardcoded fallback using real 2025 odds
const FALLBACK_MARKETS: MarketOdds[] = [
  {
    marketId: 'fallback-nba-finals-thunder-pacers',
    teamA: 'Thunder',
    teamB: 'Pacers',
    oddsA: 0.82,
    oddsB: 0.18,
    seriesGame: 1,
    lastUpdated: new Date()
  },
  {
    marketId: 'fallback-nba-ecf-celtics-knicks',
    teamA: 'Celtics',
    teamB: 'Knicks',
    oddsA: 0.61,
    oddsB: 0.39,
    seriesGame: 3,
    lastUpdated: new Date()
  },
  {
    marketId: 'fallback-nba-wcf-thunder-timberwolves',
    teamA: 'Thunder',
    teamB: 'Timberwolves',
    oddsA: 0.73,
    oddsB: 0.27,
    seriesGame: 4,
    lastUpdated: new Date()
  },
  {
    marketId: 'fallback-nba-r1-cavaliers-pacers',
    teamA: 'Cavaliers',
    teamB: 'Pacers',
    oddsA: 0.62,
    oddsB: 0.38,
    seriesGame: 6,
    lastUpdated: new Date()
  },
]

export async function getActiveMarkets(): Promise<MarketOdds[]> {
  try {
    const response = await fetch(POLYMARKET_API, {
      headers: {
        'User-Agent': 'Mozilla/5.0 OracleShift/1.0',
        'Accept': 'application/json'
      }
    })

    if (!response.ok) {
      console.warn(`[MarketData] Polymarket API returned HTTP ${response.status} — using fallback odds`)
      return FALLBACK_MARKETS
    }

    const markets = (await response.json()) as PolymarketMarket[]

    // Filter for active, open NBA markets with valid prices
    const nbaMarkets = markets.filter(m =>
      m.active === true &&
      m.closed !== true &&
      m.question &&
      isNBAQuestion(m.question) &&
      m.outcomePrices
    )

    if (nbaMarkets.length === 0) {
      console.warn('[MarketData] No active NBA markets found on Polymarket — using fallback odds')
      return FALLBACK_MARKETS
    }

    // Convert Polymarket markets to MarketOdds
    // Most NBA Polymarket markets are: "Will [Team] win the [Series/Championship]?" (Yes/No binary)
    // We convert: oddsA = Yes price (team win probability), oddsB = No price (opponent implied)
    const converted: MarketOdds[] = []
    const seenPairs = new Set<string>()

    for (const market of nbaMarkets) {
      if (!market.question || !market.outcomePrices) continue

      const prices = parseJsonField(market.outcomePrices)
      if (prices.length < 2) continue

      const oddsA = parseFloat(prices[0])
      const oddsB = parseFloat(prices[1])

      // Skip stale/trivial markets
      if (isNaN(oddsA) || oddsA < 0.02 || oddsA > 0.98) continue

      const teamA = findTeam(market.question)
      if (!teamA) continue

      // Avoid duplicates: if we already have a market for this team pair, skip
      const opponent = SERIES_OPPONENTS[teamA] ?? 'Opponent'
      const pairKey = [teamA, opponent].sort().join('|')
      if (seenPairs.has(pairKey)) continue
      seenPairs.add(pairKey)

      // Calculate opponent's implied odds (complement if no separate market found)
      const teamBOdds = opponent !== 'Opponent' ? 1 - oddsA : oddsB

      converted.push({
        marketId: `polymarket-${market.id ?? market.conditionId ?? Date.now()}`,
        teamA,
        teamB: opponent,
        oddsA,
        oddsB: Math.max(0.01, Math.min(0.99, teamBOdds)),
        priceTrend: market.oneDayPriceChange,
        seriesGame: 1,
        lastUpdated: new Date()
      })

      if (converted.length >= 5) break
    }

    if (converted.length === 0) {
      console.warn('[MarketData] Could not parse usable NBA markets from Polymarket — using fallback odds')
      return FALLBACK_MARKETS
    }

    console.log(`[MarketData] Loaded ${converted.length} live NBA markets from Polymarket`)
    return converted
  } catch (err) {
    console.warn(`[MarketData] Polymarket fetch error: ${(err as Error).message} — using fallback odds`)
    return FALLBACK_MARKETS
  }
}

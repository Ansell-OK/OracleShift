// src/injuryWatcher.ts — Signal A: ESPN Injuries JSON API (LIVE)
// Primary: ESPN flat injuries endpoint
// Fallback: ESPN NBA news endpoint (injury keywords in headlines)

import fetch from 'node-fetch'
import { InjurySignal } from './types'

const ESPN_INJURIES_URL = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries'
const ESPN_NEWS_URL = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?limit=50'
const RECENCY_WINDOW_MS = 90 * 60 * 1000 // 90 minutes

const STAR_PLAYERS: string[] = [
  'LeBron', 'Curry', 'Giannis', 'Durant', 'Jokic', 'Embiid',
  'Tatum', 'Luka', 'Mitchell', 'Brunson', 'Fox', 'Booker',
  'SGA', 'Kawhi', 'Butler'
]

const TEAM_ABBREVIATIONS: Record<string, string[]> = {
  'Celtics':      ['BOS', 'boston celtics', 'celtics'],
  'Knicks':       ['NYK', 'new york knicks', 'knicks'],
  'Pacers':       ['IND', 'indiana pacers', 'pacers'],
  'Heat':         ['MIA', 'miami heat', 'heat'],
  'Cavaliers':    ['CLE', 'cleveland cavaliers', 'cavaliers', 'cavs'],
  'Thunder':      ['OKC', 'oklahoma city thunder', 'thunder'],
  'Warriors':     ['GSW', 'golden state warriors', 'warriors'],
  'Lakers':       ['LAL', 'los angeles lakers', 'lakers'],
  'Nuggets':      ['DEN', 'denver nuggets', 'nuggets'],
  'Timberwolves': ['MIN', 'minnesota timberwolves', 'timberwolves', 'wolves'],
}

function normaliseStatus(status: string): InjurySignal['status'] {
  const s = status.toLowerCase().trim()
  if (s.includes('out') || s === 'inactive') return 'out'
  if (s.includes('questionable')) return 'questionable'
  if (s.includes('probable')) return 'probable'
  return 'none'
}

function getImpact(athleteName: string): number {
  const lower = athleteName.toLowerCase()
  for (const star of STAR_PLAYERS) {
    if (lower.includes(star.toLowerCase())) return 8 + Math.round(Math.random())
  }
  return 3 + Math.floor(Math.random() * 3)
}

function teamMatchesName(teamName: string, candidateName: string): boolean {
  const aliases = TEAM_ABBREVIATIONS[teamName] ?? []
  const candidate = candidateName.toLowerCase()
  return (
    aliases.some(alias => candidate.includes(alias.toLowerCase())) ||
    candidate.includes(teamName.toLowerCase())
  )
}

function safeDefault(teamName: string): InjurySignal {
  return { found: false, player: '', team: teamName, status: 'none', impact: 0, detectedAt: new Date() }
}

// ── ESPN Injuries endpoint types ──────────────────────────────────────────────

interface ESPNInjuryEntry {
  athlete?: { displayName?: string; shortName?: string }
  status?: string
  date?: string
}

interface ESPNTeamInjuries {
  team?: { displayName?: string; name?: string; abbreviation?: string }
  injuries?: ESPNInjuryEntry[]
}

interface ESPNInjuriesResponse {
  injuries?: ESPNTeamInjuries[]
}

async function tryInjuriesEndpoint(teamName: string): Promise<InjurySignal | null> {
  const response = await fetch(ESPN_INJURIES_URL, {
    headers: { 'User-Agent': 'Mozilla/5.0 OracleShift/1.0', 'Accept': 'application/json' }
  })

  if (!response.ok) return null

  const data = (await response.json()) as ESPNInjuriesResponse
  const groups = data?.injuries ?? []

  const teamGroup = groups.find(tg => {
    const name = `${tg.team?.displayName ?? ''} ${tg.team?.name ?? ''} ${tg.team?.abbreviation ?? ''}`
    return teamMatchesName(teamName, name)
  })

  if (!teamGroup?.injuries?.length) return null

  const priority: InjurySignal['status'][] = ['out', 'questionable', 'probable']
  for (const p of priority) {
    const match = teamGroup.injuries.find(inj => normaliseStatus(inj.status ?? '') === p)
    if (match) {
      const athleteName = match.athlete?.displayName ?? match.athlete?.shortName ?? 'Unknown Player'
      return {
        found: true,
        player: athleteName,
        team: teamName,
        status: p,
        impact: getImpact(athleteName),
        detectedAt: match.date ? new Date(match.date) : new Date()
      }
    }
  }

  return null
}

// ── ESPN News fallback ────────────────────────────────────────────────────────

interface ESPNArticle {
  headline?: string
  description?: string
  published?: string
  categories?: Array<{ description?: string; type?: string }>
}

interface ESPNNewsResponse {
  articles?: ESPNArticle[]
}

const INJURY_KEYWORDS = ['questionable', 'out for', 'ruled out', 'injury', 'injured', 'doubtful', 'day-to-day']

function extractPlayerName(text: string): string {
  // Try "FirstName LastName listed as..." or "FirstName LastName (injury)"
  const patterns = [
    /([A-Z][a-z]+ [A-Z][a-z]+) (?:listed|ruled|is|has|questionable|out)/,
    /([A-Z][a-z]+ [A-Z][a-z]+) \(/,
  ]
  for (const pattern of patterns) {
    const m = text.match(pattern)
    if (m) return m[1]
  }
  // Fallback: first Title Case two-word match
  const m = text.match(/([A-Z][a-z]+ [A-Z][a-z]+)/)
  return m ? m[1] : 'Unknown Player'
}

async function tryNewsEndpoint(teamName: string): Promise<InjurySignal | null> {
  const response = await fetch(ESPN_NEWS_URL, {
    headers: { 'User-Agent': 'Mozilla/5.0 OracleShift/1.0', 'Accept': 'application/json' }
  })

  if (!response.ok) return null

  const data = (await response.json()) as ESPNNewsResponse
  const articles = data?.articles ?? []
  const now = Date.now()

  for (const article of articles) {
    // Check recency
    if (article.published) {
      const age = now - new Date(article.published).getTime()
      if (age > RECENCY_WINDOW_MS) continue
    }

    // Check team match via categories or text
    const teamInCategories = (article.categories ?? []).some(c =>
      teamMatchesName(teamName, c.description ?? '')
    )
    const combined = `${article.headline ?? ''} ${article.description ?? ''}`
    const teamInText = teamMatchesName(teamName, combined)

    if (!teamInCategories && !teamInText) continue

    // Check for injury keywords
    const hasInjuryKeyword = INJURY_KEYWORDS.some(kw => combined.toLowerCase().includes(kw))
    if (!hasInjuryKeyword) continue

    const status = normaliseStatus(combined)
    if (status === 'none') continue

    const player = extractPlayerName(combined)
    return {
      found: true,
      player,
      team: teamName,
      status,
      impact: getImpact(player),
      detectedAt: article.published ? new Date(article.published) : new Date()
    }
  }

  return null
}

// ── Public API ────────────────────────────────────────────────────────────────

export async function getInjurySignal(teamName: string): Promise<InjurySignal> {
  try {
    // Try the dedicated injuries endpoint first
    const fromInjuries = await tryInjuriesEndpoint(teamName)
    if (fromInjuries) return fromInjuries
  } catch {
    // Fall through to news endpoint
  }

  try {
    // Fallback: parse injury news from ESPN articles
    const fromNews = await tryNewsEndpoint(teamName)
    if (fromNews) return fromNews
  } catch (err) {
    console.warn(`[InjuryWatcher] Both endpoints failed for ${teamName}: ${(err as Error).message}`)
  }

  return safeDefault(teamName)
}

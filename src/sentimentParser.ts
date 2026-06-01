// src/sentimentParser.ts — Signal B: Google News RSS Sentiment Scorer (LIVE)
// Scores crowd/media sentiment for a team from Google News RSS.
// Reddit requires OAuth since June 2023; Google News RSS is fully public.

import fetch from 'node-fetch'
import { XMLParser } from 'fast-xml-parser'
import * as fs from 'fs'
import * as path from 'path'
import { SentimentSignal } from './types'

const BASELINE_FILE = path.join(process.cwd(), '.canon', 'execution', 'sentiment_baseline.json')
const BASELINE_MAX_AGE_MS = 4 * 60 * 60 * 1000 // 4 hours

function googleNewsUrl(teamName: string): string {
  const encoded = encodeURIComponent(`NBA ${teamName} game`)
  return `https://news.google.com/rss/search?q=${encoded}&hl=en-US&gl=US&ceid=US:en`
}

const BEARISH_KEYWORDS: string[] = [
  'injured', 'injury', 'out', 'questionable', 'struggling', 'terrible',
  'eliminated', 'collapse', 'falling apart', 'bad game', 'no show',
  'overrated', 'blown lead', 'choke', 'benched', 'trade', 'suspend',
  'concern', 'scare', 'doubt', 'underperform', 'disappoint', 'lose',
  'loss', 'deficit', 'trail', 'behind'
]

const BULLISH_KEYWORDS: string[] = [
  'unstoppable', 'dominant', 'locked in', 'healthy', 'return',
  'carrying', 'revenge', 'underrated', 'clutch', 'record', 'win',
  'victory', 'advance', 'sweep', 'series lead', 'heroic', 'masterclass',
  'breakout', 'brilliant', 'outstanding', 'historic', 'playoff push'
]

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function countKeywords(text: string, keywords: string[]): number {
  const lower = text.toLowerCase()
  return keywords.reduce((acc, kw) => acc + (lower.includes(kw) ? 1 : 0), 0)
}

interface BaselineEntry {
  score: number
  savedAt: string
}
type BaselineStore = Record<string, BaselineEntry>

function readBaseline(): BaselineStore {
  try {
    if (fs.existsSync(BASELINE_FILE)) {
      return JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8')) as BaselineStore
    }
  } catch {
    // If corrupt, start fresh
  }
  return {}
}

function writeBaseline(store: BaselineStore): void {
  try {
    const dir = path.dirname(BASELINE_FILE)
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(BASELINE_FILE, JSON.stringify(store, null, 2))
  } catch (err) {
    console.warn(`[SentimentParser] Could not write baseline: ${(err as Error).message}`)
  }
}

function neutralDefault(teamName: string): SentimentSignal {
  return { team: teamName, score: 0, driftLast2h: 0, sampleSize: 0, fetchedAt: new Date() }
}

interface RSSItem {
  title?: string
  description?: string
  pubDate?: string
}

interface RSSFeed {
  rss?: { channel?: { item?: RSSItem | RSSItem[] } }
}

export async function getSentimentSignal(teamName: string): Promise<SentimentSignal> {
  try {
    const url = googleNewsUrl(teamName)
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
        'Accept': 'application/rss+xml, application/xml, text/xml, */*'
      }
    })

    if (!response.ok) {
      console.warn(`[SentimentParser] Google News returned HTTP ${response.status} for ${teamName} — using neutral default`)
      return neutralDefault(teamName)
    }

    const xml = await response.text()
    const parser = new XMLParser({ ignoreAttributes: false, parseAttributeValue: true })
    const parsed = parser.parse(xml) as RSSFeed

    const channel = parsed?.rss?.channel
    if (!channel) {
      console.warn(`[SentimentParser] Unexpected XML structure for ${teamName}`)
      return neutralDefault(teamName)
    }

    const rawItems = channel.item
    const items: RSSItem[] = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : []

    if (items.length === 0) return neutralDefault(teamName)

    let bullish = 0
    let bearish = 0

    for (const item of items) {
      const combined = `${item.title ?? ''} ${item.description ?? ''}`
      bullish += countKeywords(combined, BULLISH_KEYWORDS)
      bearish += countKeywords(combined, BEARISH_KEYWORDS)
    }

    const total = bullish + bearish
    const rawScore = total > 0 ? (bullish - bearish) / total * 100 : 0
    const score = clamp(rawScore, -100, 100)
    const sampleSize = items.length

    // Baseline drift calculation
    const baseline = readBaseline()
    let driftLast2h = 0
    const entry = baseline[teamName]
    if (entry) {
      const age = Date.now() - new Date(entry.savedAt).getTime()
      if (age < BASELINE_MAX_AGE_MS) driftLast2h = score - entry.score
    }

    // Write current score back to baseline
    baseline[teamName] = { score, savedAt: new Date().toISOString() }
    writeBaseline(baseline)

    return { team: teamName, score, driftLast2h, sampleSize, fetchedAt: new Date() }
  } catch (err) {
    console.warn(`[SentimentParser] Error: ${(err as Error).message} — using neutral default`)
    return neutralDefault(teamName)
  }
}

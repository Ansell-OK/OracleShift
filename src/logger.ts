// src/logger.ts — Structured JSON Log Writer
// Writes trade logs and cycle summaries to .canon/execution/

import * as fs from 'fs'
import * as path from 'path'
import { TradeLog, MispriceResult } from './types'

export const LOG_DIR = path.join(process.cwd(), '.canon', 'execution')

// Ensure directory exists on first call
function ensureLogDir(): void {
  if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true })
  }
}

// Write a full cycle's results to a dated log file
export function writeTradeLog(log: TradeLog): void {
  ensureLogDir()
  const date = new Date().toISOString().split('T')[0]
  const filename = `signals_${date}.json`
  const filepath = path.join(LOG_DIR, filename)

  // Append to existing file as a JSON array, or create new
  let existing: TradeLog[] = []
  if (fs.existsSync(filepath)) {
    try {
      existing = JSON.parse(fs.readFileSync(filepath, 'utf8'))
    } catch {
      existing = []
    }
  }
  existing.push(log)
  fs.writeFileSync(filepath, JSON.stringify(existing, null, 2))
}

// Write a simple run summary (human-readable)
export function writeSummary(results: MispriceResult[], cycleNum: number): void {
  ensureLogDir()
  const summary = {
    cycle: cycleNum,
    time: new Date().toISOString(),
    mode: 'SIMULATION',
    results: results.map(r => ({
      team: r.team,
      score: r.mispriceScore,
      direction: r.direction,
      shouldTrade: r.shouldTrade,
      rationale: r.rationale
    }))
  }
  const filepath = path.join(LOG_DIR, 'latest_cycle.json')
  fs.writeFileSync(filepath, JSON.stringify(summary, null, 2))
}

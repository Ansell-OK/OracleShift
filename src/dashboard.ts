// src/dashboard.ts — Web Dashboard Server
import express from 'express'
import cors from 'cors'
import path from 'path'
import * as fs from 'fs'
import { MispriceResult, TradeLog } from './types'
import { getPortfolio } from './portfolio'
import { LOG_DIR } from './logger'

const app = express()
const PORT = 3000

app.use(cors())
app.use(express.static(path.join(__dirname, '../public')))

// In-memory store of the latest results
let latestResults: MispriceResult[] = []
let latestLog: TradeLog | null = null

export function updateDashboardData(log: TradeLog) {
  latestLog = log
  latestResults = log.results
}

app.get('/api/latest', (req, res) => {
  res.json({
    timestamp: new Date().toISOString(),
    log: latestLog,
    results: latestResults,
    portfolio: getPortfolio()
  })
})

app.get('/api/history', (req, res) => {
  try {
    const date = new Date().toISOString().split('T')[0]
    const filepath = path.join(LOG_DIR, `signals_${date}.json`)
    if (fs.existsSync(filepath)) {
      const history = JSON.parse(fs.readFileSync(filepath, 'utf8')) as TradeLog[]
      res.json(history)
    } else {
      res.json([])
    }
  } catch {
    res.json([])
  }
})

export function startDashboard() {
  app.listen(PORT, () => {
    console.log(`[Dashboard] Web UI running at http://localhost:${PORT}`)
  })
}

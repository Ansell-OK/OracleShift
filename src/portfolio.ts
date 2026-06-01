// src/portfolio.ts — Paper Trading & Simulated PnL Tracker
// Manages a mock balance and positions in a local JSON file

import * as fs from 'fs'
import * as path from 'path'
import { LOG_DIR } from './logger'
import { Portfolio, Position, MispriceResult } from './types'
import chalk from 'chalk'

const PORTFOLIO_FILE = path.join(LOG_DIR, 'portfolio.json')
const INITIAL_BALANCE = 10000

export function getPortfolio(): Portfolio {
  if (!fs.existsSync(PORTFOLIO_FILE)) {
    const defaultPortfolio: Portfolio = {
      balance: INITIAL_BALANCE,
      positions: [],
      totalValue: INITIAL_BALANCE
    }
    savePortfolio(defaultPortfolio)
    return defaultPortfolio
  }
  try {
    return JSON.parse(fs.readFileSync(PORTFOLIO_FILE, 'utf8'))
  } catch {
    return { balance: INITIAL_BALANCE, positions: [], totalValue: INITIAL_BALANCE }
  }
}

export function savePortfolio(portfolio: Portfolio): void {
  if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true })
  }
  fs.writeFileSync(PORTFOLIO_FILE, JSON.stringify(portfolio, null, 2))
}

export function executeTrade(result: MispriceResult): void {
  if (!result.shouldTrade) return

  const p = getPortfolio()
  
  // Prevent duplicate positions for the same team in the same market
  const existing = p.positions.find(pos => pos.marketId === result.marketId && pos.team === result.team)
  if (existing) return

  const tradeSize = 100 // $100 per trade
  if (p.balance < tradeSize) {
    console.warn(chalk.yellow('[Portfolio] Insufficient funds for paper trade.'))
    return
  }

  // Find the exact odds for the team being bet on
  const actualOdds = result.direction === 'UNDER' ? (1 - result.currentOdds) : result.currentOdds
  const finalOdds = Math.max(0.01, Math.min(0.99, actualOdds))

  // Polymarket Yes shares pay out $1 each. 
  // If price is 0.40, $100 buys 250 shares.
  const shares = tradeSize / finalOdds

  const newPosition: Position = {
    id: `pos-${Date.now()}`,
    marketId: result.marketId,
    team: result.team,
    buyOdds: finalOdds,
    shares: shares,
    costBasis: tradeSize,
    timestamp: new Date().toISOString()
  }

  p.balance -= tradeSize
  p.positions.push(newPosition)
  p.totalValue = p.balance + p.positions.reduce((acc, pos) => acc + (pos.shares * pos.buyOdds), 0)

  savePortfolio(p)
  console.log(chalk.bgGreen.black(` [PAPER TRADE] Bought ${Math.round(shares)} shares of ${result.team} @ ${(finalOdds*100).toFixed(1)}c for $${tradeSize} `))
}

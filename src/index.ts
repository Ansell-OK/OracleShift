// src/index.ts — OracleShift Entry Point
// Runs the polling loop and renders the terminal dashboard.

import chalk from 'chalk'
import Table from 'cli-table3'
import { getActiveMarkets, SIMULATION_MODE } from './marketData'
import { analyseMarket, TRADE_THRESHOLD } from './oracleshift'
import { writeTradeLog, writeSummary } from './logger'
import { startDashboard, updateDashboardData } from './dashboard'
import { executeTrade } from './portfolio'
import { MispriceResult, TradeLog } from './types'

const POLL_INTERVAL_MS = 5 * 60 * 1000   // 5 minutes
const CYCLE_LIMIT = 20                     // stop after 20 cycles (safety)

// Simple run ID using timestamp (avoids uuid dependency)
function generateRunId(): string {
  return `run-${Date.now().toString(36)}`
}

function printBanner(): void {
  console.log('')
  console.log(chalk.cyan('╔══════════════════════════════════════════════╗'))
  console.log(chalk.cyan('║') + chalk.bold.white('  OracleShift  — NBA Playoffs Signal Engine   ') + chalk.cyan('║'))
  console.log(chalk.cyan('║') + chalk.dim(`  Mode: ${SIMULATION_MODE ? 'SIMULATION' : 'LIVE    '}  |  Threshold: ${TRADE_THRESHOLD}/100      `) + chalk.cyan('║'))
  console.log(chalk.cyan('╚══════════════════════════════════════════════╝'))
  console.log('')
}

function scoreColor(score: number): string {
  if (score >= 60) return chalk.red(score.toString())
  if (score >= 40) return chalk.yellow(score.toString())
  return chalk.green(score.toString())
}

function renderTable(results: MispriceResult[]): void {
  const table = new Table({
    head: [
      chalk.bold('Team'),
      chalk.bold('Misprice Score'),
      chalk.bold('Confidence'),
      chalk.bold('Direction'),
      chalk.bold('Trade?')
    ],
    style: { head: [], border: ['cyan'] }
  })

  for (const r of results) {
    const scoreStr = scoreColor(r.mispriceScore)
    const confStr = `${Math.round(r.confidence * 100)}%`
    const dirColor =
      r.direction === 'UNDER' ? chalk.red(r.direction) :
      r.direction === 'OVER'  ? chalk.green(r.direction) :
      chalk.gray(r.direction)
    const tradeStr = r.shouldTrade
      ? chalk.bgRed.white(' ⚡ SIGNAL ')
      : chalk.dim('—')

    table.push([r.team, scoreStr, confStr, dirColor, tradeStr])
  }

  console.log(table.toString())
}

function renderTradeSignals(results: MispriceResult[]): void {
  const trades = results.filter(r => r.shouldTrade)
  if (trades.length === 0) return

  console.log('')
  for (const r of trades) {
    console.log(chalk.bgRed.white('  ⚡ TRADE SIGNAL  ') + ' ' + chalk.dim(r.marketId))
    console.log(chalk.white(r.rationale))
    console.log('')
  }
}

async function runCycle(cycleNum: number, runId: string): Promise<void> {
  const timestamp = new Date().toLocaleString()

  console.log(
    chalk.bold.cyan(`Cycle #${cycleNum}`) +
    chalk.dim(` | ${timestamp} | `) +
    chalk.yellow(SIMULATION_MODE ? 'SIMULATION MODE' : 'LIVE MODE')
  )
  console.log('')

  const markets = await getActiveMarkets()
  const allResults: MispriceResult[] = []

  // Analyse both teams in each market in parallel
  const marketAnalyses = markets.map(market =>
    Promise.all([
      analyseMarket(market, market.teamA),
      analyseMarket(market, market.teamB)
    ])
  )

  const settled = await Promise.all(marketAnalyses)
  for (const [resultA, resultB] of settled) {
    allResults.push(resultA, resultB)
  }

  // Execute mock trades
  for (const r of allResults) {
    if (r.shouldTrade) {
      executeTrade(r)
    }
  }

  // Render the dashboard table
  renderTable(allResults)

  // Print trade signals
  renderTradeSignals(allResults)

  // Write logs
  const tradesSignalled = allResults.filter(r => r.shouldTrade).length
  const log: TradeLog = {
    runId,
    cycleNumber: cycleNum,
    timestamp: new Date().toISOString(),
    results: allResults,
    tradesSignalled
  }
  writeTradeLog(log)
  writeSummary(allResults, cycleNum)
  updateDashboardData(log)

  console.log(chalk.dim(`✓ Logged ${allResults.length} analyses — ${tradesSignalled} trade signal(s) fired`))
  console.log(chalk.dim('Next scan in 5 min... (Ctrl+C to stop)'))
  console.log('')
}

async function main(): Promise<void> {
  const runId = generateRunId()
  let cycleNum = 0

  printBanner()
  startDashboard()

  const executeCycle = async (): Promise<void> => {
    cycleNum++
    if (cycleNum > 1) console.clear()
    printBanner()

    try {
      await runCycle(cycleNum, runId)
    } catch (err) {
      console.error(chalk.red(`[Error] Cycle ${cycleNum} failed: ${(err as Error).message}`))
    }

    if (cycleNum >= CYCLE_LIMIT) {
      console.log(chalk.yellow(`\nCycle limit (${CYCLE_LIMIT}) reached. OracleShift stopping.`))
      console.log(chalk.dim('Logs saved to .canon/execution/'))
      process.exit(0)
    }
  }

  // Run first cycle immediately
  await executeCycle()

  // Then poll every 5 minutes
  setInterval(executeCycle, POLL_INTERVAL_MS)
}

// Graceful shutdown
process.on('SIGINT', () => {
  console.log(chalk.yellow('\nOracleShift stopped. Logs saved to .canon/execution/'))
  process.exit(0)
})

main().catch(err => {
  console.error(chalk.red(`Fatal error: ${err.message}`))
  process.exit(1)
})

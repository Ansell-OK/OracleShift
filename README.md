# OracleShift ⚡️ 

OracleShift is a multi-signal misprice detection engine for NBA Playoffs prediction markets (built for Polymarket). It identifies inefficiencies in live odds by fusing advanced basketball analytics, real-time injury reports, and public sentiment drift.

## Overview

Unlike standard trading bots that rely purely on statistical arbitrage, OracleShift finds "Divergence" opportunities where public sentiment or true advanced metrics oppose the current market pricing. 

The engine currently monitors the live Polymarket Gamma API and scores active markets based on four proprietary signals:

1. **Injury Impact (Signal A):** Hitting live ESPN data to detect late scratches or star player statuses, weighted by positional impact.
2. **Sentiment Drift (Signal B):** Parsing real-time Google News RSS feeds to detect micro-trends in public sentiment over the last 2 hours.
3. **Choke Pattern Scorer (Signal C):** Calculating historical Against The Spread (ATS) choke rates for favorites under pressure.
4. **Advanced Stats (Signal D):** Fusing true Team Net Rating metrics against current implied odds to find objectively undervalued teams.

When the combined **Misprice Score crosses 60/100**, the engine fires a trade signal and executes a simulated order via the Paper Trading module.

## Features

*   **Live Prediction Market Integration:** Fetches real-time odds from Polymarket's Gamma API.
*   **Divergence Detection:** Automatically flags when price action moves in the opposite direction of public sentiment.
*   **Web Dashboard & Live Charting:** Beautiful, dark-mode glassmorphism UI served via Express.js, featuring Chart.js line graphs to visualize sentiment drift and misprice score histories.
*   **Paper Trading Portfolio:** Simulated $10,000 portfolio tracking simulated PnL based on live signals.
*   **Historical Backtest CLI:** Includes a 2024 Playoffs simulation (`npm run backtest`) to prove historical alpha.

## Tech Stack

*   **Backend:** Node.js, TypeScript, Express
*   **Frontend:** Vanilla JS, HTML/CSS, Chart.js
*   **Data Sources:** Polymarket Gamma API, ESPN API, Google News RSS

## How to Run

1. Clone the repository and install dependencies:
```bash
npm install
```

2. Run the live engine (starts polling and boots the web server on port 3000):
```bash
npm start
```

3. Run the Historical 2024 Backtest:
```bash
npm run backtest
```

## Hackathon Submission
This project was built over the weekend to demonstrate the power of multi-signal fusion in decentralized prediction markets. Good luck!

# OraclBet — Decentralized Prediction Market

**The first MiCA-ready prediction market on Polygon.**

Fully on-chain. Dual-oracle resolution (Chainlink + Flare FTSO). KYC-compliant. 28 languages.

🌐 **Live:** [oraclbet.com](https://oraclbet.com)

---

## What is OraclBet?

OraclBet is a decentralized event contract exchange where users trade on the outcome of real-world events — crypto prices, sports, politics, economics, entertainment, science, and technology.

Unlike Polymarket (blocked in 33+ EU countries), OraclBet is designed for European compliance from day one, targeting a MiCA CASP license for EU-wide passporting.

## Key Stats

| Metric | Value |
|--------|-------|
| Markets Created | 34,000+ |
| Auto-Resolved | 31,000+ |
| Open Markets | 2,700+ |
| Categories | 7 |
| Languages | 28 |
| Chain | Polygon (137) |

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                      Frontend                            │
│        React 18 + Vite + Tailwind + Reown AppKit        │
├─────────────────────────────────────────────────────────┤
│                      Backend                             │
│            Express.js + SQLite + WebSocket               │
├─────────────────────────────────────────────────────────┤
│                   Smart Contracts                        │
│  Exchange (EIP-712) + CTF (ERC-1155) + LMSR + Factory   │
├─────────────────────────────────────────────────────────┤
│                   Oracle System                          │
│  Chainlink + Flare FTSO + ESPN + FRED + GNews + CoinGecko│
├─────────────────────────────────────────────────────────┤
│                      Polygon                             │
└─────────────────────────────────────────────────────────┘
```

## Features

### Trading
- **Dual Trading Mode:** Instant (LMSR off-chain) + On-Chain (EIP-712 signed orders)
- **BTC 5-Min Markets:** Predict BTC price direction every 5 minutes
- **Order Book:** Full CLOB with limit/market orders
- **7 Categories:** Crypto, Sports, Politics, Economics, Entertainment, Science, Technology

### Oracle System (Auto-Resolution)
- **Chainlink:** 7 on-chain price feeds (BTC, ETH, SOL, DOGE, ADA, AAPL, GOOGL)
- **Flare FTSO:** Second oracle source with 1.8s updates, cross-verified within 1%
- **TEE Attestation:** SHA-256 proof of resolution integrity
- **Evidence Storage:** Resolution evidence stored on 0G DA layer (MiCA Article 68)
- **Multi-Source:** ESPN (sports), FRED (economics), GNews (politics), CoinGecko/CMC (crypto)

### Identity & Compliance
- **KYC Tiers:** Registration → Verified → World ID (unique human)
- **World ID:** Sybil-resistant identity — one human = one account
- **AML:** 18+ gate, sanctioned countries blocked, full name/DOB/country required
- **Clear Signing:** Ledger hardware shows human-readable trade details

### Payments
- **Crypto:** USDC deposits on Polygon
- **Card:** Stripe checkout (USD + EUR) with 2.75% processing fee
- **Multi-Token:** Uniswap V3 swap — deposit with any ERC-20 token
- **Cross-Chain:** Chainlink CCIP deposits from Ethereum/Arbitrum/Base

### UX
- **Reown AppKit:** 300+ wallets, email + social login (Google, X, Discord)
- **Dynamic:** Embedded wallets for Web2 users (no MetaMask required)
- **ENS:** Human-readable names on leaderboard, profiles, trades
- **i18n:** 28 languages (EN + 27 EU + JA, KO, HI, PT-BR)

## Smart Contracts (Polygon)

| Contract | Address |
|----------|---------|
| OraclBetExchange | `0xa19d071a2e200909A09B5533f3AD195C8C804447` |
| ConditionalTokens (CTF) | `0x049f69181C590b4C2dB895cde6EE18fcf1f4AF9f` |
| LMSRMarketMaker | `0xee9530cDcd0403Ef6292aaF49c55f97370f5E2e9` |
| USDC | `0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359` |

## Revenue Model

1. **0.5% Spread** — On every buy and sell
2. **2% Resolution Fee** — On winning payouts
3. **~10% Bootstrapper Edge** — Sells YES+NO at 55¢ each ($1.10 collected, $1.00 payout)

## Tech Stack

**Frontend:** React 18, Vite, Tailwind CSS 4, Reown AppKit, wagmi, viem, i18next, Recharts, Socket.IO

**Backend:** Node.js, Express, SQLite (better-sqlite3), ethers.js 6, JWT, Stripe, Brevo (email)

**Contracts:** Solidity, Hardhat, Gnosis CTF Framework, EIP-712

**Infrastructure:** PM2, Nginx, Polygon RPC, Chainlink Oracles, Flare FTSO

## ETHGlobal Cannes 2026

OraclBet integrates 9 ETHGlobal sponsors as a composable trust pipeline:

| Step | Sponsor | Function |
|------|---------|----------|
| 1 | World ID | Verify unique human (sybil resistance) |
| 2 | Dynamic | Create embedded wallet (no MetaMask) |
| 3 | Reown | Connect existing wallet (300+ supported) |
| 4 | Uniswap | Swap any token to USDC for trading |
| 5 | Ledger | Clear Signing — see exactly what you're signing |
| 6 | ENS | Human-readable identity on leaderboard |
| 7 | Chainlink + Flare | Dual-oracle resolution (cross-verified) |
| 8 | 0G | Store resolution evidence on DA layer |

## Setup

```bash
# Clone
git clone https://github.com/Lastoneparis/oraclbet.git
cd oraclbet

# Backend
cd backend
cp .env.example .env  # Fill in your keys
npm install
npm start

# Frontend
cd ../frontend
npm install
npm run dev
```

## Environment Variables

See `.env.example` for required configuration. Key variables:
- `JWT_SECRET` — Authentication
- `STRIPE_SECRET_KEY` — Card payments
- `DEPLOYER_PRIVATE_KEY` — On-chain market creation
- `BREVO_API_KEY` — Email service
- Oracle API keys (FRED, GNews, Odds API, CMC)

## License

Proprietary. All rights reserved.

---

Built with Chainlink, Flare, World ID, Uniswap, ENS, 0G, Reown, Dynamic, and Ledger.

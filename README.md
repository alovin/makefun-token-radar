# Token Launch Radar

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/alovin/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/alovin/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Entry for the [make.fun](https://make.fun/bounty/token-radar-01) bounty
"Build the best token launch radar".

A board of protocols that record no token yet — every watchlist protocol
plus the strongest pre-token protocols below the $50M floor — ranked by
implied launch value, each with its valuation arithmetic and a concrete
farm plan. The dashboard (`dashboard/`, static, no network) offers search,
category/chain/universe filters, five sort orders, and a detail view per
protocol showing the math, the comps behind the multiple, and the plan.

## Method

Implied value is derived only from the snapshot's own figures:

```
implied = TVL × comp multiple × momentum × maturity × breadth
```

- **Comp multiple** — median mcap/TVL of token-bearing peers in the same
  category (TVL ≥ $20M, ratios clipped to [0.01, 3]), shrunk toward the
  global median when a category has few comps. A DEX and a risk curator
  are not priced alike, because the market does not price them alike.
- **Momentum** — 7-day TVL change clamped to [−50%, +80%], scaled by 0.4.
- **Maturity** — age since DefiLlama began tracking, 0.65 → 1.0 over
  three years.
- **Breadth** — +3% per extra chain, capped at six.

Token-bearing protocols are never ranked; they appear only as comps.
Farm plans are generated from each protocol's category, chains, TVL and
age, with capital, gas, hold length and risks stated per step.

`main.ts` (Node 22, standard library only) reads `/input/snapshot.json`,
writes `board.json` and the dashboard's `data.js`, copies `dashboard/`
and `screenshots/`, and seals `dossier.json`. Intelligence only, not
financial advice.

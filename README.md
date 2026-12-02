# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Jonesc2321601/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Jonesc2321601/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A launch radar that prices protocols which have no token yet against what their **own category** already pays. For every category the model reads the median market-cap-to-TVL multiple of the protocols in that category that do trade, and multiplies: `implied value = TVL × that median × growth adjustment × maturity adjustment`. A category with fewer than three trading protocols borrows the whole market's median instead of pretending to know. On top of the value the board scores launch readiness from size, momentum, freshness, chain quality, category conviction and chain breadth, each a percentile over the candidate set, and prints the three moves a farmer would actually make.

The snapshot carries no score, no ranking and no forward value: every number in `board.json`, `dossier.json` and the page is derived in `lib/model.ts` from the 758 protocols the file ships with.

## Run it

```sh
node main.ts --input input/snapshot.json --out out
```

Then open `out/dashboard/index.html` — it reads `out/data.js`, no network, no build step, Node 22.18 or later.

---

<sub>Entered on [make.fun](https://make.fun/?ref=nimble-lark-76-5506&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
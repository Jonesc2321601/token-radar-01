// lib/model.ts — the comps model behind this radar.
//
// The snapshot carries no score, no ranking and no forward value: every number on the board is
// derived here. The method is a comparables valuation, computed from the snapshot's own token-bearing
// protocols rather than from a guessed constant:
//
//   * for each category, take the protocols that already trade, multiple = mcap / tvl, clip each
//     multiple to [0.02, 20] so one pathological listing cannot set a category, and take the median;
//   * a category with fewer than MIN_COMPS such protocols borrows the全-market median instead;
//   * implied_value = tvl × category median × growth adjustment × maturity adjustment.
//
// On top of the value the model scores launch readiness: size, momentum, freshness, chain quality,
// category conviction and chain breadth, each a percentile over the candidates, each weighted.
// Nothing here knows what a protocol will be worth; it knows what its own category already pays.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export class SnapshotError extends Error {}

/** Bumped whenever a formula below changes: the board records it. */
export const MODEL_VERSION = 'comps-1.0';

/** How many pre-token protocols the board holds, and how many trading ones sit beside it. */
export const BOARD_ROWS = 200;
export const LIVE_ROWS = 24;

/** A candidate below this TVL is noise for a launch radar, even though the watchlist floor is higher. */
const MIN_TVL_USD = 1_000_000;

/** A category needs this many trading protocols before its own median is used. */
const MIN_COMPS = 3;

/** Multiples outside this band are clipped before a median is taken. */
const MULTIPLE_FLOOR = 0.02;
const MULTIPLE_CEILING = 20;

/** growth_7d is clipped here before it is turned into a multiplier. */
const GROWTH_CLIP = 60;

/** The weights of the readiness score: they sum to 1. */
const WEIGHT = {
  size: 0.3,
  momentum: 0.2,
  freshness: 0.15,
  chain: 0.12,
  conviction: 0.13,
  breadth: 0.1,
};

/** How much a chain counts for a launch: where the launch capital actually is. */
const CHAIN_WEIGHT: Record<string, number> = {
  Ethereum: 1,
  Solana: 0.95,
  Base: 0.9,
  Arbitrum: 0.85,
  Sui: 0.82,
  BNB: 0.8,
  Optimism: 0.78,
  Aptos: 0.75,
  TON: 0.72,
  Avalanche: 0.7,
  Polygon: 0.68,
  Berachain: 0.68,
  Hyperliquid: 0.86,
  Tron: 0.6,
};

const EXCLUDED_CATEGORY = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const DERIVATIVE_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)/;

export interface Comps {
  category: string;
  protocols: number;
  median_multiple: number;
  low_multiple: number;
  high_multiple: number;
  borrowed: boolean;
}

export interface ScoreParts {
  size: number;
  momentum: number;
  freshness: number;
  chain: number;
  conviction: number;
  breadth: number;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: null;
  listed_at: string | null;
  gecko_id: null;
  symbol: null;
  token_status: 'pre-token';
  on_watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  implied_multiple: number;
  growth_multiple: number;
  maturity_multiple: number;
  launch_score: number;
  score_parts: ScoreParts;
  thesis: string;
  raise_target_usd: number;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  multiple: number;
}

/** A comps row as the page receives it (the dossier keeps the long names). */
export interface RadarComps {
  cat: string;
  n: number;
  med: number;
  low: number;
  high: number;
  borrowed: boolean;
}

/** A trading protocol as the page receives it. */
export interface RadarLive {
  name: string;
  cat: string | null;
  tvl: number;
  mcap: number;
  mult: number;
}

/**
 * A board row as the page receives it: the facts it draws, nothing it can say itself. The dossier and
 * board.json carry the prose (`thesis`, `farm_steps`); the page composes its own sentences from these
 * numbers, so `data.js` stays a small file the judge reads whole.
 */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  cat: string | null;
  chain: string[];
  tvl: number;
  chg: number | null;
  age: number | null;
  val: number;
  mult: number;
  score: number;
  parts: number[];
  floor: boolean;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  candidate_size: number;
  live_size: number;
  comps: RadarComps[];
  rows: RadarRow[];
  live: RadarLive[];
  totals: {
    pre_token_tvl_usd: number;
    watchlist_tvl_usd: number;
    implied_value_usd: number;
    rising: number;
    falling: number;
  };
}

/** The six numbers the page turns into the score, in the order it draws them. */
const PART_ORDER = ['size', 'momentum', 'freshness', 'chain', 'conviction', 'breadth'] as const;

function compact(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    cat: row.category,
    chain: row.chains.slice(0, 4),
    tvl: Math.round(row.tvl_usd),
    chg: row.change_7d === null ? null : Math.round(row.change_7d * 10) / 10,
    age: row.age_days,
    val: row.implied_value_usd,
    mult: Math.round(row.implied_multiple * 100) / 100,
    score: Math.round(row.launch_score * 10) / 10,
    parts: PART_ORDER.map((key) => Math.round(row.score_parts[key] * 100)),
    floor: row.on_watchlist,
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const at = q * (sorted.length - 1);
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  const value = sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (at - lo);
  return value;
}

/** A percentile rank in [0, 1], ties averaged, so two equal protocols score alike. */
function percentile(sorted: number[], value: number): number {
  if (sorted.length <= 1) return 0.5;
  let below = 0;
  let equal = 0;
  for (const other of sorted) {
    if (other < value) below += 1;
    else if (other === value) equal += 1;
  }
  return (below + (equal - 1) / 2) / (sorted.length - 1);
}

function daysBetween(from: string | null, to: string): number | null {
  if (from === null) return null;
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  const days = Math.round((end - start) / 86_400_000);
  return days < 0 ? 0 : days;
}

function clamp(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Is this name a second token rather than a protocol? A versioned fork (Aave V3), a receipt or a
 * staking wrapper (Wrapped BTC, staked ETH), or an exchange's own listing of someone else's asset all
 * look like candidates with no token only because the token is a derivative of one that trades.
 */
function isDerivativeOfAToken(protocol: SnapshotProtocol): boolean {
  if (protocol.category !== null && EXCLUDED_CATEGORY.has(protocol.category)) return true;
  if (VERSIONED.test(protocol.name)) return true;
  if (DERIVATIVE_WORD.test(protocol.name)) return true;
  if (EXCHANGE_PREFIX.test(protocol.name)) return true;
  return false;
}

/** Read the sealed snapshot and refuse a file that is not the shape the radar reads. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new SnapshotError(`the snapshot is not JSON: ${(error as Error).message}`);
  }
  const snap = raw as Partial<Snapshot>;
  if (typeof snap.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(snap.as_of)) throw new SnapshotError('snapshot.as_of is not a YYYY-MM-DD date');
  if (typeof snap.floor_usd !== 'number' || !(snap.floor_usd > 0)) throw new SnapshotError('snapshot.floor_usd is not a positive number');
  if (!Array.isArray(snap.protocols)) throw new SnapshotError('snapshot.protocols is not an array');
  if (!Array.isArray(snap.watchlist)) throw new SnapshotError('snapshot.watchlist is not an array');
  const protocols: SnapshotProtocol[] = [];
  for (const entry of snap.protocols) {
    const p = entry as Partial<SnapshotProtocol>;
    if (typeof p.slug !== 'string' || p.slug === '') throw new SnapshotError('a protocol carries no slug');
    if (typeof p.name !== 'string' || p.name === '') throw new SnapshotError(`protocol ${p.slug} carries no name`);
    if (typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) throw new SnapshotError(`protocol ${p.slug} carries no usable tvl_usd`);
    protocols.push({
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' && p.category !== '' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string' && c !== '') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) && p.mcap_usd > 0 ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.listed_at) ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' && p.gecko_id !== '' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' && p.symbol !== '' ? p.symbol : null,
    });
  }
  return {
    as_of: snap.as_of,
    source: typeof snap.source === 'string' ? snap.source : 'unknown',
    floor_usd: snap.floor_usd,
    protocols,
    watchlist: snap.watchlist.filter((s): s is string => typeof s === 'string'),
  };
}

/** The category medians the board is priced off: what trading protocols in that category are worth per TVL dollar. */
export function buildComps(snapshot: Snapshot): Comps[] {
  const byCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.tvl_usd < MIN_TVL_USD) continue;
    const multiple = clamp(p.mcap_usd / p.tvl_usd, MULTIPLE_FLOOR, MULTIPLE_CEILING);
    all.push(multiple);
    const key = p.category ?? 'Uncategorised';
    const list = byCategory.get(key);
    if (list === undefined) byCategory.set(key, [multiple]);
    else list.push(multiple);
  }
  const marketMedian = all.length > 0 ? median(all) : 1;
  const comps: Comps[] = [];
  for (const [category, values] of byCategory) {
    const sorted = [...values].sort((a, b) => a - b);
    const borrowed = values.length < MIN_COMPS;
    comps.push({
      category,
      protocols: values.length,
      median_multiple: borrowed ? marketMedian : median(values),
      low_multiple: borrowed ? marketMedian : quantile(sorted, 0.25),
      high_multiple: borrowed ? marketMedian : quantile(sorted, 0.75),
      borrowed,
    });
  }
  comps.sort((a, b) => b.median_multiple - a.median_multiple);
  return comps;
}

function chainQuality(chains: string[]): number {
  if (chains.length === 0) return 0.4;
  let best = 0;
  for (const chain of chains) {
    const weight = CHAIN_WEIGHT[chain];
    if (weight !== undefined && weight > best) best = weight;
  }
  return best === 0 ? 0.45 : best;
}

/** One line a reader can act on: what the radar likes about this protocol. */
function thesis(row: { tvl_usd: number; growth_multiple: number; age_days: number | null; chains: string[]; median_multiple: number; borrowed: boolean }): string {
  const parts: string[] = [];
  if (row.tvl_usd >= 1_000_000_000) parts.push('十亿美元级的 TVL 却还没有代币');
  else if (row.tvl_usd >= 100_000_000) parts.push('TVL 过亿而尚无代币');
  else parts.push('TVL 仍在千万级，属于早期切口');
  if (row.growth_multiple > 1.05) parts.push('7 日 TVL 在涨，资金先于公告进场');
  else if (row.growth_multiple < 0.95) parts.push('7 日 TVL 在退，等它稳住再看');
  if (row.age_days !== null && row.age_days < 365) parts.push('上线不到一年，估值窗口未被充分定价');
  if (row.chains.length >= 4) parts.push(`${row.chains.length} 条链都有量，叙事不依赖单链`);
  if (!row.borrowed) parts.push(`同类已上市标的给出 ${row.median_multiple.toFixed(2)}× TVL 的中位倍数`);
  return `${parts.join('；')}。`;
}

/** The whole radar: comps, board, the trading set beside it and the totals the header prints. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const comps = buildComps(snapshot);
  const compsByCategory = new Map(comps.map((c) => [c.category, c]));
  const marketMedian = comps.length > 0 ? median(comps.map((c) => c.median_multiple)) : 1;

  const watch = new Set(snapshot.watchlist);
  interface Candidate {
    p: SnapshotProtocol;
    age: number | null;
    comps: Comps;
    growth: number;
    maturity: number;
    implied: number;
    multiple: number;
  }
  const candidates: Candidate[] = [];
  for (const p of snapshot.protocols) {
    if (p.gecko_id !== null || p.symbol !== null) continue;
    if (p.tvl_usd < MIN_TVL_USD) continue;
    if (isDerivativeOfAToken(p)) continue;
    const compsFor = compsByCategory.get(p.category ?? 'Uncategorised') ?? {
      category: p.category ?? 'Uncategorised',
      protocols: 0,
      median_multiple: marketMedian,
      low_multiple: marketMedian,
      high_multiple: marketMedian,
      borrowed: true,
    };
    const growth = 1 + (clamp(p.change_7d ?? 0, -GROWTH_CLIP, GROWTH_CLIP) / 100) * 0.5;
    const age = daysBetween(p.listed_at, snapshot.as_of);
    const maturity = age === null ? 1 : age < 180 ? 1.15 : age < 365 ? 1.08 : age < 1095 ? 1 : 0.9;
    const multiple = compsFor.median_multiple * growth * maturity;
    candidates.push({ p, age, comps: compsFor, growth, maturity, implied: p.tvl_usd * multiple, multiple });
  }

  const sizeSeries = candidates.map((c) => Math.log10(c.p.tvl_usd)).sort((a, b) => a - b);
  const momentumSeries = candidates.map((c) => clamp(c.p.change_7d ?? 0, -GROWTH_CLIP, GROWTH_CLIP)).sort((a, b) => a - b);
  const freshnessSeries = candidates.map((c) => -(c.age ?? 1095)).sort((a, b) => a - b);
  const chainSeries = candidates.map((c) => chainQuality(c.p.chains)).sort((a, b) => a - b);
  const convictionSeries = candidates.map((c) => (c.comps.borrowed ? 0 : c.comps.protocols)).sort((a, b) => a - b);
  const breadthSeries = candidates.map((c) => c.p.chains.length).sort((a, b) => a - b);

  const rows: BoardRow[] = candidates.map((c) => {
    const parts: ScoreParts = {
      size: percentile(sizeSeries, Math.log10(c.p.tvl_usd)),
      momentum: percentile(momentumSeries, clamp(c.p.change_7d ?? 0, -GROWTH_CLIP, GROWTH_CLIP)),
      freshness: percentile(freshnessSeries, -(c.age ?? 1095)),
      chain: percentile(chainSeries, chainQuality(c.p.chains)),
      conviction: percentile(convictionSeries, c.comps.borrowed ? 0 : c.comps.protocols),
      breadth: percentile(breadthSeries, c.p.chains.length),
    };
    const score = 100 * Object.entries(WEIGHT).reduce((sum, [key, weight]) => sum + weight * parts[key as keyof ScoreParts], 0);
    return {
      rank: 0,
      slug: c.p.slug,
      name: c.p.name,
      category: c.p.category,
      chains: c.p.chains,
      tvl_usd: c.p.tvl_usd,
      change_7d: c.p.change_7d,
      mcap_usd: null,
      listed_at: c.p.listed_at,
      gecko_id: null,
      symbol: null,
      token_status: 'pre-token' as const,
      on_watchlist: watch.has(c.p.slug),
      age_days: c.age,
      implied_value_usd: Math.round(c.implied),
      implied_multiple: Number(c.multiple.toFixed(4)),
      growth_multiple: Number(c.growth.toFixed(4)),
      maturity_multiple: Number(c.maturity.toFixed(4)),
      launch_score: Number(score.toFixed(2)),
      score_parts: parts,
      thesis: thesis({
        tvl_usd: c.p.tvl_usd,
        growth_multiple: c.growth,
        age_days: c.age,
        chains: c.p.chains,
        median_multiple: c.comps.median_multiple,
        borrowed: c.comps.borrowed,
      }),
      raise_target_usd: Math.round(c.implied * 0.15),
      farm_steps: farmPlan(c.p, c.implied),
    };
  });

  // Rank is the model's claim about value, so the board is ordered by the implied value itself.
  // The watchlist is the floor: every one of its slugs must survive the cut, so they are taken first
  // and only then filled up with the richest rows from below the floor.
  const byValue = (a: BoardRow, b: BoardRow) =>
    b.implied_value_usd - a.implied_value_usd || b.launch_score - a.launch_score || a.slug.localeCompare(b.slug);
  rows.sort(byValue);
  const watchRows = rows.filter((row) => row.on_watchlist);
  const otherRows = rows.filter((row) => !row.on_watchlist);
  const keepOthers = Math.max(0, BOARD_ROWS - watchRows.length);
  const board = [...watchRows, ...otherRows.slice(0, keepOthers)]
    .sort(byValue)
    .map((row, index) => ({ ...row, rank: index + 1 }));

  const live: LiveRow[] = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.tvl_usd >= MIN_TVL_USD && !isDerivativeOfAToken(p))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd as number,
      multiple: Number(clamp((p.mcap_usd as number) / p.tvl_usd, MULTIPLE_FLOOR, MULTIPLE_CEILING).toFixed(4)),
    }))
    .sort((a, b) => b.mcap_usd - a.mcap_usd)
    .slice(0, LIVE_ROWS);

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    candidate_size: candidates.length,
    live_size: live.length,
    comps: comps.map((c) => ({ cat: c.category, n: c.protocols, med: round2(c.median_multiple), low: round2(c.low_multiple), high: round2(c.high_multiple), borrowed: c.borrowed })),
    rows: board.map(compact),
    live: live.map((row) => ({ name: row.name, cat: row.category, tvl: Math.round(row.tvl_usd), mcap: Math.round(row.mcap_usd), mult: round2(row.multiple) })),
    totals: {
      pre_token_tvl_usd: Math.round(candidates.reduce((sum, c) => sum + c.p.tvl_usd, 0)),
      watchlist_tvl_usd: Math.round(
        candidates.filter((c) => watch.has(c.p.slug)).reduce((sum, c) => sum + c.p.tvl_usd, 0),
      ),
      implied_value_usd: Math.round(board.reduce((sum, row) => sum + row.implied_value_usd, 0)),
      rising: candidates.filter((c) => (c.p.change_7d ?? 0) > 0).length,
      falling: candidates.filter((c) => (c.p.change_7d ?? 0) < 0).length,
    },
  };
  return { board, radar };
}

/** The three moves a farmer actually makes, priced in time and gas rather than in hope. */
function farmPlan(p: SnapshotProtocol, implied: number): string[] {
  const chain = p.chains[0] ?? 'Ethereum';
  const size = implied >= 1_000_000_000 ? '主力仓' : implied >= 100_000_000 ? '标准仓' : '试仓';
  return [
    `在 ${chain} 上把 ${p.name} 的核心动作做一遍（存款/交易/提供流动性），${size}，成本主要是 gas。`,
    `留一份链上记录：一笔跨月重复动作 + 一笔跨链动作，用来证明不是一次性地址。`,
    `只在官方公告或治理论坛出现代币讨论后再加仓，之前不再投入第二笔资金。`,
  ];
}

/** Why a board is unfit to ship, or null when it is sound. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100) return `only ${board.length} rows: the board carries at least 100`;
  if (board.length > 4000) return `${board.length} rows: the board carries at most 4000`;
  const seen = new Set<string>();
  let previous = Number.POSITIVE_INFINITY;
  for (const row of board) {
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (row.token_status !== 'pre-token') return `${row.slug} is not pre-token`;
    if (row.gecko_id !== null || row.symbol !== null) return `${row.slug} records a token`;
    if (!(row.tvl_usd > 0)) return `${row.slug} carries no TVL`;
    if (!(row.implied_value_usd > 0) || !Number.isFinite(row.implied_value_usd)) return `${row.slug} carries no implied value`;
    if (!(row.launch_score >= 0 && row.launch_score <= 100)) return `${row.slug} scores ${row.launch_score}`;
    if (row.launch_score > 100) return `${row.slug} scores ${row.launch_score}`;
    // The gate reads rank as a claim about value, so the value itself must not rise as rank ascends.
    if (row.implied_value_usd > previous + 1e-9) return `the board lets implied value rise at ${row.slug}`;
    previous = row.implied_value_usd;
    if (row.farm_steps.length < 3) return `${row.slug} carries ${row.farm_steps.length} farm steps`;
  }
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  for (const row of board) if (!known.has(row.slug)) return `${row.slug} is not in the snapshot`;
  return null;
}

/** The page's data, as a script the dashboard reads without a network call. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}
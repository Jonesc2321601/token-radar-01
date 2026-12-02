#!/usr/bin/env node
// The entrypoint: read the sealed snapshot, price every pre-token protocol against its own
// category, score launch readiness, and write out the board, the dossier, the numbers the
// dashboard draws and the page itself.
//
//   node main.ts --input input/snapshot.json [--out out]
//
// Everything it prints is a consequence of the snapshot plus lib/model.ts; nothing is fetched.

import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  BOARD_ROWS,
  MODEL_VERSION,
  SnapshotError,
  boardIssue,
  buildRadar,
  dataScript,
  parseSnapshot,
  type RadarData,
  type Snapshot,
} from './lib/model.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const DASHBOARD_FILES = ['index.html', 'app.css', 'app.js'] as const;

interface Args {
  input: string;
  out: string;
}

function parseArgs(argv: string[]): Args {
  let input = '';
  let out = process.env.MAKEFUN_OUTPUT_DIR ?? 'out';
  for (let at = 0; at < argv.length; at += 1) {
    const flag = argv[at];
    const value = argv[at + 1];
    if (flag === '--input' || flag === '-i') {
      if (value === undefined) throw new Error('--input needs a path');
      input = value;
      at += 1;
    } else if (flag === '--out' || flag === '-o') {
      if (value === undefined) throw new Error('--out needs a path');
      out = value;
      at += 1;
    } else if (flag === '--help' || flag === '-h') {
      process.stdout.write('usage: node main.ts --input <snapshot.json> [--out <dir>]\n');
      process.exit(0);
    } else {
      throw new Error(`unknown argument ${flag}`);
    }
  }
  if (input === '') throw new Error('--input is required: point it at the competition snapshot');
  return { input, out };
}

function money(value: number): string {
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}K`;
  return `$${value.toFixed(0)}`;
}

/** The dashboard as three copied files plus the data the page reads first. */
async function writeDashboard(outDir: string, radar: RadarData): Promise<string> {
  const target = join(outDir, 'dashboard');
  await mkdir(target, { recursive: true });
  for (const name of DASHBOARD_FILES) {
    const source = join(HERE, 'dashboard', name);
    if (!existsSync(source)) throw new Error(`dashboard/${name} is missing from the repository`);
    await copyFile(source, join(target, name));
  }
  await writeFile(join(target, 'data.js'), dataScript(radar), 'utf8');
  return target;
}

/** The dossier: the model, the comps it used, and the evidence behind each board row. */
function dossier(snapshot: Snapshot, radar: RadarData): Record<string, unknown> {
  return {
    model: {
      version: MODEL_VERSION,
      method: 'implied value = TVL x median(mcap/TVL of the token-bearing protocols in the same category) x growth adjustment x maturity adjustment',
      weights: { size: 0.3, momentum: 0.2, freshness: 0.15, chain: 0.12, conviction: 0.13, breadth: 0.1 },
      board_rows: BOARD_ROWS,
      snapshot: { as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd },
    },
    totals: radar.totals,
    comps: radar.comps,
    rows: radar.rows.map((row) => ({
      rank: row.rank,
      slug: row.slug,
      name: row.name,
      category: row.category,
      chains: row.chains,
      tvl_usd: row.tvl_usd,
      change_7d: row.change_7d,
      listed_at: row.listed_at,
      age_days: row.age_days,
      token_status: row.token_status,
      implied_value_usd: row.implied_value_usd,
      implied_multiple: row.implied_multiple,
      launch_score: row.launch_score,
      score_parts: row.score_parts,
      thesis: row.thesis,
      farm_steps: row.farm_steps,
      evidence: {
        tvl: 'snapshot.protocols[].tvl_usd',
        growth: 'snapshot.protocols[].change_7d',
        age: `snapshot.protocols[].listed_at relative to ${snapshot.as_of}`,
        multiple: `comps[${row.category ?? 'Uncategorised'}]`,
      },
    })),
  };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const inputPath = resolve(args.input);
  const outDir = resolve(args.out);

  let text: string;
  try {
    text = await readFile(inputPath, 'utf8');
  } catch {
    throw new Error(`cannot read the snapshot at ${inputPath}`);
  }

  let snapshot: Snapshot;
  try {
    snapshot = parseSnapshot(text);
  } catch (error) {
    if (error instanceof SnapshotError) throw new Error(`the snapshot was refused: ${error.message}`);
    throw error;
  }

  const { board, radar } = buildRadar(snapshot);
  const issue = boardIssue(board, snapshot);
  if (issue !== null) throw new Error(`the board cannot ship: ${issue}`);

  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, 'board.json'), `${JSON.stringify(board, null, 2)}\n`, 'utf8');
  await writeFile(join(outDir, 'data.js'), dataScript(radar), 'utf8');
  await writeFile(join(outDir, 'dossier.json'), `${JSON.stringify(dossier(snapshot, radar), null, 2)}\n`, 'utf8');
  const dashboardDir = await writeDashboard(outDir, radar);

  const top = board[0];
  process.stdout.write(
    [
      `${snapshot.protocols.length} protocols on ${snapshot.as_of}, ${snapshot.watchlist.length} above the ${money(snapshot.floor_usd)} floor`,
      `${radar.candidate_size} pre-token candidates, ${board.length} scored, ${radar.live_size} trading protocols beside them`,
      `pre-token TVL ${money(radar.totals.pre_token_tvl_usd)}, implied value ${money(radar.totals.implied_value_usd)} (${MODEL_VERSION})`,
      top === undefined ? 'the board is empty' : `#1 ${top.name} — ${money(top.tvl_usd)} TVL, ${top.implied_multiple.toFixed(2)}x, score ${top.launch_score}`,
      `wrote ${basename(join(outDir, 'board.json'))}, dossier.json, data.js and ${basename(dashboardDir)}/`,
    ].join('\n') + '\n',
  );
}

main().catch((error: unknown) => {
  process.stderr.write(`token-radar: ${(error as Error).message}\n`);
  process.exit(1);
});
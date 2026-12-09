// Token Launch Radar — entry program (Node 22, standard library only).
// Reads the sealed snapshot (/input/snapshot.json, or --input <file|dir>),
// values every pre-token protocol with lib/model.ts, writes /output/board.json
// and /output/data.js (the dashboard's dataset), copies dashboard/ and
// screenshots/ to /output, and seals the hand-in with dossier.json built by
// the vendored make.fun library. Deterministic: same snapshot, same bytes.
// Local run: MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts --input <snapshot.json>

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { MODEL_VERSION, boardIssue, buildBoard, liveRows, parseSnapshot } from "./lib/model.ts";
import { buildDossier } from "./vendor/makefun-board.ts";

const here = fileURLToPath(new URL(".", import.meta.url));

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && process.argv[at + 1]) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : fallback;
}

const inputArg = arg("input", "/input");
const inputFile = inputArg.endsWith(".json") ? inputArg : join(inputArg, "snapshot.json");
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}\n`);
  process.exit(2);
}
const out = arg("output", process.env.MAKEFUN_OUTPUT_DIR ?? "/output");

const snap = parseSnapshot(readFileSync(inputFile, "utf8"));
const { rows, globalMultiple } = buildBoard(snap);
const issue = boardIssue(rows, snap);
if (issue) {
  process.stderr.write(`token radar: board refused by own checks: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, "board.json"), JSON.stringify({ rows }) + "\n");

const radar = {
  as_of: snap.as_of, source: snap.source, floor_usd: snap.floor_usd,
  model_version: MODEL_VERSION, global_multiple: globalMultiple,
  universe: snap.protocols.length, watchlist_size: snap.watchlist.length,
  rows, live: liveRows(snap),
};
writeFileSync(join(out, "data.js"), `window.RADAR=${JSON.stringify(radar)};\n`);

function copyDir(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const done: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith(".")) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    done.push(name);
  }
  return done;
}

copyDir(join(here, "dashboard"), join(out, "dashboard"));
const shots = copyDir(join(here, "screenshots"), join(out, "screenshots"));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length}, need 3\n`);
  process.exit(1);
}

writeFileSync(join(out, "dossier.json"), buildDossier(out, {
  text_max_bytes: 65_536,
  screenshots: { max: 4, max_bytes: 524_288 },
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
}));

const top = rows[0]!;
process.stdout.write(
  `token radar: ${rows.length} rows (${snap.watchlist.length} watchlist + ${rows.length - snap.watchlist.length} early), ` +
  `#1 ${top.name} implied $${top.implied_value_usd.toLocaleString("en-US")}\n`);

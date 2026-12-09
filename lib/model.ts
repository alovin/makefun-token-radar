// Token Launch Radar — valuation model.
//
// Question answered: if a protocol that records no token issued one today,
// what would the market plausibly pay for it? The answer is built only from
// the snapshot's own figures, in four auditable steps:
//
//   1. Comp multiple. Protocols whose token already trades reveal what the
//      market pays per dollar of TVL. For each category we take the median
//      mcap/TVL of its token-bearing members (TVL >= $20M, ratios clipped to
//      [0.01, 3] so one outlier cannot set the price), shrunk toward the
//      global median when a category has few comps. Categories with no
//      comps use the global median. This is the model's anchor: a DEX and a
//      risk curator are not priced alike, because the market does not price
//      them alike.
//   2. Momentum. Seven-day TVL change, clamped to [-50%, +80%], scaled by
//      0.4: a protocol gathering deposits is worth more than one leaking
//      them, but one week never doubles a valuation.
//   3. Maturity. Age since DefiLlama began tracking it, saturating at three
//      years: 0.65 for a newborn, 1.0 for a survivor. Longevity without a
//      token is evidence the protocol is real; it is not evidence a token
//      is coming, and the model never claims one is.
//   4. Breadth. +3% per extra chain, capped at six: multi-chain presence
//      widens the future holder base and the surface a launch can reward.
//
//   implied_value = TVL x comp_multiple x momentum x maturity x breadth
//
// The board ranks every watchlist protocol plus the strongest pre-token
// protocols below the watchlist floor (the early radar). Token-bearing
// protocols are never ranked; they appear only as comps. Every row carries
// its full arithmetic so a reader can disagree with a number, not just
// with a ranking.

export interface Protocol {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
}
export interface Snapshot {
  as_of: string; source: string; floor_usd: number;
  protocols: Protocol[]; watchlist: string[];
}

export const MODEL_VERSION = "radar-2 comps";
const EARLY_ROWS = 170;          // pre-token rows below the floor
const COMP_MIN_TVL = 20_000_000; // comps must be big enough to price
const DAY = 86_400_000;

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!raw || !Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist))
    throw new Error("snapshot.json is not the shape the radar reads");
  return raw;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const round4 = (x: number) => Math.round(x * 1e4) / 1e4;

export const hasToken = (p: Protocol) =>
  p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;

export interface CompSet {
  multiple: number;      // shrunk category median mcap/TVL
  rawMedian: number | null;
  count: number;         // token-bearing comps in the category
  names: string[];       // up to three largest comps, for the detail view
}

/** Category comp multiples from the snapshot's token-bearing protocols. */
export function compMultiples(snap: Snapshot): { global: number; byCategory: Map<string, CompSet> } {
  const ratios = new Map<string, { r: number; name: string; mcap: number }[]>();
  const all: number[] = [];
  for (const p of snap.protocols) {
    if (!p.mcap_usd || p.tvl_usd < COMP_MIN_TVL || !p.category) continue;
    const r = clamp(p.mcap_usd / p.tvl_usd, 0.01, 3);
    all.push(r);
    const list = ratios.get(p.category) ?? [];
    list.push({ r, name: p.name, mcap: p.mcap_usd });
    ratios.set(p.category, list);
  }
  const global = median(all);
  const byCategory = new Map<string, CompSet>();
  for (const [cat, list] of ratios) {
    const raw = median(list.map((x) => x.r));
    // Shrink thin categories toward the global median: weight n/(n+3).
    const w = list.length / (list.length + 3);
    byCategory.set(cat, {
      multiple: round4(w * raw + (1 - w) * global),
      rawMedian: round4(raw),
      count: list.length,
      names: [...list].sort((a, b) => b.mcap - a.mcap).slice(0, 3).map((x) => x.name),
    });
  }
  return { global: round4(global), byCategory };
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (!listedAt) return null;
  const d = Math.floor((Date.parse(asOf + "T00:00:00Z") - Date.parse(listedAt + "T00:00:00Z")) / DAY);
  return Number.isFinite(d) ? Math.max(0, d) : null;
}

export interface Valuation {
  implied: number; multiple: number; compCount: number; compNames: string[];
  momentum: number; maturity: number; breadth: number; age: number | null;
  score: number; // 0..100 signal strength, for the board's bars (not the rank)
}

export function valueProtocol(p: Protocol, snap: Snapshot, comps: ReturnType<typeof compMultiples>): Valuation {
  const comp = (p.category && comps.byCategory.get(p.category)) || null;
  const multiple = comp ? comp.multiple : comps.global;
  const change = clamp(p.change_7d ?? 0, -50, 80);
  const momentum = 1 + (change / 100) * 0.4;
  const age = ageDays(snap.as_of, p.listed_at);
  const maturity = 0.65 + 0.35 * Math.min(age ?? 365, 1095) / 1095;
  const breadth = 1 + 0.03 * Math.min(Math.max(p.chains.length - 1, 0), 6);
  const implied = Math.max(1, Math.round(p.tvl_usd * multiple * momentum * maturity * breadth));
  // Signal score: how much evidence backs the number — size, momentum,
  // maturity, breadth and comp depth. Display only; rank is by value.
  const size = clamp((Math.log10(Math.max(p.tvl_usd, 1)) - 6.7) / 2.8, 0, 1);
  const score = Math.round(100 * clamp(
    0.42 * size + 0.2 * clamp(0.5 + change / 80, 0, 1) +
    0.18 * ((maturity - 0.65) / 0.35) + 0.1 * ((breadth - 1) / 0.18) +
    0.1 * clamp((comp?.count ?? 0) / 6, 0, 1), 0, 1));
  return {
    implied, multiple, compCount: comp?.count ?? 0, compNames: comp?.names ?? [],
    momentum: round4(momentum), maturity: round4(maturity), breadth: round4(breadth),
    age, score,
  };
}

// ---- farm plans -----------------------------------------------------------
// Concrete steps derived from the protocol's own record: category decides
// the core action, TVL decides sensible capital, age decides hold length,
// chains decide where. Every step states cost and time; risks are named,
// never hidden. Generic guidance only — no protocol is endorsed.

function capitalFor(p: Protocol): number {
  if (p.tvl_usd >= 1e9) return 250;
  if (p.tvl_usd >= 2.5e8) return 150;
  if (p.tvl_usd >= 5e7) return 100;
  return 50;
}

function coreAction(p: Protocol, capital: number, chain: string): string {
  const c = (p.category ?? "").toLowerCase();
  const n = p.name;
  if (/risk curator|allocator|curator/.test(c))
    return `Deposit $${capital} of USDC into a ${n} vault on ${chain}; curator vaults are where its fees and any future points accrue.`;
  if (/lend|cdp|collateral/.test(c))
    return `Supply $${capital} of USDC to ${n} on ${chain}, then borrow a small amount against it and repay — both sides of the book usually count.`;
  if (/dex|basis|yield|farm/.test(c))
    return `Provide $${capital} of liquidity to ${n}'s deepest pool on ${chain} and leave it earning; LP time is the metric launches reward.`;
  if (/rwa/.test(c))
    return `Mint or buy $${capital} of ${n}'s yield asset on ${chain} and hold it in your own wallet, not on an exchange.`;
  if (/stable|wrapper/.test(c))
    return `Mint $${capital} of ${n}'s stable asset on ${chain} and use it in one partner pool so the balance is seen working.`;
  if (/restak|staking/.test(c))
    return `Stake $${capital} of the native asset through ${n} on ${chain} and keep the receipt token; do not wrap it further.`;
  if (/insurance/.test(c))
    return `Buy $${capital} of cover through ${n} on ${chain} and let the policy run its full term.`;
  if (/chain|payments|governance/.test(c))
    return `Bridge $${capital} to ${chain} and use ${n}'s core product weekly — transactions, not idle balance, are the signal here.`;
  return `Deposit $${capital} of USDC into ${n} on ${chain} and use its core product once a week.`;
}

export function farmSteps(p: Protocol, age: number | null): string[] {
  const chain = p.chains[0] ?? "its main chain";
  const capital = capitalFor(p);
  const hold = age === null ? 45 : age < 180 ? 60 : age < 365 ? 45 : 30;
  const gas = capital >= 150 ? 8 : 4;
  const second = p.chains.length > 1
    ? `Repeat a smaller $${Math.round(capital / 2)} position on ${p.chains[1]}; multi-chain activity is cheap insurance if a launch weights breadth. Cost: $${Math.round(capital / 2)} capital, ~$3 gas. Time: 15 minutes.`
    : `Add one governance-adjacent action: join ${p.name}'s forum or Discord and link the same wallet if it offers a profile. Cost: no capital. Time: 10 minutes.`;
  return [
    `Use a fresh wallet funded only with farm capital; keep the seed phrase offline and never sign from your main wallet. Cost: ~$3 gas to fund. Time: 5 minutes.`,
    `${coreAction(p, capital, chain)} Cost: $${capital} capital at risk, ~$${gas} gas. Time: 15 minutes to set up.`,
    second,
    `Stay active for at least ${hold} days with one real action a week (deposit, swap, borrow or vote) so the wallet appears in several snapshots, not one. Cost: ~$2 gas a week. Time: 10 minutes a week.`,
    `Check ${p.name}'s own site and docs monthly for a points or season programme; only ever claim from links the protocol itself publishes. Cost: free to check; never pay to claim. Time: 10 minutes.`,
    `Log wallet, dates, amounts and transaction hashes; review monthly and exit if TVL falls 40% or the team goes silent. Risk: smart-contract, depeg and illiquidity losses are real. Cost: nothing. Time: 5 minutes.`,
  ];
}

// ---- board ----------------------------------------------------------------

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const EXCLUDED_EARLY = new Set(["CEX", "Bridge", "Canonical Bridge", "Liquid Staking",
  "Liquid Restaking", "Restaked BTC"]);

/** Early-radar eligibility: pre-token and not a wrapped/staked/versioned shell. */
export function isEarlyCandidate(p: Protocol): boolean {
  return !hasToken(p) && !EXCLUDED_EARLY.has(p.category ?? "") &&
    !VERSIONED.test(p.name) && !/\b(wrapped|staked|staking)\b/i.test(p.name);
}

export interface BoardRow {
  rank: number; slug: string; name: string; category: string | null;
  chains: string[]; tvl_usd: number; change_7d: number | null;
  listed_at: string | null; age_days: number | null; watchlist: boolean;
  implied_value_usd: number; score: number;
  model: { comp_multiple: number; comp_count: number; comp_names: string[];
    momentum: number; maturity: number; breadth: number };
  farm_steps: string[];
}

export function buildBoard(snap: Snapshot): { rows: BoardRow[]; globalMultiple: number } {
  const comps = compMultiples(snap);
  const bySlug = new Map(snap.protocols.map((p) => [p.slug, p]));
  const watch = new Set(snap.watchlist);
  const chosen = new Map<string, Protocol>();
  for (const slug of snap.watchlist) {
    const p = bySlug.get(slug);
    if (p) chosen.set(slug, p); // coverage is never gambled
  }
  const early = snap.protocols
    .filter((p) => !chosen.has(p.slug) && isEarlyCandidate(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => ({ p, v: valueProtocol(p, snap, comps) }));
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : 1));
  const rows = scored.map(({ p, v }, i): BoardRow => ({
    rank: i + 1, slug: p.slug, name: p.name, category: p.category,
    chains: p.chains, tvl_usd: p.tvl_usd, change_7d: p.change_7d,
    listed_at: p.listed_at, age_days: v.age, watchlist: watch.has(p.slug),
    implied_value_usd: v.implied, score: v.score,
    model: { comp_multiple: v.multiple, comp_count: v.compCount,
      comp_names: v.compNames, momentum: v.momentum,
      maturity: v.maturity, breadth: v.breadth },
    farm_steps: farmSteps(p, v.age),
  }));
  return { rows, globalMultiple: comps.global };
}

/** Live-token leaders, shown apart from the board as the market's own prices. */
export function liveRows(snap: Snapshot) {
  return snap.protocols
    .filter((p) => hasToken(p) && p.mcap_usd && p.category !== "CEX")
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .slice(0, 12)
    .map((p) => ({ name: p.name, symbol: p.symbol, category: p.category,
      tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd,
      multiple: round4((p.mcap_usd ?? 0) / Math.max(p.tvl_usd, 1)) }));
}

export function boardIssue(rows: BoardRow[], snap: Snapshot): string | null {
  if (rows.length < 100) return `only ${rows.length} rows`;
  const slugs = new Set(rows.map((r) => r.slug));
  const missing = snap.watchlist.filter((s) => !slugs.has(s));
  if (missing.length) return `missing watchlist: ${missing.slice(0, 5).join(", ")}`;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    if (r.rank !== i + 1) return `rank ${i + 1} broken`;
    if (i && r.implied_value_usd > rows[i - 1]!.implied_value_usd) return `value rises at rank ${r.rank}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} farm steps`;
    for (const s of r.farm_steps)
      if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} step length ${s.length}`;
  }
  return null;
}

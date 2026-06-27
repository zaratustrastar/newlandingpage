import { useEffect, useRef, useState } from "react";

import pmfiLogo from "@assets/pmfi-logo.png";

/* ------------------------------------------------------------------ *
 * External links (preserved from the original site, Telegram swapped
 * for Discord per the approved prototype).
 * ------------------------------------------------------------------ */
const LINKS = {
  app: "https://app.pmfi.cc",
  oplend: "https://oplend.pmfi.cc",
  docs: "https://docs.pmfi.cc",
  discord: "https://discord.gg/yFBUUcNpP",
  farcaster: "https://farcaster.xyz/pmfi",
  x: "https://x.com/pmfi_cc",
} as const;

/* Vault accounting endpoints (same origin/paths the production app uses). */
const NAV_URL = "https://app.pmfi.cc/api/arb-vault/nav";
const POSITIONS_URL = "https://app.pmfi.cc/api/arb-vault/positions";

/* ------------------------------------------------------------------ *
 * Live vault stats (TVL, optional est. APR, open pairs).
 * Converted from the original inline fetch into a useEffect hook.
 * Values degrade to "—" if the request fails or is blocked by CORS.
 * ------------------------------------------------------------------ */
type NavMetrics = {
  total_assets_usdc?: number | string;
  tvl?: number | string;
  nav?: number | string;
  apr?: number | string;
  apy?: number | string;
  open_pairs?: number | string;
  open_pair_count?: number | string;
  open_position_count?: number | string;
  open_positions_count?: number | string;
};

type VaultStats = {
  tvl: string | null;
  apr: string | null;
  openPairs: string | null;
  offline: boolean;
};

function toNumber(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function formatUsd(value: unknown): string | null {
  const n = toNumber(value);
  if (n === null) return null;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: n >= 1000 ? 0 : 2,
  }).format(n);
}

/* APR may arrive as a fraction (0.12) or a percent (12); normalize and
 * only surface it when the live source actually provides a finite value.
 * Nothing here is hardcoded. */
function formatApr(value: unknown): string | null {
  const n = toNumber(value);
  if (n === null || n === 0) return null;
  const pct = Math.abs(n) <= 1 ? n * 100 : n;
  return `${pct.toFixed(1)}%`;
}

async function fetchJson(url: string, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(url, {
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal,
  });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.json();
}

function normalizePositions(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    const maybe = obj.positions || obj.open_positions || obj.data || obj.results || obj.items;
    if (Array.isArray(maybe)) return maybe;
  }
  return [];
}

function useVaultStats(): VaultStats {
  const [stats, setStats] = useState<VaultStats>({
    tvl: null,
    apr: null,
    openPairs: null,
    offline: false,
  });

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function load() {
      try {
        const [navResult, posResult] = await Promise.allSettled([
          fetchJson(NAV_URL, controller.signal),
          fetchJson(POSITIONS_URL, controller.signal),
        ]);

        const metrics =
          navResult.status === "fulfilled" ? (navResult.value as NavMetrics) : null;
        const positions =
          posResult.status === "fulfilled" ? normalizePositions(posResult.value) : [];

        const openPairs =
          toNumber(metrics?.open_pairs) ??
          toNumber(metrics?.open_pair_count) ??
          toNumber(metrics?.open_position_count) ??
          toNumber(metrics?.open_positions_count) ??
          (positions.length || null);

        if (!cancelled) {
          setStats({
            tvl: formatUsd(metrics?.total_assets_usdc ?? metrics?.tvl ?? metrics?.nav),
            apr: formatApr(metrics?.apr ?? metrics?.apy),
            openPairs: openPairs !== null ? String(openPairs) : null,
            offline: navResult.status === "rejected",
          });
        }
      } catch {
        if (!cancelled) setStats((s) => ({ ...s, offline: true }));
      }
    }

    load();
    const interval = window.setInterval(load, 60_000);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(interval);
    };
  }, []);

  return stats;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/* ------------------------------------------------------------------ *
 * Ambient perspective wireframe (canvas). Converted from inline JS.
 * ------------------------------------------------------------------ */
function WireGrid() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduce = prefersReducedMotion();
    let raf = 0;
    let t = 0;

    const size = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = "rgba(120,142,184,0.16)";
      ctx.lineWidth = 0.5;
      const cx = canvas.width / 2;
      const cy = canvas.height * 0.34;
      const n = 22;
      for (let i = 0; i <= n; i++) {
        const px = (i / n) * canvas.width;
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.bezierCurveTo(cx, cy, cx, cy, px, canvas.height);
        ctx.stroke();
      }
      const rows = 14;
      for (let j = 0; j <= rows; j++) {
        const py =
          cy + (j / rows) * (canvas.height - cy) * 1.1 + (reduce ? 0 : Math.sin(t * 0.0006 + j) * 1.2);
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(canvas.width, py);
        ctx.globalAlpha = 0.5 * (1 - (j / rows) * 0.5);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (!reduce) {
        t += 16;
        raf = requestAnimationFrame(draw);
      }
    };

    const onResize = () => {
      size();
      if (reduce) draw();
    };

    size();
    draw();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return <canvas ref={canvasRef} className="pmfi-grid-bg" aria-hidden="true" />;
}

/* ------------------------------------------------------------------ *
 * Spread scope (signature visual). The pairs below are ILLUSTRATIVE
 * sample data — they are not wired to a live endpoint, and the panel
 * is labelled accordingly.
 * ------------------------------------------------------------------ */
type SamplePair = {
  name: string;
  poly: number;
  kalshi: number;
  ps: string;
  ks: string;
};

const SAMPLE_PAIRS: SamplePair[] = [
  { name: "Fed cuts rates in March?", poly: 0.52, kalshi: 0.45, ps: "YES", ks: "NO" },
  { name: "BTC above $120k by Q3?", poly: 0.61, kalshi: 0.36, ps: "YES", ks: "NO" },
  { name: "Govt shutdown this month?", poly: 0.44, kalshi: 0.53, ps: "YES", ks: "NO" },
  { name: "ETH ETF inflow record?", poly: 0.58, kalshi: 0.4, ps: "YES", ks: "NO" },
  { name: "CPI prints below 3.0%?", poly: 0.49, kalshi: 0.48, ps: "YES", ks: "NO" },
];

function SpreadScope() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const id = window.setInterval(() => {
      setIndex((i) => (i + 1) % SAMPLE_PAIRS.length);
    }, 3600);
    return () => window.clearInterval(id);
  }, []);

  const p = SAMPLE_PAIRS[index];
  const total = p.poly + p.kalshi;
  const edge = Math.max(0, 1 - total);
  const yesPct = p.poly * 100;
  const noPct = p.kalshi * 100;
  const edgePct = edge * 100;

  return (
    <div className="scope" aria-label="Illustrative spread-capture visualization">
      <div className="scope-head">
        <span className="label">Spread_Scope</span>
        <span className="live">◇ ILLUSTRATIVE</span>
      </div>
      <div className="scope-body">
        {/* gauge column */}
        <div className="gauge">
          <div className="dollar-line">
            <span>$1.00</span>
          </div>
          <div className="track">
            <div className="seg edge-zone" style={{ top: "0%", height: `${edgePct}%` }}>
              <span>
                +{edgePct.toFixed(1)}¢
                <br />
                EDGE
              </span>
            </div>
            <div className="seg leg-no" style={{ top: `${edgePct}%`, height: `${noPct}%` }}>
              <span className="leg-l">NO</span>
            </div>
            <div
              className="seg leg-yes"
              style={{ top: `${edgePct + noPct}%`, height: `${yesPct}%` }}
            >
              <span className="leg-l">YES</span>
            </div>
          </div>
        </div>

        {/* readout column */}
        <div className="readout">
          <div className="pair-name">{p.name}</div>
          <div className="venue">
            <div className="top">
              <span className="vn">POLYMARKET</span>
              <span className="side yes">{p.ps}</span>
            </div>
            <div className="px">
              {p.poly.toFixed(2)}
              <small>per share</small>
            </div>
          </div>
          <div className="venue">
            <div className="top">
              <span className="vn">KALSHI</span>
              <span className="side no">{p.ks}</span>
            </div>
            <div className="px">
              {p.kalshi.toFixed(2)}
              <small>per share</small>
            </div>
          </div>
          <div className="capture">
            <span className="clab">Edge captured</span>
            <span className="cval">+{edgePct.toFixed(1)}¢ / $1</span>
          </div>
          <span className="label" style={{ fontSize: "9px", letterSpacing: "0.14em" }}>
            Sample pairs · not live data
          </span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Static content
 * ------------------------------------------------------------------ */
const FLOW_STEPS = [
  {
    n: "01",
    title: "Deposit USDC",
    text: "Deposit USDC on Base. A vault report processes the request and mints pARB at the official price per share.",
  },
  {
    n: "02",
    title: "Hold pARB shares",
    text: "Your pARB shares track the vault's price per share as captured spreads settle.",
  },
  {
    n: "03",
    title: "Automated execution",
    text: "The vault buys YES and NO whenever their combined cost is below $1 after fees.",
  },
  {
    n: "04",
    title: "Redeem to USDC",
    text: "Request redemption and pARB is priced to USDC at the official PPS. Requests are processed by report in FIFO order, subject to vault liquidity.",
  },
];

const MANUAL_PROBLEMS = [
  "Decisions happen under pressure",
  "Reaction time is slow",
  "Arbitrage windows are missed",
  "Positions are harder to manage",
];

const VAULT_EXECUTION = [
  "Monitors pricing conditions continuously",
  "Executes by predefined rules",
  "Captures valid spread conditions",
  "Packages execution into vault shares",
];

/* ------------------------------------------------------------------ *
 * Page
 * ------------------------------------------------------------------ */
export default function Home() {
  const stats = useVaultStats();

  return (
    <div className="pmfi-landing">
      <WireGrid />
      <div className="pmfi-glow" aria-hidden="true" />

      {/* top bar */}
      <header className="pm-header">
        <div className="wrap bar">
          <div className="brand">
            <img className="brand-mark" src={pmfiLogo} alt="PMFI logo" />
            <span className="brand-name">PMFI</span>
            <span className="tag">Prediction&nbsp;Market&nbsp;Finance</span>
          </div>
          <nav className="top" aria-label="Primary">
            <a className="txt" href="#products">
              Products
            </a>
            <a className="txt" href="#how">
              How&nbsp;it&nbsp;works
            </a>
            <a className="txt" href={LINKS.docs} target="_blank" rel="noopener noreferrer">
              Docs
            </a>
            <a className="btn solid" href={LINKS.app} target="_blank" rel="noopener noreferrer">
              Launch&nbsp;App&nbsp;↗
            </a>
          </nav>
        </div>
      </header>

      <main>
        {/* hero */}
        <section className="hero">
          <div className="wrap hero-grid">
            <div>
              <span className="eyebrow">Live beta · Base network</span>
              <h1 className="display">
                The DeFi layer
                <br />
                <span className="alt">
                  for prediction
                  <br />
                  markets
                </span>
              </h1>
              <p className="lede">
                PMFI is the capital layer for prediction markets. Deposit USDC into pARBITRAGE for
                automated cross-venue arbitrage, borrow or lend through OpLend, and access
                executable opportunities through our x402 Spread Intelligence data endpoint.
              </p>
              <div className="cta-row">
                <a className="btn solid" href={LINKS.app} target="_blank" rel="noopener noreferrer">
                  Deposit&nbsp;USDC&nbsp;↗
                </a>
                <a className="btn" href="#products">
                  See the products
                </a>
              </div>

              <div className="stat-strip" aria-label="Live protocol stats">
                <div className="stat">
                  <div className="l label">
                    Vault TVL{!stats.offline && <span className="pulse" aria-hidden="true" />}
                  </div>
                  <div className="v">{stats.tvl ?? "—"}</div>
                </div>
                <div className="stat">
                  <div className="l label">Est. APR</div>
                  <div className="v">
                    {stats.apr ?? "—"}
                    <span className="sub">{stats.apr ? "estimate" : "live in app"}</span>
                  </div>
                </div>
                <div className="stat">
                  <div className="l label">Open pairs</div>
                  <div className="v">{stats.openPairs ?? "—"}</div>
                </div>
              </div>
            </div>

            <SpreadScope />
          </div>
        </section>

        {/* how it works */}
        <section className="block" id="how">
          <div className="wrap">
            <div className="sec-head">
              <span className="eyebrow">Mechanism</span>
              <h2 className="display">How spread capture works</h2>
              <p>
                Equivalent prediction markets often price the same outcome differently across
                venues. When PMFI can pair YES + NO exposure for less than $1.00 after fees, the gap
                is locked in at settlement.
              </p>
            </div>

            <div className="flow">
              {FLOW_STEPS.map((step, i) => (
                <div className="step" key={step.n}>
                  <span className="n">{step.n}</span>
                  {i < FLOW_STEPS.length - 1 && <span className="arrow">→</span>}
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </div>
              ))}
            </div>

            <div className="source-note">
              <h4>Where the edge comes from</h4>
              <p>
                A single outcome trades on Polymarket and Kalshi at the same time. Buy YES on one
                venue and NO on the other for a combined 97¢, and at settlement exactly one pays out
                $1 — the 3¢ gap is the captured edge, independent of who wins.
              </p>
            </div>
          </div>
        </section>

        {/* products */}
        <section className="block" id="products">
          <div className="wrap">
            <div className="sec-head">
              <span className="eyebrow">Three ways in</span>
              <h2 className="display">Built on the spread</h2>
              <p>
                One engine, three products — deposit and earn, borrow against allowlisted collateral,
                or buy the signal feed.
              </p>
            </div>

            <div className="products">
              {/* vault */}
              <article className="card vault">
                <span className="tick" />
                <span className="kicker">01 · Earn</span>
                <h3>pArbitrage Vault</h3>
                <p className="desc">
                  A USDC-denominated vault that executes prediction-market arbitrage automatically —
                  no monitoring, no manual trades. Deposit USDC and the engine captures spreads on
                  your behalf.
                </p>
                <ul>
                  <li>Auto-buys YES + NO under $1 after fees</li>
                  <li>Returns accrue to the pARB price per share</li>
                  <li>Non-custodial · Base · asynchronous deposit / redeem</li>
                </ul>
                <div className="artifact">
                  <div className="yn-mini">
                    <div>
                      <div className="lbl">YES</div>
                      <div className="val">0.52</div>
                    </div>
                    <div>
                      <div className="lbl">NO</div>
                      <div className="val">0.45</div>
                    </div>
                  </div>
                  <div className="yn-sum">Σ 0.97 → +3.0¢ · illustrative</div>
                </div>
                <div className="card-cta">
                  <a href={LINKS.app} target="_blank" rel="noopener noreferrer">
                    Open Vault →
                  </a>
                  <span className="badge">Live beta</span>
                </div>
              </article>

              {/* oplend */}
              <article className="card lend">
                <span className="tick" />
                <span className="kicker">02 · Borrow</span>
                <h3>OpLend</h3>
                <p className="desc">
                  Options-based lending against allowlisted token collateral. Borrow against approved
                  assets through an options-structured position — without conventional oracle-based
                  LTV liquidations.
                </p>
                <ul>
                  <li>Borrow against allowlisted token collateral</li>
                  <li>Options-structured positions</li>
                  <li>No conventional oracle-LTV liquidations</li>
                </ul>
                <div className="artifact">
                  <div className="spec-row">
                    <span className="k">COLLATERAL</span>
                    <span className="val">Allowlisted tokens</span>
                  </div>
                  <div className="spec-row">
                    <span className="k">STRUCTURE</span>
                    <span className="val">Options-based</span>
                  </div>
                  <div className="spec-row">
                    <span className="k">LIQUIDATION</span>
                    <span className="val">No oracle LTV</span>
                  </div>
                </div>
                <div className="card-cta">
                  <a href={LINKS.oplend} target="_blank" rel="noopener noreferrer">
                    Open OpLend →
                  </a>
                  <span className="badge">Live</span>
                </div>
              </article>

              {/* x402 */}
              <article className="card x402">
                <span className="tick" />
                <span className="kicker">03 · Build</span>
                <h3>x402 Spread Intelligence</h3>
                <p className="desc">
                  The signal feed behind the vault, exposed as a machine-payable endpoint. Agents
                  pull ranked cross-market arbitrage opportunities — filter by edge, projected APR,
                  deployable liquidity and projected profit — and pay per query in USDC. No accounts,
                  no API keys.
                </p>
                <ul>
                  <li>Filter by edge, APR, liquidity, profit</li>
                  <li>0.05 USDC per query on Base via x402</li>
                  <li>Callable by agents · discoverable via Bankr</li>
                </ul>
                <div className="artifact">
                  <div className="http402">
                    <span className="g">→</span> GET /api/x402/spread-intelligence
                    <br />
                    <b>402</b> Payment Required
                    <br />
                    <span className="g">←</span> X-PAYMENT: <b>0.05 USDC</b> · base
                  </div>
                </div>
                <div className="card-cta">
                  <a href={LINKS.docs} target="_blank" rel="noopener noreferrer">
                    Read the API →
                  </a>
                  <span className="badge">For agents</span>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* manual vs vault */}
        <section className="block">
          <div className="wrap">
            <div className="sec-head">
              <span className="eyebrow">Why automate</span>
              <h2 className="display">Manual arbitrage is hard</h2>
              <p>
                Valid arbitrage means pairing equivalent markets, pricing fees, checking liquidity
                and managing positions across venues — all before the spread disappears. PMFI does it
                by rule, in code.
              </p>
            </div>

            <div className="versus">
              <div className="vbox weak">
                <div className="vh">
                  <span className="vt">Manual execution</span>
                  <span className="dot r" />
                </div>
                <ul>
                  {MANUAL_PROBLEMS.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="vmid">MANUAL → VAULT</div>
              <div className="vbox strong">
                <div className="vh">
                  <span className="vt">PMFI vault execution</span>
                  <span className="dot g" />
                </div>
                <ul>
                  {VAULT_EXECUTION.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* closing */}
        <section className="block">
          <div className="wrap closing">
            <span className="eyebrow">Start now</span>
            <h2 className="display">
              Put the spread
              <br />
              to work
            </h2>
            <p className="lede">
              Deposit in minutes. The vault handles execution — you hold pARB shares that reprice as
              spreads settle.
            </p>
            <div className="cta-row">
              <a className="btn solid" href={LINKS.app} target="_blank" rel="noopener noreferrer">
                Launch App&nbsp;↗
              </a>
              <a className="btn" href={LINKS.docs} target="_blank" rel="noopener noreferrer">
                Read Docs
              </a>
            </div>

            <div className="risk" style={{ textAlign: "left" }}>
              <span className="label">Risk disclosure</span>
              <p>
                PMFI is currently in beta. Vault performance is not guaranteed. Automated strategies
                may carry execution, settlement, smart-contract and operational risks. Audit is
                pending. Nothing here is financial advice.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* footer */}
      <footer className="pm-footer">
        <div className="wrap foot">
          <div className="brand">
            <img className="brand-mark" src={pmfiLogo} alt="PMFI logo" />
            <span className="brand-name">PMFI</span>
          </div>
          <div className="links">
            <a href={LINKS.app} target="_blank" rel="noopener noreferrer">
              App
            </a>
            <a href={LINKS.oplend} target="_blank" rel="noopener noreferrer">
              OpLend
            </a>
            <a href={LINKS.docs} target="_blank" rel="noopener noreferrer">
              Docs
            </a>
            <a href={LINKS.discord} target="_blank" rel="noopener noreferrer">
              Discord
            </a>
            <a href={LINKS.farcaster} target="_blank" rel="noopener noreferrer">
              Farcaster
            </a>
            <a href={LINKS.x} target="_blank" rel="noopener noreferrer">
              X
            </a>
          </div>
          <div className="copy">PMFI · DeFi layer for prediction markets · Base</div>
        </div>
      </footer>
    </div>
  );
}

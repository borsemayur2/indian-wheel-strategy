import { useMemo, useState } from 'react';
import {
  NSE_STOCKS,
  MONTHS,
  formatINR,
  estimateOptionPremium,
  estimateNSECharges,
} from './data/nseStocks';

function PnLChart({ trades }) {
  const points = useMemo(() => {
    let cum = 0;
    const pts = [{ label: 'Start', value: 0 }];
    trades.forEach((t, idx) => {
      cum += t.netPnl;
      pts.push({ label: `#${idx + 1}`, value: cum });
    });
    return pts;
  }, [trades]);

  const width = 520;
  const height = 180;
  const pad = 28;

  const values = points.map((p) => p.value);
  const minVal = Math.min(0, ...values);
  const maxVal = Math.max(1000, ...values);
  const range = maxVal - minVal || 1;

  const coords = points.map((p, i) => {
    const x = pad + (i / Math.max(1, points.length - 1)) * (width - pad * 2);
    const y = height - pad - ((p.value - minVal) / range) * (height - pad * 2);
    return { x, y, ...p };
  });

  const pathD = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const zeroY = height - pad - ((0 - minVal) / range) * (height - pad * 2);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto' }}>
      <line
        x1={pad}
        y1={zeroY}
        x2={width - pad}
        y2={zeroY}
        stroke="#334155"
        strokeDasharray="4 4"
      />
      {coords.length > 1 && (
        <path
          d={pathD}
          fill="none"
          stroke="#38bdf8"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {coords.map((c, i) => (
        <g key={i}>
          <circle
            cx={c.x}
            cy={c.y}
            r="4"
            fill={c.value >= 0 ? '#10b981' : '#f43f5e'}
            stroke="#0b0f17"
            strokeWidth="1.5"
          />
        </g>
      ))}
      <text x={pad} y={16} fill="#94a3b8" fontSize="11" fontFamily="JetBrains Mono">
        Max: {formatINR(maxVal)}
      </text>
      <text x={width - pad} y={16} textAnchor="end" fill="#94a3b8" fontSize="11" fontFamily="JetBrains Mono">
        Net: {formatINR(values[values.length - 1] || 0)}
      </text>
    </svg>
  );
}

export default function App() {
  const [stockIdx, setStockIdx] = useState(0);
  const stock = NSE_STOCKS[stockIdx];

  // Wheel state: 'CSP' (Cash-Secured Put) or 'CC' (Covered Call)
  const [phase, setPhase] = useState('CSP');
  const [spot, setSpot] = useState(stock.spot);
  const [monthIdx, setMonthIdx] = useState(0);
  const [costBasis, setCostBasis] = useState(null);
  const [includeCharges, setIncludeCharges] = useState(true);

  const [strike, setStrike] = useState(
    Math.round((stock.spot * 0.96) / stock.strikeStep) * stock.strikeStep
  );
  const [premium, setPremium] = useState(() =>
    estimateOptionPremium(
      stock.spot,
      Math.round((stock.spot * 0.96) / stock.strikeStep) * stock.strikeStep,
      stock.iv,
      true
    )
  );
  const [expirySpot, setExpirySpot] = useState(stock.spot);
  const [trades, setTrades] = useState([]);

  const selectStock = (idx) => {
    const next = NSE_STOCKS[idx];
    setStockIdx(idx);
    setPhase('CSP');
    setSpot(next.spot);
    setExpirySpot(next.spot);
    setCostBasis(null);
    setMonthIdx(0);
    setTrades([]);
    const defaultStrike =
      Math.round((next.spot * 0.96) / next.strikeStep) * next.strikeStep;
    setStrike(defaultStrike);
    setPremium(estimateOptionPremium(next.spot, defaultStrike, next.iv, true));
  };

  const handleStrikeChange = (newStrike) => {
    const val = Number(newStrike);
    setStrike(val);
    setPremium(estimateOptionPremium(spot, val, stock.iv, phase === 'CSP'));
  };

  const lotValue = strike * stock.lotSize;
  const grossPremium = premium * stock.lotSize;
  const charges = includeCharges
    ? estimateNSECharges(strike, stock.lotSize, premium)
    : 0;
  const netPremium = grossPremium - charges;

  const totalRealizedPnl = trades.reduce((acc, t) => acc + t.netPnl, 0);
  const capitalDeployed = phase === 'CC' && costBasis ? costBasis * stock.lotSize : lotValue;
  const roiPct = capitalDeployed > 0 ? (totalRealizedPnl / capitalDeployed) * 100 : 0;

  const simulateExpiry = () => {
    const expSpot = Number(expirySpot);
    const monthLabel = MONTHS[monthIdx % MONTHS.length];

    if (phase === 'CSP') {
      const assigned = expSpot <= strike;
      const netPnl = netPremium;
      const entry = {
        id: trades.length + 1,
        month: monthLabel,
        type: 'SELL PUT (CSP)',
        strike,
        expirySpot: expSpot,
        premium,
        charges,
        outcome: assigned ? 'Assigned (Bought 1 Lot)' : 'Expired OTM (Kept Premium)',
        netPnl,
        assigned,
      };
      setTrades([entry, ...trades]);
      setSpot(expSpot);
      setMonthIdx((m) => m + 1);

      if (assigned) {
        const effectiveCost = strike - premium;
        setCostBasis(effectiveCost);
        setPhase('CC');
        const nextCallStrike =
          Math.ceil((Math.max(expSpot, strike) * 1.03) / stock.strikeStep) *
          stock.strikeStep;
        setStrike(nextCallStrike);
        setPremium(estimateOptionPremium(expSpot, nextCallStrike, stock.iv, false));
      } else {
        const nextPutStrike =
          Math.round((expSpot * 0.96) / stock.strikeStep) * stock.strikeStep;
        setStrike(nextPutStrike);
        setPremium(estimateOptionPremium(expSpot, nextPutStrike, stock.iv, true));
      }
      setExpirySpot(expSpot);
    } else {
      // Phase: Covered Call
      const calledAway = expSpot >= strike;
      const capitalGain = calledAway ? (strike - costBasis) * stock.lotSize : 0;
      const netPnl = netPremium + (calledAway ? (strike - (costBasis + premium)) * stock.lotSize : 0);
      // Note: costBasis already had initial put premium subtracted, so let's compute clean leg P&L:
      // Actually, let's record leg P&L = netPremium + (calledAway ? (strike - lastAssignedStrike) * lotSize : 0)
      // Since costBasis = assignedStrike - putPremium, (strike - costBasis) includes putPremium.
      // To avoid double-counting putPremium, we use:
      const stockLegPnl = calledAway ? (strike - costBasis) * stock.lotSize - premium * stock.lotSize : 0;
      const legNetPnl = calledAway ? netPremium + stockLegPnl : netPremium;

      const entry = {
        id: trades.length + 1,
        month: monthLabel,
        type: 'SELL CALL (CC)',
        strike,
        expirySpot: expSpot,
        premium,
        charges,
        outcome: calledAway ? 'Called Away (Sold 1 Lot)' : 'Expired OTM (Kept Premium)',
        netPnl: legNetPnl,
        assigned: calledAway,
      };
      setTrades([entry, ...trades]);
      setSpot(expSpot);
      setMonthIdx((m) => m + 1);

      if (calledAway) {
        setPhase('CSP');
        setCostBasis(null);
        const nextPutStrike =
          Math.round((expSpot * 0.96) / stock.strikeStep) * stock.strikeStep;
        setStrike(nextPutStrike);
        setPremium(estimateOptionPremium(expSpot, nextPutStrike, stock.iv, true));
      } else {
        setCostBasis((cb) => Math.max(0, cb - premium));
        const nextCallStrike =
          Math.ceil((expSpot * 1.03) / stock.strikeStep) * stock.strikeStep;
        setStrike(nextCallStrike);
        setPremium(estimateOptionPremium(expSpot, nextCallStrike, stock.iv, false));
      }
      setExpirySpot(expSpot);
    }
  };

  return (
    <div className="container">
      <header className="header">
        <div>
          <div className="header-title">
            <h1 style={{ fontSize: '1.45rem', fontWeight: 700 }}>
              NSE Wheel Strategy Simulator
            </h1>
            <span className="badge">Indian F&O Demo</span>
          </div>
          <p className="text-muted" style={{ fontSize: '0.88rem', marginTop: '0.25rem' }}>
            Interactive Cash-Secured Put & Covered Call simulator with NSE lot sizes, INR (₹)
            margins, and STT/brokerage estimates.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <label style={{ fontSize: '0.82rem', color: 'var(--muted)', display: 'flex', gap: '0.4rem', alignItems: 'center', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={includeCharges}
              onChange={(e) => setIncludeCharges(e.target.checked)}
            />
            Include NSE/STT Charges
          </label>
          <button
            className="btn btn-secondary"
            onClick={() => selectStock(stockIdx)}
          >
            Reset Demo
          </button>
        </div>
      </header>

      {/* KPI Row */}
      <div className="grid-kpi">
        <div className="card">
          <div className="kpi-label">Active Underlying</div>
          <div className="kpi-value mono">{stock.symbol}</div>
          <div className="kpi-sub">
            Spot: <span className="mono text-accent">{formatINR(spot)}</span> · Lot: {stock.lotSize}
          </div>
        </div>
        <div className="card">
          <div className="kpi-label">Capital / Margin Req.</div>
          <div className="kpi-value mono">{formatINR(capitalDeployed)}</div>
          <div className="kpi-sub">
            {phase === 'CSP' ? '100% Cash-Secured Put' : `Holding 1 Lot @ ${formatINR(costBasis)}`}
          </div>
        </div>
        <div className="card">
          <div className="kpi-label">Total Realized P&L</div>
          <div
            className={`kpi-value mono ${
              totalRealizedPnl >= 0 ? 'text-emerald' : 'text-rose'
            }`}
          >
            {formatINR(totalRealizedPnl)}
          </div>
          <div className="kpi-sub">
            {trades.length} {trades.length === 1 ? 'cycle' : 'cycles'} completed
          </div>
        </div>
        <div className="card">
          <div className="kpi-label">Cumulative ROI</div>
          <div
            className={`kpi-value mono ${
              roiPct >= 0 ? 'text-emerald' : 'text-rose'
            }`}
          >
            {roiPct.toFixed(2)}%
          </div>
          <div className="kpi-sub">On deployed capital</div>
        </div>
      </div>

      {/* Main Workspace */}
      <div className="main-grid">
        {/* Left: Trade Ticket */}
        <div className="card">
          <div className="section-title">
            <span>1. Select NSE F&O Stock & Configure Leg</span>
            <span className="mono text-muted" style={{ fontSize: '0.8rem' }}>
              {MONTHS[monthIdx % MONTHS.length]} Expiry
            </span>
          </div>

          <div className="stock-pills">
            {NSE_STOCKS.map((s, idx) => (
              <button
                key={s.symbol}
                className={`stock-pill ${idx === stockIdx ? 'active' : ''}`}
                onClick={() => selectStock(idx)}
              >
                {s.symbol}
              </button>
            ))}
          </div>

          <div className={`phase-banner ${phase === 'CSP' ? 'phase-csp' : 'phase-cc'}`}>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                {phase === 'CSP'
                  ? 'Phase 1: Sell Cash-Secured Put (CSP)'
                  : 'Phase 2: Sell Covered Call (CC)'}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                {phase === 'CSP'
                  ? 'Collect premium while waiting to buy shares at a discount.'
                  : `Holding ${stock.lotSize} shares. Collect premium while waiting to sell.`}
              </div>
            </div>
            <span className={`pill-tag ${phase === 'CSP' ? 'tag-csp' : 'tag-cc'}`}>
              {phase}
            </span>
          </div>

          <div className="form-grid">
            <div className="field">
              <label>Strike Price (₹)</label>
              <input
                type="number"
                step={stock.strikeStep}
                value={strike}
                onChange={(e) => handleStrikeChange(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Option Premium (₹ / share)</label>
              <input
                type="number"
                step="0.5"
                value={premium}
                onChange={(e) => setPremium(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="summary-box">
            <div className="summary-row">
              <span className="text-muted">Lot Size ({stock.symbol})</span>
              <span className="mono">{stock.lotSize} shares</span>
            </div>
            <div className="summary-row">
              <span className="text-muted">Gross Premium Collected</span>
              <span className="mono text-emerald">+{formatINR(grossPremium)}</span>
            </div>
            {includeCharges && (
              <div className="summary-row">
                <span className="text-muted">Est. Brokerage + STT + GST</span>
                <span className="mono text-rose">-{formatINR(charges)}</span>
              </div>
            )}
            <div className="summary-row total">
              <span>Net Premium Credit</span>
              <span className="mono text-emerald">+{formatINR(netPremium)}</span>
            </div>
          </div>

          {/* Expiry Simulator */}
          <div style={{ marginBottom: '1rem' }}>
            <div className="section-title" style={{ marginBottom: '0.5rem' }}>
              <span>2. Simulate Expiry Price</span>
              <span className="mono text-accent">{formatINR(expirySpot)}</span>
            </div>

            <input
              type="range"
              className="slider"
              min={Math.round(spot * 0.8)}
              max={Math.round(spot * 1.2)}
              step={Math.max(1, Math.round(stock.strikeStep / 2))}
              value={expirySpot}
              onChange={(e) => setExpirySpot(Number(e.target.value))}
            />

            <div className="scenario-btns">
              <button
                className="btn btn-secondary"
                onClick={() => setExpirySpot(Math.round(spot * 1.05))}
              >
                Bullish (+5%)
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => setExpirySpot(spot)}
              >
                Flat (0%)
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => setExpirySpot(Math.round(spot * 0.96))}
              >
                Dip (-4%)
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => setExpirySpot(Math.round(spot * 0.91))}
              >
                Crash (-9%)
              </button>
            </div>
          </div>

          <button className="btn btn-primary" onClick={simulateExpiry}>
            Run {MONTHS[monthIdx % MONTHS.length]} Expiry →
          </button>
        </div>

        {/* Right: Chart & How It Works */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div className="card">
            <div className="section-title">
              <span>Cumulative Wheel P&L</span>
              <span className="text-muted" style={{ fontSize: '0.8rem' }}>
                INR (₹)
              </span>
            </div>
            <PnLChart trades={trades} />
          </div>

          <div className="card">
            <div className="section-title">
              <span>How the NSE Wheel Works</span>
            </div>
            <ol
              style={{
                paddingLeft: '1.2rem',
                fontSize: '0.86rem',
                color: 'var(--muted)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem',
              }}
            >
              <li>
                <strong style={{ color: 'var(--text)' }}>Sell Cash-Secured Put:</strong>{' '}
                Keep cash ready for 1 NSE lot. If stock stays above strike, keep premium
                and repeat.
              </li>
              <li>
                <strong style={{ color: 'var(--text)' }}>Get Assigned:</strong> If stock
                closes below strike at expiry, you buy 1 lot at strike (minus premium
                already collected).
              </li>
              <li>
                <strong style={{ color: 'var(--text)' }}>Sell Covered Call:</strong> Sell
                OTM calls against your shares to generate monthly income and lower cost
                basis.
              </li>
              <li>
                <strong style={{ color: 'var(--text)' }}>Called Away:</strong> When stock
                closes above call strike, shares are sold for a profit and the wheel
                restarts.
              </li>
            </ol>
          </div>
        </div>
      </div>

      {/* Trade Ledger */}
      <div className="card">
        <div className="section-title">
          <span>Trade Ledger ({trades.length})</span>
        </div>
        {trades.length === 0 ? (
          <p className="text-muted" style={{ fontSize: '0.88rem' }}>
            No expiries simulated yet. Adjust the expiry price above and click{' '}
            <strong>Run Expiry</strong> to start the wheel.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Expiry</th>
                  <th>Leg</th>
                  <th>Strike</th>
                  <th>Expiry Spot</th>
                  <th>Premium</th>
                  <th>Charges</th>
                  <th>Outcome</th>
                  <th>Net P&L</th>
                </tr>
              </thead>
              <tbody>
                {trades.map((t) => (
                  <tr key={t.id}>
                    <td className="mono text-muted">{t.id}</td>
                    <td>{t.month}</td>
                    <td>
                      <span
                        className={`pill-tag ${
                          t.type.includes('PUT') ? 'tag-csp' : 'tag-cc'
                        }`}
                      >
                        {t.type}
                      </span>
                    </td>
                    <td className="mono">{formatINR(t.strike)}</td>
                    <td className="mono">{formatINR(t.expirySpot)}</td>
                    <td className="mono">₹{t.premium}</td>
                    <td className="mono text-rose">-{formatINR(t.charges)}</td>
                    <td>
                      <span className={t.assigned ? 'text-amber' : 'text-muted'}>
                        {t.outcome}
                      </span>
                    </td>
                    <td
                      className={`mono ${
                        t.netPnl >= 0 ? 'text-emerald' : 'text-rose'
                      }`}
                    >
                      {t.netPnl >= 0 ? '+' : ''}
                      {formatINR(t.netPnl)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

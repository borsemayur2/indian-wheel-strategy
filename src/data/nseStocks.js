export const NSE_STOCKS = [
  {
    symbol: 'RELIANCE',
    name: 'Reliance Industries Ltd',
    sector: 'Energy & Retail',
    spot: 1295,
    lotSize: 250,
    strikeStep: 20,
    iv: 21.5,
  },
  {
    symbol: 'TCS',
    name: 'Tata Consultancy Services',
    sector: 'IT Services',
    spot: 4180,
    lotSize: 175,
    strikeStep: 50,
    iv: 18.2,
  },
  {
    symbol: 'HDFCBANK',
    name: 'HDFC Bank Ltd',
    sector: 'Banking',
    spot: 1740,
    lotSize: 550,
    strikeStep: 20,
    iv: 17.8,
  },
  {
    symbol: 'INFY',
    name: 'Infosys Ltd',
    sector: 'IT Services',
    spot: 1860,
    lotSize: 400,
    strikeStep: 20,
    iv: 22.0,
  },
  {
    symbol: 'SBIN',
    name: 'State Bank of India',
    sector: 'PSU Banking',
    spot: 835,
    lotSize: 750,
    strikeStep: 10,
    iv: 24.5,
  },
  {
    symbol: 'TATAMOTORS',
    name: 'Tata Motors Ltd',
    sector: 'Automobiles',
    spot: 790,
    lotSize: 550,
    strikeStep: 10,
    iv: 28.0,
  },
  {
    symbol: 'ICICIBANK',
    name: 'ICICI Bank Ltd',
    sector: 'Banking',
    spot: 1310,
    lotSize: 700,
    strikeStep: 20,
    iv: 19.0,
  },
];

export const MONTHS = [
  'Dec 2026',
  'Jan 2027',
  'Feb 2027',
  'Mar 2027',
  'Apr 2027',
  'May 2027',
  'Jun 2027',
  'Jul 2027',
  'Aug 2027',
  'Sep 2027',
  'Oct 2027',
  'Nov 2027',
];

export function formatINR(amount) {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  return `${sign}₹${abs.toLocaleString('en-IN', {
    maximumFractionDigits: 0,
  })}`;
}

export function estimateOptionPremium(spot, strike, iv, isPut) {
  // Simplified Black-Scholes-inspired 30-day monthly option premium estimate
  const t = 30 / 365;
  const sigma = iv / 100;
  const intrinsic = isPut ? Math.max(0, strike - spot) : Math.max(0, spot - strike);
  const moneyness = Math.abs(spot - strike) / spot;
  const timeValue = spot * sigma * Math.sqrt(t) * 0.4 * Math.exp(-moneyness * 12);
  return Math.max(2, Math.round((intrinsic + timeValue) * 2) / 2);
}

export function estimateNSECharges(strike, lotSize, premium) {
  // Approximate NSE F&O sell-side charges: ₹20 brokerage + STT (0.1% on sell value) + exchange + GST + SEBI
  const turnover = premium * lotSize;
  const brokerage = 20;
  const stt = turnover * 0.001;
  const exchange = turnover * 0.0005;
  const gst = (brokerage + exchange) * 0.18;
  return Math.round(brokerage + stt + exchange + gst);
}

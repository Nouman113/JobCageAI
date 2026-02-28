function parseSalary(text) {
  const t = String(text || '');
  // Patterns like "$120k-$150k", "$80,000", "EUR 60k", "£50k", hourly
  const rangeRe = /(?:\$|usd\s*)?([0-9]{2,3})\s*k\s*[-–]\s*(?:\$|usd\s*)?([0-9]{2,3})\s*k/ig;
  const singleKRe = /(?:\$|usd\s*)?([0-9]{2,3})\s*k(?!\w)/ig;
  const singleNumRe = /(?:\$|usd\s*)?([0-9]{2,3},?[0-9]{3})(?!\w)/ig;
  const hourlyRe = /(?:\$|usd\s*)?(\d{2,3})\s*(?:per\s*)?(?:hour|hr)/ig;
  let min = null, max = null, period = 'year', currency = 'USD';
  let m;
  if ((m = rangeRe.exec(t)) !== null) {
    min = Number(m[1]) * 1000; max = Number(m[2]) * 1000;
  } else if ((m = singleKRe.exec(t)) !== null) {
    min = Number(m[1]) * 1000; max = null;
  } else if ((m = singleNumRe.exec(t)) !== null) {
    const val = Number(String(m[1]).replace(/,/g, ''));
    min = val; max = null;
  } else if ((m = hourlyRe.exec(t)) !== null) {
    const hr = Number(m[1]);
    min = Math.round(hr * 2080); max = null; period = 'hour';
  }
  // detect currency symbols
  if (/£/.test(t) || /gbp/i.test(t)) currency = 'GBP';
  if (/€/.test(t) || /eur/i.test(t)) currency = 'EUR';
  const signals = { min, max, currency, period };
  const hasSignals = min !== null || max !== null;
  return hasSignals ? signals : null;
}

module.exports = { parseSalary };
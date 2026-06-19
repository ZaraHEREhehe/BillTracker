const MONTH_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

export function fmtAmount(n) {
  if (n == null) return '—';
  return Number(n).toLocaleString('en-PK', { maximumFractionDigits: 0 });
}

export function fmtPeriod(year, month) {
  return `${MONTH_SHORT[(month || 1) - 1]} ${year}`;
}

export function fmtDate(d) {
  if (!d) return '—';
  const dt = new Date(d);
  return `${dt.getDate()} ${MONTH_SHORT[dt.getMonth()]} ${dt.getFullYear()}`;
}

export function fmtDateTime(d) {
  if (!d) return '—';
  const dt = new Date(d);
  const time = dt.toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit', hour12: true });
  return `${dt.getDate()} ${MONTH_SHORT[dt.getMonth()]} ${dt.getFullYear()}, ${time}`;
}

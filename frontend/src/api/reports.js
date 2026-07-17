import { request } from './client';

/**
 * Generate a detailed Bill Report and return a Blob for download.
 * POST /reports/disco-bills → binary file (xlsx or pdf)
 */
export async function generateDiscoBillsReport(params) {
  const res = await request('/reports/disco-bills', {
    method: 'POST',
    body: JSON.stringify({
      region_id: params.region_id ?? null,
      area_id:   params.area_id   ?? null,
      disco_ids: params.disco_ids ?? [],
      date_from: params.date_from ?? null,
      date_to:   params.date_to   ?? null,
      format:    params.format    ?? 'XLSX',
    }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail ?? `Report generation failed (${res.status})`);
  }
  return res.blob();
}

/**
 * Generate a Summary-by-Utility-Provider Report and return a Blob for download.
 * POST /reports/disco-summary → binary file (xlsx or pdf)
 */
export async function generateDiscoSummaryReport(params) {
  const res = await request('/reports/disco-summary', {
    method: 'POST',
    body: JSON.stringify({
      region_id: params.region_id ?? null,
      area_id:   params.area_id   ?? null,
      date_from: params.date_from ?? null,
      date_to:   params.date_to   ?? null,
      format:    params.format    ?? 'XLSX',
    }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail ?? `Report generation failed (${res.status})`);
  }
  return res.blob();
}

/**
 * Fetch the calling user's report history, newest first.
 * GET /reports/history → ReportHistoryItem[]
 */
export async function getReportHistory() {
  const res = await request('/reports/history');
  if (!res.ok) throw new Error(`Failed to load report history (${res.status})`);
  return res.json();
}

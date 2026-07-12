import { request } from './client';

/**
 * Fetch health-at-a-glance summary counts.
 * GET /scraping/summary → ScrapingSummary
 */
export async function getScrapingSummary() {
  const res = await request('/scraping/summary');
  if (!res.ok) throw new Error(`Failed to load scraping summary (${res.status})`);
  return res.json();
}

/**
 * Fetch paginated, filtered list of scrape jobs.
 * GET /scraping/jobs?status=X&provider_id=X&date_from=X&date_to=X&limit=X&offset=X
 * Returns { items: ScrapeJobListItem[], total: number }
 */
export async function getScrapingJobs(params = {}) {
  const qs = new URLSearchParams();
  const KEYS = ['date_from', 'date_to', 'search', 'limit', 'offset'];
  KEYS.forEach(k => {
    if (params[k] != null && params[k] !== '') qs.set(k, params[k]);
  });
  ['statuses', 'provider_ids'].forEach(k => {
    if (Array.isArray(params[k])) params[k].forEach(v => qs.append(k, v));
  });
  const res = await request(`/scraping/jobs?${qs.toString()}`);
  if (!res.ok) throw new Error(`Failed to load scraping jobs (${res.status})`);
  return res.json();
}

/**
 * Re-queue a FAILED or RETRYING scrape job immediately.
 * POST /scraping/jobs/{jobId}/retry → { job_id, task_id, detail }
 */
export async function retryJob(jobId) {
  const res = await request(`/scraping/jobs/${jobId}/retry`, { method: 'POST' });
  if (res.status === 409) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail ?? 'Job cannot be retried in its current state.');
  }
  if (!res.ok) throw new Error(`Failed to retry job (${res.status})`);
  return res.json();
}

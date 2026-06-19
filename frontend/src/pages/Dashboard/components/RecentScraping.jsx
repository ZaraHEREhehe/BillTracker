import { timeAgo } from '../utils';

const STATUS_META = {
  SUCCESS:  { cls: 'success', icon: 'fa-check',       label: 'Scraped' },
  RUNNING:  { cls: 'info',    icon: 'fa-sync fa-spin', label: 'Running' },
  PENDING:  { cls: 'info',    icon: 'fa-hourglass-half', label: 'Pending' },
  RETRYING: { cls: 'warn',    icon: 'fa-redo',         label: 'Retrying' },
  FAILED:   { cls: 'fail',    icon: 'fa-times',        label: 'Failed' },
  SKIPPED:  { cls: 'warn',    icon: 'fa-forward',      label: 'Skipped' },
};

const AVATAR_CLS = {
  success: 'bg-[rgba(0,180,130,.1)] text-[#00b482]',
  warn:    'bg-[rgba(224,123,0,.1)] text-[#e07b00]',
  fail:    'bg-[rgba(196,43,43,.1)] text-[#c42b2b]',
  info:    'bg-[rgba(102,126,234,.1)] text-brand-blueDeep',
};

/**
 * Right-panel "Recent Scraping" widget.
 * Receives `jobs` from GET /dashboard/recent-jobs.
 */
export default function RecentScraping({ jobs, loading }) {
  return (
    <div>
      <div className="flex justify-between items-center mb-[11px]">
        <span className="text-[12px] font-bold text-brand-text tracking-[0.2px]">
          <i className="fa fa-bolt mr-[5px]" style={{ color: '#667eea' }}/>
          Recent Scraping
        </span>
        <span className="text-[10px] text-brand-blueDeep cursor-pointer hover:underline">View All</span>
      </div>

      {loading && (
        <div className="flex flex-col gap-[8px]">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="flex items-center gap-[10px]">
              <div className="w-8 h-8 rounded-[10px] bg-brand-shell animate-pulse flex-shrink-0"/>
              <div className="flex-1 space-y-[4px]">
                <div className="h-[10px] w-32 bg-brand-shell rounded animate-pulse"/>
                <div className="h-[9px] w-24 bg-brand-shell rounded animate-pulse"/>
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && jobs.length === 0 && (
        <p className="text-[11px] text-brand-textFaint py-2">No scraping jobs yet.</p>
      )}

      {!loading && jobs.map(job => {
        const meta = STATUS_META[job.status] ?? STATUS_META.PENDING;
        return (
          <div key={job.job_id} className="flex items-center gap-[10px] py-[7px] border-b border-brand-shell last:border-b-0">
            <div className={`w-8 h-8 rounded-[10px] flex-shrink-0 flex items-center justify-center text-[11px] ${AVATAR_CLS[meta.cls]}`}>
              <i className={`fa ${meta.icon}`}/>
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[11px] font-semibold text-brand-text truncate">
                {job.provider_name} {meta.label}
              </div>
              <div className="text-[10px] text-brand-textFaint mt-[1px] truncate">
                {job.consumer_no} · {job.branch_name}
              </div>
            </div>
            <div className="text-[9px] text-brand-textFaint flex-shrink-0">
              {timeAgo(job.updated_at)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

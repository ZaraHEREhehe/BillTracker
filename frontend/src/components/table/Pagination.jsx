/**
 * Shared pagination bar — drop-in replacement for the Pagination components
 * previously duplicated per-page. Same props/signature as the originals so
 * pages only need to swap the import.
 */
export const DEFAULT_PAGE_SIZE = 20;

export default function Pagination({ total, limit, offset, onChange }) {
  const currentPage = Math.floor(offset / limit) + 1;
  const totalPages  = Math.max(1, Math.ceil(total / limit));
  const from = total === 0 ? 0 : offset + 1;
  const to   = Math.min(offset + limit, total);

  return (
    <div className="flex items-center justify-between px-4 py-[10px] border-t border-brand-shell flex-shrink-0">
      <span className="text-[10px] text-brand-textDim">
        {total === 0
          ? 'No results'
          : `Showing ${from.toLocaleString()}–${to.toLocaleString()} of ${total.toLocaleString()}`
        }
      </span>
      <div className="flex items-center gap-2">
        <button
          disabled={offset === 0}
          onClick={() => onChange(Math.max(0, offset - limit))}
          className="h-[30px] px-[10px] rounded-[8px] text-[10px] font-medium border border-brand-border text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <i className="fa fa-chevron-left text-[9px] mr-[5px]"/>Prev
        </button>
        <span className="text-[10px] text-brand-textDim tabular-nums px-1">
          {currentPage} / {totalPages}
        </span>
        <button
          disabled={offset + limit >= total}
          onClick={() => onChange(offset + limit)}
          className="h-[30px] px-[10px] rounded-[8px] text-[10px] font-medium border border-brand-border text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          Next<i className="fa fa-chevron-right text-[9px] ml-[5px]"/>
        </button>
      </div>
    </div>
  );
}

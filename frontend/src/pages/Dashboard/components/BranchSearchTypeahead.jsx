import { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { searchBranches } from '../../../api/branches';

/**
 * Search input with live typeahead dropdown.
 * Results come from GET /branches/?search=X (debounced 300 ms).
 * Selecting a result calls `onSelect(branch_id)` when provided (so the caller can
 * open a branch drawer in-place); otherwise it falls back to navigating to
 * /branches/:id.
 */
export default function BranchSearchTypeahead({ onSelect }) {
  const [query,   setQuery]   = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [open,    setOpen]    = useState(false);
  const timerRef    = useRef(null);
  const containerRef = useRef(null);
  const navigate = useNavigate();

  // Close dropdown on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (!containerRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // Clean up debounce timer on unmount
  useEffect(() => () => clearTimeout(timerRef.current), []);

  const handleInput = useCallback((e) => {
    const val = e.target.value;
    setQuery(val);
    clearTimeout(timerRef.current);

    if (!val.trim()) {
      setOpen(false);
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setOpen(true);

    timerRef.current = setTimeout(async () => {
      try {
        const data = await searchBranches(val);
        setResults(data);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 300);
  }, []);

  const handleSelect = (branch) => {
    if (onSelect) onSelect(branch.branch_id);
    else navigate(`/branches/${branch.branch_id}`);
    setQuery('');
    setOpen(false);
    setResults([]);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') { setOpen(false); e.target.blur(); }
  };

  const showEmpty = open && !loading && results.length === 0;

  return (
    <div className="relative flex-shrink-0" ref={containerRef}>
      {/* Input */}
      <div className="flex items-center gap-[7px] bg-brand-card border-[1.5px] border-brand-border rounded-[12px] px-[13px] py-[8px] w-[175px] transition-[border-color] duration-200 focus-within:border-brand-blueDeep">
        {loading
          ? <i className="fa fa-circle-notch fa-spin text-brand-blueDeep text-[10px] flex-shrink-0"/>
          : <i className="fa fa-search text-brand-textFaint text-[10px] flex-shrink-0"/>
        }
        <input
          type="text"
          value={query}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          placeholder="Find branch…"
          className="bg-transparent border-none outline-none text-brand-text text-[10px] font-sans w-full placeholder:text-brand-textFaint"
        />
        {query && (
          <button
            onClick={() => { setQuery(''); setOpen(false); setResults([]); }}
            className="text-brand-textFaint hover:text-brand-text text-[9px] flex-shrink-0"
          >
            <i className="fa fa-times"/>
          </button>
        )}
      </div>

      {/* Dropdown */}
      {open && (
        <div className="absolute right-0 top-[calc(100%+6px)] w-[290px] bg-brand-card rounded-[14px] border border-brand-border shadow-[0_6px_24px_rgba(26,26,46,.12)] z-50 overflow-hidden">
          {loading && results.length === 0 ? (
            <div className="flex items-center gap-[8px] px-[14px] py-[13px] text-[10px] text-brand-textDim">
              <i className="fa fa-circle-notch fa-spin text-[9px] text-brand-blueDeep"/>
              Searching…
            </div>
          ) : showEmpty ? (
            <div className="px-[14px] py-[13px] text-[10px] text-brand-textFaint">
              No branches found for "{query}"
            </div>
          ) : (
            results.map(branch => (
              <button
                key={branch.branch_id}
                onClick={() => handleSelect(branch)}
                className="w-full flex items-center gap-[10px] px-[14px] py-[10px] hover:bg-brand-shell transition-colors border-b border-brand-shell last:border-b-0 text-left"
              >
                <div className="w-[30px] h-[30px] rounded-[8px] bg-[rgba(102,126,234,.07)] flex items-center justify-center flex-shrink-0 text-[10px] text-brand-blueDeep">
                  <i className="fa fa-building"/>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[10px] font-semibold text-brand-text truncate">
                    {branch.branch_name}
                  </div>
                  <div className="text-[9px] text-brand-textFaint mt-[1px]">
                    {branch.branch_code} · {branch.area_name}
                  </div>
                </div>
                <i className="fa fa-chevron-right text-[9px] text-brand-textFaint flex-shrink-0"/>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

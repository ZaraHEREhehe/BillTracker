import { useState, useRef, useEffect } from 'react';
import { searchBranches } from '../../../api/branches';

/**
 * Typeahead branch selector for the Accounts page filter bar.
 *
 * Calls searchBranches() (active branches) and lets the user pick one.
 * Clears the text field on selection and calls onSelect({ branch_id, branch_name })
 * so the parent can update its branch_id filter.
 *
 * Props:
 *   value     — branch_name string to display ('' for "All Branches")
 *   onSelect  — ({ branch_id, branch_name } | null) → void
 *   onClear   — () → void  (called when user explicitly clears selection)
 */
export default function BranchSelector({ value, onSelect, onClear }) {
  const [query,      setQuery]      = useState('');
  const [results,    setResults]    = useState([]);
  const [open,       setOpen]       = useState(false);
  const [loading,    setLoading]    = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const inputRef  = useRef(null);
  const listRef   = useRef(null);
  const timerRef  = useRef(null);

  // Fire search after 250 ms quiet.
  useEffect(() => {
    if (!query.trim()) { setResults([]); setOpen(false); return; }
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await searchBranches(query, 8);
        setResults(data);
        setOpen(data.length > 0);
        setHighlighted(-1);
      } catch {
        setResults([]);
        setOpen(false);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(timerRef.current);
  }, [query]);

  function handleSelect(branch) {
    onSelect(branch);
    setQuery('');
    setOpen(false);
    setResults([]);
  }

  function handleKeyDown(e) {
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlighted(h => Math.min(h + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlighted(h => Math.max(h - 1, 0));
    } else if (e.key === 'Enter' && highlighted >= 0) {
      e.preventDefault();
      handleSelect(results[highlighted]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  // If a branch is already selected, show a chip instead of the search input.
  if (value) {
    return (
      <div className="flex items-center gap-[5px] bg-brand-card border-[1.5px] border-brand-blueDeep/40 rounded-[12px] pl-[10px] pr-[6px] py-[6px] flex-shrink-0">
        <i className="fa fa-building text-[9px] text-brand-blueDeep"/>
        <span className="text-[11px] font-medium text-brand-text max-w-[120px] truncate">
          {value}
        </span>
        <button
          onClick={() => { onClear(); setQuery(''); }}
          className="w-[18px] h-[18px] flex items-center justify-center rounded-full hover:bg-brand-shell transition-colors ml-[2px]"
        >
          <i className="fa fa-times text-[9px] text-brand-textFaint"/>
        </button>
      </div>
    );
  }

  return (
    <div className="relative flex-shrink-0">
      <div className="relative">
        <i className={`fa ${loading ? 'fa-circle-notch fa-spin' : 'fa-search'} absolute left-[10px] top-1/2 -translate-y-1/2 text-[10px] text-brand-textFaint pointer-events-none`}/>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => results.length > 0 && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Branch…"
          className="bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[28px] pr-[10px] py-[7px] text-[11px] text-brand-text placeholder:text-brand-textFaint outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep"
          style={{ width: 140 }}
        />
      </div>

      {open && (
        <div
          ref={listRef}
          className="absolute top-full left-0 mt-[4px] bg-brand-card border border-brand-border rounded-[12px] shadow-[0_8px_24px_rgba(0,0,0,.12)] overflow-hidden"
          style={{ zIndex: 50, minWidth: 200, maxHeight: 220, overflowY: 'auto' }}
        >
          {results.map((branch, i) => (
            <div
              key={branch.branch_id}
              onMouseDown={() => handleSelect(branch)}
              className="flex items-center gap-[8px] px-[10px] py-[8px] cursor-pointer transition-colors"
              style={{ background: i === highlighted ? 'rgba(102,126,234,.07)' : undefined }}
              onMouseEnter={() => setHighlighted(i)}
            >
              <div className="w-[6px] h-[6px] rounded-full bg-brand-textFaint/40 flex-shrink-0"/>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-brand-text truncate">
                  {branch.branch_name}
                </div>
                <div className="text-[9px] text-brand-textFaint">{branch.branch_code}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

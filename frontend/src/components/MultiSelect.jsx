import { useState, useRef, useEffect } from 'react';

export default function MultiSelect({
  options,
  selected,
  onChange,
  placeholder = 'All',
  style,
  searchable = true,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const ref = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    if (!open) { setQuery(''); return; }
    function handler(e) { if (!ref.current?.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', handler);
    if (searchable) setTimeout(() => searchRef.current?.focus(), 0);
    return () => document.removeEventListener('mousedown', handler);
  }, [open, searchable]);

  function toggle(value) {
    const next = new Set(selected);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    onChange(next);
  }

  function clearAll(e) {
    e.stopPropagation();
    onChange(new Set());
  }

  const filtered = searchable && query.trim()
    ? options.filter(o => o.label.toLowerCase().includes(query.toLowerCase()))
    : options;

  const allFilteredSelected = filtered.length > 0 && filtered.every(o => selected.has(o.value));

  function toggleSelectAll(e) {
    e.stopPropagation();
    const next = new Set(selected);
    if (allFilteredSelected) {
      filtered.forEach(o => next.delete(o.value));
    } else {
      filtered.forEach(o => next.add(o.value));
    }
    onChange(next);
  }

  const count = selected.size;
  const label = count === 0
    ? placeholder
    : count === 1
      ? (options.find(o => selected.has(o.value))?.label ?? placeholder)
      : `${count} selected`;

  return (
    <div className="relative flex-shrink-0" style={style} ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-[6px] appearance-none bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[11px] pr-[26px] py-[7px] text-brand-text text-[10px] font-sans outline-none cursor-pointer transition-[border-color] duration-200 hover:border-brand-blueDeep w-full"
        style={{ minWidth: 110 }}
      >
        <span className={`truncate ${count === 0 ? 'text-brand-textFaint' : ''}`}>{label}</span>
        {count > 0 && (
          <span
            onClick={clearAll}
            className="ml-auto flex-shrink-0 w-[14px] h-[14px] rounded-full flex items-center justify-center text-[8px] text-white hover:opacity-80"
            style={{ background: '#667eea' }}
            title="Clear"
          >
            <i className="fa fa-times"/>
          </span>
        )}
      </button>
      <i className="fa fa-chevron-down absolute right-[8px] top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>

      {open && (
        <div
          className="absolute top-[calc(100%+4px)] left-0 z-50 bg-brand-card border border-brand-border rounded-[12px] shadow-[0_8px_24px_rgba(0,0,0,.12)] overflow-hidden flex flex-col"
          style={{ minWidth: '100%', maxHeight: 260 }}
        >
          {searchable && (
            <div className="px-2 pt-2 pb-1 border-b border-brand-shell flex-shrink-0">
              <div className="relative">
                <i className="fa fa-search absolute left-[8px] top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Search…"
                  className="w-full bg-brand-shell rounded-[8px] pl-[24px] pr-[8px] py-[5px] text-[10px] text-brand-text placeholder:text-brand-textFaint outline-none"
                />
              </div>
            </div>
          )}
          {filtered.length > 0 && (
            <button
              type="button"
              onClick={toggleSelectAll}
              className="w-full flex items-center gap-[8px] px-3 py-[7px] text-[10px] font-semibold text-brand-blueDeep hover:bg-brand-shell transition-colors text-left border-b border-brand-shell flex-shrink-0"
            >
              <span
                className="w-[13px] h-[13px] rounded-[3px] border-[1.5px] flex items-center justify-center flex-shrink-0 transition-colors"
                style={allFilteredSelected
                  ? { background: '#667eea', borderColor: '#667eea' }
                  : { borderColor: 'var(--color-brand-border)' }}
              >
                {allFilteredSelected && <i className="fa fa-check text-white" style={{ fontSize: 8 }}/>}
              </span>
              {allFilteredSelected ? 'Deselect All' : 'Select All'}
            </button>
          )}
          <div className="overflow-y-auto flex-1">
            {filtered.length === 0 && (
              <div className="px-3 py-2 text-[10px] text-brand-textFaint">No results</div>
            )}
            {filtered.map(o => {
              const checked = selected.has(o.value);
              return (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => toggle(o.value)}
                  className="w-full flex items-center gap-[8px] px-3 py-[7px] text-[10px] text-brand-text hover:bg-brand-shell transition-colors text-left"
                >
                  <span
                    className="w-[13px] h-[13px] rounded-[3px] border-[1.5px] flex items-center justify-center flex-shrink-0 transition-colors"
                    style={checked
                      ? { background: '#667eea', borderColor: '#667eea' }
                      : { borderColor: 'var(--color-brand-border)' }}
                  >
                    {checked && <i className="fa fa-check text-white" style={{ fontSize: 8 }}/>}
                  </span>
                  <span className="truncate">{o.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

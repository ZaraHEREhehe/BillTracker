import { useState, useEffect, useRef, useCallback } from 'react';
import { getNotes, createNote, deleteNote as apiDeleteNote } from '../api/notes';

// Shape: { id: number, text: string, createdAt: ISO string }

export default function NotesPanel({ userId: _userId }) {
  const [open,    setOpen]    = useState(false);
  const [notes,   setNotes]   = useState([]);
  const [draft,   setDraft]   = useState('');
  const [saving,  setSaving]  = useState(false);
  const panelRef  = useRef(null);
  const inputRef  = useRef(null);

  // Load notes from API on mount
  useEffect(() => {
    getNotes().then(setNotes).catch(() => {});
  }, []);

  // Close panel on click outside
  useEffect(() => {
    if (!open) return;
    const handler = (e) => { if (!panelRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // Focus the textarea when panel opens
  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 60);
  }, [open]);

  const addNote = useCallback(async () => {
    const text = draft.trim();
    if (!text || saving) return;
    setSaving(true);
    try {
      const note = await createNote(text);
      setNotes(prev => [note, ...prev]);
      setDraft('');
    } catch { /* silently ignore — user can retry */ }
    finally { setSaving(false); }
  }, [draft, saving]);

  const handleDelete = useCallback(async (id) => {
    // Optimistic removal
    setNotes(prev => prev.filter(n => n.id !== id));
    try {
      await apiDeleteNote(id);
    } catch {
      // Revert if delete failed
      getNotes().then(setNotes).catch(() => {});
    }
  }, []);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addNote(); }
    if (e.key === 'Escape') setOpen(false);
  };

  const count = notes.length;

  return (
    <div className="relative flex-shrink-0" ref={panelRef}>

      {/* Trigger button */}
      <button
        onClick={() => setOpen(o => !o)}
        title="Personal notes"
        className={[
          'relative w-[36px] h-[36px] rounded-[11px] flex items-center justify-center text-[14px]',
          'transition-[background,color] duration-150',
          open
            ? 'text-brand-blueDeep bg-[rgba(102,126,234,.1)]'
            : 'text-brand-textDim hover:text-brand-blueDeep hover:bg-[rgba(102,126,234,.07)]',
        ].join(' ')}
      >
        <i className="fa fa-sticky-note"/>
        {count > 0 && (
          <span className="absolute -top-[3px] -right-[3px] min-w-[15px] h-[15px] rounded-full bg-[#667eea] text-white text-[8px] font-bold flex items-center justify-center px-[3px] leading-none pointer-events-none">
            {count > 9 ? '9+' : count}
          </span>
        )}
      </button>

      {/* Dropdown panel */}
      {open && (
        <div className="absolute right-0 top-[calc(100%+8px)] w-[280px] bg-brand-card rounded-[16px] border border-brand-border shadow-[0_8px_32px_rgba(26,26,46,.14)] z-50 overflow-hidden flex flex-col">

          {/* Header */}
          <div className="flex items-center justify-between px-[14px] pt-[13px] pb-[9px] border-b border-brand-shell">
            <span className="text-[12px] font-bold text-brand-text">
              <i className="fa fa-sticky-note mr-[6px]" style={{ color: '#667eea' }}/>
              My Notes
            </span>
            <span className="text-[10px] text-brand-textFaint">
              {count} note{count !== 1 ? 's' : ''}
            </span>
          </div>

          {/* Note list */}
          <div
            className="overflow-y-auto"
            style={{ maxHeight: 220, scrollbarWidth: 'thin', scrollbarColor: '#c0c0c0 #f0f2f6' }}
          >
            {count === 0 ? (
              <p className="text-[11px] text-brand-textFaint text-center py-5 px-4 leading-relaxed">
                No notes yet — add a reminder for yourself
              </p>
            ) : notes.map(note => (
              <div
                key={note.id}
                className="flex items-start gap-[8px] px-[14px] py-[9px] border-b border-brand-shell last:border-b-0 group"
              >
                <span className="flex-1 text-[11px] text-brand-text leading-[1.5] break-words">
                  {note.text}
                </span>
                <button
                  onClick={() => handleDelete(note.id)}
                  title="Delete"
                  className="flex-shrink-0 text-[11px] text-brand-textFaint hover:text-brand-bad opacity-0 group-hover:opacity-100 transition-opacity mt-[1px]"
                >
                  <i className="fa fa-times"/>
                </button>
              </div>
            ))}
          </div>

          {/* Add note */}
          <div className="border-t border-brand-shell p-[10px] flex gap-[8px]">
            <textarea
              ref={inputRef}
              value={draft}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Add a reminder… (Enter to save)"
              rows={2}
              className="flex-1 resize-none bg-brand-shell rounded-[10px] px-[10px] py-[7px] text-[11px] text-brand-text placeholder:text-brand-textFaint font-sans outline-none border border-transparent focus:border-brand-blueDeep transition-[border-color]"
            />
            <button
              onClick={addNote}
              disabled={!draft.trim() || saving}
              title="Add note"
              className="flex-shrink-0 self-end w-[32px] h-[32px] rounded-[9px] flex items-center justify-center text-[12px] text-white disabled:opacity-40 transition-opacity"
              style={{ background: 'linear-gradient(135deg,#667eea,#764ba2)' }}
            >
              {saving
                ? <i className="fa fa-circle-notch fa-spin text-[10px]"/>
                : <i className="fa fa-plus"/>
              }
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect } from 'react';
import { createPortal } from 'react-dom';

/**
 * Fixed bottom-right success toast.
 * Auto-dismisses after 3.5s; also has a manual close button.
 *
 * Props:
 *   message — string to display
 *   onDone  — called when the toast should be removed
 */
export default function Toast({ message, onDone, zIndex = 70 }) {
  useEffect(() => {
    const t = setTimeout(onDone, 3500);
    return () => clearTimeout(t);
  }, [onDone]);

  return createPortal(
    <div
      className="fixed bottom-5 right-5 flex items-center gap-3 bg-brand-card rounded-[14px] px-4 py-3 border border-brand-border shadow-[0_8px_28px_rgba(26,26,46,.14)]"
      style={{ zIndex, minWidth: 248, maxWidth: 340 }}
    >
      <div
        className="w-[30px] h-[30px] rounded-[9px] flex items-center justify-center text-white text-[13px] flex-shrink-0"
        style={{ background: '#2FA86A' }}
      >
        <i className="fa fa-check"/>
      </div>
      <span className="text-[12px] font-medium text-brand-text flex-1">{message}</span>
      <button
        onClick={onDone}
        className="text-brand-textFaint hover:text-brand-text transition-colors text-[12px] flex-shrink-0"
      >
        <i className="fa fa-times"/>
      </button>
    </div>,
    document.body,
  );
}

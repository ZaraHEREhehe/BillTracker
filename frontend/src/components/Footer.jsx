/**
 * Global application footer — consistently displayed at the bottom of every page.
 */
export default function Footer() {
  return (
    <footer
      className="flex items-center justify-center flex-shrink-0 text-white"
      style={{ height: 30, background: 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)' }}
    >
      <span className="text-[9px] font-medium tracking-[0.3px]">
        Powered by the AI Team (DBD) — Askari Digital Innovation Lab
      </span>
    </footer>
  );
}

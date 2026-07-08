// Askari Bank diamond logo mark — four-triangle geometry matching the official brand shape.
// Uses white with varying opacity so it reads cleanly against the dark blue panel.
export default function AskariLogo() {
  return (
    <div className="flex flex-col items-center gap-2">
      <svg width="54" height="54" viewBox="0 0 60 60" fill="none" xmlns="http://www.w3.org/2000/svg">
        <polygon points="30,3 57,30 30,30"  fill="rgba(255,255,255,0.95)" />
        <polygon points="3,30 30,30 30,57"  fill="rgba(255,255,255,0.40)" />
        <polygon points="30,3 3,30 30,30"   fill="rgba(255,255,255,0.80)" />
        <polygon points="57,30 30,30 30,57" fill="rgba(255,255,255,0.62)" />
      </svg>
      <div className="text-center leading-none select-none">
        <span className="block text-white font-bold text-[12px] tracking-[2px]">ASKARI BANK</span>
        <span className="block text-white/55 text-[8.5px] tracking-[2.5px] mt-0.5">LIMITED</span>
      </div>
    </div>
  );
}

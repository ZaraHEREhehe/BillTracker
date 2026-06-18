import { useState, useEffect } from 'react';
import AskariLogo from './AskariLogo';

const SLIDE_MS = 550;
// Text crossfade and border-radius flip both fire at the slide midpoint
// so the shape change is buried in peak motion and the text swap feels
// connected to — not divorced from — the panel's arrival.
const MIDPOINT_MS = Math.round(SLIDE_MS / 2); // 275ms

export default function SlidingPanel({ isSignIn, onToggle }) {
  // Lags isSignIn by MIDPOINT_MS so visible content swaps at the slide midpoint.
  const [displaySignIn, setDisplaySignIn] = useState(isSignIn);

  useEffect(() => {
    const t = setTimeout(() => setDisplaySignIn(isSignIn), MIDPOINT_MS);
    return () => clearTimeout(t);
  }, [isSignIn]);

  return (
    <div
      className={[
        // overflow-hidden is required: border-radius clips background but NOT
        // child content, so without it the text would bleed into the cut-away
        // D-curve region and float over the white form underneath.
        'absolute top-0 left-0 z-10 overflow-hidden',
        'w-1/2 h-full',
        'bg-gradient-to-br from-brand-blueDeep via-brand-blueDark to-brand-blue',
        isSignIn ? 'translate-x-full' : 'translate-x-0',
      ].join(' ')}
      style={{
        // D-shape: 20% h-radius × 50% v-radius on the inner-facing corners only.
        //   isSignIn=true  → panel on RIGHT  → inner edge = LEFT  → curve TL+BL
        //   isSignIn=false → panel on LEFT   → inner edge = RIGHT → curve TR+BR
        // Percentages make the curve scale with any card/viewport size.
        // Outer corners (right when on right, left when on left) are already
        // clipped by the parent card's overflow-hidden — no radius needed there.
        //
        // border-radius flips with a transition-delay of MIDPOINT_MS so the
        // shape change fires when the panel passes the card's vertical centre,
        // where the motion is fastest and the flip least perceptible.
        borderRadius: isSignIn
          ? '20% 0 0 20% / 50% 0 0 50%'
          : '0 20% 20% 0 / 0 50% 50% 0',
        transition: [
          `transform ${SLIDE_MS}ms cubic-bezier(0.65,0,0.35,1)`,
          `border-radius 1ms linear ${MIDPOINT_MS}ms`,
        ].join(', '),
      }}
    >
      {/* Decorative depth rings — sit inside the panel so overflow-hidden clips
          them cleanly to the D-shape rather than letting them bleed into forms. */}
      <div className="absolute -bottom-10 -right-10 w-52 h-52 rounded-full bg-white/[0.05] pointer-events-none" />
      <div className="absolute -top-10 -left-10 w-36 h-36 rounded-full bg-white/[0.05] pointer-events-none" />

      {/* ── "Hello, Friend!" — visible when panel is on the RIGHT (isSignIn) ── */}
      <div
        className={[
          'absolute inset-0 flex flex-col items-center justify-center gap-6 px-10 py-12 text-center',
          'transition-opacity duration-[250ms]',
          displaySignIn ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
        ].join(' ')}
      >
        <AskariLogo />
        <div>
          <h2 className="text-white font-bold text-[22px] tracking-tight mt-1">Hello, Friend!</h2>
          <p className="text-white/65 text-sm mt-3 leading-relaxed max-w-[190px] mx-auto">
            Need system access? Submit a request and your admin will review it.
          </p>
        </div>
        <button
          onClick={onToggle}
          tabIndex={displaySignIn ? 0 : -1}
          className="mt-1 px-7 py-2.5 rounded-full border-2 border-white/55 text-white text-sm font-semibold tracking-wide hover:bg-white hover:text-brand-blueDeep transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-blueDark"
        >
          Request Access
        </button>
      </div>

      {/* ── "Welcome Back!" — visible when panel is on the LEFT (!isSignIn) ── */}
      <div
        className={[
          'absolute inset-0 flex flex-col items-center justify-center gap-6 px-10 py-12 text-center',
          'transition-opacity duration-[250ms]',
          !displaySignIn ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
        ].join(' ')}
      >
        <AskariLogo />
        <div>
          <h2 className="text-white font-bold text-[22px] tracking-tight mt-1">Welcome Back!</h2>
          <p className="text-white/65 text-sm mt-3 leading-relaxed max-w-[190px] mx-auto">
            Already have access? Sign in with your credentials to continue.
          </p>
        </div>
        <button
          onClick={onToggle}
          tabIndex={!displaySignIn ? 0 : -1}
          className="mt-1 px-7 py-2.5 rounded-full border-2 border-white/55 text-white text-sm font-semibold tracking-wide hover:bg-white hover:text-brand-blueDeep transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-blueDark"
        >
          Sign In
        </button>
      </div>
    </div>
  );
}

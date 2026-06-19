import { useState, useLayoutEffect, useRef } from 'react';
import AskariLogo from './AskariLogo';

const SLIDE_MS = 550; // must match the CSS transform transition below

export default function SlidingPanel({ isSignIn, onToggle }) {
  // contentKey: incremented on every toggle so React unmounts the current
  // content block and mounts a fresh one — which replays the enter animation.
  // Updated via useLayoutEffect so the remount happens before the browser paints,
  // preventing a one-frame flash of the new content at full opacity.
  const [contentKey, setContentKey] = useState(0);
  const isMountedRef = useRef(false);

  useLayoutEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      return; // skip initial mount — no animation on first render
    }
    setContentKey(k => k + 1);
  }, [isSignIn]);

  // Enter animation: new text sweeps in counter to the panel's direction of travel,
  // starting at t=0 alongside the panel slide (parallax counter-motion).
  //   panel slides RIGHT (isSignIn→true)  → text enters from RIGHT (+24px→0, moves left)
  //   panel slides LEFT  (isSignIn→false) → text enters from LEFT  (-24px→0, moves right)
  const enterClass = isSignIn ? 'animate-text-enter-right' : 'animate-text-enter-left';

  return (
    <div
      className={[
        // overflow-hidden required: border-radius clips background but NOT children —
        // without it text would bleed into the cut-away D-curve corner regions.
        'absolute top-0 left-0 z-10 overflow-hidden',
        'w-1/2 h-full',
        'bg-gradient-to-br from-brand-blueDeep via-brand-blueDark to-brand-blue',
        isSignIn ? 'translate-x-full' : 'translate-x-0',
      ].join(' ')}
      style={{
        // D-shape: 20% h-radius × 50% v-radius on the inner-facing corners only.
        //   isSignIn=true  → panel on RIGHT → inner edge = LEFT  → curve TL+BL
        //   isSignIn=false → panel on LEFT  → inner edge = RIGHT → curve TR+BR
        // Outer corners are clipped flush by the parent card's overflow-hidden.
        // border-radius snaps (1ms) at the slide midpoint, buried in peak velocity.
        borderRadius: isSignIn
          ? '20% 0 0 20% / 50% 0 0 50%'
          : '0 20% 20% 0 / 0 50% 50% 0',
        transition: [
          `transform ${SLIDE_MS}ms cubic-bezier(0.65,0,0.35,1)`,
          `border-radius 1ms linear ${Math.round(SLIDE_MS / 2)}ms`,
        ].join(', '),
      }}
    >
      <div className="absolute -bottom-10 -right-10 w-52 h-52 rounded-full bg-white/[0.05] pointer-events-none" />
      <div className="absolute -top-10 -left-10 w-36 h-36 rounded-full bg-white/[0.05] pointer-events-none" />

      {/* Content block — keyed so it remounts (fresh animation) on every toggle.
          New content enters immediately at t=0, counter to the panel's direction of travel.
          contentKey=0 on initial mount → no animation class (text appears with the page). */}
      <div
        key={contentKey}
        className={[
          'absolute inset-0 flex flex-col items-center justify-center gap-6 px-10 py-12 text-center',
          contentKey > 0 ? enterClass : '',
        ].join(' ')}
      >
        <AskariLogo />
        <div>
          <h2 className="text-white font-bold text-[22px] tracking-tight mt-1">
            {isSignIn ? 'Hello, Friend!' : 'Welcome Back!'}
          </h2>
          <p className="text-white/65 text-sm mt-3 leading-relaxed max-w-[190px] mx-auto">
            {isSignIn
              ? 'Need system access? Submit a request and your admin will review it.'
              : 'Already have access? Sign in with your credentials to continue.'}
          </p>
        </div>
        <button
          onClick={onToggle}
          className="mt-1 px-7 py-2.5 rounded-full border-2 border-white/55 text-white text-sm font-semibold tracking-wide hover:bg-white hover:text-brand-blueDeep transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-blueDark"
        >
          {isSignIn ? 'Request Access' : 'Sign In'}
        </button>
      </div>
    </div>
  );
}

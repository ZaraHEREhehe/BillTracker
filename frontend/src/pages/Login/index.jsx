import { useState, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import SlidingPanel from './components/SlidingPanel';
import SignInForm from './components/SignInForm';
import RequestAccessForm from './components/RequestAccessForm';


export default function LoginPage() {
  const { user, loading } = useAuth();
  const [isSignIn, setIsSignIn] = useState(true);

  // Entrance animation: start invisible+shifted, set mounted after first paint
  // so the CSS transition fires visibly (~400ms fade-up).
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 20);
    return () => clearTimeout(t);
  }, []);

  // headingKey: null on initial mount so no enter-animation fires at startup.
  // On each toggle the NEWLY REVEALED form's key increments immediately (t=0),
  // matching the panel slide start so both enter in parallel (parallax counter-motion).
  const [signInRevealKey, setSignInRevealKey]   = useState(null);
  const [requestRevealKey, setRequestRevealKey] = useState(null);

  useEffect(() => {
    if (isSignIn) setSignInRevealKey(k => k == null ? 0 : k + 1);
    else          setRequestRevealKey(k => k == null ? 0 : k + 1);
  }, [isSignIn]);

  // Already logged in — skip the login page entirely.
  if (!loading && user) return <Navigate to="/" replace />;

  return (
    <div className="min-h-screen bg-brand-bg flex items-center justify-center p-4 sm:p-6">
      {/* Card — entrance fade+lift, matching dashboard shadow and border-radius */}
      <div
        className={[
          'relative w-full max-w-[900px]',
          'rounded-[28px] overflow-hidden',
          'bg-brand-card border border-brand-border',
          'shadow-[0_8px_40px_rgba(0,31,80,0.12),0_2px_8px_rgba(0,31,80,0.06)]',
          'transition-[opacity,transform] duration-[400ms] ease-out',
          mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-5',
        ].join(' ')}
      >

        {/* ── Desktop layout (md+): side-by-side panels + sliding overlay ── */}
        <div className="hidden md:flex min-h-[580px]">

          {/* Left half: Sign In form. `inert` when the overlay slides over it so
              keyboard focus cannot reach hidden fields. */}
          <div
            className="w-1/2 flex items-center justify-center p-10"
            {...(!isSignIn ? { inert: '' } : {})}
          >
            <SignInForm headingKey={signInRevealKey} />
          </div>

          {/* Right half: Request Access form. Inert while Sign In is active. */}
          <div
            className="w-1/2 flex items-center justify-center p-10"
            {...(isSignIn ? { inert: '' } : {})}
          >
            <RequestAccessForm headingKey={requestRevealKey} />
          </div>

          {/* Colored panel slides over whichever form is currently inactive */}
          <SlidingPanel
            isSignIn={isSignIn}
            onToggle={() => setIsSignIn(v => !v)}
          />
        </div>

        {/* ── Mobile layout: stacked band + tab switcher ── */}
        <div className="flex flex-col md:hidden">
          {/* Brand band */}
          <div className="bg-gradient-to-br from-brand-blueDeep to-brand-blue px-6 pt-8 pb-10 flex flex-col items-center gap-2">
            <svg width="44" height="44" viewBox="0 0 60 60" fill="none">
              <polygon points="30,3 57,30 30,30"  fill="rgba(255,255,255,0.95)" />
              <polygon points="3,30 30,30 30,57"  fill="rgba(255,255,255,0.40)" />
              <polygon points="30,3 3,30 30,30"   fill="rgba(255,255,255,0.80)" />
              <polygon points="57,30 30,30 30,57" fill="rgba(255,255,255,0.62)" />
            </svg>
            <span className="text-white font-bold text-[13px] tracking-[2px] select-none">ASKARI BANK</span>
            <span className="text-white/55 text-[8.5px] tracking-[2.5px] select-none">UTILITY BILL TRACKING</span>
          </div>

          {/* Tab switcher */}
          <div className="flex border-b border-brand-border">
            <button
              onClick={() => setIsSignIn(true)}
              className={`flex-1 py-3 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-inset focus-visible:ring-2 focus-visible:ring-brand-blue ${
                isSignIn
                  ? 'text-brand-blueDark border-b-2 border-brand-blue -mb-px'
                  : 'text-brand-textDim'
              }`}
            >
              Sign In
            </button>
            <button
              onClick={() => setIsSignIn(false)}
              className={`flex-1 py-3 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-inset focus-visible:ring-2 focus-visible:ring-brand-blue ${
                !isSignIn
                  ? 'text-brand-blueDark border-b-2 border-brand-blue -mb-px'
                  : 'text-brand-textDim'
              }`}
            >
              Request Access
            </button>
          </div>

          {/* Active form */}
          <div className="p-6 pt-7">
            {isSignIn ? <SignInForm /> : <RequestAccessForm />}
          </div>
        </div>
      </div>
    </div>
  );
}

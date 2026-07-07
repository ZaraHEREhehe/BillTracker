import { useState, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import SignInForm from './components/SignInForm';
import RequestAccessForm from './components/RequestAccessForm';

export default function LoginPage() {
  const { user, loading } = useAuth();
  const [isSignIn, setIsSignIn] = useState(true);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 20);
    return () => clearTimeout(t);
  }, []);

  if (!loading && user) return <Navigate to="/" replace />;

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: '#eef0f5' }}>
      <div
        className="w-full max-w-[420px] rounded-[20px] overflow-hidden transition-[opacity,transform] duration-[400ms] ease-out"
        style={{
          background: '#fff',
          boxShadow: '0 4px 32px rgba(0,0,0,0.10)',
          opacity: mounted ? 1 : 0,
          transform: mounted ? 'translateY(0)' : 'translateY(16px)',
        }}
      >
        {isSignIn
          ? <SignInForm onToggle={() => setIsSignIn(false)} />
          : <RequestAccessForm onToggle={() => setIsSignIn(true)} />
        }
      </div>
    </div>
  );
}

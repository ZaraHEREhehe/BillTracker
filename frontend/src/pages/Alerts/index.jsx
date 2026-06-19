import { useNavigate } from 'react-router-dom';

export default function AlertsPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-brand-bg flex items-center justify-center p-8 font-sans">
      <div className="text-center max-w-sm">

        <div
          className="w-[64px] h-[64px] rounded-[20px] mx-auto mb-5 flex items-center justify-center text-[26px] text-white"
          style={{ background: 'linear-gradient(135deg,#e07b00 0%,#c42b2b 100%)' }}
        >
          <i className="fa fa-bell"/>
        </div>

        <h1 className="text-[22px] font-extrabold text-brand-text tracking-[-0.4px] mb-2">
          Alerts
        </h1>

        <p className="text-[13px] text-brand-textDim mb-6 leading-relaxed">
          The full alerts log — overdue bills, scraping failures, upcoming
          payment deadlines — is coming soon.
        </p>

        <button
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-[6px] text-[12px] font-semibold text-brand-blueDeep hover:underline"
        >
          <i className="fa fa-arrow-left text-[10px]"/>
          Back to Dashboard
        </button>
      </div>
    </div>
  );
}

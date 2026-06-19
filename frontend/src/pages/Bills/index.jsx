import { useSearchParams, useNavigate } from 'react-router-dom';

const STATUS_LABEL = { OVERDUE: 'Overdue', UNPAID: 'Unpaid', PAID: 'Paid' };
const STATUS_COLOR = {
  OVERDUE: { bg: 'rgba(196,43,43,.1)', text: '#c42b2b' },
  UNPAID:  { bg: 'rgba(102,126,234,.1)', text: '#667eea' },
  PAID:    { bg: 'rgba(76,175,80,.1)',  text: '#4caf50' },
};

export default function BillsPage() {
  const [params] = useSearchParams();
  const status = params.get('status');
  const navigate = useNavigate();

  const label = status ? (STATUS_LABEL[status] ?? status) : null;
  const color = status ? STATUS_COLOR[status] : null;

  return (
    <div className="min-h-screen bg-brand-bg flex items-center justify-center p-8 font-sans">
      <div className="text-center max-w-sm">

        <div
          className="w-[64px] h-[64px] rounded-[20px] mx-auto mb-5 flex items-center justify-center text-[26px] text-white"
          style={{ background: 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)' }}
        >
          <i className="fa fa-file-invoice-dollar"/>
        </div>

        <h1 className="text-[22px] font-extrabold text-brand-text tracking-[-0.4px] mb-2">
          Bills
        </h1>

        {label && (
          <div
            className="inline-flex items-center gap-[6px] text-[11px] font-semibold px-3 py-[5px] rounded-full mb-3"
            style={{ background: color?.bg, color: color?.text }}
          >
            <i className="fa fa-filter text-[9px]"/>
            Filtered: {label}
          </div>
        )}

        <p className="text-[13px] text-brand-textDim mb-6 leading-relaxed">
          Full bill management is coming soon.
          {label && <> Showing filter: <strong>{label}</strong>.</>}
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

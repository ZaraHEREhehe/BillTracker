import { useParams, useNavigate } from 'react-router-dom';
import Sidebar from '../Dashboard/components/Sidebar';

export default function BillDetailPage() {
  const { id }    = useParams();
  const navigate  = useNavigate();

  return (
    <div className="min-h-screen bg-brand-bg flex items-center justify-center p-[20px] font-sans">
      <div
        className="w-full max-w-[1340px] rounded-[28px] overflow-hidden border border-[rgba(102,126,234,.1)] bg-brand-shell"
        style={{
          height: '91vh',
          minHeight: 640,
          display: 'flex',
          boxShadow: '0 8px 40px rgba(26,26,46,.12), 0 2px 8px rgba(26,26,46,.06)',
        }}
      >
        <Sidebar/>

        <main className="flex-1 flex items-center justify-center p-8">
          <div className="text-center max-w-xs">
            <div
              className="w-[56px] h-[56px] rounded-[18px] mx-auto mb-4 flex items-center justify-center text-[22px] text-white"
              style={{ background: 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)' }}
            >
              <i className="fa fa-file-invoice-dollar"/>
            </div>
            <div className="text-[20px] font-extrabold text-brand-text tracking-[-0.4px] mb-1">
              Bill #{id}
            </div>
            <p className="text-[12px] text-brand-textDim mb-5 leading-relaxed">
              Full bill detail view is coming soon.
            </p>
            <button
              onClick={() => navigate('/bills')}
              className="inline-flex items-center gap-[6px] text-[12px] font-semibold text-brand-blueDeep hover:underline"
            >
              <i className="fa fa-arrow-left text-[10px]"/>
              Back to Bills
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}

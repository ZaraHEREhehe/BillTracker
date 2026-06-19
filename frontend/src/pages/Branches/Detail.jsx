import { useParams, useNavigate } from 'react-router-dom';

export default function BranchDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-brand-bg flex items-center justify-center p-8 font-sans">
      <div className="text-center max-w-sm">

        <div
          className="w-[64px] h-[64px] rounded-[20px] mx-auto mb-5 flex items-center justify-center text-[26px] text-white"
          style={{ background: 'linear-gradient(135deg,#7c3aed 0%,#764ba2 100%)' }}
        >
          <i className="fa fa-code-branch"/>
        </div>

        <h1 className="text-[22px] font-extrabold text-brand-text tracking-[-0.4px] mb-1">
          Branch Detail
        </h1>

        <div className="inline-flex items-center gap-[6px] text-[11px] font-semibold px-3 py-[5px] rounded-full mb-3 bg-[rgba(102,126,234,.08)] text-brand-blueDeep">
          Branch #{id}
        </div>

        <p className="text-[13px] text-brand-textDim mb-6 leading-relaxed">
          Full branch detail — accounts, billing history, geography, and
          scraping status — is coming soon.
        </p>

        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-[6px] text-[12px] font-semibold text-brand-blueDeep hover:underline"
        >
          <i className="fa fa-arrow-left text-[10px]"/>
          Go back
        </button>
      </div>
    </div>
  );
}

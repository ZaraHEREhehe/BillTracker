import { useState } from 'react';
import { useNavigate, useSearchParams, useParams } from 'react-router-dom';
import useBillFilters from './useBillFilters';
import BillsFilterBar from './BillsFilterBar';
import BillsTableView from './BillsTableView';
import BillDetailDrawer from './components/BillDetailDrawer';
import Toast from '../../components/Toast';

/**
 * Standalone /bills route. Uses the same useBillFilters() + BillsFilterBar +
 * BillsTableView trio as the dashboard, plus the routed detail drawer.
 */
export default function BillsPage() {
  const navigate       = useNavigate();
  const [searchParams] = useSearchParams();
  const { id: drawerIdParam } = useParams();
  const drawerBillId = drawerIdParam ? parseInt(drawerIdParam, 10) : null;

  const initial = {
    status:     searchParams.get('status')     ?? '',
    account_id: searchParams.get('account_id') ?? '',
    region_id:  searchParams.get('region_id')  ?? undefined,
    area_id:    searchParams.get('area_id')    ?? '',
  };
  const f = useBillFilters(initial);
  const [exportErr, setExportErr] = useState(null);

  return (
    <main style={{ padding: '20px 22px 18px' }} className="flex flex-col gap-3">
      <BillsFilterBar f={f} onError={setExportErr}/>
      <BillsTableView f={f} title="Bills Management" onOpenBill={id => navigate(`/bills/${id}`)}/>

      {drawerBillId && (
        <BillDetailDrawer
          billId={drawerBillId}
          onClose={() => navigate('/bills', { replace: true })}
          onStatusChange={f.markPaidLocal}
        />
      )}
      {exportErr && <Toast message={exportErr} onDone={() => setExportErr(null)}/>}
    </main>
  );
}

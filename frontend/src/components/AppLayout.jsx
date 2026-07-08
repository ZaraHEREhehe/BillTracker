import Sidebar from '../pages/Dashboard/components/Sidebar';
import Header  from './Header';
import Footer  from './Footer';

/**
 * Shared app chrome: Sidebar spans the full screen height on the left;
 * Header and Footer only span the remaining width to its right.
 *
 *   Sidebar | Fixed Header
 *   (full   | Scrollable page content (page-specific filters + tables/widgets)
 *    height)| Fixed Footer
 *
 * Pages render only their own content — no Sidebar, no header row, no footer.
 */
export default function AppLayout({ children }) {
  return (
    <div className="flex h-screen bg-brand-shell overflow-hidden font-sans">
      <Sidebar/>
      <div className="flex flex-col flex-1 min-w-0">
        <Header/>
        <div className="flex-1 min-h-0 overflow-y-auto" style={{ scrollbarWidth: 'thin', scrollbarColor: '#c0c0c0 #f0f2f6' }}>
          {children}
        </div>
        <Footer/>
      </div>
    </div>
  );
}

import React, { Suspense, lazy } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { OrdersPage } from '../../pages/OrdersPage';
import { CustomersPage } from '../../pages/CustomersPage';
import { ProductsPage } from '../../pages/ProductsPage';
import { SchedulePage } from '../../pages/SchedulePage';
import { WorkPage } from '../../pages/WorkPage';
import { ShieldAlert, Loader2 } from 'lucide-react';
import { usePermission } from '../../hooks/usePermission';

const LazyFinancePage = lazy(() =>
  import('../../pages/FinancePage').then(m => ({ default: m.FinancePage }))
);
const LazyOrderDispatchPage = lazy(() =>
  import('../../pages/OrderDispatchPage').then(m => ({ default: m.OrderDispatchPage }))
);

const PageLoadingFallback = () => (
  <div className="bg-white border border-slate-200 rounded-2xl p-8 flex items-center justify-center gap-2 text-sm font-bold text-slate-500 my-4">
    <Loader2 className="w-4 h-4 animate-spin" />
    載入中…
  </div>
);

interface ViewManagerProps {
  activeTab: string;
  [key: string]: any;
}

const PermissionDeniedCard: React.FC<{ label: string }> = ({ label }) => (
  <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3 shadow-xs my-6">
    <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
      <ShieldAlert className="w-6 h-6" />
    </div>
    <h3 className="text-base font-bold text-slate-800">無存取權限</h3>
    <p className="text-xs text-slate-500">您目前的職位角色未開放「{label}」存取權限，如需協助請聯繫管理員。</p>
  </div>
);

export function ViewManager({ activeTab, ...props }: ViewManagerProps) {
  const { can, canAny } = usePermission();
  const canViewCustomers = canAny(['manage_customers', 'delete_customer', 'view_all_orders']);
  const canViewProducts = canAny(['manage_products', 'delete_product', 'view_all_orders']);
  const canViewFinance = can('view_finance');

  return (
    <AnimatePresence mode="popLayout">
      {activeTab === 'orders' && (
        <motion.div
          key="orders-page"
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0, zIndex: 10 }}
          exit={{ opacity: 0, x: 10, zIndex: 0, pointerEvents: 'none' }}
          transition={{ duration: 0.2 }}
          className="space-y-6 relative"
        >
          <OrdersPage {...props as any} />
        </motion.div>
      )}

      {activeTab === 'customers' && (
        <motion.div
          key="customers-page"
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0, zIndex: 10 }}
          exit={{ opacity: 0, x: 10, zIndex: 0, pointerEvents: 'none' }}
          transition={{ duration: 0.2 }}
          className="space-y-6 relative"
        >
          {canViewCustomers ? <CustomersPage {...props as any} /> : <PermissionDeniedCard label="客戶資料管理" />}
        </motion.div>
      )}

      {activeTab === 'products' && (
        <motion.div
          key="products-page"
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0, zIndex: 10 }}
          exit={{ opacity: 0, x: 10, zIndex: 0, pointerEvents: 'none' }}
          transition={{ duration: 0.2 }}
          className="space-y-6 relative"
        >
          {canViewProducts ? <ProductsPage {...props as any} /> : <PermissionDeniedCard label="品項資料管理" />}
        </motion.div>
      )}

      {activeTab === 'schedule' && (
        <motion.div
          key="schedule-page"
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0, zIndex: 10 }}
          exit={{ opacity: 0, x: 10, zIndex: 0, pointerEvents: 'none' }}
          transition={{ duration: 0.2 }}
          className="space-y-6 relative"
        >
          <SchedulePage {...props as any} />
        </motion.div>
      )}

      {activeTab === 'finance' && (
        <motion.div
          key="finance-page"
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0, zIndex: 10 }}
          exit={{ opacity: 0, x: 10, zIndex: 0, pointerEvents: 'none' }}
          transition={{ duration: 0.2 }}
          className="space-y-6 relative"
        >
          {canViewFinance ? (
            <Suspense fallback={<PageLoadingFallback />}>
              <LazyFinancePage {...props as any} />
            </Suspense>
          ) : (
            <PermissionDeniedCard label="財務與帳務報表" />
          )}
        </motion.div>
      )}

      {activeTab === 'work' && (
        <motion.div
          key="work-page"
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0, zIndex: 10 }}
          exit={{ opacity: 0, x: 10, zIndex: 0, pointerEvents: 'none' }}
          transition={{ duration: 0.2 }}
          className="space-y-6 relative"
        >
          <WorkPage {...props as any} />
        </motion.div>
      )}

      {activeTab === 'dispatch' && (
        <motion.div
          key="dispatch-page"
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0, zIndex: 10 }}
          exit={{ opacity: 0, x: 10, zIndex: 0, pointerEvents: 'none' }}
          transition={{ duration: 0.2 }}
          className="space-y-6 relative"
        >
          <Suspense fallback={<PageLoadingFallback />}>
            <LazyOrderDispatchPage />
          </Suspense>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

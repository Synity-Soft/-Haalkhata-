import React, { Suspense, lazy, useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from '@/store/AppContext';
import { AppShell } from '@/components/navigation/Navigation';
import { MorphingLoader, ToastContainer } from '@/components/ui/UI';
import { AuthPortal } from '@/components/auth/AuthViews';
import '@/styles/index.css';

const OnboardingPage = lazy(() =>
  import('@/components/onboarding/OnboardingViews').then((m) => ({ default: m.OnboardingPage }))
);
const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const InventoryPage = lazy(() =>
  import('@/pages/InventoryPage').then((m) => ({ default: m.InventoryPage }))
);
const POSPage = lazy(() =>
  import('@/pages/POSPage').then((m) => ({ default: m.POSPage }))
);
const ProductsPage = lazy(() =>
  import('@/pages/Modules').then((m) => ({ default: m.ProductsPage }))
);
const PurchasesPage = lazy(() =>
  import('@/pages/Modules').then((m) => ({ default: m.PurchasesPage }))
);
const ExpiryPage = lazy(() =>
  import('@/pages/Modules').then((m) => ({ default: m.ExpiryPage }))
);
const ForecastingPage = lazy(() =>
  import('@/pages/Modules').then((m) => ({ default: m.ForecastingPage }))
);
const ReportsPage = lazy(() =>
  import('@/pages/Modules').then((m) => ({ default: m.ReportsPage }))
);
const CopilotPage = lazy(() =>
  import('@/pages/Modules').then((m) => ({ default: m.CopilotPage }))
);
const CreditKhataPage = lazy(() =>
  import('@/pages/Modules').then((m) => ({ default: m.CreditKhataPage }))
);
const DistributorsPage = lazy(() =>
  import('@/pages/Modules').then((m) => ({ default: m.DistributorsPage }))
);
const BranchesPage = lazy(() =>
  import('@/pages/Modules').then((m) => ({ default: m.BranchesPage }))
);
const SettingsPage = lazy(() =>
  import('@/pages/Modules').then((m) => ({ default: m.SettingsPage }))
);

const ProtectedAppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { owner } = useApp();
  if (!owner) return <Navigate to="/auth" replace />;
  if (!owner.onboardingCompleted) return <Navigate to="/onboarding" replace />;
  return <AppShell>{children}</AppShell>;
};

const RootRedirect: React.FC = () => {
  const { owner } = useApp();
  if (!owner) return <Navigate to="/auth" replace />;
  if (!owner.onboardingCompleted) return <Navigate to="/onboarding" replace />;
  return <Navigate to="/dashboard" replace />;
};

export const App: React.FC = () => {
  const [booting, setBooting] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setBooting(false), 220);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <AppProvider>
      <BrowserRouter>
        <ToastContainer />
        {booting ? (
          <div className="min-h-dvh flex items-center justify-center bg-hk-bg">
            <MorphingLoader label="হালখাতা লোড হচ্ছে..." />
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="min-h-dvh flex items-center justify-center bg-hk-bg">
                <MorphingLoader />
              </div>
            }
          >
            <Routes>
              <Route path="/" element={<RootRedirect />} />
              <Route path="/auth" element={<AuthPortal />} />
              <Route path="/login" element={<AuthPortal initialMode="login" />} />
              <Route path="/register" element={<AuthPortal initialMode="register" />} />
              <Route path="/onboarding" element={<OnboardingPage />} />

              <Route path="/dashboard" element={<ProtectedAppLayout><DashboardPage /></ProtectedAppLayout>} />
              <Route path="/inventory" element={<ProtectedAppLayout><InventoryPage /></ProtectedAppLayout>} />
              <Route path="/pos" element={<ProtectedAppLayout><POSPage /></ProtectedAppLayout>} />
              <Route path="/products" element={<ProtectedAppLayout><ProductsPage /></ProtectedAppLayout>} />
              <Route path="/purchases" element={<ProtectedAppLayout><PurchasesPage /></ProtectedAppLayout>} />
              <Route path="/expiry" element={<ProtectedAppLayout><ExpiryPage /></ProtectedAppLayout>} />
              <Route path="/forecasting" element={<ProtectedAppLayout><ForecastingPage /></ProtectedAppLayout>} />
              <Route path="/reports" element={<ProtectedAppLayout><ReportsPage /></ProtectedAppLayout>} />
              <Route path="/copilot" element={<ProtectedAppLayout><CopilotPage /></ProtectedAppLayout>} />
              <Route path="/khata" element={<ProtectedAppLayout><CreditKhataPage /></ProtectedAppLayout>} />
              <Route path="/distributors" element={<ProtectedAppLayout><DistributorsPage /></ProtectedAppLayout>} />
              <Route path="/branches" element={<ProtectedAppLayout><BranchesPage /></ProtectedAppLayout>} />
              <Route path="/settings" element={<ProtectedAppLayout><SettingsPage /></ProtectedAppLayout>} />
              <Route path="*" element={<RootRedirect />} />
            </Routes>
          </Suspense>
        )}
      </BrowserRouter>
    </AppProvider>
  );
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

export default App;

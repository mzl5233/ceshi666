import React, { useState } from 'react';
import HomePage from './pages/HomePage';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import { Page } from './types';
import CommodityManagementPage from './pages/CommodityManagementPage';
import OrderManagementPage from './pages/OrderManagementPage';
import ActivityManagementPage from './pages/ActivityManagementPage';
import ProductOptimizationPage from './pages/ProductOptimizationPage';
import EmployeeManagementPage from './pages/EmployeeManagementPage';
import usePersistentState from './hooks/usePersistentState';
import { useAuth } from './hooks/useAuth';
import LoginPage from './pages/LoginPage';
import { StoreProvider } from './contexts/StoreContext';

class RootErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; errorMessage?: string }>{
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error: unknown) {
    console.error('RootErrorBoundary caught error:', error);
    this.setState({ errorMessage: error instanceof Error ? error.message : String(error) });
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex items-center justify-center min-h-screen bg-slate-100">
          <div className="bg-white border border-slate-200 rounded-lg p-6 shadow-sm text-center">
            <p className="text-slate-800 font-semibold mb-2">页面加载出错</p>
            <p className="text-slate-500 text-sm">请刷新重试或联系管理员。</p>
            {import.meta && import.meta.env && import.meta.env.DEV && this.state.errorMessage && (
              <p className="mt-2 text-xs text-red-600 break-all">{this.state.errorMessage}</p>
            )}
          </div>
        </div>
      );
    }
    return this.props.children as React.ReactElement;
  }
}

const App: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const [currentPage, setCurrentPage] = usePersistentState<Page>('app-current-page', '首页');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = usePersistentState<boolean>('app-sidebar-collapsed', false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  const renderPage = () => {
    switch (currentPage) {
      case '首页':
        return <HomePage />;
      case '商品管理':
        return <CommodityManagementPage />;
      case '订单管理':
        return <OrderManagementPage />;
      case '活动管理':
        return <ActivityManagementPage />;
      case '产品优化':
        return <ProductOptimizationPage />;
      case '员工管理':
        return <EmployeeManagementPage />;
      default:
        return <HomePage />;
    }
  };

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  return (
    <RootErrorBoundary>
      <StoreProvider>
        <div className="min-h-screen flex bg-slate-100">
          <Sidebar
            currentPage={currentPage}
            setCurrentPage={setCurrentPage}
            isSidebarCollapsed={isSidebarCollapsed}
            setIsSidebarCollapsed={setIsSidebarCollapsed}
            isMobileOpen={isMobileOpen}
            onMobileClose={() => setIsMobileOpen(false)}
          />
          <main className={`flex-1 ${isSidebarCollapsed ? 'md:ml-20' : 'md:ml-[170px]'} transition-all duration-300`}>
            <Header currentPage={currentPage} onMobileMenuClick={() => setIsMobileOpen(true)} />
            {renderPage()}
          </main>
        </div>
      </StoreProvider>
    </RootErrorBoundary>
  );
};

export default App;
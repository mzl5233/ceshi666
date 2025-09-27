
import React from 'react';
import { NavItem, Page } from '../types';
import HomeIcon from './icons/HomeIcon';
import CommodityIcon from './icons/CommodityIcon';
import OrderIcon from './icons/OrderIcon';
import ActivityIcon from './icons/ActivityIcon';
import OptimizeIcon from './icons/OptimizeIcon';
import EmployeeIcon from './icons/EmployeeIcon';

import { useAuth } from '../hooks/useAuth';
import LogoutIcon from './icons/LogoutIcon';
import ChevronLeftIcon from './icons/ChevronLeftIcon';

const navItems: NavItem[] = [
  { name: '首页', icon: HomeIcon },
  { name: '商品管理', icon: CommodityIcon },
  { name: '订单管理', icon: OrderIcon },
  { name: '活动管理', icon: ActivityIcon },
  { name: '产品优化', icon: OptimizeIcon },
  { name: '员工管理', icon: EmployeeIcon },
];

interface SidebarProps {
  currentPage: Page;
  setCurrentPage: (page: Page) => void;
  isSidebarCollapsed: boolean;
  setIsSidebarCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  isMobileOpen: boolean;
  onMobileClose: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ currentPage, setCurrentPage, isSidebarCollapsed, setIsSidebarCollapsed, isMobileOpen, onMobileClose }) => {
  const { user, logout } = useAuth();

  const handleLinkClick = (page: Page) => {
      setCurrentPage(page);
      onMobileClose();
  };

  return (
    <>
      {/* Mobile Overlay */}
      {isMobileOpen && <div className="fixed inset-0 bg-black/30 z-20 md:hidden" onClick={onMobileClose}></div>}
    
      <aside className={`bg-white shadow-lg flex flex-col transition-all duration-300 fixed inset-y-0 left-0 z-30 transform md:transform-none ${isMobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'} ${isSidebarCollapsed ? 'w-20' : 'w-[170px]'}`}>
        <div className={`flex items-center h-20 border-b border-slate-200 px-4 ${isSidebarCollapsed ? 'justify-center' : 'justify-between'}`}>
          <div className="flex items-center overflow-hidden">
            <h1 className="text-2xl font-bold text-slate-800 whitespace-nowrap">
              {isSidebarCollapsed ? '' : 'OZON ERP'}
            </h1>
          </div>
           <button 
              onClick={() => setIsSidebarCollapsed(prev => !prev)} 
              className={`p-1.5 bg-white rounded-full border border-slate-200 shadow-sm transition-all duration-300 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 hidden md:block flex-shrink-0 ${isSidebarCollapsed ? 'ml-2' : ''}`}
              aria-label={isSidebarCollapsed ? '展开侧边栏' : '收起侧边栏'}
          >
              <ChevronLeftIcon className={`w-5 h-5 text-slate-500 transition-transform duration-300 ${isSidebarCollapsed ? 'rotate-180' : ''}`} />
        </button>
        </div>
        
        <nav className="flex-1 px-4 py-6 space-y-2">
          {navItems.map((item) => {
            const isActive = currentPage === item.name;
            return (
              <a
                key={item.name}
                href="#"
                onClick={(e) => {
                  e.preventDefault();
                  handleLinkClick(item.name);
                }}
                className={`flex items-center px-4 py-3 text-base font-medium rounded-lg transition-colors duration-200 ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-md'
                    : 'text-slate-600 hover:bg-blue-50 hover:text-blue-600'
                } ${isSidebarCollapsed ? 'justify-center' : ''}`}
                title={isSidebarCollapsed ? item.name : ''}
              >
                <item.icon className={`w-5 h-5 flex-shrink-0 ${isSidebarCollapsed ? '' : 'mr-4'}`} />
                {!isSidebarCollapsed && (
                  <span>{item.name}</span>
                )}
              </a>
            );
          })}
        </nav>
        <div className="px-4 py-4 border-t border-slate-200">
            {isSidebarCollapsed ? (
                // Collapsed: Avatar is the logout button
                <div className="flex justify-center">
                    <button onClick={logout} title="退出登录" className="group focus:outline-none">
                        <img 
                          src={`https://ui-avatars.com/api/?name=${user?.username}&background=0D8ABC&color=fff&font-size=0.5`} 
                          alt="User Avatar" 
                          className="w-10 h-10 rounded-full flex-shrink-0 transition-opacity group-hover:opacity-75" 
                        />
                    </button>
                </div>
            ) : (
                // Expanded: Full user info + explicit logout button
                <div className="flex items-center justify-between">
                    <div className="flex items-center overflow-hidden">
                        <img 
                          src={`https://ui-avatars.com/api/?name=${user?.username}&background=0D8ABC&color=fff&font-size=0.5`} 
                          alt="User Avatar" 
                          className="w-10 h-10 rounded-full flex-shrink-0" 
                        />
                        <div className="ml-3 overflow-hidden">
                            <p className="text-base font-semibold text-slate-800 truncate">{user?.username}</p>
                            <p className="text-xs text-slate-500 truncate">{user?.role === 'admin' ? '管理员' : '店铺经理'}</p>
                        </div>
                    </div>
                    <button 
                        onClick={logout} 
                        className="flex-shrink-0 flex items-center text-slate-500 hover:text-red-600 p-2 rounded-lg transition-colors hover:bg-red-50 text-sm ml-2" 
                        aria-label="退出登录"
                    >
                        <LogoutIcon className="w-5 h-5" />
                        <span className="ml-1.5">退出</span>
                    </button>
                </div>
            )}
        </div>
      </aside>
    </>
  );
};

export default Sidebar;

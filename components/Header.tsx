
import React from 'react';
import MenuIcon from './icons/MenuIcon';
import { Page } from '../types';

interface HeaderProps {
  currentPage: Page;
  onMobileMenuClick: () => void;
}

const pageDescriptions: Record<Page, string> = {
  '首页': '数据总览仪表盘',
  '商品管理': '高效地管理您的商品。',
  '订单管理': '高效地管理您的订单。',
  '活动管理': '高效地管理您的活动。',
  '产品优化': '高效地管理您的产品优化。',
  '广告管理': '高效地管理您的广告活动。',
  '店铺管理': '高效地管理您的店铺。',
  '员工管理': '高效地管理您的员工。',
};

const Header: React.FC<HeaderProps> = ({ currentPage, onMobileMenuClick }) => {
  // HomePage has its own custom header, so we render nothing for it.
  if (currentPage === '首页') {
    return null;
  }

  return (
    <header className="bg-white shadow-sm sticky top-0 z-10">
      <div className="flex items-center justify-between p-4 md:px-8 md:py-5">
        <div className="hidden md:block">
          <h2 className="text-2xl font-bold text-slate-800">{currentPage}</h2>
          <p className="text-sm text-slate-500 mt-1">{pageDescriptions[currentPage]}</p>
        </div>
        
        <button onClick={onMobileMenuClick} aria-label="Open sidebar" className="md:hidden">
          <MenuIcon className="h-6 w-6 text-slate-600" />
        </button>
        <h1 className="md:hidden text-lg font-bold text-slate-800">{currentPage}</h1>
        <div className="w-6 md:hidden"></div>
      </div>
    </header>
  );
};

export default Header;

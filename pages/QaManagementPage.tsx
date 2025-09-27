import React, { useState } from 'react';
import ReviewsList from '../components/ReviewsList';
import QuestionsList from '../components/QuestionsList';
import SyncIcon from '../components/icons/SyncIcon';
import { useStore } from '../contexts/StoreContext';
import usePersistentState from '../hooks/usePersistentState';

type ActiveTab = 'reviews' | 'questions';

const QaManagementPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('reviews');
  const { stores, selectedStore, selectStore } = useStore();

  // This state is to trigger a manual refresh in child components
  const [refreshKey, setRefreshKey] = useState(0);

  const handleSync = () => {
    setRefreshKey(prev => prev + 1);
  };

  return (
    <div>
      <div className="p-8">
        <div className="mb-6 flex items-center justify-between">
            <h2 className="text-xl font-bold text-slate-700">客户反馈中心</h2>
            <div className="flex items-center gap-2">
                <label htmlFor="store-selector" className="text-sm font-medium text-slate-600">
                    店铺:
                </label>
                <select
                    id="store-selector"
                    value={selectedStore?.id || ''}
                    onChange={(e) => selectStore(e.target.value)}
                    className="w-48 rounded-md border-slate-300 shadow-sm focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50"
                >
                    {stores.map(store => (
                        <option key={store.id} value={store.id}>{store.name}</option>
                    ))}
                </select>
                <button 
                  onClick={handleSync}
                  className="flex items-center gap-2 py-2 px-4 border border-slate-300 rounded-md shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50">
                    <SyncIcon className="w-4 h-4" />
                    <span>同步数据</span>
                </button>
            </div>
        </div>

        <div className="bg-white p-6 rounded-lg shadow-md">
            <div className="border-b border-slate-200">
                <nav className="-mb-px flex space-x-6" aria-label="Tabs">
                    <button
                        onClick={() => setActiveTab('reviews')}
                        className={`whitespace-nowrap pb-4 px-1 border-b-2 font-medium text-sm ${
                            activeTab === 'reviews'
                                ? 'border-blue-600 text-blue-600'
                                : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
                        }`}
                    >
                        评价列表
                    </button>
                    <button
                        onClick={() => setActiveTab('questions')}
                        className={`whitespace-nowrap pb-4 px-1 border-b-2 font-medium text-sm ${
                            activeTab === 'questions'
                                ? 'border-blue-600 text-blue-600'
                                : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
                        }`}
                    >
                        问题列表
                    </button>
                </nav>
            </div>
            <div className="mt-6">
                {activeTab === 'reviews' ? <ReviewsList key={refreshKey} forceRefresh={refreshKey > 0} /> : <QuestionsList key={refreshKey} forceRefresh={refreshKey > 0} />}
            </div>
        </div>
      </div>
    </div>
  );
};

export default QaManagementPage;
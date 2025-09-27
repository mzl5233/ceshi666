
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useStore } from '../contexts/StoreContext';
import { getPromotions } from '../services/ozonApi';
import { ApiPromotion } from '../types';
import ActivitySimpleDetailModal from '../components/ActivitySimpleDetailModal';
import Modal from '../components/Modal';

// --- Helper Functions ---
const getPromoStatus = (startDateStr: string, endDateStr: string): { text: string; color: string } => {
    const now = new Date();
    const startDate = new Date(startDateStr);
    const endDate = new Date(endDateStr);

    if (now > endDate) {
        return { text: '已结束', color: 'bg-gray-100 text-gray-800' };
    } else if (now >= startDate && now <= endDate) {
        return { text: '进行中', color: 'bg-green-100 text-green-800' };
    } else {
        return { text: '未开始', color: 'bg-blue-100 text-blue-800' };
    }
};

const formatDateRange = (startDateStr: string, endDateStr: string): string => {
    const format = (dateStr: string) => new Date(dateStr).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).replace(/\//g, '-');
    return `${format(startDateStr)} ~ ${format(endDateStr)}`;
};

const formatDateForInput = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const getInitialFilters = () => {
    const today = new Date();
    const sixDaysAgo = new Date();
    sixDaysAgo.setDate(today.getDate() - 6);
    return {
        productId: '',
        productName: '',
        activityName: '',
        startDate: formatDateForInput(sixDaysAgo),
        endDate: formatDateForInput(today),
    };
};


const ActivityManagementPage: React.FC = () => {
    const { stores, selectedStore, selectStore } = useStore();
    const [promotions, setPromotions] = useState<ApiPromotion[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Filters
    const [filters, setFilters] = useState(getInitialFilters);

    // View management
    const [view, setView] = useState<'list' | 'manage'>('list');
    const [selectedActivityData, setSelectedActivityData] = useState<{ name: string; store: string; time: string } | null>(null);

    // Modal states
    const [isBatchJoinModalOpen, setBatchJoinModalOpen] = useState(false);
    const [isAutoJoinModalOpen, setAutoJoinModalOpen] = useState(false);
    const [isHintModalOpen, setHintModalOpen] = useState(false);
    const [isConfirmJoinModalOpen, setConfirmJoinModalOpen] = useState(false);
    const [promoForDetailModal, setPromoForDetailModal] = useState<ApiPromotion | null>(null);

    // Dropdown state
    const [isSyncMenuOpen, setSyncMenuOpen] = useState(false);
    const syncMenuButtonRef = useRef<HTMLButtonElement>(null);
    const syncMenuRef = useRef<HTMLDivElement>(null);
    
    // Checkbox states
    const [selectedPromoIds, setSelectedPromoIds] = useState<Set<number>>(new Set());

    const fetchPromos = useCallback(async (forceRefresh = false) => {
        if (!selectedStore) {
            setPromotions([]);
            setError("请选择一个店铺以查看促销活动。");
            return;
        }
        setIsLoading(true);
        setError(null);
        try {
            const data = await getPromotions(selectedStore, forceRefresh);
            setPromotions(data);
            setSelectedPromoIds(new Set()); // Reset selection on data refresh
        } catch (err) {
            setError(err instanceof Error ? err.message : "获取活动列表失败。");
        } finally {
            setIsLoading(false);
        }
    }, [selectedStore]);

    useEffect(() => {
        if (selectedStore) {
          fetchPromos();
        }
    }, [fetchPromos, selectedStore]);
    
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (syncMenuButtonRef.current && !syncMenuButtonRef.current.contains(event.target as Node) && syncMenuRef.current && !syncMenuRef.current.contains(event.target as Node)) {
                setSyncMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleFilterChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setFilters(prev => ({ ...prev, [e.target.name]: e.target.value }));
    };
    
    const handleResetFilters = () => {
        setFilters(getInitialFilters());
    };

    const handleManageProductsClick = (promo: ApiPromotion) => {
        setSelectedActivityData({
            name: promo.title,
            store: selectedStore?.name || '未知店铺',
            time: formatDateRange(promo.date_start, promo.date_end),
        });
        setView('manage');
    };

    const handleSelectAllPromos = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.checked) {
            setSelectedPromoIds(new Set(promotions.map(p => p.id)));
        } else {
            setSelectedPromoIds(new Set());
        }
    };
    
    const handleSelectPromo = (promoId: number) => {
        const newSelection = new Set(selectedPromoIds);
        if (newSelection.has(promoId)) {
            newSelection.delete(promoId);
        } else {
            newSelection.add(promoId);
        }
        setSelectedPromoIds(newSelection);
    };

    const renderListView = () => (
        <div id="promotions-list-view" className="bg-white rounded-lg shadow-md p-6">
            <div className="grid grid-cols-[repeat(auto-fit,minmax(250px,1fr))] gap-4 mb-6 p-4 border border-gray-200 rounded-lg">
                <div className="flex items-center space-x-2">
                    <label htmlFor="store" className="text-sm font-medium text-gray-700 whitespace-nowrap">店铺</label>
                    <select id="store" className="block w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm" value={selectedStore?.id || ''} onChange={e => selectStore(e.target.value)}>
                        {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                </div>
                <div className="flex items-center space-x-2">
                    <label htmlFor="productId" className="text-sm font-medium text-gray-700 whitespace-nowrap">产品ID:</label>
                    <input type="text" id="productId" name="productId" placeholder="请输入产品ID" className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm" value={filters.productId} onChange={handleFilterChange} />
                </div>
                <div className="flex items-center space-x-2">
                    <label htmlFor="productName" className="text-sm font-medium text-gray-700 whitespace-nowrap">产品名称:</label>
                    <input type="text" id="productName" name="productName" placeholder="请输入产品名称" className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm" value={filters.productName} onChange={handleFilterChange} />
                </div>
                <div className="flex items-center space-x-2">
                    <label htmlFor="activityName" className="text-sm font-medium text-gray-700 whitespace-nowrap">活动名称:</label>
                    <input type="text" id="activityName" name="activityName" placeholder="请输入活动名称" className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm" value={filters.activityName} onChange={handleFilterChange} />
                </div>
                <div className="flex items-center space-x-2 col-span-1 sm:col-span-2 lg:col-span-2">
                    <label htmlFor="activityTime" className="text-sm font-medium text-gray-700 whitespace-nowrap">活动时间:</label>
                    <input type="date" id="startTime" name="startDate" className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm" value={filters.startDate} onChange={handleFilterChange} />
                    <span className="text-gray-500">-</span>
                    <input type="date" id="endTime" name="endDate" className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm" value={filters.endDate} onChange={handleFilterChange} />
                </div>
                <div className="col-span-1 flex items-end space-x-2">
                    <button className="w-full sm:w-auto px-4 py-2 bg-teal-500 text-white rounded-md hover:bg-teal-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-teal-500">搜索</button>
                    <button onClick={handleResetFilters} className="w-full sm:w-auto px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500">重置</button>
                </div>
            </div>

            <div className="flex flex-col sm:flex-row justify-between items-center mb-4">
                <div className="flex space-x-2 mb-4 sm:mb-0">
                    <div className="relative inline-block text-left">
                        <div>
                            <button type="button" ref={syncMenuButtonRef} onClick={() => setSyncMenuOpen(o => !o)} className="inline-flex justify-center w-full rounded-md border border-gray-300 shadow-sm px-4 py-2 bg-white text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none" id="sync-menu-button" aria-expanded="true" aria-haspopup="true">
                                同步活动
                                <svg className="-mr-1 ml-2 h-5 w-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" /></svg>
                            </button>
                        </div>
                        <div id="sync-menu" ref={syncMenuRef} className={`origin-top-right absolute left-0 mt-2 w-56 rounded-md shadow-lg bg-white ring-1 ring-black ring-opacity-5 focus:outline-none ${isSyncMenuOpen ? '' : 'hidden'}`} role="menu" aria-orientation="vertical" aria-labelledby="sync-menu-button">
                            <div className="py-1" role="none">
                                <a href="#" onClick={(e) => { e.preventDefault(); fetchPromos(true); setSyncMenuOpen(false); }} className="text-gray-700 block px-4 py-2 text-sm" role="menuitem" tabIndex={-1}>同步所有</a>
                                <a href="#" className="text-gray-700 block px-4 py-2 text-sm" role="menuitem" tabIndex={-1}>同步选中</a>
                            </div>
                        </div>
                    </div>
                    <button id="batch-join-btn" onClick={() => setBatchJoinModalOpen(true)} className="px-4 py-2 bg-teal-500 text-white rounded-md hover:bg-teal-600">批量参加活动</button>
                    <button id="auto-join-settings-btn" onClick={() => setAutoJoinModalOpen(true)} className="px-4 py-2 bg-blue-100 text-blue-800 rounded-md hover:bg-blue-200">自动参加活动设置</button>
                </div>
                <div className="flex items-center">
                    <select className="block px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm">
                        <option>按活动开始时间降序</option>
                        <option>按活动开始时间升序</option>
                    </select>
                </div>
            </div>

            <div className="flex border-b border-gray-200 mb-4">
                <button className="px-4 py-2 text-sm font-medium text-blue-600 border-b-2 border-blue-600">全部({promotions.length})</button>
            </div>
            
            <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                        <tr>
                            <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"><input type="checkbox" id="selectAll" checked={promotions.length > 0 && selectedPromoIds.size === promotions.length} onChange={handleSelectAllPromos} /></th>
                            <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">活动名称</th>
                            <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">店铺</th>
                            <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"></th>
                            <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">状态/活动时间</th>
                            <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">操作</th>
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                        {isLoading ? (
                            <tr><td colSpan={6} className="text-center py-10"><div className="loader mx-auto"></div></td></tr>
                        ) : error ? (
                            <tr><td colSpan={6} className="text-center py-10 text-red-500">{error}</td></tr>
                        ) : promotions.map(promo => {
                            const status = getPromoStatus(promo.date_start, promo.date_end);
                            return (
                                <tr key={promo.id}>
                                    <td className="px-6 py-4 whitespace-nowrap"><input type="checkbox" className="select-item" checked={selectedPromoIds.has(promo.id)} onChange={() => handleSelectPromo(promo.id)} /></td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{promo.title}</td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{selectedStore?.name}</td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{promo.participating_products_count} 个产品参与</td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                        <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${status.color}`}>{status.text}</span>
                                        <div className="text-xs text-gray-400">{formatDateRange(promo.date_start, promo.date_end)}</div>
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                                        <a href="#" onClick={(e) => { e.preventDefault(); handleManageProductsClick(promo); }} className="text-indigo-600 hover:text-indigo-900 manage-products-btn">添加/管理产品</a>
                                        <a href="#" className="text-indigo-600 hover:text-indigo-900 ml-4">同步</a>
                                        <a href="#" onClick={(e) => { e.preventDefault(); setPromoForDetailModal(promo); }} className="text-indigo-600 hover:text-indigo-900 ml-4 view-details-btn">查看</a>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            <div className="flex flex-col sm:flex-row justify-between items-center mt-4">
                <div className="flex items-center space-x-2 mb-4 sm:mb-0">
                    <span className="text-sm text-gray-600">{promotions.length}条</span>
                </div>
            </div>
        </div>
    );
    
    const renderManageView = () => (
        <div id="manage-products-view" className="bg-white rounded-lg shadow-md p-6">
            <div className="flex justify-between items-center mb-4">
                <h1 className="text-2xl font-bold text-gray-800">管理活动产品</h1>
                <a href="#" id="back-to-list-btn" onClick={(e) => { e.preventDefault(); setView('list'); }} className="text-blue-600 hover:text-blue-800">&lt; 返回活动列表</a>
            </div>
            {selectedActivityData && (
                <div className="bg-gray-50 p-4 rounded-lg mb-6">
                    <h3 className="font-semibold text-lg mb-2">活动详情</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
                        <div><strong>活动名称:</strong> <span id="details-activity-name">{selectedActivityData.name}</span></div>
                        <div><strong>所属店铺:</strong> <span id="details-store-name">{selectedActivityData.store}</span></div>
                        <div className="col-span-2"><strong>活动时间:</strong> <span id="details-activity-time">{selectedActivityData.time}</span></div>
                    </div>
                </div>
            )}
            <div className="flex border-b border-gray-200 mb-4">
                <button className="px-4 py-2 text-sm font-medium text-blue-600 border-b-2 border-blue-600">可参与产品(142)</button>
                <button className="px-4 py-2 text-sm font-medium text-gray-500 hover:text-gray-700">已参与产品(0)</button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4 p-4 border border-gray-200 rounded-lg">
                <input type="text" placeholder="请输入产品标题" className="col-span-1 sm:col-span-2 lg:col-span-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm sm:text-sm" />
                <input type="text" placeholder="请输入合并编号" className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm sm:text-sm" />
                <input type="text" placeholder="请输入平台SKU" className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm sm:text-sm" />
                <input type="text" placeholder="请输入产品ID" className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm sm:text-sm" />
                <div className="col-span-1 flex items-end space-x-2">
                    <button className="w-full sm:w-auto px-4 py-2 bg-teal-500 text-white rounded-md hover:bg-teal-600">搜索</button>
                    <button className="w-full sm:w-auto px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50">重置</button>
                </div>
            </div>
            <div className="mb-4">
                <button className="px-4 py-2 bg-teal-500 text-white rounded-md hover:bg-teal-600">批量参与</button>
            </div>
            <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                        <tr>
                            <th className="px-2 py-3 text-left text-xs font-medium text-gray-500 uppercase"><input type="checkbox" /></th>
                            <th className="px-2 py-3 text-left text-xs font-medium text-gray-500 uppercase">产品信息</th>
                            <th className="px-2 py-3 text-left text-xs font-medium text-gray-500 uppercase">售价</th>
                            <th className="px-2 py-3 text-left text-xs font-medium text-gray-500 uppercase">折扣 <a href="#" className="text-blue-500">批量</a></th>
                            <th className="px-2 py-3 text-left text-xs font-medium text-gray-500 uppercase">折扣价</th>
                            <th className="px-2 py-3 text-left text-xs font-medium text-gray-500 uppercase">限购数量 <a href="#" className="text-blue-500">批量</a></th>
                            <th className="px-2 py-3 text-left text-xs font-medium text-gray-500 uppercase">当前库存</th>
                            <th className="px-2 py-3 text-left text-xs font-medium text-gray-500 uppercase">操作</th>
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                        <tr>
                            <td className="px-2 py-4"><input type="checkbox" /></td>
                            <td className="px-2 py-4 text-xs">
                                <div className="flex items-center">
                                    <img className="h-12 w-12 object-cover mr-2" src="https://placehold.co/100x100/e2e8f0/e2e8f0?text=" alt="" />
                                    <div>
                                        <p>...углеродное волокно, Сложный черный...</p>
                                        <p className="text-gray-500">产品ID: 1233904103</p>
                                    </div>
                                </div>
                            </td>
                            <td className="px-2 py-4 text-xs">CNY 1588.00</td>
                            <td className="px-2 py-4 text-xs"><input type="text" className="w-16 border rounded px-1 py-0.5" defaultValue="100" />%OFF</td>
                            <td className="px-2 py-4 text-xs">CNY 0.00</td>
                            <td className="px-2 py-4 text-xs"><input type="text" className="w-20 border rounded px-1 py-0.5" defaultValue="0" /></td>
                            <td className="px-2 py-4 text-xs">195</td>
                            <td className="px-2 py-4 text-xs">
                                <a href="#" onClick={e => { e.preventDefault(); setConfirmJoinModalOpen(true); }} className="text-indigo-600 hover:text-indigo-900 block join-activity-btn">参与活动</a>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <div className="flex flex-col sm:flex-row justify-between items-center mt-4">
                <div className="flex items-center space-x-2 mb-4 sm:mb-0">
                    <button className="px-3 py-1 border border-gray-300 rounded-md text-sm">全选</button>
                    <span className="text-sm text-gray-600">142条</span>
                </div>
            </div>
        </div>
    );

    return (
        <div className="p-4 sm:p-6 lg:p-8">
            {view === 'list' ? renderListView() : renderManageView()}
            
            <ActivitySimpleDetailModal 
              isOpen={!!promoForDetailModal} 
              onClose={() => setPromoForDetailModal(null)} 
              promo={promoForDetailModal}
              store={selectedStore}
            />

            <Modal 
              isOpen={isBatchJoinModalOpen} 
              onClose={() => setBatchJoinModalOpen(false)} 
              title="批量参加促销活动"
              size="xl"
            >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4 p-4 border border-gray-200 rounded-lg">
                    <div className="flex items-center space-x-2">
                        <label className="text-sm font-medium text-gray-700 whitespace-nowrap">店铺:</label>
                        <select className="block w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm sm:text-sm"><option>主店铺</option></select>
                    </div>
                    <div className="flex items-center space-x-2">
                        <label className="text-sm font-medium text-gray-700 whitespace-nowrap">产品标题:</label>
                        <input type="text" placeholder="请输入产品标题" className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm sm:text-sm" />
                    </div>
                    <div className="flex items-center space-x-2">
                        <label className="text-sm font-medium text-gray-700 whitespace-nowrap">合并编号:</label>
                        <input type="text" placeholder="请输入合并编号" className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm sm:text-sm" />
                    </div>
                    <div className="flex items-center space-x-2">
                        <label className="text-sm font-medium text-gray-700 whitespace-nowrap">平台SKU:</label>
                        <input type="text" placeholder="请输入平台SKU" className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm sm:text-sm" />
                    </div>
                    <div className="flex items-center space-x-2">
                        <label className="text-sm font-medium text-gray-700 whitespace-nowrap">产品ID:</label>
                        <input type="text" placeholder="请输入产品ID" className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm sm:text-sm" />
                    </div>
                    <div className="flex items-center space-x-2">
                        <label className="text-sm font-medium text-gray-700 whitespace-nowrap">活动名称:</label>
                        <input type="text" placeholder="请输入活动名称" className="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm sm:text-sm" />
                    </div>
                    <div className="col-span-1 lg:col-span-2 flex items-end space-x-2">
                        <button className="w-full sm:w-auto px-4 py-2 bg-teal-500 text-white rounded-md hover:bg-teal-600">搜索</button>
                        <button className="w-full sm:w-auto px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50">重置</button>
                    </div>
                </div>
                <div className="flex space-x-2 mb-4">
                    <button className="px-4 py-2 bg-teal-500 text-white rounded-md hover:bg-teal-600">批量参加</button>
                    <button className="px-4 py-2 bg-white border border-teal-500 text-teal-500 rounded-md hover:bg-teal-50">筛选产品全部参加活动</button>
                </div>
                <div className="flex border-b border-gray-200 mb-4">
                    <button className="px-4 py-2 text-sm font-medium text-blue-600 border-b-2 border-blue-600">可参加产品(960)</button>
                    <button className="px-4 py-2 text-sm font-medium text-gray-500 hover:text-gray-700">已参加产品(991)</button>
                </div>
                <div className="overflow-x-auto">
                    <p className="py-4 text-center text-slate-500">表格内容待实现</p>
                </div>
            </Modal>
            
            <Modal 
              isOpen={isAutoJoinModalOpen} 
              onClose={() => setAutoJoinModalOpen(false)} 
              title="自动参加促销活动设置"
              size="md"
              footer={
                  <>
                      <button onClick={() => setAutoJoinModalOpen(false)} className="px-4 py-2 bg-gray-200 text-gray-800 rounded-md hover:bg-gray-300">取消</button>
                      <button className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700">确定</button>
                  </>
              }
            >
                 <div className="space-y-4">
                    <div>
                        <label className="text-sm font-medium text-gray-700">是否启用:</label>
                        <div className="mt-2 flex items-center space-x-4">
                            <label className="inline-flex items-center"><input type="radio" className="form-radio" name="autoJoinStatus" value="enabled" /><span className="ml-2">启用</span></label>
                            <label className="inline-flex items-center"><input type="radio" className="form-radio" name="autoJoinStatus" value="disabled" defaultChecked /><span className="ml-2">关闭</span></label>
                        </div>
                    </div>
                    <div className="flex items-center">
                        <label className="text-sm font-medium text-gray-700 whitespace-nowrap">折扣率:</label>
                        <span className="text-sm text-gray-600 ml-2">自动参加折扣不小于</span>
                        <input type="number" className="w-20 mx-2 px-2 py-1 border rounded-md text-sm" defaultValue="0" />
                        <span className="text-sm text-gray-600">%OFF 的活动</span>
                    </div>
                    <div className="flex items-center">
                        <label className="text-sm font-medium text-gray-700 whitespace-nowrap">折扣价格:</label>
                        <span className="text-sm text-gray-600 ml-2">折扣后价格低于</span>
                        <input type="text" className="w-24 mx-2 px-2 py-1 border rounded-md text-sm" defaultValue="USD 0.00" />
                        <span className="text-sm text-gray-600">, 不参与活动</span>
                    </div>
                    <div className="flex items-center">
                        <label className="text-sm font-medium text-gray-700 whitespace-nowrap"><span className="text-red-500">*</span> 店铺:</label>
                        <select className="block w-full ml-2 px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none sm:text-sm"><option>请选择店铺</option><option>主店铺</option></select>
                    </div>
                 </div>
            </Modal>
            
            <Modal 
              isOpen={isHintModalOpen} 
              onClose={() => setHintModalOpen(false)} 
              title="提示"
              size="sm"
            >
                <div className="text-center"><p className="text-base text-gray-700">确定同活动产品均使用此折扣参与活动？</p></div>
                <div className="flex justify-center space-x-4 mt-6">
                    <button onClick={() => setHintModalOpen(false)} className="px-6 py-2 bg-gray-200 text-gray-800 rounded-md hover:bg-gray-300">取消</button>
                    <button onClick={() => setHintModalOpen(false)} className="px-6 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700">确定</button>
                </div>
            </Modal>
            
            <Modal 
              isOpen={isConfirmJoinModalOpen} 
              onClose={() => setConfirmJoinModalOpen(false)} 
              title="提示"
              size="sm"
            >
                <div className="text-center"><p className="text-base text-gray-700">确定要参与活动?</p></div>
                <div className="flex justify-center space-x-4 mt-6">
                    <button onClick={() => setConfirmJoinModalOpen(false)} className="px-6 py-2 bg-gray-200 text-gray-800 rounded-md hover:bg-gray-300">取消</button>
                    <button onClick={() => setConfirmJoinModalOpen(false)} className="px-6 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700">确定</button>
                </div>
            </Modal>
        </div>
    );
};

export default ActivityManagementPage;

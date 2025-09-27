
import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { Commodity, CommodityStatus } from '../types';
import SyncIcon from '../components/icons/SyncIcon';
import { useStore } from '../contexts/StoreContext';
import { getProducts, getProductInfoList, getBatchProductInfoList, getProductsPaginated } from '../services/ozonApi';
import ChevronDownIcon from '../components/icons/ChevronDownIcon';
import SortUpDownIcon from '../components/icons/SortUpDownIcon';
import ProductImage from '../components/ProductImage';
import usePersistentState from '../hooks/usePersistentState';
import { HybridCacheManager } from '../utils/indexedDbCache';
import Pagination from '../components/Pagination';

const statusTabs: {key: CommodityStatus | 'all', label: string}[] = [
    { key: '在售中', label: '在售中' },
    { key: '准备售卖', label: '准备销售' },
    { key: '审核中', label: '审核中' },
    { key: '审核不通过', label: '审核不通过' },
    { key: '已下架', label: '已下架' },
    { key: '已归档', label: '已归档' },
];

const ratingOptions = ['90-100', '80-89', '70-79', '60-69', '0-59'];

interface CommodityFilters {
    activeStatusTab: CommodityStatus | 'all';
    selectedStoreIds: string[];
    sortConfig: { key: string; direction: 'asc' | 'desc' } | null;
    selectedRatings: string[];
    titleFilter: string;
    skuFilter: string;
}

const CommodityManagementPage: React.FC = () => {
  const { stores, selectedStore, selectStore } = useStore();
  const [commodities, setCommodities] = useState<Commodity[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingProgress, setLoadingProgress] = useState<{loaded: number, total: number} | null>(null);
  
  // IndexedDB 缓存管理器 - 现在使用选中店铺的ID
  const cacheManager = useMemo(() => 
      selectedStore ? new HybridCacheManager(selectedStore.id) : null, 
      [selectedStore?.id]
  );
  
  // 使用持久化状态管理选中的店铺ID
  const [selectedStoreId, setSelectedStoreId] = usePersistentState<string>('commodity-selected-store', selectedStore?.id || '');
  
  // 使用 useMemo 来稳定 stores 数组的引用，避免无限循环
  const stableStores = useMemo(() => stores, [stores.length, stores.map(s => s.id).join(',')]);
  
  const [filters, setFilters] = useState<CommodityFilters>({
    activeStatusTab: '在售中',
    selectedStoreIds: selectedStore ? [selectedStore.id] : [],
    sortConfig: { key: '按创建时间', direction: 'desc' },
    selectedRatings: ratingOptions,
    titleFilter: '',
    skuFilter: '',
  });

  // 前端分页
  const [currentPage, setCurrentPage] = useState<number>(1);
  const itemsPerPage = 50;

  // 排序（默认按创建时间降序：最新在最上）
  const sortedCommodities = useMemo(() => {
    const list = [...commodities];
    const cfg = filters.sortConfig;
    if (!cfg || cfg.key === '按创建时间') {
      const direction = cfg?.direction || 'desc';
      list.sort((a, b) => {
        const cmp = String(a.creationTime).localeCompare(String(b.creationTime));
        return direction === 'asc' ? cmp : -cmp;
      });
    }
    return list;
  }, [commodities, filters.sortConfig]);

  const updateFilter = <K extends keyof CommodityFilters>(key: K, value: CommodityFilters[K]) => {
      setFilters(prev => ({ ...prev, [key]: value }));
  };

  // Dropdown states
  const [isStoreDropdownOpen, setIsStoreDropdownOpen] = useState(false);
  const [isSortDropdownOpen, setIsSortDropdownOpen] = useState(false);
  const [isRatingDropdownOpen, setIsRatingDropdownOpen] = useState(false);
  
  const storeDropdownRef = useRef<HTMLDivElement>(null);
  const sortDropdownRef = useRef<HTMLDivElement>(null);
  const ratingDropdownRef = useRef<HTMLDivElement>(null);


  const mockDate = () => {
    const d = new Date(Date.now() - Math.random() * 1000 * 3600 * 24 * 30);
    return d.toISOString().substring(0, 16).replace('T', ' ');
  };

  const formatDateTime = (value?: string) => {
    if (!value) return '--';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '--';
    const pad = (n: number) => String(n).padStart(2, '0');
    const Y = d.getFullYear();
    const M = pad(d.getMonth() + 1);
    const D = pad(d.getDate());
    const h = pad(d.getHours());
    const m = pad(d.getMinutes());
    return `${Y}-${M}-${D} ${h}:${m}`;
  };

  // 从API获取商品数据的函数
  const fetchCommodities = useCallback(async (forceRefresh = false) => {
    if (!selectedStore) {
        setCommodities([]);
        setError("请先选择一个店铺。");
        return;
    }
    
    // 获取新数据前，清空现有缓存
    if (cacheManager && forceRefresh) {
        try {
            await cacheManager.clearCache();
            console.log('已清空商品缓存，准备获取新数据');
        } catch (error) {
            console.warn('清空缓存失败，继续获取新数据:', error);
        }
    }
    
    setIsLoading(true);
    setError(null);
    
    try {
      console.log(`🔄 从API获取商品数据: 店铺[${selectedStore.id}:${selectedStore.name}]`);
      
      // 使用分页API获取完整商品列表（突破1000限制）
      setLoadingProgress({loaded: 0, total: 1000}); // 初始估计
      const apiProducts = await getProductsPaginated(
        selectedStore, 
        {}, 
        (loaded, total) => {
          setLoadingProgress({loaded, total});
        }, 
        forceRefresh
      );
      
      if (apiProducts.length === 0) {
          setCommodities([]);
          setError("该店铺没有商品数据。");
          setLoadingProgress(null);
          return;
      }

      // 更新进度：开始获取详细信息
      setLoadingProgress({loaded: apiProducts.length, total: apiProducts.length * 3}); // 估计需要3倍时间处理详细信息

      const productIds = apiProducts.map(p => p.product_id);
      // 批量拉取库存与价格（减少批次大小，避免API超时）
      const chunkSize = 500; // 减少到500以提高稳定性
      const allStocks: any[] = [];
      const allPrices: any[] = [];
      
      console.log(`📦 开始分批获取${productIds.length}个商品的价格和库存信息，批次大小: ${chunkSize}`);
      
      for (let i = 0; i < productIds.length; i += chunkSize) {
        const batchIds = productIds.slice(i, i + chunkSize);
        const batchNumber = Math.floor(i / chunkSize) + 1;
        const totalBatches = Math.ceil(productIds.length / chunkSize);
        
        try {
          console.log(`📄 获取价格库存第${batchNumber}/${totalBatches}批次：${batchIds.length}个商品`);
          
          const { stocks, prices } = await getProductInfoList(selectedStore, batchIds, forceRefresh);
          allStocks.push(...stocks);
          allPrices.push(...prices);
          
          console.log(`✅ 第${batchNumber}批次完成，获得库存${stocks.length}个，价格${prices.length}个`);
          
          // 更新进度
          const currentProgress = apiProducts.length + (batchNumber * chunkSize);
          setLoadingProgress({loaded: currentProgress, total: apiProducts.length * 3});
          
          // 批次间添加短暂延迟，避免API压力过大
          if (i + chunkSize < productIds.length) {
            await new Promise(resolve => setTimeout(resolve, 200));
          }
        } catch (error) {
          console.error(`❌ 第${batchNumber}批次失败:`, error);
          // 继续处理下一批次，不要因为单个批次失败而停止整个流程
        }
      }
      
      // 获取包含 created_at 的完整信息（同样分批处理）
      console.log(`📦 开始分批获取商品详细信息...`);
      let detailedList: any[] = [];
      
      try {
        for (let i = 0; i < productIds.length; i += chunkSize) {
          const batchIds = productIds.slice(i, i + chunkSize);
          const batchNumber = Math.floor(i / chunkSize) + 1;
          const totalBatches = Math.ceil(productIds.length / chunkSize);
          
          console.log(`📄 获取详细信息第${batchNumber}/${totalBatches}批次：${batchIds.length}个商品`);
          
          const batchDetails = await getBatchProductInfoList(selectedStore, batchIds, undefined, forceRefresh);
          detailedList.push(...batchDetails);
          
          console.log(`✅ 详细信息第${batchNumber}批次完成，获得${batchDetails.length}个商品详情`);
          
          // 批次间添加短暂延迟
          if (i + chunkSize < productIds.length) {
            await new Promise(resolve => setTimeout(resolve, 200));
          }
        }
      } catch (error) {
        console.error(`❌ 获取商品详细信息失败:`, error);
        // 如果详细信息获取失败，使用空数组，不影响基本功能
        detailedList = [];
      }
      
      const stockMap = new Map(allStocks.map(s => [s.product_id, s.present]));
      const priceMap = new Map(allPrices.map(p => {
        // 兼容两种结构：
        // A) 我们历史定义：{ price: { price, old_price }, marketing_price: { price } }
        // B) 真实返回：{ price: { price, old_price, marketing_price, marketing_seller_price } }
        const priceObj: any = (p as any).price || {};
        const marketingContainer: any = (p as any).marketing_price || {};
        const marketingActions: any = (p as any).marketing_actions || {};
        const commissions: any = (p as any).commissions || {};
        const numeric = (v: any) => {
          const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN;
          return Number.isFinite(n) ? n : NaN;
        };
        const basePrice = numeric(priceObj.price);
        const oldPrice = numeric(priceObj.old_price);
        const marketingPriceFromPriceObj = numeric(priceObj.marketing_price);
        const marketingSellerPrice = numeric(priceObj.marketing_seller_price);
        const marketingPriceFromLegacy = numeric(marketingContainer.price);
        const actionPrice = Number.isFinite(marketingPriceFromPriceObj)
          ? marketingPriceFromPriceObj
          : Number.isFinite(marketingPriceFromLegacy)
            ? marketingPriceFromLegacy
            : NaN;
        // 真实售卖价：优先 marketing_seller_price，其次 price
        const sellPrice = Number.isFinite(marketingSellerPrice) ? marketingSellerPrice : (Number.isFinite(basePrice) ? basePrice : 0);
        // 选择活动标题：优先当前周期内的活动，否则取第一个
        // 原始活动列表
        const rawActions: any[] = Array.isArray(marketingActions.actions) ? marketingActions.actions : [];
        // 过滤掉不需要展示的分期活动（value === 6）
        const actions: any[] = rawActions.filter(a => {
          const v = typeof a?.value === 'string' ? parseFloat(a.value) : a?.value;
          return v !== 6;
        });
        const now = Date.now();
        const parseTs = (s: any) => {
          const t = s ? Date.parse(s) : NaN;
          return Number.isFinite(t) ? t : NaN;
        };
        let promotionTitle: string | undefined = undefined;
        for (const a of actions) {
          const fromTs = parseTs(a?.date_from);
          const toTs = parseTs(a?.date_to);
          if (Number.isFinite(fromTs) && Number.isFinite(toTs) && fromTs <= now && now <= toTs && a?.title) {
            promotionTitle = String(a.title);
            break;
          }
        }
        if (!promotionTitle && actions.length > 0 && actions[0]?.title) {
          promotionTitle = String(actions[0].title);
        }
        return [p.product_id, {
          sellPrice,
          oldPrice: Number.isFinite(oldPrice) ? oldPrice : 0,
          actionPrice,
          promotionTitle,
          commissionPercent: typeof commissions?.sales_percent_fbs === 'number' ? commissions.sales_percent_fbs : (typeof commissions?.sales_percent_fbs === 'string' ? parseFloat(commissions.sales_percent_fbs) : undefined)
        }] as const;
      }));
      const createdAtMap = new Map<string | number, string>();
      const updatedAtMap = new Map<string | number, string>();
      try {
        detailedList.forEach((d: any) => {
          const id = d?.id ?? d?.product_id;
          if (id && d?.created_at) {
            createdAtMap.set(String(id), d.created_at);
          }
          if (id && d?.updated_at) {
            updatedAtMap.set(String(id), d.updated_at);
          }
        });
      } catch (e) {
        console.warn('解析created_at失败:', e);
      }

      const commoditiesData = apiProducts.map((p): Commodity => ({
        id: String(p.product_id),
        imageUrl: p.primary_image,
        sku: String(p.sku),
        offerId: p.offer_id,
        name: p.name,
        price: priceMap.get(p.product_id)?.sellPrice || 0,
        originalPrice: (() => {
          const info = priceMap.get(p.product_id);
          if (!info) return 0;
          // 优先使用活动价，其次使用旧价
          if (!Number.isNaN(info.actionPrice)) return info.actionPrice;
          return info.oldPrice || 0;
        })(),
        promotionTitle: undefined,
        commissionPercent: priceMap.get(p.product_id)?.commissionPercent,
        stock: stockMap.get(p.product_id) || 0,
        status: (stockMap.get(p.product_id) || 0) > 0 ? '在售中' : '库存为0',
        creator: selectedStore.name,
        storeId: selectedStore.id,
        creationTime: createdAtMap.get(String(p.product_id)) || mockDate(),
        lastUpdateTime: updatedAtMap.get(String(p.product_id)) || mockDate(),
        ozonUrl: `https://www.ozon.ru/product/${p.offer_id.replace(/\s/g, '-')}-${p.product_id}`,
      }));
      
      setCommodities(commoditiesData);
      
      // 清除进度状态
      setLoadingProgress(null);
      
      // 使用 IndexedDB 缓存商品数据
      if (cacheManager) {
          try {
              console.log('开始缓存商品数据到IndexedDB:', {
                  商品数量: commoditiesData.length,
                  预估大小: `${(JSON.stringify(commoditiesData).length / 1024).toFixed(2)} KB`
              });
              
              await cacheManager.cacheProducts(commoditiesData);
              console.log('IndexedDB商品缓存成功:', {
                  缓存方式: 'IndexedDB',
                  商品总数: commoditiesData.length
              });
          } catch (error) {
              console.error('IndexedDB缓存失败:', error);
          }
      }
      
      console.log(`✅ 商品数据加载完成：共 ${commoditiesData.length} 个商品`);

    } catch (err) {
      setError(err instanceof Error ? err.message : "获取商品时出错");
      setCommodities([]);
    } finally {
      setIsLoading(false);
    }
  }, [selectedStore, cacheManager]);

  // 只加载缓存数据的函数
  const loadCachedCommodities = useCallback(async () => {
      if (!selectedStore || !cacheManager) {
          setCommodities([]);
          setError("请先选择一个店铺。");
          return;
      }

      console.log('开始检查商品IndexedDB缓存数据...');
      
      try {
          const cachedCommodities = await cacheManager.getProducts();
          
          if (cachedCommodities && cachedCommodities.length > 0) {
              console.log('从IndexedDB加载商品缓存数据成功:', {
                  店铺: selectedStore.name,
                  缓存商品数量: cachedCommodities.length
              });
              
              setCommodities(cachedCommodities);
              setError(null);
              return;
          }
      } catch (error) {
          console.error('IndexedDB缓存读取失败:', error);
      }
      
      // 没有找到任何缓存数据
      console.log('未找到商品缓存数据，显示提示信息');
      setCommodities([]);
      setError(null);
  }, [selectedStore, cacheManager]);

  // 移除自动API请求，页面进入时只加载缓存数据
  useEffect(() => {
      loadCachedCommodities();
  }, [loadCachedCommodities]);

  // 店铺切换时重新加载缓存数据
  useEffect(() => {
      if (selectedStore) {
          setSelectedStoreId(selectedStore.id);
          // 更新筛选器以匹配选中的店铺
          setFilters(prev => ({
              ...prev,
              selectedStoreIds: [selectedStore.id]
          }));
          loadCachedCommodities();
      }
  }, [selectedStore?.id, loadCachedCommodities, setSelectedStoreId]);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
        if (storeDropdownRef.current && !storeDropdownRef.current.contains(event.target as Node)) {
            setIsStoreDropdownOpen(false);
        }
        if (sortDropdownRef.current && !sortDropdownRef.current.contains(event.target as Node)) {
            setIsSortDropdownOpen(false);
        }
        if (ratingDropdownRef.current && !ratingDropdownRef.current.contains(event.target as Node)) {
            setIsRatingDropdownOpen(false);
        }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);
  
  const StatusChip: React.FC<{ status: CommodityStatus }> = ({ status }) => {
    const colorMap: Record<CommodityStatus, string> = {
        '在售中': 'text-green-700 bg-green-100',
        '审核中': 'text-yellow-700 bg-yellow-100',
        '准备售卖': 'text-blue-700 bg-blue-100',
        '审核不通过': 'text-red-700 bg-red-100',
        '已下架': 'text-slate-700 bg-slate-200',
        '已归档': 'text-slate-700 bg-slate-200',
        '库存为0': 'text-orange-700 bg-orange-100',
    };
    return <span className={`px-2 py-1 text-xs font-semibold rounded-full ${colorMap[status] || 'text-gray-700 bg-gray-100'}`}>{status}</span>;
  };

  // 店铺选择改为单选模式，类似产品优化页面
  const handleStoreSelectionChange = (storeId: string) => {
    const targetStore = stableStores.find(s => s.id === storeId);
    if (targetStore) {
        selectStore(storeId); // 使用全局店铺选择
    }
  };

  const handleSelectAllStores = (isChecked: boolean) => {
    // 在单选模式下，全选按钮选择第一个店铺
    if (isChecked && stableStores.length > 0) {
        selectStore(stableStores[0].id);
    } else {
        // 取消全选时不执行任何操作，保持当前选择
    }
  };

  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (filters.sortConfig && filters.sortConfig.key === key && filters.sortConfig.direction === 'asc') {
        direction = 'desc';
    }
    updateFilter('sortConfig', { key, direction });
    setIsSortDropdownOpen(false);
  };

  const handleRatingChange = (rating: string) => {
    const currentRatings = filters.selectedRatings;
    const newRatings = currentRatings.includes(rating) ? currentRatings.filter(r => r !== rating) : [...currentRatings, rating];
    updateFilter('selectedRatings', newRatings);
  };

  const handleSelectAllRatings = (isChecked: boolean) => {
    if (isChecked) {
        updateFilter('selectedRatings', ratingOptions);
    } else {
        updateFilter('selectedRatings', []);
    }
  };


  const pagedCommodities = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return sortedCommodities.slice(start, start + itemsPerPage);
  }, [sortedCommodities, currentPage]);

  const renderSkuTable = () => (
    <div className="overflow-x-auto">
        <table className="w-full text-left min-w-[1400px]">
          <thead className="bg-slate-50 border-b-2 border-slate-200">
            <tr>
              <th className="p-3 w-10"><input type="checkbox" className="rounded" /></th>
              <th className="px-3 py-3 text-xs font-semibold text-slate-500 uppercase">产品信息</th>
              <th className="px-3 py-3 text-xs font-semibold text-slate-500 uppercase">售价</th>
              <th className="px-3 py-3 text-xs font-semibold text-slate-500 uppercase">优惠价</th>
              <th className="px-3 py-3 text-xs font-semibold text-slate-500 uppercase">销量</th>
              <th className="px-3 py-3 text-xs font-semibold text-slate-500 uppercase">库存</th>
              <th className="px-3 py-3 text-xs font-semibold text-slate-500 uppercase">内容评级</th>
              <th className="px-3 py-3 text-xs font-semibold text-slate-500 uppercase">发布人/创建/更新时间</th>
              <th className="px-3 py-3 text-xs font-semibold text-slate-500 uppercase">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pagedCommodities.map(item => (
              <tr key={item.id} className="hover:bg-slate-50">
                <td className="p-3"><input type="checkbox" className="rounded" /></td>
                <td className="p-3">
                  <div className="flex items-center gap-3">
                    <ProductImage
                      product={{
                        primary_image: item.imageUrl,
                        offer_id: item.offerId,
                        product_id: item.id,
                        name: item.name
                      }}
                      storeId={item.storeId} // 使用正确的店铺ID
                      size="lg"
                      className="flex-shrink-0"
                      alt={item.name}
                    />
                    <div className="text-xs text-left">
                        <p className="font-semibold text-slate-800 line-clamp-2">{item.name}</p>
                        <p className="text-slate-500 mt-1">货号: {item.offerId}</p>
                        <p className="text-slate-500">产品ID: {item.id}</p>
                        <p className="text-slate-500">平台SKU: {item.sku}</p>
                    </div>
                  </div>
                </td>
                <td className="p-3 text-sm font-semibold text-slate-800">
                  <div>CNY {Number(item.price || 0).toFixed(2)}</div>
                  {typeof item.commissionPercent === 'number' && (
                    <div className="text-[11px] text-slate-500 mt-1">佣金: {Number(item.commissionPercent).toFixed(0)}%</div>
                  )}
                </td>
                <td className="p-3 text-sm text-slate-800 font-semibold">CNY {item.originalPrice != null ? Number(item.originalPrice).toFixed(2) : '--'}</td>
                <td className="p-3 text-sm text-slate-600">--</td>
                <td className="p-3 text-sm font-semibold">{item.stock}</td>
                <td className="p-3 text-xs text-slate-500">未同步</td>
                <td className="p-3 text-xs">
                    <p className="font-semibold text-slate-800">{item.creator}</p>
                    <p className="text-slate-500 mt-1">创建: {formatDateTime(item.creationTime)}</p>
                    <p className="text-slate-500">更新: {formatDateTime(item.lastUpdateTime)}</p>
                </td>
                <td className="p-3 text-sm font-semibold text-blue-600 space-x-3 whitespace-nowrap">
                  <a href="#" className="hover:underline">编辑</a>
                  <a href="#" className="hover:underline">归档</a>
                  <a href="#" className="hover:underline">同步</a>
                  <a href="#" className="hover:underline">复制</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {/* 分页 */}
        <div className="mt-4">
          <Pagination
            currentPage={currentPage}
            totalItems={commodities.length}
            itemsPerPage={itemsPerPage}
            onPageChange={(p) => setCurrentPage(Math.max(1, p))}
          />
        </div>
    </div>
  );

  return (
    <div>
      <div className="p-4 md:p-8">
        {/* Filters */}
        <div className="bg-white p-4 rounded-lg shadow-md mb-4 text-sm">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4 items-end">
            <div className="flex items-center gap-2">
                <label className="text-slate-600">当前店铺:</label>
                <select 
                    className="p-2 border border-slate-300 rounded-md text-slate-700 bg-white focus:ring-blue-500 focus:border-blue-500"
                    value={selectedStore?.id || ''}
                    onChange={(e) => handleStoreSelectionChange(e.target.value)}
                >
                    <option value="" disabled>选择店铺</option>
                    {stableStores.map(store => (
                        <option key={store.id} value={store.id}>{store.name}</option>
                    ))}
                </select>
            </div>
            <div><input type="text" placeholder="标题: 多个用逗号分隔" value={filters.titleFilter} onChange={e => updateFilter('titleFilter', e.target.value)} className="w-full p-2 border border-slate-300 rounded-md"/></div>
            <div><input type="text" placeholder="平台SKU: 多个用逗号分隔" value={filters.skuFilter} onChange={e => updateFilter('skuFilter', e.target.value)} className="w-full p-2 border border-slate-300 rounded-md"/></div>
            
            <div ref={sortDropdownRef} className="relative">
                <button onClick={() => setIsSortDropdownOpen(!isSortDropdownOpen)} className="w-full p-2 border border-slate-300 rounded-md text-left flex justify-between items-center bg-white">
                    <span className="truncate">{filters.sortConfig ? `${filters.sortConfig.key} ${filters.sortConfig.direction === 'asc' ? '↑' : '↓'}` : '排序: 请选择'}</span>
                    <ChevronDownIcon className="w-4 h-4 text-slate-500 flex-shrink-0" />
                </button>
                {isSortDropdownOpen && (
                    <div className="absolute z-10 w-full mt-1 bg-white rounded-md shadow-lg border">
                        {['按创建时间', '按库存数量', '按售价', '按原价', '按销量'].map(key => (
                            <button key={key} onClick={() => handleSort(key)} className="w-full text-left px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 flex justify-between items-center">
                                <span>{key}</span>
                                <SortUpDownIcon className="w-4 h-4 text-slate-400" />
                            </button>
                        ))}
                    </div>
                )}
            </div>
              <div className="flex items-center gap-2">
                <label className="text-slate-600">评级:</label>
                <div ref={ratingDropdownRef} className="relative w-full">
                    <button onClick={() => setIsRatingDropdownOpen(!isRatingDropdownOpen)} className="w-full p-2 border border-slate-300 rounded-md text-left flex justify-between items-center bg-white">
                        <span className="truncate">{filters.selectedRatings.length ? `${filters.selectedRatings.length}个已选` : '请选择'}</span>
                        <ChevronDownIcon className="w-4 h-4 text-slate-500 flex-shrink-0" />
                    </button>
                    {isRatingDropdownOpen && (
                        <div className="absolute z-10 w-48 mt-1 bg-white rounded-md shadow-lg border p-2">
                            <label className="flex items-center px-2 py-1 gap-2 text-sm hover:bg-slate-100 rounded">
                                <input type="checkbox" className="rounded" onChange={(e) => handleSelectAllRatings(e.target.checked)} checked={filters.selectedRatings.length === ratingOptions.length} />
                                <span>全选</span>
                            </label>
                            <div className="my-1 border-t border-slate-200"></div>
                            {ratingOptions.map(rating => (
                                <label key={rating} className="flex items-center px-2 py-1 gap-2 text-sm hover:bg-slate-100 rounded">
                                    <input type="checkbox" className="rounded" checked={filters.selectedRatings.includes(rating)} onChange={() => handleRatingChange(rating)} />
                                    <span>{rating}</span>
                                </label>
                            ))}
                        </div>
                    )}
                </div>
            </div>
            <div className="flex items-center gap-2">
                <button className="w-full bg-blue-600 text-white font-semibold py-2 px-4 rounded-md hover:bg-blue-700">搜索</button>
                <button className="w-full bg-slate-100 text-slate-700 font-semibold py-2 px-4 rounded-md hover:bg-slate-200 border border-slate-300">重置</button>
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg shadow-md">
          {/* Actions & View Toggle */}
          <div className="flex flex-col md:flex-row justify-between items-center mb-4 gap-4">
             <div className="flex items-center gap-2 flex-wrap">
                <button className="px-3 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 shadow-sm">批量编辑</button>
                <button className="px-3 py-2 text-sm font-semibold rounded-lg bg-white text-slate-700 border border-slate-300 hover:bg-slate-50">复制产品</button>
                <button className="px-3 py-2 text-sm font-semibold rounded-lg bg-white text-slate-700 border border-slate-300 hover:bg-slate-50">归档</button>
                <button className="px-3 py-2 text-sm font-semibold rounded-lg bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 flex items-center gap-1">更多 <ChevronDownIcon className="w-4 h-4" /></button>
             </div>
             <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                    <button 
                        onClick={() => fetchCommodities(true)} 
                        disabled={isLoading || !selectedStore}
                        className="flex items-center gap-2 py-2 px-4 border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50"
                    >
                        <SyncIcon className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                        {isLoading ? '加载中...' : '刷新数据'}
                    </button>
                    {commodities.length === 0 && !isLoading && selectedStore && (
                        <div className="flex items-center text-sm text-amber-600 bg-amber-50 px-3 py-2 rounded-md">
                            <svg className="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                            </svg>
                            点击"刷新数据"加载商品
                        </div>
                    )}
                </div>
             </div>
          </div>
          
          {/* Status Tabs */}
          <div className="flex items-center gap-1 border-b border-slate-200 mb-4 overflow-x-auto">
            <button onClick={() => updateFilter('activeStatusTab', 'all')} className={`whitespace-nowrap px-3 py-2 text-sm font-medium border-b-2 ${filters.activeStatusTab === 'all' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>全部</button>
            {statusTabs.map(tab => (
              <button key={tab.key} onClick={() => updateFilter('activeStatusTab', tab.key)} className={`whitespace-nowrap px-3 py-2 text-sm font-medium border-b-2 ${filters.activeStatusTab === tab.key ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
                {tab.label}
              </button>
            ))}
          </div>

          {isLoading ? (
             <div className="text-center py-20 text-slate-500">
               <div className="mb-4">正在加载商品...</div>
               {loadingProgress && (
                 <div className="max-w-md mx-auto">
                   <div className="flex justify-between text-sm text-slate-600 mb-2">
                     <span>已加载 {loadingProgress.loaded} 个商品</span>
                     <span>{loadingProgress.total > loadingProgress.loaded ? `预计总数: ${loadingProgress.total}+` : '加载完成'}</span>
                   </div>
                   <div className="w-full bg-gray-200 rounded-full h-2">
                     <div 
                       className="bg-blue-600 h-2 rounded-full transition-all duration-300" 
                       style={{
                         width: loadingProgress.total > 0 
                           ? `${Math.min((loadingProgress.loaded / loadingProgress.total) * 100, 100)}%`
                           : '0%'
                       }}
                     />
                   </div>
                 </div>
               )}
             </div>
          ) : error ? (
             <div className="text-center py-20 text-red-500">{error}</div>
          ) : commodities.length === 0 ? (
             <div className="py-16 flex flex-col items-center justify-center text-center text-slate-600">
               <div className="text-2xl mb-2">暂无商品数据</div>
               <div className="text-sm mb-6">请选择店铺并点击“刷新数据”，或稍后重试。</div>
               <button 
                 onClick={() => fetchCommodities(true)} 
                 disabled={isLoading || !selectedStore}
                 className="flex items-center gap-2 py-2 px-4 border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50"
               >
                 <SyncIcon className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                 {isLoading ? '加载中...' : '刷新数据'}
               </button>
             </div>
          ) : (
            renderSkuTable()
          )}
        </div>
      </div>
    </div>
  );
};

export default CommodityManagementPage;
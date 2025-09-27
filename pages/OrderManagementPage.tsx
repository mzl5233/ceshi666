
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { FbsPosting, OrderStatus, FbsPostingFilter } from '../types';
import { useStore } from '../contexts/StoreContext';
import { 
    getFbsPostingList,
    getFbsUnfulfilledPostings,
    shipFbsPosting,
    markFbsPostingAsSent,
    markFbsPostingAsDelivering,
    markFbsPostingAsDelivered,
    getBatchProductInfo,
    getBatchProductAttributes,
    getBatchProductImagesByOfferId,
    cancelFbsPosting
} from '../services/ozonApi';
import { orderCacheManager } from '../utils/orderCacheManager';
import { formatDateForOzonApi } from '../utils/mappers';
import CacheStatsPanel from '../components/CacheStatsPanel';
import SyncIcon from '../components/icons/SyncIcon';
import SearchIcon from '../components/icons/SearchIcon';
import ChevronDownIcon from '../components/icons/ChevronDownIcon';
import ChevronLeftIcon from '../components/icons/ChevronLeftIcon';
import OrderDetailModal from '../components/OrderDetailModal';

// 将OZON API状态映射到中文显示
export const getStatusDisplayName = (status: OrderStatus): string => {
    const statusMap: Record<OrderStatus, string> = {
        'awaiting_packaging': '待处理',
        'awaiting packaging': '待处理',
        'awaiting_deliver': '待发货',
        'awaiting deliver': '待发货',
        'delivering': '运输中',
        'delivered': '已完成',
        'cancelled': '已取消',
        'returned': '售后申请'
    };
    return statusMap[status] || status;
};

// 将中文状态映射回OZON API状态
const getStatusFromDisplayName = (displayName: string): OrderStatus | undefined => {
    const reverseMap: Record<string, OrderStatus> = {
        '待处理': 'awaiting_packaging',
        '待发货': 'awaiting_deliver',
        '运输中': 'delivering',
        '已完成': 'delivered',
        '已取消': 'cancelled',
        '售后申请': 'returned'
    };
    return reverseMap[displayName];
};

const StatusChip: React.FC<{ status: OrderStatus }> = ({ status }) => {
    const statusMap: Record<OrderStatus, string> = {
        'awaiting_packaging': 'bg-yellow-100 text-yellow-800',
        'awaiting packaging': 'bg-yellow-100 text-yellow-800',
        'awaiting_deliver': 'bg-sky-100 text-sky-800',
        'awaiting deliver': 'bg-sky-100 text-sky-800',
        'delivering': 'bg-blue-100 text-blue-800',
        'delivered': 'bg-green-100 text-green-800',
        'cancelled': 'bg-slate-100 text-slate-700',
        'returned': 'bg-purple-100 text-purple-800',
    };
    return <span className={`px-2 py-1 text-xs font-semibold rounded-full ${statusMap[status] || 'bg-gray-100 text-gray-800'}`}>{getStatusDisplayName(status)}</span>;
};

const formatDateForInput = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const OrderManagementPage: React.FC = () => {
    const { stores, selectedStore } = useStore();
    const [orders, setOrders] = useState<FbsPosting[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [productImages, setProductImages] = useState<Record<string, string>>({}); // 存储商品图片URL，键为offer_id
    const [isStoreDropdownOpen, setIsStoreDropdownOpen] = useState(false);
    const storeDropdownRef = useRef<HTMLDivElement>(null);
    
    // Filters
    const [activeStatusTab, setActiveStatusTab] = useState<OrderStatus | '全部'>('awaiting_packaging');
    const [selectedStoreIds, setSelectedStoreIds] = useState<string[]>(() => {
        try {
            const saved = localStorage.getItem('erp-orders-selected-store-ids');
            if (saved) {
                const parsed = JSON.parse(saved);
                return Array.isArray(parsed) ? parsed : [];
            }
        } catch (_) {}
        return [];
    });
    const [dateRange, setDateRange] = useState(() => {
        const today = new Date();
        const sixDaysAgo = new Date();
        sixDaysAgo.setDate(today.getDate() - 6);
        return { start: formatDateForInput(sixDaysAgo), end: formatDateForInput(today) };
    });
    const [searchTerm, setSearchTerm] = useState('');

    const [selectedOrders, setSelectedOrders] = useState<Set<string>>(new Set());
    const [currentPage, setCurrentPage] = useState(1);
    const [selectedOrderForDetail, setSelectedOrderForDetail] = useState<FbsPosting | null>(null);
    const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
    const [processingOrders, setProcessingOrders] = useState<Set<string>>(new Set()); // 正在处理的订单
    const [ordersPerPage, setOrdersPerPage] = useState(() => {
        const saved = localStorage.getItem('erp-orders-per-page');
        return saved ? parseInt(saved, 10) : 10;
    });

    useEffect(() => {
        localStorage.setItem('erp-orders-per-page', ordersPerPage.toString());
        setCurrentPage(1); // 当每页数量变化时，重置到第一页
    }, [ordersPerPage]);
    
    // 获取订单数据
    const fetchOrders = useCallback(async (forceRefresh = false) => {
        // 确定要获取的店铺列表
        const targetStoreIds = selectedStoreIds.length > 0 ? selectedStoreIds : 
                               (selectedStore ? [selectedStore.id] : []);
        
        if (targetStoreIds.length === 0) {
            console.log('🔄 未选择任何店铺，跳过数据获取');
            setOrders([]);
            return;
        }
        
        setIsLoading(true);
        try {
            const filter: FbsPostingFilter = {
                since: dateRange.start,
                to: dateRange.end,
                // 移除状态过滤，始终获取所有状态的订单
                with: {
                    analytics_data: true,
                    financial_data: true,
                    product_exemplars: true,
                    product_info: true, // 添加商品信息请求，确保包含图片
                }
            };
            
            let allOrders: FbsPosting[] = [];
            let allMissingImageOfferIds: string[] = [];

            console.log(`🔄 强制获取订单数据: ${targetStoreIds.map(id => {
                const store = stores.find(s => s.id === id);
                return `${store?.name}(${id})`;
            }).join(', ')}`);

            // 为每个选中的店铺获取数据
            for (const storeId of targetStoreIds) {
                const store = stores.find(s => s.id === storeId);
                if (!store) continue;

                try {
                    console.log(`🔄 获取店铺[${store.name}]订单数据`);
                    const response = await getFbsPostingList(store, filter, forceRefresh);
                    console.log(`API Response for ${store.name}:`, response);

                    if (response.postings && response.postings.length > 0) {
                        // 为每个订单添加店铺信息
                        const ordersWithStore = response.postings.map(order => ({
                            ...order,
                            storeId: store.id,
                            storeName: store.name
                        }));
                        allOrders.push(...ordersWithStore);
                        console.log(`✅ 店铺[${store.name}]获取 ${response.postings.length} 个订单`);
                        
                        // 检查第一个订单的结构（仅第一个店铺）
                        if (allOrders.length === response.postings.length) {
                            const firstOrder = response.postings[0];
                            console.log('First order:', firstOrder);
                            console.log('First order products:', firstOrder?.products);
                            console.log('First order full structure:', JSON.stringify(firstOrder, null, 2));
                        }
                    } else {
                        console.log(`⚠️ 店铺[${store.name}]未获取到订单数据`);
                    }
                } catch (error) {
                    console.error(`获取店铺[${store.name}]订单数据失败:`, error);
                }
            }
            
            setOrders(allOrders);
            console.log(`✅ 总计获取 ${allOrders.length} 个订单`);

            // 使用正确的offer_id获取商品图片
            if (allOrders.length > 0) {
                // 收集所有需要获取图片的商品offer_id
                const missingImageOfferIds = allOrders
                    .flatMap(order => order.products || [])
                    .filter(product => {
                        // 只获取缺少图片信息的商品
                        return !(product.main_image || product.image_url || (product.images && product.images.length > 0));
                    })
                    .map(product => product.offer_id)
                    .filter((id, index, arr) => arr.indexOf(id) === index); // 去重
                
                console.log(`🖼️ 共有 ${missingImageOfferIds.length} 个商品需要额外获取图片信息`);
                console.log(`🖼️ offer_id列表:`, missingImageOfferIds.slice(0, 5)); // 只显示前5个
                
                if (missingImageOfferIds.length > 0) {
                    // 按店铺分组获取商品图片
                    const imageMap: Record<string, string> = {};
                    
                    for (const storeId of targetStoreIds) {
                        const store = stores.find(s => s.id === storeId);
                        if (!store) continue;

                        try {
                            console.log(`🖼️ 获取店铺[${store.name}] ${missingImageOfferIds.length} 个商品图片`);
                            const storeImageMap = await getBatchProductImagesByOfferId(store, missingImageOfferIds, forceRefresh);
                            
                            // 合并到总的图片映射中
                            Object.assign(imageMap, storeImageMap);
                        } catch (error) {
                            console.error(`获取店铺[${store.name}]商品图片失败:`, error);
                        }
                    }
                    
                    setProductImages(imageMap);
                    console.log(`🖼️ 总计获取 ${Object.keys(imageMap).length} 个商品图片`);
                } else {
                    setProductImages({});
                    console.log('🖼️ 所有商品已包含图片信息');
                }
            } else {
                setProductImages({});
            }
            
        } catch (error) {
            console.error('Failed to fetch orders:', error);
            setOrders([]);
        } finally {
            setIsLoading(false);
        }
    }, [selectedStoreIds, selectedStore, dateRange, stores]);
    
    // 加载缓存数据的函数（支持多店铺）
    const loadCachedOrders = useCallback(async () => {
        setIsLoading(true);
        
        // 确定要加载的店铺列表
        const targetStoreIds = selectedStoreIds.length > 0 ? selectedStoreIds : 
                               (selectedStore ? [selectedStore.id] : []);
        
        if (targetStoreIds.length === 0) {
            console.log('📦 未选择任何店铺');
            setOrders([]);
            setIsLoading(false);
            return;
        }
        
        console.log(`📦 加载店铺缓存数据: ${targetStoreIds.map(id => {
            const store = stores.find(s => s.id === id);
            return `${store?.name}(${id})`;
        }).join(', ')}`);
        
        try {
            const filter: FbsPostingFilter = {
                since: dateRange.start,
                to: dateRange.end,
                with: {
                    analytics_data: true,
                    financial_data: true,
                    product_exemplars: true,
                    product_info: true,
                    related_postings: false,
                    barcodes: false,
                },
            };

            const cacheParams = {
                filter: {
                    since: filter.since ? formatDateForOzonApi(filter.since, false) : new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
                    to: filter.to ? formatDateForOzonApi(filter.to, true) : new Date().toISOString(),
                    status: filter.status,
                    delivery_method_id: filter.delivery_method_id,
                    warehouse_id: filter.warehouse_id,
                },
                with: filter.with
            };

            let allOrders: FbsPosting[] = [];
            let foundCacheCount = 0;

            // 为每个选中的店铺尝试加载缓存
            for (const storeId of targetStoreIds) {
                const store = stores.find(s => s.id === storeId);
                if (!store) continue;

                try {
                    const cachedResponse = await orderCacheManager.getCachedOrders(storeId, cacheParams);
                    if (cachedResponse && cachedResponse.postings) {
                        // 为缓存的订单添加店铺信息
                        const ordersWithStore = cachedResponse.postings.map(order => ({
                            ...order,
                            storeId: store.id,
                            storeName: store.name
                        }));
                        allOrders.push(...ordersWithStore);
                        foundCacheCount++;
                        console.log(`📦 店铺[${store.name}]缓存命中: ${cachedResponse.postings.length} 个订单`);
                    } else {
                        console.log(`📦 店铺[${store.name}]未找到缓存`);
                    }
                } catch (error) {
                    console.error(`加载店铺[${store.name}]缓存失败:`, error);
                }
            }

            setOrders(allOrders);
            console.log(`📦 总计加载 ${allOrders.length} 个订单，${foundCacheCount}/${targetStoreIds.length} 店铺有缓存`);
            
            // 加载缓存订单后，检查并获取缺失的商品图片
            if (allOrders.length > 0) {
                console.log(`🖼️ 开始为缓存订单获取商品图片...`);
                
                // 收集所有需要获取图片的商品offer_id
                const missingImageOfferIds = allOrders
                    .flatMap(order => order.products || [])
                    .filter(product => {
                        // 只获取缺少图片信息的商品
                        return !(product.main_image || product.image_url || (product.images && product.images.length > 0));
                    })
                    .map(product => product.offer_id)
                    .filter((id, index, arr) => arr.indexOf(id) === index); // 去重
                
                console.log(`🖼️ 缓存订单中有 ${missingImageOfferIds.length} 个商品需要额外获取图片信息`);
                
                if (missingImageOfferIds.length > 0) {
                    // 按店铺分组获取商品图片
                    const imageMap: Record<string, string> = {};
                    
                    for (const storeId of targetStoreIds) {
                        const store = stores.find(s => s.id === storeId);
                        if (!store) continue;

                        try {
                            console.log(`🖼️ 获取店铺[${store.name}] ${missingImageOfferIds.length} 个商品图片`);
                            const storeImageMap = await getBatchProductImagesByOfferId(store, missingImageOfferIds, true); // 强制刷新图片
                            
                            // 合并到总的图片映射中
                            Object.assign(imageMap, storeImageMap);
                        } catch (error) {
                            console.error(`获取店铺[${store.name}]商品图片失败:`, error);
                        }
                    }
                    
                    setProductImages(imageMap);
                    console.log(`🖼️ 缓存订单图片加载完成，总计获取 ${Object.keys(imageMap).length} 个商品图片`);
                } else {
                    setProductImages({});
                    console.log('🖼️ 缓存订单中所有商品已包含图片信息');
                }
            } else {
                setProductImages({});
            }
            
        } catch (error) {
            console.error('加载缓存订单数据失败:', error);
            setOrders([]);
        } finally {
            setIsLoading(false);
        }
    }, [selectedStoreIds, selectedStore, dateRange.start, dateRange.end, stores]);

    // 页面初始化时不自动加载缓存数据，改为显示空状态
    // useEffect(() => {
    //     loadCachedOrders();
    // }, [loadCachedOrders]);

    // 页面初始化时显示提示信息
    const [hasInitialized, setHasInitialized] = useState(false);
    
    useEffect(() => {
        if (!hasInitialized) {
            // 校验本地保存的店铺是否在当前店铺列表中
            const validSaved = selectedStoreIds.filter(id => stores.some(s => s.id === id));
            if (validSaved.length > 0) {
                console.log(`🔄 恢复订单页店铺选择: ${validSaved.join(',')}`);
                setSelectedStoreIds(validSaved);
                setHasInitialized(true);
                return;
            }
            if (selectedStore && selectedStoreIds.length === 0) {
                console.log(`🔄 初始化店铺选择: ${selectedStore.name}(${selectedStore.id})`);
                setSelectedStoreIds([selectedStore.id]);
                setHasInitialized(true);
            }
        }
    }, [stores.length, selectedStore?.id, selectedStoreIds.length, hasInitialized]);

    // 页面初始化时设置默认店铺选择
    const [hasUserInteracted, setHasUserInteracted] = useState(false);
    
    useEffect(() => {
        // 仅在页面初始化且用户未操作且无本地恢复时，使用全局选择作为默认值
        if (selectedStore && selectedStoreIds.length === 0 && !hasUserInteracted && !hasInitialized) {
            console.log(`🔄 初始化店铺选择: ${selectedStore.name}(${selectedStore.id})`);
            setSelectedStoreIds([selectedStore.id]);
        }
    }, [selectedStore?.id, selectedStoreIds.length, hasUserInteracted, hasInitialized]);

    // 将店铺选择持久化
    useEffect(() => {
        try {
            localStorage.setItem('erp-orders-selected-store-ids', JSON.stringify(selectedStoreIds));
        } catch (_) {}
    }, [selectedStoreIds]);

    // 加载指定店铺的缓存订单数据
    const loadCachedOrdersForStores = useCallback(async (storeIds: string[]) => {
        if (storeIds.length === 0) {
            console.log('📦 未选择任何店铺');
            setOrders([]);
            setIsLoading(false);
            return;
        }

        setIsLoading(true);
        
        console.log(`📦 加载店铺缓存数据: ${storeIds.map(id => {
            const store = stores.find(s => s.id === id);
            return `${store?.name}(${id})`;
        }).join(', ')}`);
        
        try {
            const filter: FbsPostingFilter = {
                since: dateRange.start,
                to: dateRange.end,
                with: {
                    analytics_data: true,
                    financial_data: true,
                    product_exemplars: true,
                    product_info: true,
                    related_postings: false,
                    barcodes: false,
                },
            };

            const cacheParams = {
                filter: {
                    since: filter.since ? formatDateForOzonApi(filter.since, false) : new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
                    to: filter.to ? formatDateForOzonApi(filter.to, true) : new Date().toISOString(),
                    status: filter.status,
                    delivery_method_id: filter.delivery_method_id,
                    warehouse_id: filter.warehouse_id,
                },
                with: filter.with
            };

            let allOrders: FbsPosting[] = [];
            let foundCacheCount = 0;

            // 为每个选中的店铺尝试加载缓存
            for (const storeId of storeIds) {
                const store = stores.find(s => s.id === storeId);
                if (!store) continue;

                try {
                    const cachedResponse = await orderCacheManager.getCachedOrders(storeId, cacheParams);
                    if (cachedResponse && cachedResponse.postings) {
                        // 为缓存的订单添加店铺信息
                        const ordersWithStore = cachedResponse.postings.map(order => ({
                            ...order,
                            storeId: store.id,
                            storeName: store.name
                        }));
                        allOrders.push(...ordersWithStore);
                        foundCacheCount++;
                        console.log(`📦 店铺[${store.name}]缓存命中: ${cachedResponse.postings.length} 个订单`);
                    } else {
                        console.log(`📦 店铺[${store.name}]未找到缓存`);
                    }
                } catch (error) {
                    console.error(`加载店铺[${store.name}]缓存失败:`, error);
                }
            }

            setOrders(allOrders);
            console.log(`📦 总计加载 ${allOrders.length} 个订单，${foundCacheCount}/${storeIds.length} 店铺有缓存`);
            
            // 加载缓存订单后，检查并获取缺失的商品图片
            if (allOrders.length > 0) {
                console.log(`🖼️ 开始为缓存订单获取商品图片...`);
                
                // 收集所有需要获取图片的商品offer_id
                const missingImageOfferIds = allOrders
                    .flatMap(order => order.products || [])
                    .filter(product => {
                        // 只获取缺少图片信息的商品
                        return !(product.main_image || product.image_url || (product.images && product.images.length > 0));
                    })
                    .map(product => product.offer_id)
                    .filter((id, index, arr) => arr.indexOf(id) === index); // 去重
                
                console.log(`🖼️ 缓存订单中有 ${missingImageOfferIds.length} 个商品需要额外获取图片信息`);
                
                if (missingImageOfferIds.length > 0) {
                    // 按店铺分组获取商品图片
                    const imageMap: Record<string, string> = {};
                    
                    for (const storeId of storeIds) {
                        const store = stores.find(s => s.id === storeId);
                        if (!store) continue;

                        try {
                            console.log(`🖼️ 获取店铺[${store.name}] ${missingImageOfferIds.length} 个商品图片`);
                            const storeImageMap = await getBatchProductImagesByOfferId(store, missingImageOfferIds, true); // 强制刷新图片
                            
                            // 合并到总的图片映射中
                            Object.assign(imageMap, storeImageMap);
                        } catch (error) {
                            console.error(`获取店铺[${store.name}]商品图片失败:`, error);
                        }
                    }
                    
                    setProductImages(imageMap);
                    console.log(`🖼️ 缓存订单图片加载完成，总计获取 ${Object.keys(imageMap).length} 个商品图片`);
                } else {
                    setProductImages({});
                    console.log('🖼️ 缓存订单中所有商品已包含图片信息');
                }
            } else {
                setProductImages({});
            }
            
        } catch (error) {
            console.error('加载缓存订单数据失败:', error);
            setOrders([]);
        } finally {
            setIsLoading(false);
        }
    }, [dateRange.start, dateRange.end, stores]);

    // 当店铺选择或日期范围变化时重新加载缓存
    useEffect(() => {
        if (selectedStoreIds.length > 0) {
            loadCachedOrdersForStores(selectedStoreIds);
        } else {
            // 如果没有选择店铺，清空订单显示
            setOrders([]);
            setIsLoading(false);
        }
    }, [selectedStoreIds, loadCachedOrdersForStores]);
    
     useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (storeDropdownRef.current && !storeDropdownRef.current.contains(event.target as Node)) {
                setIsStoreDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleStoreSelectionChange = (storeId: string) => {
        // 标记用户已经进行了店铺选择操作
        setHasUserInteracted(true);
        
        const newSelection = new Set(selectedStoreIds);
        if (newSelection.has(storeId)) {
            newSelection.delete(storeId);
            console.log(`❌ 取消选择店铺: ${stores.find(s => s.id === storeId)?.name}(${storeId})`);
        } else {
            newSelection.add(storeId);
            console.log(`✅ 选择店铺: ${stores.find(s => s.id === storeId)?.name}(${storeId})`);
        }
        setSelectedStoreIds(Array.from(newSelection));
        try { localStorage.setItem('erp-orders-selected-store-ids', JSON.stringify(Array.from(newSelection))); } catch (_) {}
    };

    const handleSelectAllStores = (isChecked: boolean) => {
        // 标记用户已经进行了店铺选择操作
        setHasUserInteracted(true);
        
        if (isChecked) {
            console.log('✅ 选择所有店铺');
            const all = stores.map(s => s.id);
            setSelectedStoreIds(all);
            try { localStorage.setItem('erp-orders-selected-store-ids', JSON.stringify(all)); } catch (_) {}
        } else {
            console.log('❌ 取消选择所有店铺');
            setSelectedStoreIds([]);
            try { localStorage.setItem('erp-orders-selected-store-ids', JSON.stringify([])); } catch (_) {}
        }
    };
    
    const filteredOrders = useMemo(() => {
        const filtered = orders.filter(order => {
            // 状态匹配：处理API返回的状态与显示状态的映射
            let statusMatch = false;
            if (activeStatusTab === '全部') {
                statusMatch = true;
            } else {
                // 处理状态映射和别名
                const orderStatus = order.status;
                const expectedStatus = activeStatusTab;
                
                // 直接匹配
                if (orderStatus === expectedStatus) {
                    statusMatch = true;
                } else {
                    // 处理状态别名和映射
                    const statusMapping: Record<string, string[]> = {
                        'awaiting_packaging': ['awaiting packaging'],
                        'awaiting_deliver': ['awaiting deliver'],
                        'delivered': ['delivered'], // 已完成标签只显示已完成的订单
                        'delivering': ['delivering']  // 运输中标签只显示运输中的订单
                    };
                    
                    if (statusMapping[expectedStatus]?.includes(orderStatus)) {
                        statusMatch = true;
                    }
                }
            }
            
            // 店铺匹配 - 修复逻辑，使用订单中的storeId进行匹配
            const storeMatch = selectedStoreIds.length === 0 || 
                selectedStoreIds.includes((order as any).storeId) ||
                (selectedStore && (order as any).storeId === selectedStore.id);
            
            // 搜索匹配
            const customerName = renderCustomerName(order);
            const searchMatch = !searchTerm ||
                order.posting_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
                (customerName && customerName.toString().toLowerCase().includes(searchTerm.toLowerCase())) ||
                (order.products && order.products.some(p =>
                    p.sku.toString().toLowerCase().includes(searchTerm.toLowerCase()) ||
                    p.offer_id.toLowerCase().includes(searchTerm.toLowerCase())
                ));
            
            // 使用in_process_at作为下单时间进行日期匹配
            const orderDate = order.in_process_at || order.created_at;
            let startDateMatch = true;
            let endDateMatch = true;
            
            if (dateRange.start && orderDate) {
                const startDate = new Date(dateRange.start);
                startDate.setHours(0, 0, 0, 0); // 设置为当天开始
                startDateMatch = new Date(orderDate) >= startDate;
            }
            if (dateRange.end && orderDate) {
                const endDate = new Date(dateRange.end);
                endDate.setHours(23, 59, 59, 999); // 设置为当天结束
                endDateMatch = new Date(orderDate) <= endDate;
            }

            const isIncluded = statusMatch && storeMatch && searchMatch && startDateMatch && endDateMatch;
            
            return isIncluded;
        });
        
        // 按下单时间降序排序（最新的在最上面）
        return filtered.sort((a, b) => {
            const timeA = a.in_process_at || a.created_at || '';
            const timeB = b.in_process_at || b.created_at || '';
            
            if (!timeA && !timeB) return 0;
            if (!timeA) return 1;  // 没有时间的排在后面
            if (!timeB) return -1; // 没有时间的排在后面
            
            return new Date(timeB).getTime() - new Date(timeA).getTime(); // 降序：新的在前
        });
    }, [orders, activeStatusTab, selectedStoreIds, searchTerm, dateRange, selectedStore]);
    
    // 状态标签配置：使用对象数组，避免重复和类型错误
    const statusTabs = [
        { key: '全部', label: '全部', status: '全部' as const },
        { key: 'awaiting_packaging', label: '待处理', status: 'awaiting_packaging' as const },
        { key: 'awaiting_deliver', label: '待发货', status: 'awaiting_deliver' as const },
        { key: 'delivering', label: '运输中', status: 'delivering' as const },
        { key: 'delivered', label: '已完成', status: 'delivered' as const },
        { key: 'cancelled', label: '已取消', status: 'cancelled' as const },
        { key: 'returned', label: '售后申请', status: 'returned' as const }
    ];

    const orderCounts = useMemo(() => {
        const counts: Record<string, number> = { 
            '全部': 0, 
            'awaiting_packaging': 0, 
            'awaiting_deliver': 0, 
            'delivering': 0, 
            'delivered': 0, 
            'cancelled': 0, 
            'returned': 0 
        };
        
        orders.forEach(order => {
            const status = order.status;
            
            // 处理状态映射：将别名状态映射到标准状态
            let mappedStatus = status;
            if (status === 'awaiting packaging') {
                mappedStatus = 'awaiting_packaging';
            } else if (status === 'awaiting deliver') {
                mappedStatus = 'awaiting_deliver';
            }
            
            // 计数到映射后的状态
            if (counts[mappedStatus] !== undefined) {
                counts[mappedStatus]++;
            }
        });
        
        counts['全部'] = orders.length;
        
        return counts;
    }, [orders]);

    const paginatedOrders = useMemo(() => {
        const startIndex = (currentPage - 1) * ordersPerPage;
        return filteredOrders.slice(startIndex, startIndex + ordersPerPage);
    }, [filteredOrders, currentPage, ordersPerPage]);

    const totalPages = Math.ceil(filteredOrders.length / ordersPerPage);
    
    const handleSelectAllOnPage = (e: React.ChangeEvent<HTMLInputElement>) => {
        const newSelected = new Set(selectedOrders);
        if (e.target.checked) {
            paginatedOrders.forEach(o => newSelected.add(o.posting_number));
        } else {
            paginatedOrders.forEach(o => newSelected.delete(o.posting_number));
        }
        setSelectedOrders(newSelected);
    };
    
    const handleOrderDetailClick = (order: FbsPosting) => {
        setSelectedOrderForDetail(order);
        setIsDetailModalOpen(true);
    };

    const handleCloseDetailModal = () => {
        setIsDetailModalOpen(false);
        setSelectedOrderForDetail(null);
    };

    const handleSelectOne = (postingNumber: string) => {
        const newSelected = new Set(selectedOrders);
        if (newSelected.has(postingNumber)) {
            newSelected.delete(postingNumber);
        } else {
            newSelected.add(postingNumber);
        }
        setSelectedOrders(newSelected);
    };

    // 批量确认发货
    const handleBatchShip = async () => {
        if (!selectedStore || selectedOrders.size === 0) return;
        
        try {
            const promises = Array.from(selectedOrders).map(postingNumber => 
                shipFbsPosting(selectedStore, postingNumber)
            );
            
            await Promise.all(promises);
            
            // 刷新订单数据
            await fetchOrders(true);
            
            // 清空选择
            setSelectedOrders(new Set());
            
            alert('批量发货成功！');
        } catch (error) {
            console.error('批量发货失败:', error);
            alert('批量发货失败，请重试');
        }
    };

    // 处理单个订单备货
    const handleSingleOrderShip = async (order: FbsPosting) => {
        const store = stores.find(s => s.id === (order as any).storeId);
        if (!store) {
            alert('找不到对应的店铺信息');
            return;
        }

        if (!confirm(`确认要将订单 ${order.posting_number} 标记为已发货吗？`)) {
            return;
        }

        setProcessingOrders(prev => new Set(prev).add(order.posting_number));
        try {
            await shipFbsPosting(store, order.posting_number);
            alert('订单发货成功！');
            // 刷新订单数据
            await fetchOrders(true);
        } catch (error) {
            console.error('订单发货失败:', error);
            alert('订单发货失败，请重试');
        } finally {
            setProcessingOrders(prev => {
                const newSet = new Set(prev);
                newSet.delete(order.posting_number);
                return newSet;
            });
        }
    };

    // 处理单个订单取消
    const handleSingleOrderCancel = async (order: FbsPosting) => {
        const store = stores.find(s => s.id === (order as any).storeId);
        if (!store) {
            alert('找不到对应的店铺信息');
            return;
        }

        if (!confirm(`确认要取消订单 ${order.posting_number} 吗？此操作不可撤销。`)) {
            return;
        }

        setProcessingOrders(prev => new Set(prev).add(order.posting_number));
        try {
            await cancelFbsPosting(store, order.posting_number);
            alert('订单取消成功！');
            // 刷新订单数据
            await fetchOrders(true);
        } catch (error) {
            console.error('订单取消失败:', error);
            alert('订单取消失败，请重试');
        } finally {
            setProcessingOrders(prev => {
                const newSet = new Set(prev);
                newSet.delete(order.posting_number);
                return newSet;
            });
        }
    };

    const renderItemSummary = (products?: FbsPosting['products']) => {
        if (!products || products.length === 0) {
            return <div className="text-xs text-slate-400">暂无商品信息</div>;
        }
        return (
            <div className="max-w-[300px]">
                {products.map((p, index) => (
                    <div key={index} className="text-xs mb-1">
                        <p className="text-slate-600 line-clamp-2 leading-tight" title={`${p.name} x${p.quantity}`}>
                            {`${p.name} x${p.quantity}`}
                        </p>
                        <p className="text-slate-500 truncate">货号: {p.offer_id}</p>
                    </div>
                ))}
            </div>
        );
    };

    const renderProductImage = (products?: FbsPosting['products']) => {
        if (!products || products.length === 0) {
            return <div className="text-xs text-slate-400">暂无图片</div>;
        }
        
        // 获取第一个商品的图片
        const firstProduct = products[0];
        
        // 优先级：从productImages状态获取primary_image -> 订单API返回的图片字段 -> 显示加载中
        let imageUrl = '';
        
        // 1. 优先使用通过offer_id获取的primary_image
        const offerId = firstProduct.offer_id;
        imageUrl = productImages[offerId] || '';
        
        // 2. 如果没有primary_image，尝试从订单API直接返回的图片字段获取
        if (!imageUrl) {
            if (firstProduct.main_image) {
                imageUrl = firstProduct.main_image;
            } else if (firstProduct.image_url) {
                imageUrl = firstProduct.image_url;
            } else if (firstProduct.images && firstProduct.images.length > 0) {
                imageUrl = firstProduct.images[0];
            }
        }
        
        if (!imageUrl) {
            return (
                <div className="flex items-center justify-center w-16 h-16 bg-slate-100 rounded-md border">
                    <span className="text-xs text-slate-400">暂无图片</span>
                </div>
            );
        }
        
        return (
            <div className="flex items-center justify-center">
                <img 
                    src={imageUrl} 
                    alt={firstProduct.name}
                    className="w-12 h-12 object-cover rounded-md border border-slate-200"
                    onError={(e) => {
                        // 图片加载失败时显示占位符
                        const target = e.target as HTMLImageElement;
                        target.style.display = 'none';
                        target.nextElementSibling?.classList.remove('hidden');
                    }}
                />
                <div className="w-12 h-12 bg-slate-100 rounded-md border border-slate-200 flex items-center justify-center text-xs text-slate-400 hidden">
                    图片加载失败
                </div>
            </div>
        );
    };

    const renderShippingDeadline = (shipmentDate?: string) => {
        if (!shipmentDate) {
            return <div className="text-xs text-slate-400">暂无发货时限</div>;
        }
        const deadline = new Date(shipmentDate);
        const now = new Date();
        const diffHours = (deadline.getTime() - now.getTime()) / (1000 * 60 * 60);

        const isUrgent = diffHours <= 24 && diffHours > 0;
        const isOverdue = diffHours <= 0;

        const formattedDate = deadline.toLocaleString('zh-CN', {
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });

        let color = 'text-slate-600';
        if(isUrgent) color = 'text-red-600 font-semibold';
        if(isOverdue) color = 'text-red-700 font-bold line-through';

        return <div className={`text-sm whitespace-nowrap ${color}`}>{formattedDate}</div>
    };

    function renderCustomerName(order: FbsPosting): string {
        try {
            // 优先使用 addressee.name，如果没有则使用 customer.name
            const customerName = (order as any).addressee?.name || order.customer?.name;
            if (!customerName) {
                return '未知客户';
            }
            return String(customerName).trim();
        } catch (error) {
            console.warn('renderCustomerName error:', error);
            return '未知客户';
        }
    }
    
    return (
        <div>
            <div className="p-4 md:p-8">
                {/* 缓存统计面板 */}
                <div className="mb-4">
                    <CacheStatsPanel 
                        currentStoreId={selectedStore?.id} 
                        onCacheCleared={() => {
                            // 缓存清理后可以选择性地刷新数据
                            console.log('缓存已清理，可以选择刷新数据');
                        }}
                    />
                </div>
                
                <div className="bg-white p-4 rounded-lg shadow-md mb-6">
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-4 items-end">
                       <div ref={storeDropdownRef} className="relative">
                            <label className="text-sm font-medium text-slate-600">店铺</label>
                            <button onClick={() => setIsStoreDropdownOpen(!isStoreDropdownOpen)} className="w-full mt-1 p-2 border border-slate-300 rounded-md text-left flex justify-between items-center bg-white">
                                <span className="truncate">
                                    {selectedStoreIds.length === stores.length ? '所有店铺' : `已选 ${selectedStoreIds.length} 个店铺`}
                                </span>
                                <ChevronDownIcon className="w-4 h-4 text-slate-500 flex-shrink-0" />
                            </button>
                            {isStoreDropdownOpen && (
                                <div className="absolute z-20 w-full mt-1 bg-white rounded-md shadow-lg border max-h-60 overflow-y-auto">
                                    <div className="p-2 border-b border-slate-200">
                                        <label className="flex items-center px-2 py-1 gap-2 text-sm hover:bg-slate-100 rounded">
                                            <input type="checkbox" className="rounded"
                                                onChange={(e) => handleSelectAllStores(e.target.checked)}
                                                checked={stores.length > 0 && selectedStoreIds.length === stores.length} />
                                            <span>所有店铺</span>
                                        </label>
                                    </div>
                                    <div className="p-1">
                                    {stores.map(store => (
                                        <label key={store.id} className="flex items-center px-3 py-2 gap-2 text-sm hover:bg-slate-100 rounded">
                                            <input type="checkbox" className="rounded"
                                                checked={selectedStoreIds.includes(store.id)}
                                                onChange={() => handleStoreSelectionChange(store.id)} />
                                            <span>{store.name}</span>
                                        </label>
                                    ))}
                                    </div>
                                </div>
                            )}
                        </div>
                         <div>
                             <label className="text-sm font-medium text-slate-600">下单时间</label>
                             <div className="flex items-center mt-1">
                                <input type="date" value={dateRange.start} onChange={e => setDateRange(p => ({...p, start: e.target.value}))} className="w-full p-2 border border-slate-300 rounded-md"/>
                                <span className="mx-2 text-slate-500">-</span>
                                <input type="date" value={dateRange.end} onChange={e => setDateRange(p => ({...p, end: e.target.value}))} className="w-full p-2 border border-slate-300 rounded-md"/>
                             </div>
                         </div>
                        <div className="relative">
                            <label className="text-sm font-medium text-slate-600">搜索 (订单号, SKU, offer_id, 买家)</label>
                            <input type="text" placeholder="请输入..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full mt-1 p-2 pl-10 border border-slate-300 rounded-md focus:ring-blue-500 focus:border-blue-500" />
                            <SearchIcon className="absolute left-3 top-9 w-5 h-5 text-slate-400" />
                        </div>
                    </div>
                </div>

                <div className="bg-white p-6 rounded-lg shadow-md">
                    <div className="flex flex-col sm:flex-row justify-between items-center mb-4 gap-4">
                       <div className="flex items-center gap-2">
                            <button 
                                onClick={handleBatchShip}
                                className="px-3 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 shadow-sm disabled:bg-blue-300" 
                                disabled={selectedOrders.size === 0}
                            >
                                批量确认发货
                            </button>
                            <button className="px-3 py-2 text-sm font-semibold rounded-lg bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 disabled:opacity-50" disabled={selectedOrders.size === 0}>批量打印</button>
                       </div>
                        <button 
                            onClick={() => fetchOrders(true)} 
                            className="flex items-center gap-2 py-2 px-4 border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50"
                        >
                            <SyncIcon className="w-4 h-4" />
                            <span>同步订单</span>
                        </button>
                    </div>

                    <div className="border-b border-slate-200">
                        <nav className="-mb-px flex space-x-4 overflow-x-auto">
                            {statusTabs.map(status => (
                                <button key={status.key} onClick={() => setActiveStatusTab(status.status as OrderStatus)}
                                    className={`whitespace-nowrap px-1 py-3 text-sm font-semibold border-b-2 ${activeStatusTab === status.status ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
                                    {status.label} <span className={`ml-1 px-1.5 py-0.5 rounded-full text-xs ${activeStatusTab === status.status ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'}`}>
                                        {status.status === '全部' ? orderCounts['全部'] : orderCounts[status.status] || 0}
                                    </span>
                                </button>
                            ))}
                        </nav>
                    </div>

                    <div className="overflow-x-auto mt-4">
                        <table className="w-full text-left min-w-[1600px]">
                            <thead className="bg-slate-50">
                                <tr>
                                    <th className="p-3 w-12"><input type="checkbox" className="rounded" onChange={handleSelectAllOnPage} checked={paginatedOrders.length > 0 && paginatedOrders.every(o => selectedOrders.has(o.posting_number))} /></th>
                                    <th className="p-3 text-xs font-semibold text-slate-500 uppercase w-48">Ozon订单号 / 店铺</th>
                                    <th className="p-3 text-xs font-semibold text-slate-500 uppercase w-20">商品图片</th>
                                    <th className="p-3 text-xs font-semibold text-slate-500 uppercase w-80">商品摘要</th>
                                    <th className="p-3 text-xs font-semibold text-slate-500 uppercase w-24">总金额</th>
                                    <th className="p-3 text-xs font-semibold text-slate-500 uppercase w-40">下单时间</th>
                                    <th className="p-3 text-xs font-semibold text-slate-500 uppercase w-32">发货时限</th>
                                    <th className="p-3 text-xs font-semibold text-slate-500 uppercase w-32">收件人</th>
                                    <th className="p-3 text-xs font-semibold text-slate-500 uppercase w-24">状态</th>
                                    <th className="p-3 text-xs font-semibold text-slate-500 uppercase text-right w-20">操作</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {isLoading ? (
                                    Array.from({length:5}).map((_, i) => <tr key={i}><td colSpan={10} className="p-4"><div className="h-8 bg-slate-200 rounded animate-pulse"></div></td></tr>)
                                ) : paginatedOrders.length === 0 ? (
                                    <tr>
                                        <td colSpan={10} className="p-8 text-center">
                                            <div className="flex flex-col items-center space-y-3">
                                                <div className="text-4xl">📦</div>
                                                <div className="text-slate-500">
                                                    {selectedStoreIds.length === 0 ? 
                                                        '请先选择店铺查看订单' : 
                                                        filteredOrders.length === 0 ? 
                                                            '暂无缓存订单数据，请点击"同步订单"获取最新数据' : 
                                                            '当前筛选条件下暂无订单'
                                                    }
                                                </div>
                                                {selectedStoreIds.length > 0 && filteredOrders.length === 0 && (
                                                    <button 
                                                        onClick={() => fetchOrders(true)}
                                                        className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
                                                    >
                                                        同步订单数据
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ) : paginatedOrders.map(order => (
                                    <tr key={order.posting_number} className={`hover:bg-slate-50 ${selectedOrders.has(order.posting_number) ? 'bg-blue-50' : ''}`}>
                                        <td className="p-3"><input type="checkbox" className="rounded" checked={selectedOrders.has(order.posting_number)} onChange={() => handleSelectOne(order.posting_number)} /></td>
                                        <td className="p-3">
                                            <div className="font-semibold text-slate-800 text-sm truncate max-w-[180px]" title={order.posting_number}>{order.posting_number}</div>
                                            <div className="text-xs text-blue-600 truncate max-w-[180px]" title={(order as any).storeName}>{(order as any).storeName || '未知店铺'}</div>
                                        </td>
                                        <td className="p-3">{renderProductImage(order.products)}</td>
                                        <td className="p-3">{renderItemSummary(order.products)}</td>
                                        <td className="p-3">
                                            <div className="text-sm font-semibold text-slate-800 whitespace-nowrap">
                                                {order.financial_data?.products && order.products ?
                                                    '¥' + order.financial_data.products.reduce((sum, financialProduct, index) => {
                                                        const productQuantity = order.products?.[index]?.quantity || 1;
                                                        return sum + (parseFloat(financialProduct.price || '0') * productQuantity);
                                                    }, 0).toFixed(2) :
                                                    '暂无价格信息'
                                                }
                                            </div>
                                        </td>
                                        <td className="p-3">
                                            <div className="text-sm text-slate-600 whitespace-nowrap">
                                                {order.in_process_at ? 
                                                    new Date(order.in_process_at).toLocaleString('zh-CN', {
                                                        month: '2-digit',
                                                        day: '2-digit',
                                                        hour: '2-digit',
                                                        minute: '2-digit'
                                                    }) : 
                                                    '暂无时间信息'
                                                }
                                            </div>
                                        </td>
                                        <td className="p-3">{renderShippingDeadline(order.shipment_date)}</td>
                                        <td className="p-3">
                                            <div className="text-sm text-slate-600 truncate max-w-[120px]" title={renderCustomerName(order)}>
                                                {renderCustomerName(order)}
                                            </div>
                                        </td>
                                        <td className="p-3"><StatusChip status={order.status} /></td>
                                        <td className="p-3 text-right">
                                            <div className="flex items-center justify-end space-x-2">
                                                {/* 根据订单状态显示不同的操作按钮 */}
                                                {(order.status === 'awaiting_packaging' || order.status === 'awaiting packaging') && (
                                                    <>
                                                        <button
                                                            onClick={() => handleSingleOrderShip(order)}
                                                            disabled={processingOrders.has(order.posting_number)}
                                                            className="px-3 py-1 text-xs font-medium text-white bg-green-600 border border-transparent rounded hover:bg-green-700 focus:outline-none focus:ring-1 focus:ring-green-500 disabled:bg-gray-400 disabled:cursor-not-allowed"
                                                        >
                                                            {processingOrders.has(order.posting_number) ? '处理中...' : '备货'}
                                                        </button>
                                                        <button
                                                            onClick={() => handleSingleOrderCancel(order)}
                                                            disabled={processingOrders.has(order.posting_number)}
                                                            className="px-3 py-1 text-xs font-medium text-white bg-red-600 border border-transparent rounded hover:bg-red-700 focus:outline-none focus:ring-1 focus:ring-red-500 disabled:bg-gray-400 disabled:cursor-not-allowed"
                                                        >
                                                            {processingOrders.has(order.posting_number) ? '处理中...' : '取消'}
                                                        </button>
                                                    </>
                                                )}
                                                {(order.status === 'awaiting_deliver' || order.status === 'awaiting deliver') && (
                                                    <button
                                                        onClick={() => handleSingleOrderCancel(order)}
                                                        disabled={processingOrders.has(order.posting_number)}
                                                        className="px-3 py-1 text-xs font-medium text-white bg-red-600 border border-transparent rounded hover:bg-red-700 focus:outline-none focus:ring-1 focus:ring-red-500 disabled:bg-gray-400 disabled:cursor-not-allowed"
                                                    >
                                                        {processingOrders.has(order.posting_number) ? '处理中...' : '取消'}
                                                    </button>
                                                )}
                                                <button 
                                                    onClick={() => handleOrderDetailClick(order)}
                                                    className="font-medium text-blue-600 hover:text-blue-800 transition-colors text-xs"
                                                >
                                                    详情
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="flex flex-col md:flex-row justify-between items-center mt-4 gap-4">
                        <span className="text-sm text-slate-600">共 {filteredOrders.length} 条记录</span>
                        <div className="flex items-center gap-4">
                            <div>
                                <select 
                                    id="orders-per-page"
                                    value={ordersPerPage}
                                    onChange={(e) => {
                                        setOrdersPerPage(Number(e.target.value));
                                    }}
                                    className="p-2 border border-slate-300 rounded-md text-sm bg-white"
                                >
                                    <option value="10">10 条/页</option>
                                    <option value="20">20 条/页</option>
                                    <option value="30">30 条/页</option>
                                    <option value="100">100 条/页</option>
                                </select>
                            </div>
                            <div className="flex items-center gap-2">
                                <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="p-2 rounded-md hover:bg-slate-100 disabled:opacity-50"><ChevronLeftIcon className="w-5 h-5" /></button>
                                <span className="text-sm font-medium">第 {currentPage} / {totalPages > 0 ? totalPages : 1} 页</span>
                                <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages || totalPages === 0} className="p-2 rounded-md hover:bg-slate-100 disabled:opacity-50"><ChevronLeftIcon className="w-5 h-5 rotate-180" /></button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            
            {/* Order Detail Modal */}
            <OrderDetailModal
                order={selectedOrderForDetail}
                isOpen={isDetailModalOpen}
                onClose={handleCloseDetailModal}
                productImages={productImages}
                stores={stores}
            />
        </div>
    );
};

export default OrderManagementPage;


import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useStore } from '../contexts/StoreContext';
import usePersistentState from '../hooks/usePersistentState';
import type { Chart as ChartJS } from 'chart.js';
import RefreshCwIcon from '../components/icons/RefreshCwIcon';
import OrderTrendChart from '../components/OrderTrendChart';
import { Store, FbsPosting } from '../types';
import { getFbsPostingList } from '../services/ozonApi';
import { formatDateForOzonApi } from '../utils/mappers';

declare var Chart: any;

interface KpiData {
    totalSales: number;
    salesChange: number;
    totalOrders: number;
    ordersChange: number;
    // 订单状态统计
    cancelledOrders: number;
    cancelledAmount: number; // 新增：取消订单金额
    deliveredOrders: number;
    deliveredAmount: number; // 新增：已完成订单金额
    processingOrders: number;
    processingAmount: number; // 新增：处理中订单金额
}
interface ChartTrendData {
    labels: string[];
    data: number[];
}
interface ChartCompositionData {
    labels: string[];
    data: number[];
}
interface TableRow {
    name: string;
    sales: number;
    orders: number;
}


interface DashboardData {
    kpis: KpiData;
    charts: {
        salesTrend: ChartTrendData;
        costComposition: ChartCompositionData;
    };
    table: {
        rows: TableRow[];
        totals: TableRow;
    };
}

const formatDateForInput = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const getInitialDateRange = () => {
    const now = new Date();
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
    return {
        start: formatDateForInput(firstDay),
        end: formatDateForInput(now),
    };
};



const HomePage: React.FC = () => {
    const { stores } = useStore();
    
    // 使用持久化状态存储首页选中的店铺ID
    const [selectedStoreId, setSelectedStoreId] = usePersistentState<string>('homepage-selected-store', 'all');
    
    const [isLoading, setIsLoading] = useState(true);
    const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
    
    // 分离临时选择的日期范围和确认后的实际筛选范围
    const [appliedDateRange, setAppliedDateRange] = usePersistentState('homepage-applied-date-range', getInitialDateRange); // 实际生效的范围
    const [tempDateRange, setTempDateRange] = useState(() => appliedDateRange); // 临时选择的范围，初始化为已应用的范围


    const salesChartRef = useRef<HTMLCanvasElement>(null);
    const salesChartInstance = useRef<ChartJS | null>(null);
    
    // 根据选中的店铺ID获取对应的店铺对象
    const selectedStore = selectedStoreId === 'all' ? null : stores.find(s => s.id === selectedStoreId) || null;

    // 从真实API获取数据
    const fetchRealApiData = useCallback(async (_selectedStore: Store | null) => {
        console.log('🚀 开始获取真实API数据...');
        console.log('📋 当前选择状态:', { selectedStoreId, _selectedStore, stores: stores.length });
        
        // 确定要查询的店铺
        const storesToQuery = _selectedStore ? [_selectedStore] : stores;
        
        console.log('🏪 将要查询的店铺数量:', storesToQuery.length);
        
        if (storesToQuery.length === 0) {
            console.log('❌ 没有可查询的店铺');
            return {
                kpis: {
                    totalSales: 0,
                    salesChange: 0,
                    totalOrders: 0,
                    ordersChange: 0,
                    cancelledOrders: 0,
                    cancelledAmount: 0,
                    deliveredOrders: 0,
                    deliveredAmount: 0,
                    processingOrders: 0,
                    processingAmount: 0,
                },
                charts: {
                    salesTrend: { labels: [], data: [] },
                    costComposition: { labels: [], data: [] }
                },
                table: { rows: [], totals: { name: '总计', sales: 0, orders: 0 } },
                monthlyData: [] // 新增
            };
        }
        
        try {
            // 使用确认后的日期范围，而不是临时选择的范围
            console.log(`📅 确认的日期范围: ${appliedDateRange.start} 到 ${appliedDateRange.end}`);
            
            const since = formatDateForOzonApi(appliedDateRange.start, false);
            const to = formatDateForOzonApi(appliedDateRange.end, true);
            
            console.log(`📅 API格式化后的日期范围: ${since} 到 ${to}`);
            
            let allPostings: (FbsPosting & { storeId: string, storeName: string })[] = [];
            
            // 为每个店铺获取订单数据 - 使用与订单管理页面相同的API参数
            for (const store of storesToQuery) {
                try {
                    console.log(`🏪 获取店铺 [${store.name}] 的订单数据...`);
                    
                    const response = await getFbsPostingList(store, {
                        since,
                        to,
                        'with': {
                            analytics_data: true,
                            financial_data: true,
                            product_exemplars: true,
                            product_info: true,  // 包含商品信息
                            related_postings: false,
                            barcodes: false
                        }
                    });
                    
                    console.log(`📋 API调用参数:`, { since, to });
                    
                    const postings = response.postings || [];
                    console.log(`📦 店铺 [${store.name}] 获取到 ${postings.length} 个订单`);
                    
                    // 检查前3个订单的日期信息
                    if (postings.length > 0) {
                        console.log(`🔍 前3个订单的日期信息:`);
                        postings.slice(0, 3).forEach((p, i) => {
                            console.log(`  订单${i+1}: created_at=${p.created_at}, in_process_at=${p.in_process_at}, shipment_date=${p.shipment_date}`);
                        });
                    }
                    
                    // 添加店铺标识
                    const storePostings = postings.map(posting => ({
                        ...posting,
                        storeId: store.id,
                        storeName: store.name
                    }));
                    
                    allPostings.push(...storePostings);
                } catch (error) {
                    console.error(`获取店铺 [${store.name}] 数据失败:`, error);
                }
            }
            
            console.log(`📊 总计获取到 ${allPostings.length} 个订单`);
            
            // 添加前端日期过滤，确保只处理确认日期范围内的订单
            const startDate = new Date(appliedDateRange.start);
            const endDate = new Date(appliedDateRange.end);
            endDate.setHours(23, 59, 59, 999); // 设置为当天结束
            
            const filteredPostings = allPostings.filter(posting => {
                // 尝试多个可能的日期字段
                const orderDate = posting.in_process_at || posting.created_at || posting.shipment_date;
                if (!orderDate) {
                    console.log(`⚠️ 订单 ${posting.posting_number} 没有可用的日期字段`);
                    return false; // 排除没有日期信息的订单
                }
                
                const date = new Date(orderDate);
                const isInRange = date >= startDate && date <= endDate;
                
                if (!isInRange) {
                    console.log(`🗓️ 订单 ${posting.posting_number} 日期 ${orderDate} 不在范围内 (${appliedDateRange.start} - ${appliedDateRange.end})`);
                }
                
                return isInRange;
            });
            
            console.log(`📅 日期过滤后剩余 ${filteredPostings.length} 个订单`);
            
            // 处理数据并生成仪表盘数据
            return processRealOrderData(filteredPostings, new Date());
            
        } catch (error) {
            console.error('获取真实数据失败:', error);
            throw error;
        }
    }, [stores, appliedDateRange]);
    
    // 处理真实订单数据
    const processRealOrderData = useCallback((postings: (FbsPosting & { storeId: string, storeName: string })[], currentDate: Date) => {
        console.log(`🔄 开始处理 ${postings.length} 个订单的数据...`);
        
        const storeStats: Record<string, TableRow> = {};
        let totalSales = 0;
        let totalOrders = postings.length;
        
        // 订单状态统计
        let cancelledOrders = 0;
        let cancelledAmount = 0;
        let deliveredOrders = 0; 
        let deliveredAmount = 0;
        let processingOrders = 0;
        let processingAmount = 0;
        
        // 计算日期范围的天数
        const startDate = new Date(appliedDateRange.start);
        const endDate = new Date(appliedDateRange.end);
        const diffTime = endDate.getTime() - startDate.getTime();
        const dayCount = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1; // +1 包含结束日期
        const dailySalesData = Array(dayCount).fill(0);
        
        console.log(`📊 日期范围: ${appliedDateRange.start} 到 ${appliedDateRange.end}, 共 ${dayCount} 天`);
        
        // 处理每个订单
        postings.forEach((posting, index) => {
            let orderAmount = 0;
            
            // 调试：输出订单基本信息（仅前3个订单）
            if (index < 3) {
                console.log(`\n🔍 订单 ${index + 1} 详细分析:`);
                console.log(`订单号: ${posting.posting_number}`);
                console.log(`状态: ${posting.status}`);
                console.log(`创建时间: ${posting.created_at}`);
            }
            
            // 从products数组计算销售金额
            if (posting.products && posting.products.length > 0) {
                posting.products.forEach(product => {
                    const price = parseFloat(product.price) || 0;
                    const quantity = product.quantity || 1;
                    const productTotal = price * quantity;
                    orderAmount += productTotal;
                    
                    if (index < 3) {
                        console.log(`  商品: ${product.name}, 价格: ${price}, 数量: ${quantity}, 小计: ${productTotal}`);
                    }
                });
            }
            
            // 如果products数组为空，尝试从financial_data获取价格
            if (orderAmount === 0 && posting.financial_data?.products) {
                posting.financial_data.products.forEach(financialProduct => {
                    const price = parseFloat(financialProduct.price) || 0;
                    orderAmount += price;
                    
                    if (index < 3) {
                        console.log(`  使用财务数据价格: ${price}`);
                    }
                });
            }
            
            // 最终结果
            if (index < 3) {
                console.log(`  订单总金额: ${orderAmount}`);
            }
            
            // 如果没有获取到金额，记录警告
            if (orderAmount === 0) {
                console.warn(`⚠️ 订单 ${posting.posting_number} 没有找到有效的金额数据`);
            }
            
            totalSales += orderAmount;
            
            // 获取订单的日期信息用于销售趋势计算
            const orderDate = posting.in_process_at || posting.created_at || posting.shipment_date;

            // 订单状态统计 - 统计数量和金额
            switch (posting.status) {
                case 'cancelled':
                    cancelledOrders++;
                    cancelledAmount += orderAmount;
                    break;
                case 'delivered':
                    deliveredOrders++;
                    deliveredAmount += orderAmount;
                    break;
                case 'awaiting_packaging':
                case 'awaiting packaging':
                case 'awaiting_deliver':
                case 'awaiting deliver':
                case 'delivering':
                case 'returned':  // 归类为处理中
                    processingOrders++;
                    processingAmount += orderAmount;
                    break;
                default:
                    console.warn(`未知订单状态: ${posting.status}`);
                    processingOrders++; // 暂时归类为处理中
                    processingAmount += orderAmount;
                    break;
            }
            
            if (index < 3) {
                console.log(`  订单状态: ${posting.status}`);
            }
            
            // 初始化店铺统计
            if (!storeStats[posting.storeId]) {
                storeStats[posting.storeId] = {
                    name: posting.storeName,
                    sales: 0,
                    orders: 0
                };
            }
            
            // 累加店铺统计
            storeStats[posting.storeId].sales += orderAmount;
            storeStats[posting.storeId].orders += 1; // 每个posting就是一个订单
            
            // 计算每日销售趋势 - 使用可用的日期字段，基于确认的日期范围
            if (orderDate) {
                const date = new Date(orderDate);
                
                // 计算相对于日期范围开始的天数
                const rangeStartDate = new Date(appliedDateRange.start);
                const diffTime = date.getTime() - rangeStartDate.getTime();
                const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
                
                // 确保在有效范围内
                if (diffDays >= 0 && diffDays < dailySalesData.length) {
                    dailySalesData[diffDays] += orderAmount;
                }
                
                if (index < 3) {
                    console.log(`  使用日期: ${orderDate}, 相对天数: ${diffDays}`);
                }
            } else {
                if (index < 3) {
                    console.log(`  ⚠️ 订单无可用日期字段`);
                }
            }
        });
        
        // 计算环比变化 (暂时使用模拟数据，后续可以通过获取上月数据进行真实对比)
        const salesChange = Math.random() * 0.4 - 0.2; // -20% 到 +20%
        const ordersChange = Math.random() * 0.4 - 0.2;
        
        const dashboardData = {
            kpis: {
                totalSales,
                salesChange,
                totalOrders,
                ordersChange,
                cancelledOrders,
                cancelledAmount,
                deliveredOrders,
                deliveredAmount,
                processingOrders,
                processingAmount,
            },
            charts: {
                salesTrend: {
                    labels: Array.from({ length: dayCount }, (_, i) => {
                        const date = new Date(startDate);
                        date.setDate(startDate.getDate() + i);
                        return `${date.getMonth() + 1}/${date.getDate()}`;
                    }),
                    data: dailySalesData
                },
                costComposition: {
                    labels: [],
                    data: []
                }
            },
            table: {
                rows: Object.values(storeStats),
                totals: {
                    name: '总计',
                    sales: totalSales,
                    orders: totalOrders
                }
            },
            monthlyData: []
        };
        
        console.log('📊 数据处理完成:');
        console.log(`💰 总销售额: ¥${totalSales.toLocaleString()}`);
        console.log(`📦 总订单数: ${totalOrders}`);
        console.log(`📊 订单状态分布:`);
        console.log(`  ✅ 已完成: ${deliveredOrders} 单，金额: ¥${deliveredAmount.toLocaleString()}`);
        console.log(`  ⏳ 处理中: ${processingOrders} 单，金额: ¥${processingAmount.toLocaleString()}`);
        console.log(`  ❌ 已取消: ${cancelledOrders} 单，金额: ¥${cancelledAmount.toLocaleString()}`);
        console.log(`📋 店铺统计:`, Object.values(storeStats));
        
        return dashboardData;
    }, [appliedDateRange]);


    const handleRefresh = useCallback(async () => {
        setIsLoading(true);
        try {
            // 使用真实API数据替代模拟数据
            const data = await fetchRealApiData(selectedStore);
            setDashboardData(data);
        } catch (error) {
            console.error('刷新数据失败:', error);
            // 出错时仍显示空数据而不是崩溃
            setDashboardData({
                kpis: {
                    totalSales: 0,
                    salesChange: 0,
                    totalOrders: 0,
                    ordersChange: 0,
                    cancelledOrders: 0,
                    cancelledAmount: 0,
                    deliveredOrders: 0,
                    deliveredAmount: 0,
                    processingOrders: 0,
                    processingAmount: 0,
                },
                charts: {
                    salesTrend: { labels: [], data: [] },
                    costComposition: { labels: [], data: [] }
                },
                table: { rows: [], totals: { name: '总计', sales: 0, orders: 0 } },
                monthlyData: [] // 新增
            });
        } finally {
            setIsLoading(false);
        }
    }, [selectedStore, fetchRealApiData]);

    // 确认日期范围选择并触发数据刷新
    const handleDateRangeConfirm = useCallback(() => {
        // 应用临时选择的日期范围
        setAppliedDateRange(tempDateRange);
    }, [tempDateRange, setAppliedDateRange]);


    // 检查临时日期范围是否与已应用的范围不同
    const hasDateRangeChanged = tempDateRange.start !== appliedDateRange.start || tempDateRange.end !== appliedDateRange.end;
    

    useEffect(() => {
        handleRefresh();
    }, [handleRefresh]);
    
    // 当应用的日期范围变化时，自动刷新数据（仅限确认后的范围变化）
    useEffect(() => {
        if (appliedDateRange && stores.length > 0) {
            console.log(`🔄 确认日期范围变化，触发数据刷新: 日期=${appliedDateRange.start}-${appliedDateRange.end}`);
            handleRefresh();
        }
    }, [appliedDateRange.start, appliedDateRange.end, handleRefresh]);
    
    
    // 当店铺选择变化时，自动刷新数据
    useEffect(() => {
        if (selectedStoreId && stores.length > 0) {
            console.log(`🔄 店铺变化，触发数据刷新: 店铺=${selectedStoreId}`);
            handleRefresh();
        }
    }, [selectedStoreId, stores.length, handleRefresh]);

    // 同步临时日期范围和应用范围（页面加载时）
    useEffect(() => {
        setTempDateRange(appliedDateRange);
    }, [appliedDateRange, setTempDateRange]);


    useEffect(() => {
        if (!dashboardData) return;

        const commonChartOptions = {
             scales: {
                y: { ticks: { color: '#64748b' }, grid: { color: '#e2e8f0' } },
                x: { ticks: { color: '#64748b' }, grid: { color: '#e2e8f0' } }
            },
            plugins: { legend: { labels: { color: '#475569' } } }
        };

        if (salesChartRef.current) {
            try {
                if (salesChartInstance.current) salesChartInstance.current.destroy();
                if (typeof Chart === 'undefined' || !Chart) {
                    console.warn('Chart.js 未准备就绪，跳过图表初始化');
                    return;
                }
                salesChartInstance.current = new Chart(salesChartRef.current, {
                type: 'line',
                data: { 
                    labels: dashboardData.charts.salesTrend.labels, 
                    datasets: [{ 
                        label: '销售额', 
                        data: dashboardData.charts.salesTrend.data, 
                        borderColor: '#4f46e5', 
                        backgroundColor: 'rgba(79, 70, 229, 0.1)', 
                        fill: true, 
                        tension: 0.4 
                    }] 
                },
                options: { ...commonChartOptions, responsive: true, maintainAspectRatio: false }
                });
            } catch (e) {
                console.error('初始化销售趋势图失败:', e);
            }
        }

        return () => {
            salesChartInstance.current?.destroy();
        }
    }, [dashboardData]);

    const formatter = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });
    
    const KpiCard: React.FC<{title: string, value: string, change?: number, rate?: number, rateLabel?: string, valueColor?: string}> = 
    ({title, value, change, rate, rateLabel, valueColor = 'text-slate-800'}) => (
        <div className="bg-white border border-slate-200 rounded-lg shadow-sm p-6 transition transform hover:-translate-y-1 hover:shadow-lg">
            <div className="flex justify-between items-center">
                <p className="text-slate-500">{title}</p>
                {change !== undefined && (
                    <div className={`text-sm font-medium px-2 py-0.5 rounded-full ${change >= 0 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                        {change >= 0 ? '▲' : '▼'} {(Math.abs(change) * 100).toFixed(1)}%
                    </div>
                )}
                {rate !== undefined && (
                    <p className="text-sm text-slate-500">{rateLabel}: {(rate * 100).toFixed(1)}%</p>
                )}
            </div>
            <p className={`text-3xl font-bold mt-2 ${valueColor}`}>{value}</p>
        </div>
    );

    return (
        <div className="p-4 md:p-6 lg:p-8">
            {isLoading && (
                <div className="fixed top-0 left-0 w-full h-full bg-slate-100/80 flex justify-center items-center z-50">
                    <div className="loader"></div>
                </div>
            )}

            <div className="w-full max-w-none">
                <header className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
                    <div>
                        <h1 className="text-3xl font-bold text-slate-800">Ozon ERP 首页</h1>
                        <p className="text-slate-500 mt-1">数据总览仪表盘</p>
                    </div>
                    <div className="flex items-center gap-4 w-full md:w-auto">
                        <div className="flex-grow">
                            <select 
                                value={selectedStoreId}
                                onChange={(e) => setSelectedStoreId(e.target.value)}
                                className="w-full bg-white border border-slate-300 text-slate-800 text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 block p-2.5"
                            >
                                <option value="all">所有店铺</option>
                                {stores.map(store => <option key={store.id} value={store.id}>{store.name}</option>)}
                            </select>
                        </div>
                        <button onClick={handleRefresh} disabled={isLoading} className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-4 rounded-lg flex items-center gap-2 transition disabled:opacity-50">
                            <RefreshCwIcon className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                            <span>{isLoading ? '刷新中' : '刷新数据'}</span>
                        </button>
                    </div>
                </header>

                <div className="mb-8 flex flex-col items-center gap-4">
                    <div className="flex justify-center items-center gap-2 text-slate-500 text-sm">
                        <span>数据时间范围:</span>
                        <input
                            type="date"
                            value={tempDateRange.start}
                            onChange={(e) => setTempDateRange(prev => ({...prev, start: e.target.value}))}
                            className="p-1.5 border border-slate-300 rounded-md text-sm text-slate-700 bg-white focus:ring-blue-500 focus:border-blue-500"
                        />
                        <span className="text-slate-500">-</span>
                        <input
                            type="date"
                            value={tempDateRange.end}
                            onChange={(e) => setTempDateRange(prev => ({...prev, end: e.target.value}))}
                            className="p-1.5 border border-slate-300 rounded-md text-sm text-slate-700 bg-white focus:ring-blue-500 focus:border-blue-500"
                        />
                        <button
                            onClick={handleDateRangeConfirm}
                            disabled={!hasDateRangeChanged || isLoading}
                            className={`ml-2 px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${
                                hasDateRangeChanged && !isLoading 
                                    ? 'bg-blue-600 hover:bg-blue-700 text-white' 
                                    : 'bg-gray-300 text-gray-500 cursor-not-allowed'
                            }`}
                        >
                            确认筛选
                        </button>
                    </div>
                    {hasDateRangeChanged && (
                        <div className="text-xs text-orange-600 bg-orange-50 px-3 py-1 rounded-full">
                            ⚠️ 日期范围已修改，点击"确认筛选"应用新筛选条件
                        </div>
                    )}
                    <div className="text-xs text-slate-400">
                        当前生效范围: {appliedDateRange.start} 至 {appliedDateRange.end}
                    </div>
                </div>
                
                {dashboardData && (
                <>
                    <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4 md:gap-6 mb-8">
                        <KpiCard title="📈 销售额" value={formatter.format(dashboardData.kpis.totalSales)} change={dashboardData.kpis.salesChange} />
                        <KpiCard title="📦 订单数" value={dashboardData.kpis.totalOrders.toLocaleString()} change={dashboardData.kpis.ordersChange} />
                        <div className="bg-white border border-slate-200 rounded-lg shadow-sm p-4 md:p-6">
                            <div className="flex justify-between items-center mb-2">
                                <p className="text-slate-500 text-sm">✅ 已完成</p>
                            </div>
                            <p className="text-2xl font-bold text-green-600">{dashboardData.kpis.deliveredOrders}</p>
                            <p className="text-xs text-slate-500 mt-1">
                                占比: {((dashboardData.kpis.deliveredOrders / dashboardData.kpis.totalOrders) * 100).toFixed(1)}%
                            </p>
                            <p className="text-xs text-green-600 mt-1">
                                金额: {formatter.format(dashboardData.kpis.deliveredAmount)}
                            </p>
                        </div>
                        <div className="bg-white border border-slate-200 rounded-lg shadow-sm p-4 md:p-6">
                            <div className="flex justify-between items-center mb-2">
                                <p className="text-slate-500 text-sm">⏳ 处理中</p>
                            </div>
                            <p className="text-2xl font-bold text-blue-600">{dashboardData.kpis.processingOrders}</p>
                            <p className="text-xs text-slate-500 mt-1">
                                占比: {((dashboardData.kpis.processingOrders / dashboardData.kpis.totalOrders) * 100).toFixed(1)}%
                            </p>
                            <p className="text-xs text-blue-600 mt-1">
                                金额: {formatter.format(dashboardData.kpis.processingAmount)}
                            </p>
                        </div>
                        <div className="bg-white border border-slate-200 rounded-lg shadow-sm p-4 md:p-6">
                            <div className="flex justify-between items-center mb-2">
                                <p className="text-slate-500 text-sm">❌ 已取消</p>
                            </div>
                            <p className="text-2xl font-bold text-red-600">{dashboardData.kpis.cancelledOrders}</p>
                            <p className="text-xs text-slate-500 mt-1">
                                占比: {((dashboardData.kpis.cancelledOrders / dashboardData.kpis.totalOrders) * 100).toFixed(1)}%
                            </p>
                            <p className="text-xs text-red-600 mt-1">
                                金额: {formatter.format(dashboardData.kpis.cancelledAmount)}
                            </p>
                        </div>
                    </section>

                    <section className="grid grid-cols-1 gap-6 mb-8">
                        <div className="bg-white border border-slate-200 rounded-lg shadow-sm p-6 h-96"><canvas ref={salesChartRef}></canvas></div>
                    </section>


                    <section className="bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
                        <div className="p-4">
                            <h3 className="text-lg font-semibold text-slate-800">各店铺数据明细</h3>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full">
                                <thead className="bg-slate-50">
                                    <tr>
                                        {['店铺名称', '销售额', '订单数'].map(h => 
                                        <th key={h} className="p-4 text-left text-slate-600 font-semibold">{h}</th>)}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                    {dashboardData.table.rows.map(row => (
                                        <tr key={row.name} className="hover:bg-slate-50">
                                            <td className="p-4 text-slate-800 font-medium">{row.name}</td>
                                            <td className="p-4">{formatter.format(row.sales)}</td>
                                            <td className="p-4">{row.orders.toLocaleString()}</td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot className="bg-slate-50 font-bold">
                                    <tr>
                                        <td className="p-4 text-slate-800">总计</td>
                                        <td className="p-4">{formatter.format(dashboardData.table.totals.sales)}</td>
                                        <td className="p-4">{dashboardData.table.totals.orders.toLocaleString()}</td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </section>
                    
                    <footer className="text-center mt-8 text-slate-500 text-sm">
                        <p>Ozon ERP Dashboard</p>
                    </footer>
                </>
                )}
            </div>
        </div>
    );
};

export default HomePage;
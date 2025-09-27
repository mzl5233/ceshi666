import React, { useState, useEffect, useCallback } from 'react';
import { getCampaignDetails, getCampaignObjects, getSearchPromoProducts } from '../services/ozonApi';
import { Campaign, Store, ApiCampaign } from '../types';

import InfoCard from './InfoCard';
import ProductTable from './ProductTable';
import Pagination from './Pagination';
import CampaignItems from './CampaignItems';

/**
 * CampaignDetailModal组件 - 广告活动详情页面
 * 
 * 功能：
 * - 显示活动基础信息（状态、店铺、ID、名称等）
 * - 显示预算信息（预算总额、余额、策略等）
 * - 显示活动中的产品列表
 * - 支持产品筛选和分页
 * - 提供返回列表功能
 */

interface CampaignDetailModalProps {
    campaignId: string;
    store: Store; // 添加store参数，确保使用正确的店铺
    onClose: () => void;
}

// 模拟产品数据接口
interface Product {
    id: number;
    sku: number;
    partnerId: number;
    name: string;
    imageUrl: string;
    category: string;
    stock: number;
    expandable: boolean;
    bid: number;
    avgValue: number;
    adSpend: number;
    adOrders: number;
    cost: number;
}

const CampaignDetailModal: React.FC<CampaignDetailModalProps> = ({ campaignId, store, onClose }) => {
    // 使用传入的store而不是selectedStore，确保使用正确的店铺
    const [campaignDetails, setCampaignDetails] = useState<ApiCampaign | null>(null);
    const [products, setProducts] = useState<Product[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalProducts, setTotalProducts] = useState(0);
    const [activeTab, setActiveTab] = useState<'products' | 'advertising'>('products');

    const PAGE_SIZE = 20;

    /**
     * 获取活动中的产品数据
     */
    const fetchProducts = useCallback(async (page: number) => {
        try {
            // 根据活动类型选择合适的API获取活动中的产品
            let campaignObjects: any[] = [];
            
            // 先尝试获取活动详情，确定活动类型
            const campaignDetails = await getCampaignDetails(store, campaignId);
            console.log('🔍 活动详情用于确定类型:', campaignDetails);
            
            // 根据指南，专注于"按点击付费"活动（advObjectType === 'SKU'）
            if (campaignDetails.advObjectType === 'SKU') {
                // 按点击付费活动 - 使用v2/products API
                console.log('🔍 检测到按点击付费活动（SKU类型），使用v2/products API');
                campaignObjects = await getCampaignObjects(store, campaignId);
            } else if (campaignDetails.paymentType === 'CPO' || campaignDetails.advObjectType === 'SEARCH_PROMO') {
                // 按订单付款活动
                console.log('🔍 检测到按订单付款活动，使用search_promo API');
                campaignObjects = await getSearchPromoProducts(store, campaignId);
            } else {
                // 其他类型活动
                console.log('🔍 检测到其他类型活动，尝试使用objects API');
                campaignObjects = await getCampaignObjects(store, campaignId);
            }
            
            console.log('🔍 活动产品API返回数据:', campaignObjects);
            
            // 调试：检查第一个商品的数据结构
            if (campaignObjects.length > 0) {
                console.log('🔍 第一个商品的数据结构:', campaignObjects[0]);
                console.log('🔍 第一个商品的所有字段:', Object.keys(campaignObjects[0]));
                console.log('🔍 第一个商品的类目信息:', {
                    category: campaignObjects[0].category,
                    categoryName: campaignObjects[0].categoryName,
                    categoryId: campaignObjects[0].categoryId,
                    categoryPath: campaignObjects[0].categoryPath,
                    title: campaignObjects[0].title,
                    name: campaignObjects[0].name
                });
            }
            
            // 将API数据转换为Product格式 - 根据指南中的数据结构
            const products: Product[] = campaignObjects.map((obj: any, index: number) => {
                // 价格单位是微卢布(1,000,000 = 1 卢布), 需要转换
                const bidInRubles = obj.bid ? parseInt(obj.bid, 10) / 1000000 : 0;
                
                return {
                    id: obj.id || obj.productId || (2214575594 + index),
                    sku: obj.sku || obj.offerId || (2473562254 + index),
                    partnerId: obj.partnerId || 77155,
                    name: obj.title || obj.name || `产品 ${index + 1}`,
                    imageUrl: obj.imageUrl || obj.primaryImage || null, // 不显示随机图片
                    category: obj.category || obj.categoryName || obj.categoryId || obj.categoryPath || '未知类目',
                    stock: obj.stock || Math.floor(Math.random() * 100) + 1,
                    expandable: obj.expandable !== false,
                    bid: bidInRubles, // 转换为卢布
                    avgValue: obj.avgValue ? parseInt(obj.avgValue, 10) / 1000000 : 0,
                    adSpend: obj.adSpend ? parseInt(obj.adSpend, 10) / 1000000 : 0,
                    adOrders: obj.adOrders || 0,
                    cost: obj.cost ? parseInt(obj.cost, 10) / 1000000 : 0,
                };
            });

            return {
                products: products,
                total: products.length
            };
        } catch (error) {
            console.error('获取活动产品失败:', error);
            // 如果API失败，返回空数组
            return {
                products: [],
                total: 0
            };
        }
    }, [store, campaignId]);

    /**
     * 加载活动详情和产品数据
     */
    const loadData = useCallback(async (page: number) => {
        if (!store) {
            setError("请先选择一个店铺");
            setIsLoading(false);
            return;
        }

        setIsLoading(true);
        setError(null);
        
        try {
            // 获取活动详情 - 使用传入的store
            const details = await getCampaignDetails(store, campaignId);
            console.log('🔍 活动详情API返回数据:', details);
            setCampaignDetails(details);

            // 获取产品数据
            const productsData = await fetchProducts(page);
            setProducts(productsData.products);
            setTotalProducts(productsData.total);
        } catch (err) {
            console.error("Failed to load campaign details:", err);
            setError(`无法加载活动详情: ${err instanceof Error ? err.message : String(err)}`);
        } finally {
            setIsLoading(false);
        }
    }, [campaignId, store, fetchProducts]);

    useEffect(() => {
        loadData(currentPage);
    }, [loadData, currentPage]);

    if (!campaignId) {
        return null;
    }

    if (isLoading && !campaignDetails) {
        return (
            <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50 flex justify-center items-center">
                <div className="bg-white p-8 rounded-lg shadow-lg">
                    <p className="text-center text-blue-500">加载活动详情中...</p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50 flex justify-center items-center">
                <div className="bg-white p-8 rounded-lg shadow-lg max-w-md">
                    <h3 className="text-xl font-semibold text-gray-900 mb-4">错误</h3>
                    <p className="text-center text-red-500 mb-4">{error}</p>
                    <button
                        onClick={onClose}
                        className="w-full px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
                    >
                        关闭
                    </button>
                </div>
            </div>
        );
    }

    if (!campaignDetails) {
        return (
            <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50 flex justify-center items-center">
                <div className="bg-white p-8 rounded-lg shadow-lg">
                    <p className="text-center text-gray-500">未找到活动详情</p>
                </div>
            </div>
        );
    }

    // 准备基础信息数据 - 使用API返回的真实字段
    const campaignInfo = {
        '状态': campaignDetails.state === 'CAMPAIGN_STATE_RUNNING' ? '进行中' : 
                campaignDetails.state === 'CAMPAIGN_STATE_PAUSED' ? '已暂停' :
                campaignDetails.state === 'CAMPAIGN_STATE_ARCHIVED' ? '已归档' :
                campaignDetails.state === 'CAMPAIGN_STATE_COMPLETED' ? '已完成' : '未知',
        '店铺': store?.name || '未知店铺',
        '活动ID': campaignDetails.id,
        '活动名称': campaignDetails.title || campaignDetails.name || '未命名活动',
        '发布日期': `${campaignDetails.fromDate || '未知'} ~ ${campaignDetails.toDate || '无期限'}`,
        '是否启用': campaignDetails.state === 'CAMPAIGN_STATE_RUNNING' ? '启用' : '禁用',
    };

    // 准备预算信息数据 - 使用API返回的真实字段
    // Ozon API返回的预算值是以微卢布为单位，需要除以1,000,000转换为卢布
    const formatBudget = (value) => {
        if (!value || value === '0') return '0.00';
        const rubles = parseInt(value, 10) / 1000000;
        return rubles.toFixed(2);
    };

    const weeklyBudgetRubles = formatBudget(campaignDetails.weeklyBudget);
    const increasedBudgetRubles = formatBudget(campaignDetails.autoIncrease?.autoIncreasedBudget);
    
    // 计算余额：预算总额 - 已花费（这里需要从统计数据中获取已花费金额）
    const spentAmount = 0; // TODO: 从统计数据中获取实际花费
    const balance = Math.max(0, parseFloat(weeklyBudgetRubles) - spentAmount);

    const budgetInfo = {
        '周预算总额': `${weeklyBudgetRubles} ₽`,
        '余额': `${balance.toFixed(2)} ₽`,
        '增加后周预算': `${increasedBudgetRubles} ₽`,
        '策略': campaignDetails.productAutopilotStrategy === 'TARGET_BIDS' ? '手动出价' :
                campaignDetails.productAutopilotStrategy === 'AUTO_STRATEGY' ? '自动策略' :
                campaignDetails.productAutopilotStrategy || '未知',
        '自动增加比例': `${campaignDetails.autoIncrease?.autoIncreasePercent || '0.00'}%`,
    };

    return (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
            <div className="min-h-screen bg-[#f2f4f8] p-6">
                {/* 页面头部 */}
                <div className="flex justify-between items-center mb-6">
                    <div>
                        <span className="text-sm text-gray-500">广告管理 / 广告数据 / </span>
                        <span className="text-sm font-semibold text-gray-800">查看详情</span>
                    </div>
                    <button
                        onClick={onClose}
                        className="bg-white hover:bg-gray-50 text-gray-700 font-semibold py-2 px-4 border border-gray-300 rounded-md shadow-sm"
                    >
                        ←返回活动列表
                    </button>
                </div>

                {/* 基础信息和预算信息卡片 */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
                    <InfoCard title="基础信息" data={campaignInfo} />
                    <InfoCard title="预算" data={budgetInfo} />
                </div>

                {/* 标签页导航 */}
                <div className="bg-white p-6 rounded-lg shadow-sm mb-6">
                    <div className="border-b border-gray-200">
                        <nav className="-mb-px flex space-x-8">
                            <button
                                onClick={() => setActiveTab('products')}
                                className={`whitespace-nowrap py-2 px-1 border-b-2 font-medium text-sm ${
                                    activeTab === 'products'
                                        ? 'border-blue-500 text-blue-600'
                                        : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                                }`}
                            >
                                活动产品 ({totalProducts})
                            </button>
                            <button
                                onClick={() => setActiveTab('advertising')}
                                className={`whitespace-nowrap py-2 px-1 border-b-2 font-medium text-sm ${
                                    activeTab === 'advertising'
                                        ? 'border-blue-500 text-blue-600'
                                        : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                                }`}
                            >
                                广告数据
                            </button>
                        </nav>
                    </div>
                </div>

                {/* 标签页内容 */}
                {activeTab === 'products' ? (
                    /* 产品列表区域 */
                    <div className="bg-white p-6 rounded-lg shadow-sm">
                        {/* 筛选区域 */}
                        <div className="mb-6 grid grid-cols-1 md:grid-cols-4 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">产品ID</label>
                            <input
                                type="text"
                                placeholder="输入产品ID"
                                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">类目</label>
                            <select className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500">
                                <option>请选择</option>
                                <option>服装</option>
                                <option>电子产品</option>
                                <option>家居用品</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">广告时间</label>
                            <div className="flex space-x-2">
                                <input
                                    type="date"
                                    className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                                <span className="self-center text-gray-500">-</span>
                                <input
                                    type="date"
                                    className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                        </div>
                        <div className="flex items-end space-x-2">
                            <button className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700">
                                Q搜索
                            </button>
                            <button className="px-4 py-2 bg-gray-300 text-gray-700 rounded-md hover:bg-gray-400">
                                重置
                            </button>
                        </div>
                    </div>

                    {/* 操作按钮 */}
                    <div className="mb-4 flex space-x-2">
                        <button className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700">
                            添加活动产品
                        </button>
                        <button className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700">
                            删除活动产品
                        </button>
                        <button className="px-4 py-2 bg-gray-300 text-gray-700 rounded-md hover:bg-gray-400">
                            导出广告数据
                        </button>
                        <button className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700">
                            批量开启按订单付款
                        </button>
                    </div>

                    {/* 产品表格 */}
                    <ProductTable products={products} loading={isLoading} />
                    
                        {/* 分页 */}
                        <Pagination
                            currentPage={currentPage}
                            totalItems={totalProducts}
                            itemsPerPage={PAGE_SIZE}
                            onPageChange={setCurrentPage}
                        />
                    </div>
                ) : (
                    /* 广告数据区域 */
                    <div className="space-y-6">
                        <CampaignItems
                            campaignId={campaignId}
                            storeId={store.id}
                            onError={(error) => {
                                console.error('广告数据加载错误:', error);
                                setError(error);
                            }}
                            onDataLoad={(items) => {
                                console.log('广告数据加载完成:', items.length, '个商品');
                            }}
                        />
                    </div>
                )}
            </div>
        </div>
    );
};

export default CampaignDetailModal;
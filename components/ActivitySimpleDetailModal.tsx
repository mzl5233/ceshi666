import React, { useState, useEffect, useCallback } from 'react';
import { ApiPromotion, Store, ApiProduct, ApiPromotionProduct } from '../types';
import { getPromotionProducts, getProducts, activatePromotionProducts, deactivatePromotionProducts } from '../services/ozonApi';
import Modal from './Modal';

interface ActivitySimpleDetailModalProps {
    isOpen: boolean;
    onClose: () => void;
    promo: ApiPromotion | null;
    store: Store | null;
}

const ProductSkeleton: React.FC = () => (
    <div className="space-y-3 animate-pulse">
        <div className="flex items-center space-x-3">
            <div className="w-12 h-12 bg-slate-200 rounded"></div>
            <div className="flex-1 space-y-1">
                <div className="h-3 bg-slate-200 rounded w-3/4"></div>
                <div className="h-3 bg-slate-200 rounded w-1/2"></div>
            </div>
        </div>
    </div>
);

const ActivitySimpleDetailModal: React.FC<ActivitySimpleDetailModalProps> = ({ isOpen, onClose, promo, store }) => {
    const [isLoading, setIsLoading] = useState(false);
    const [participatingProducts, setParticipatingProducts] = useState<ApiPromotionProduct[]>([]);
    const [availableProducts, setAvailableProducts] = useState<ApiProduct[]>([]);
    const [activeTab, setActiveTab] = useState<'participating' | 'available'>('participating');
    const [selectedProducts, setSelectedProducts] = useState<Set<number>>(new Set());
    const [error, setError] = useState<string | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [isProcessing, setIsProcessing] = useState(false);

    const fetchProductData = useCallback(async () => {
        if (!promo || !store) return;
        
        setIsLoading(true);
        setError(null);
        
        try {
            // 获取参与活动的商品
            const participating = await getPromotionProducts(store, promo.id);
            setParticipatingProducts(participating.map(p => ({ ...p, is_participating: true })));
            
            // 获取所有商品
            const allProducts = await getProducts(store);
            // 过滤出未参与活动的商品
            const participatingIds = new Set(participating.map(p => p.product_id));
            const available = allProducts.filter(p => !participatingIds.has(p.product_id));
            setAvailableProducts(available);
            
        } catch (err) {
            setError(err instanceof Error ? err.message : '获取商品数据失败');
        } finally {
            setIsLoading(false);
        }
    }, [promo, store]);
    
    useEffect(() => {
        if (isOpen && promo && store) {
            fetchProductData();
            setSelectedProducts(new Set());
            setSearchTerm('');
        } else {
            setParticipatingProducts([]);
            setAvailableProducts([]);
            setError(null);
        }
    }, [isOpen, promo, store, fetchProductData]);

    const handleAddToPromotion = async () => {
        if (!promo || !store || selectedProducts.size === 0) return;
        
        setIsProcessing(true);
        try {
            // 将选中的商品添加到活动中，使用默认价格和库存
            const products = Array.from(selectedProducts).map(productId => {
                const product = availableProducts.find(p => p.product_id === productId);
                return {
                    product_id: productId,
                    action_price: "0", // 默认价格，用户需要在后续设置
                    stock: 999 // 默认库存
                };
            });
            
            await activatePromotionProducts(store, promo.id, products);
            
            // 刷新数据
            await fetchProductData();
            setSelectedProducts(new Set());
            
        } catch (err) {
            setError(err instanceof Error ? err.message : '添加商品到活动失败');
        } finally {
            setIsProcessing(false);
        }
    };
    
    const handleRemoveFromPromotion = async () => {
        if (!promo || !store || selectedProducts.size === 0) return;
        
        setIsProcessing(true);
        try {
            await deactivatePromotionProducts(store, promo.id, Array.from(selectedProducts));
            
            // 刷新数据
            await fetchProductData();
            setSelectedProducts(new Set());
            
        } catch (err) {
            setError(err instanceof Error ? err.message : '从活动中移除商品失败');
        } finally {
            setIsProcessing(false);
        }
    };
    
    const handleSelectProduct = (productId: number) => {
        const newSelection = new Set(selectedProducts);
        if (newSelection.has(productId)) {
            newSelection.delete(productId);
        } else {
            newSelection.add(productId);
        }
        setSelectedProducts(newSelection);
    };
    
    const handleSelectAll = (products: (ApiPromotionProduct | ApiProduct)[]) => {
        const allIds = new Set(products.map(p => p.product_id));
        if (selectedProducts.size === products.length && Array.from(selectedProducts).every(id => allIds.has(id))) {
            setSelectedProducts(new Set());
        } else {
            setSelectedProducts(allIds);
        }
    };
    
    if (!promo) return null;
    
    const currentProducts = activeTab === 'participating' ? participatingProducts : availableProducts;
    const filteredProducts = currentProducts.filter(product => 
        !searchTerm || 
        product.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
        product.offer_id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        product.product_id.toString().includes(searchTerm)
    );

    const modalFooter = (
        <div className="flex justify-between items-center w-full">
            <div className="flex space-x-2">
                {activeTab === 'available' && (
                    <button 
                        onClick={handleAddToPromotion}
                        disabled={selectedProducts.size === 0 || isProcessing}
                        className="px-4 py-2 text-sm font-semibold rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:bg-gray-400"
                    >
                        {isProcessing ? '添加中...' : `添加到活动 (${selectedProducts.size})`}
                    </button>
                )}
                {activeTab === 'participating' && (
                    <button 
                        onClick={handleRemoveFromPromotion}
                        disabled={selectedProducts.size === 0 || isProcessing}
                        className="px-4 py-2 text-sm font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:bg-gray-400"
                    >
                        {isProcessing ? '移除中...' : `从活动移除 (${selectedProducts.size})`}
                    </button>
                )}
            </div>
            <button 
                onClick={onClose} 
                className="px-5 py-2 text-sm font-semibold rounded-lg bg-gray-600 text-white hover:bg-gray-700"
            >
                关闭
            </button>
        </div>
    );

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={`管理活动商品 - ${promo.title}`}
            size="xl"
            footer={modalFooter}
        >
            <div className="space-y-4">
                {/* 活动信息 */}
                <div className="bg-slate-50 p-4 rounded-lg">
                    <h3 className="text-base font-semibold text-slate-700 mb-2">活动详情</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
                        <div><strong>活动名称:</strong> {promo.title}</div>
                        <div><strong>折扣类型:</strong> {promo.discount_type}</div>
                        <div><strong>折扣值:</strong> {promo.discount_value}%</div>
                        <div><strong>参与商品数:</strong> {promo.participating_products_count}</div>
                        <div className="col-span-2">
                            <strong>活动时间:</strong> 
                            {new Date(promo.date_start).toLocaleString('zh-CN')} ~ 
                            {new Date(promo.date_end).toLocaleString('zh-CN')}
                        </div>
                    </div>
                </div>
                
                {/* 标签页切换 */}
                <div className="border-b border-slate-200">
                    <nav className="-mb-px flex space-x-8">
                        <button
                            onClick={() => setActiveTab('participating')}
                            className={`py-2 px-1 border-b-2 font-medium text-sm ${
                                activeTab === 'participating'
                                    ? 'border-blue-500 text-blue-600'
                                    : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
                            }`}
                        >
                            已参与商品 ({participatingProducts.length})
                        </button>
                        <button
                            onClick={() => setActiveTab('available')}
                            className={`py-2 px-1 border-b-2 font-medium text-sm ${
                                activeTab === 'available'
                                    ? 'border-blue-500 text-blue-600'
                                    : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
                            }`}
                        >
                            可参与商品 ({availableProducts.length})
                        </button>
                    </nav>
                </div>
                
                {/* 搜索栏 */}
                <div className="flex items-center space-x-4">
                    <div className="flex-1">
                        <input
                            type="text"
                            placeholder="搜索商品名称、货号或商品ID..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        />
                    </div>
                    <button
                        onClick={() => handleSelectAll(filteredProducts)}
                        disabled={filteredProducts.length === 0}
                        className="px-4 py-2 text-sm font-medium text-blue-600 border border-blue-600 rounded-md hover:bg-blue-50 disabled:opacity-50"
                    >
                        {selectedProducts.size === filteredProducts.length && filteredProducts.length > 0 ? '取消全选' : '全选'}
                    </button>
                </div>
                
                {/* 错误信息 */}
                {error && (
                    <div className="bg-red-50 border border-red-200 rounded-md p-3">
                        <p className="text-sm text-red-600">{error}</p>
                    </div>
                )}
                
                {/* 商品列表 */}
                <div className="max-h-96 overflow-y-auto">
                    {isLoading ? (
                        <div className="space-y-4">
                            {Array.from({ length: 3 }).map((_, i) => (
                                <ProductSkeleton key={i} />
                            ))}
                        </div>
                    ) : filteredProducts.length === 0 ? (
                        <div className="text-center py-8 text-slate-500">
                            <p>暂无{activeTab === 'participating' ? '参与' : '可参与'}的商品</p>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {filteredProducts.map((product) => (
                                <div
                                    key={product.product_id}
                                    className={`flex items-center space-x-3 p-3 border rounded-lg cursor-pointer hover:bg-slate-50 ${
                                        selectedProducts.has(product.product_id) ? 'bg-blue-50 border-blue-200' : 'border-slate-200'
                                    }`}
                                    onClick={() => handleSelectProduct(product.product_id)}
                                >
                                    <input
                                        type="checkbox"
                                        checked={selectedProducts.has(product.product_id)}
                                        onChange={() => handleSelectProduct(product.product_id)}
                                        className="rounded border-slate-300"
                                    />
                                    <img
                                        src={product.primary_image || 'https://via.placeholder.com/48x48?text=No+Image'}
                                        alt={product.name}
                                        className="w-12 h-12 object-cover rounded border"
                                        onError={(e) => {
                                            const img = e.target as HTMLImageElement;
                                            img.src = 'https://via.placeholder.com/48x48?text=No+Image';
                                        }}
                                    />
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-medium text-slate-900 truncate">{product.name}</p>
                                        <p className="text-xs text-slate-500">货号: {product.offer_id}</p>
                                        <p className="text-xs text-slate-500">商品ID: {product.product_id}</p>
                                        {'action_price' in product && product.action_price && (
                                            <p className="text-xs text-green-600 font-medium">活动价: ¥{product.action_price}</p>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </Modal>
    );
};

export default ActivitySimpleDetailModal;
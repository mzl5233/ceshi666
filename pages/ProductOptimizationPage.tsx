import React, { useState, useMemo, useEffect, useCallback } from 'react';
import Modal from '../components/Modal';
import { Product } from '../types';
import EditIcon from '../components/icons/EditIcon';
import { useStore } from '../contexts/StoreContext';
import { getProducts, getProductsPaginated, getBatchProductAttributes, getProductAttributes, getBatchProductInfoList, getCategoryTree, createCategoryIdToNameMap } from '../services/ozonApi';
import { mapApiProductsToViewModel } from '../utils/mappers';
import usePersistentState from '../hooks/usePersistentState';
import { HybridCacheManager } from '../utils/indexedDbCache';

// --- Helper Components ---
const SkeletonRow: React.FC = () => (
    <tr className="animate-pulse">
        <td className="px-2 py-3"><div className="w-20 h-20 bg-slate-200 rounded-md"></div></td>
        <td className="px-3 py-3"><div className="h-4 bg-slate-200 rounded w-3/4"></div><div className="h-3 bg-slate-200 rounded w-1/2 mt-2"></div><div className="h-3 bg-slate-200 rounded w-2/3 mt-1"></div></td>
        <td className="px-3 py-3"><div className="h-4 bg-slate-200 rounded w-full mb-2"></div><div className="h-4 bg-slate-200 rounded w-5/6"></div></td>
        <td className="px-3 py-3"><div className="h-4 bg-slate-200 rounded w-full"></div></td>
        <td className="px-3 py-3"><div className="h-4 bg-slate-200 rounded w-full"></div></td>
        <td className="px-3 py-3"><div className="h-4 bg-slate-200 rounded w-full"></div></td>
    </tr>
);

// --- Attribute Logic ---
const ATTRIBUTE_IDS = {
    DESCRIPTION: 4191,
    THEME: 23171,
    RICH_CONTENT: 4384,
};

const getAttributeValue = (attributes: Product['attributes'], attributeId: number): string => {
    if (!attributes) return 'N/A';
    const attr = attributes.find(a => a.id === attributeId);
    if (!attr || !attr.values || attr.values.length === 0) return 'N/A';
    return attr.values.map(v => v.value).join(', ');
};

// 合并商品基础信息和详细属性信息
const mergeProductData = (basicProducts: any[], detailedProducts: any[]): any[] => {
    console.log('=== 开始合并数据 ===');
    console.log(`基础商品数量: ${basicProducts.length}`);
    console.log(`详细商品数量: ${detailedProducts.length}`);
    
    const detailMap = new Map();
    
    // 创建详细信息的映射表，使用product_id作为键
    detailedProducts.forEach((detail, index) => {
        if (detail.id) { // 详细信息中的id字段对应basic中的product_id
            detailMap.set(detail.id, detail);
            if (index < 3) {
                console.log(`详细信息 ${index + 1}:`, {
                    id: detail.id,
                    id_type: typeof detail.id,
                    offer_id: detail.offer_id,
                    sku: detail.sku,
                    name: detail.name?.substring(0, 30) + '...',
                    primary_image_exists: !!detail.primary_image,
                    attributes_count: detail.attributes?.length || 0
                });
            }
        } else {
            console.log(`详细信息 ${index + 1} 缺少 id 字段:`, Object.keys(detail));
        }
    });
    
    console.log(`详细信息映射表大小: ${detailMap.size}`);
    
    // 合并数据
    let matchedCount = 0;
    const mergedResults = basicProducts.map((basic, index) => {
        const detailed = detailMap.get(basic.product_id); // 使用product_id匹配
        
        if (index < 3) {
            console.log(`基础商品 ${index + 1}:`, {
                product_id: basic.product_id,
                product_id_type: typeof basic.product_id,
                offer_id: basic.offer_id,
                name: basic.name?.substring(0, 30) + '...',
                找到详细信息: !!detailed
            });
        }
        
        if (detailed) {
            matchedCount++;
            const merged = {
                ...basic,
                ...detailed,
                // 确保关键字段不被覆盖
                product_id: basic.product_id,
                offer_id: basic.offer_id || detailed.offer_id, // 货号
                sku: detailed.sku || basic.sku, // 优先使用详细信息中的真实SKU
                name: detailed.name || basic.name,
                primary_image: detailed.primary_image || basic.primary_image,
                // 合并属性信息
                attributes: detailed.attributes || basic.attributes || [],
                // 添加其他详细信息字段
                images: detailed.images || [],
                description_category_id: detailed.description_category_id || basic.description_category_id,
                type_id: detailed.type_id || basic.type_id,
                // 合并创建时间字段
                created_at: detailed.created_at || basic.created_at,
                // 添加新字段
                barcode: detailed.barcode,
                barcodes: detailed.barcodes,
                height: detailed.height,
                depth: detailed.depth,
                width: detailed.width,
                weight: detailed.weight,
            };
            
            if (index < 3) {
                console.log(`合并后商品 ${index + 1}:`, {
                    product_id: merged.product_id,
                    offer_id: merged.offer_id,
                    sku: merged.sku,
                    name: merged.name?.substring(0, 30) + '...',
                    primary_image_exists: !!merged.primary_image,
                    attributes_count: merged.attributes?.length || 0
                });
            }
            
            return merged;
        } else {
            // 如果没有详细信息，返回基础信息
            if (index < 3) {
                console.log(`未匹配商品 ${index + 1}，保持基础信息`);
            }
            return {
                ...basic,
                attributes: basic.attributes || [],
                images: basic.images || [],
                created_at: basic.created_at // 保持基础信息中的创建时间
            };
        }
    });
    
    console.log(`=== 合并完成 ===`);
    console.log(`成功匹配: ${matchedCount}/${basicProducts.length}`);
    console.log(`合并结果数量: ${mergedResults.length}`);
    
    return mergedResults;
};

const ProductOptimizationPage: React.FC = () => {
    const { stores, selectedStore, selectStore } = useStore();
    const [products, setProducts] = useState<Product[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    
    // IndexedDB 缓存管理器
    const cacheManager = useMemo(() => 
        selectedStore ? new HybridCacheManager(selectedStore.id) : null, 
        [selectedStore?.id]
    );
    const [filter, setFilter] = useState('');
    const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
    const [isAiModalOpen, setIsAiModalOpen] = useState(false);
    const [currentAiField, setCurrentAiField] = useState<{field: keyof Product | string, label: string} | null>(null);
    const [aiSuggestions, setAiSuggestions] = useState<{russian: string, chinese: string}[]>([]);
    const [isAiLoading, setIsAiLoading] = useState(false);
    const [selectedKeywords, setSelectedKeywords] = useState<string[]>([]);
    const [customKeywords, setCustomKeywords] = useState<string>('');
    const [applyingChanges, setApplyingChanges] = useState<{[key: string]: boolean}>({});
    
    // 新增进度状态
    const [loadingProgress, setLoadingProgress] = useState({ loaded: 0, total: 0 });
    const [loadingPhase, setLoadingPhase] = useState<'idle' | 'products' | 'details' | 'complete'>('idle');

    const fetchProducts = useCallback(async (forceRefresh = false) => {
        if (!selectedStore) {
            setProducts([]);
            setError("请先选择一个店铺。");
            setLoadingPhase('idle');
            return;
        }
        
        // 获取新数据前，清空现有缓存
        if (cacheManager && forceRefresh) {
            try {
                await cacheManager.clearCache();
                console.log('已清空现有缓存，准备获取新数据');
            } catch (error) {
                console.warn('清空缓存失败，继续获取新数据:', error);
            }
        }
        
        setIsLoading(true);
        setError(null);
        setLoadingPhase('products');
        setLoadingProgress({ loaded: 0, total: 0 });
        
        try {
            // 第一阶段：获取商品列表
            console.log('第一阶段：开始获取商品列表...');
            const apiProducts = await getProductsPaginated(
                selectedStore, 
                {}, 
                (loaded, total) => {
                    // 简化进度回调：只更新进度条，不实时更新产品列表
                    setLoadingProgress({ loaded, total });
                },
                forceRefresh
            );
            
            console.log(`第一阶段完成：获取到 ${apiProducts.length} 个商品基础信息`);
            console.log('第一阶段前5个商品的数据结构:', apiProducts.slice(0, 5).map(p => ({
                offer_id: p.offer_id,
                product_id: p.product_id,
                product_id_type: typeof p.product_id,
                keys: Object.keys(p)
            })));
            
            // 第二阶段：并行获取商品详细信息、创建时间和类目树
            setLoadingPhase('details');
            console.log('第二阶段：开始并行获取商品详细信息、创建时间和类目树...');
            
            // 准备参数
            const productParams = apiProducts.map(product => ({
                offer_id: product.offer_id,
                product_id: product.product_id
            }));
            const productIds = apiProducts.map(product => product.product_id).filter(Boolean);
            
            console.log('第二阶段并行请求参数:', {
                详细属性参数数量: productParams.length,
                创建时间参数数量: productIds.length,
                前5个product_id: productIds.slice(0, 5)
            });
            
            // 并行执行三个API请求：详细属性、创建时间、类目树
            let detailedProductsProgress = { loaded: 0, total: productParams.length };
            let completeProductInfoProgress = { loaded: 0, total: productIds.length };
            let categoryTreeProgress = { loaded: 0, total: 1 };
            
            const updateCombinedProgress = () => {
                const totalLoaded = detailedProductsProgress.loaded + completeProductInfoProgress.loaded + categoryTreeProgress.loaded;
                const totalItems = detailedProductsProgress.total + completeProductInfoProgress.total + categoryTreeProgress.total;
                setLoadingProgress({ loaded: totalLoaded, total: totalItems });
                console.log(`并行进度: 详细属性 ${detailedProductsProgress.loaded}/${detailedProductsProgress.total}, 创建时间 ${completeProductInfoProgress.loaded}/${completeProductInfoProgress.total}, 类目树 ${categoryTreeProgress.loaded}/${categoryTreeProgress.total}`);
            };
            
            const [detailedProducts, completeProductInfo, categoryTree] = await Promise.all([
                // 2a: 获取详细属性
                getBatchProductAttributes(
                    selectedStore,
                    productParams,
                    (loaded, total) => {
                        detailedProductsProgress = { loaded, total };
                        updateCombinedProgress();
                    },
                    forceRefresh
                ),
                // 2b: 获取创建时间
                getBatchProductInfoList(
                    selectedStore,
                    productIds,
                    (loaded, total) => {
                        completeProductInfoProgress = { loaded, total };
                        updateCombinedProgress();
                    },
                    forceRefresh
                ),
                // 2c: 获取类目树
                getCategoryTree(selectedStore, forceRefresh).then(tree => {
                    categoryTreeProgress = { loaded: 1, total: 1 };
                    updateCombinedProgress();
                    return tree;
                })
            ]);
            
            console.log('第二阶段并行请求完成:', {
                详细属性数量: detailedProducts.length,
                创建时间数量: completeProductInfo.length,
                类目树节点数量: categoryTree.length,
                包含created_at的产品数量: completeProductInfo.filter(p => p.created_at).length
            });
            
            // 创建类目ID到名称的映射
            const categoryIdToNameMap = createCategoryIdToNameMap(categoryTree);
            console.log('类目映射创建完成:', {
                类目映射条目数: categoryIdToNameMap.size,
                前5个映射: Array.from(categoryIdToNameMap.entries()).slice(0, 5)
            });
            
            // 合并所有数据：基础信息 + 详细属性 + 创建时间 + 类目信息
            setLoadingPhase('complete');
            console.log('=== 开始全量数据合并（包含类目信息）===');
            
            // 首先合并基础信息和详细属性
            const mergedBasicAndDetailed = mergeProductData(apiProducts, detailedProducts);
            
            // 然后添加创建时间信息和类目信息
            const completeInfoMap = new Map();
            completeProductInfo.forEach(info => {
                if (info.id) {
                    completeInfoMap.set(info.id, info);
                }
            });
            
            const finalMergedProducts = mergedBasicAndDetailed.map((product, index) => {
                const completeInfo = completeInfoMap.get(product.product_id);
                
                // 优先使用type_id获取类目名称（更精确），然后使用description_category_id
                const categoryName = categoryIdToNameMap.get(product.type_id) || 
                                   categoryIdToNameMap.get(product.description_category_id) || '';
                
                // 调试前3个商品的类目映射
                if (index < 3) {
                    console.log(`商品${index + 1}类目映射调试:`, {
                        product_id: product.product_id,
                        type_id: product.type_id,
                        description_category_id: product.description_category_id,
                        categoryName: categoryName,
                        type_id映射存在: categoryIdToNameMap.has(product.type_id),
                        description_category_id映射存在: categoryIdToNameMap.has(product.description_category_id)
                    });
                }
                
                return {
                    ...product,
                    created_at: completeInfo?.created_at || product.created_at,
                    categoryName: categoryName // 添加类目名称
                };
            });
            
            console.log('并行数据合并完成:', {
                最终产品数量: finalMergedProducts.length,
                包含created_at的产品数量: finalMergedProducts.filter(p => p.created_at).length,
                包含类目的产品数量: finalMergedProducts.filter(p => p.categoryName).length,
                前3个产品状态: finalMergedProducts.slice(0, 3).map(p => ({
                    product_id: p.product_id,
                    offer_id: p.offer_id,
                    has_attributes: p.attributes?.length > 0,
                    created_at: p.created_at,
                    created_at_formatted: p.created_at ? new Date(p.created_at).toLocaleString('zh-CN') : 'N/A',
                    categoryName: p.categoryName || '未知类目'
                }))
            });
            
            console.log('=== 开始最终映射到视图模型 ===');
            const finalProducts = mapApiProductsToViewModel(finalMergedProducts);
            console.log(`=== 最终设置产品到状态: ${finalProducts.length} 个商品 ===`);
            setProducts(finalProducts);
            setLoadingProgress({ loaded: finalProducts.length, total: finalProducts.length });
            
            // 使用 IndexedDB 缓存完整的商品数据
            if (cacheManager) {
                try {
                    console.log('开始缓存到IndexedDB:', {
                        商品数量: finalProducts.length,
                        预估大小: `${(JSON.stringify(finalProducts).length / 1024).toFixed(2)} KB`
                    });
                    
                    await cacheManager.cacheProducts(finalProducts);
                    console.log('IndexedDB缓存成功:', {
                        缓存方式: 'IndexedDB + localStorage热点数据',
                        商品总数: finalProducts.length,
                        包含created_at的数量: finalProducts.filter(p => p.created_at).length
                    });
                } catch (error) {
                    console.error('IndexedDB缓存失败:', error);
                    // 回退到localStorage精简缓存
                    try {
                        const fallbackProducts = finalProducts.slice(0, 100).map(product => ({
                            id: product.id,
                            name: product.name?.substring(0, 30),
                            offer_id: product.offer_id,
                            sku: product.sku,
                            created_at: product.created_at
                        }));
                        
                        const fallbackCacheData = {
                            data: fallbackProducts,
                            timestamp: Date.now(),
                            source: 'localStorage_fallback'
                        };
                        
                        localStorage.setItem(`ozon_fallback_products_${selectedStore.id}`, JSON.stringify(fallbackCacheData));
                        console.log('回退到localStorage缓存:', fallbackProducts.length);
                    } catch (fallbackError) {
                        console.error('回退缓存也失败:', fallbackError);
                    }
                }
            }
            
            console.log(`数据加载完成：共 ${finalProducts.length} 个商品`);
            console.log('前3个商品的详细信息:', finalProducts.slice(0, 3).map(p => ({
                product_id: p.id,
                offer_id: p.offer_id, // 货号
                sku: p.sku, // 真实SKU
                name: p.name?.substring(0, 30) + '...',
                primary_image_exists: !!p.primary_image,
                hasAttributes: p.attributes && p.attributes.length > 0,
                attributeCount: p.attributes ? p.attributes.length : 0
            })));
            
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : '发生未知错误';
            setError(`无法加载商品: ${errorMessage}`);
            setProducts([]);
            setLoadingPhase('idle');
            console.error('商品加载错误:', err);
        } finally {
            setIsLoading(false);
        }
    }, [selectedStore]);

    // 只加载缓存数据的函数（使用IndexedDB）
    const loadCachedProducts = useCallback(async () => {
        if (!selectedStore || !cacheManager) {
            setProducts([]);
            setError("请先选择一个店铺。");
            return;
        }

        console.log('开始检查IndexedDB缓存数据...');
        
        try {
            const cachedProducts = await cacheManager.getProducts();
            
            if (cachedProducts && cachedProducts.length > 0) {
                console.log('从IndexedDB加载缓存数据成功:', {
                    店铺: selectedStore.name,
                    缓存商品数量: cachedProducts.length,
                    包含created_at的商品数量: cachedProducts.filter((p: any) => p.created_at).length,
                    缓存类型: cachedProducts.length > 100 ? 'IndexedDB完整缓存' : 'localStorage热点缓存'
                });
                
                setProducts(cachedProducts);
                setError(null);
                return;
            }
        } catch (error) {
            console.error('IndexedDB缓存读取失败:', error);
        }
        
        // 检查是否有localStorage回退缓存
        try {
            const fallbackCache = localStorage.getItem(`ozon_fallback_products_${selectedStore.id}`);
            if (fallbackCache) {
                const fallbackParsed = JSON.parse(fallbackCache);
                if (fallbackParsed.data && Array.isArray(fallbackParsed.data)) {
                    console.log('从localStorage回退缓存加载数据:', {
                        数量: fallbackParsed.data.length,
                        来源: fallbackParsed.source
                    });
                    setProducts(fallbackParsed.data);
                    setError(null);
                    return;
                }
            }
        } catch (error) {
            console.error('回退缓存读取失败:', error);
        }
        
        // 没有找到任何缓存数据
        console.log('未找到任何缓存数据，显示提示信息');
        setProducts([]);
        setError(null);
    }, [selectedStore, cacheManager]);

    // 移除自动API请求，页面进入时只加载缓存数据
    useEffect(() => {
        loadCachedProducts();
    }, [loadCachedProducts]);

    // 店铺切换时重新加载缓存数据
    useEffect(() => {
        if (selectedStore) {
            setLoadingProgress({ loaded: 0, total: 0 });
            setLoadingPhase('idle');
            loadCachedProducts();
        }
    }, [selectedStore?.id, loadCachedProducts]);

    // 清理缓存的辅助函数（支持IndexedDB）
    const clearAllCache = useCallback(async () => {
        try {
            // 清理IndexedDB缓存
            if (cacheManager) {
                await cacheManager.clearCache();
                console.log('IndexedDB缓存已清除');
            }
            
            // 清理localStorage缓存
            stores.forEach(store => {
                const keysToRemove = [
                    `ozon_final_products_${store.id}`,
                    `ozon_fallback_products_${store.id}`,
                    `ozon_hot_products_${store.id}`,
                    `ozon_products_${store.id}`,
                    `ozon_products_paginated_${store.id}`
                ];
                
                keysToRemove.forEach(key => {
                    try {
                        localStorage.removeItem(key);
                    } catch (e) {}
                });
            });
            
            console.log('所有缓存已清除');
            setProducts([]);
            fetchProducts(true);
        } catch (error) {
            console.error('清除缓存失败:', error);
        }
    }, [stores, fetchProducts, cacheManager]);

    // 获取缓存信息（支持IndexedDB）
    const getCacheInfo = useCallback(async () => {
        const info: Record<string, { hasCache: boolean; size: string; type: string }> = {};
        
        // 获取IndexedDB缓存信息
        if (cacheManager) {
            try {
                const stats = await cacheManager.getCacheStats();
                stores.forEach(store => {
                    const storeStats = stats.stores.find(s => s.storeId === store.id);
                    if (storeStats) {
                        info[store.id] = {
                            hasCache: true,
                            size: storeStats.size,
                            type: 'IndexedDB'
                        };
                    } else {
                        info[store.id] = {
                            hasCache: false,
                            size: '0KB',
                            type: 'IndexedDB'
                        };
                    }
                });
            } catch (error) {
                console.error('获取IndexedDB缓存信息失败:', error);
            }
        }
        
        // 检查localStorage回退缓存
        stores.forEach(store => {
            if (!info[store.id]?.hasCache) {
                const fallbackCache = localStorage.getItem(`ozon_fallback_products_${store.id}`);
                const hotCache = localStorage.getItem(`ozon_hot_products_${store.id}`);
                
                if (fallbackCache || hotCache) {
                    const cacheSize = (fallbackCache?.length || 0) + (hotCache?.length || 0);
                    info[store.id] = {
                        hasCache: true,
                        size: `${(cacheSize / 1024).toFixed(2)}KB`,
                        type: 'localStorage'
                    };
                } else {
                    info[store.id] = {
                        hasCache: false,
                        size: '0KB',
                        type: '无缓存'
                    };
                }
            }
        });
        
        return info;
    }, [stores, cacheManager]);

    const filteredProducts = useMemo(() => {
        let result = products;
        
        // 应用过滤器
        if (filter) {
            const filterTerms = filter.toLowerCase().split(',').map(t => t.trim()).filter(t => t);
            result = products.filter(p => {
                const sku = String(p.sku || '').toLowerCase();
                const offerId = String(p.offer_id || '').toLowerCase();
                return filterTerms.some(term => sku.includes(term) || offerId.includes(term));
            });
        }
        
        // 按创建时间排序：最新创建的在最上面
        result = [...result].sort((a, b) => {
            const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
            const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
            return dateB - dateA; // 降序排列，最新的在前
        });
        
        return result;
    }, [products, filter]);

    const handleOpenDetailModal = async (product: Product) => {
        setSelectedProduct(product);
        // Fetch full attributes if they haven't been loaded yet
        if (product.attributes.length === 0 && selectedStore) {
             try {
                const attributes = await getProductAttributes(selectedStore, product.offer_id, product.id);
                const updatedProduct = { ...product, attributes };
                setSelectedProduct(updatedProduct);
                setProducts(products.map(p => p.id === product.id ? updatedProduct : p));
            } catch (error) {
                console.error("Failed to fetch product attributes", error);
                // Optionally show an error to the user in the modal
            }
        }
    };

    const handleCloseDetailModal = () => {
        setSelectedProduct(null);
    };

    const handleOpenAiModal = (field: keyof Product | string, label: string) => {
        setCurrentAiField({ field, label });
        setAiSuggestions([]);
        setIsAiModalOpen(true);
    };

    const handleCloseAiModal = () => {
        setIsAiModalOpen(false);
        setCurrentAiField(null);
        setSelectedKeywords([]);
        setCustomKeywords('');
        setAiSuggestions([]);
    };

    const generateSuggestions = async () => {
        if (!currentAiField || !selectedProduct) return;

        setIsAiLoading(true);
        setAiSuggestions([]);

        let originalText = '';
        let prompt = '';
        const fieldKey = currentAiField.field;

        // 构建关键词增强文本
        const keywordText = [...selectedKeywords, ...customKeywords.split(',').map(k => k.trim()).filter(k => k)].join(', ');
        const keywordPrompt = keywordText ? `\n\n请在生成的内容中自然融入以下关键词：${keywordText}` : '';

        switch(fieldKey) {
            case 'name':
                originalText = selectedProduct.name;
                prompt = `为以下俄语产品标题生成5个更吸引人的替代方案，每个方案都简短且抓住重点。${keywordPrompt}\n\n原标题："${originalText}"\n\n请按照以下格式返回，每个建议占一行，用"|"分隔俄文和中文翻译：\n俄文标题1|中文翻译1\n俄文标题2|中文翻译2`;
                break;
            case 'description':
                originalText = getAttributeValue(selectedProduct.attributes, ATTRIBUTE_IDS.DESCRIPTION);
                prompt = `将以下俄语产品简介改写成5个不同风格的版本，使其更具吸引力。${keywordPrompt}\n\n原简介："${originalText}"\n\n请按照以下格式返回，每个建议占一行，用"|"分隔俄文和中文翻译：\n俄文简介1|中文翻译1\n俄文简介2|中文翻译2`;
                break;
            case 'theme':
                originalText = getAttributeValue(selectedProduct.attributes, ATTRIBUTE_IDS.THEME);
                prompt = `为以下俄语产品主题词生成5组相关的、更优化的替代方案，每组包含2-3个词。${keywordPrompt}\n\n原主题："${originalText}"\n\n请按照以下格式返回，每个建议占一行，用"|"分隔俄文和中文翻译：\n俄文主题1|中文翻译1\n俄文主题2|中文翻译2`;
                break;
        }

        try {
            const response = await fetch('/api/ai/generate', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    prompt: prompt,
                    model: 'gemini-1.5-flash'
                })
            });

            if (!response.ok) {
                throw new Error(`AI API request failed: ${response.statusText}`);
            }

            const data = await response.json();
            const suggestionsText = data.text || data.response;

            // 解析中俄文对照格式
            const parsedSuggestions = suggestionsText
                .split('\n')
                .filter(s => s.trim() !== '')
                .map(s => s.replace(/^\d+\.\s*/, ''))
                .map(line => {
                    const parts = line.split('|');
                    if (parts.length >= 2) {
                        return {
                            russian: parts[0].trim(),
                            chinese: parts[1].trim()
                        };
                    }
                    // 如果没有分隔符，则作为俄文处理，中文为空
                    return {
                        russian: line.trim(),
                        chinese: '(待翻译)'
                    };
                })
                .filter(item => item.russian);

            setAiSuggestions(parsedSuggestions);
        } catch (error) {
            console.error("Error generating AI suggestions:", error);
            setAiSuggestions([{russian: "无法获取AI建议，请检查API密钥并稍后重试。", chinese: ""}]);
        } finally {
            setIsAiLoading(false);
        }
    };
    
    const applySuggestion = async (suggestion: {russian: string, chinese: string}) => {
        if (!selectedProduct || !currentAiField) return;

        const fieldKey = currentAiField.field;
        const suggestionId = `${selectedProduct.id}_${fieldKey}`;

        setApplyingChanges(prev => ({ ...prev, [suggestionId]: true }));

        try {
            // 首先更新本地状态
            const updatedProduct = { ...selectedProduct };

            if (fieldKey === 'name') {
                updatedProduct.name = suggestion.russian;
            } else {
                const attributeIdMap: {[key: string]: number} = {
                    description: ATTRIBUTE_IDS.DESCRIPTION,
                    theme: ATTRIBUTE_IDS.THEME,
                };
                const attrId = attributeIdMap[fieldKey];
                if (attrId) {
                    const newAttributes = [...(updatedProduct.attributes || [])];
                    const attrIndex = newAttributes.findIndex(a => a.id === attrId);
                    if (attrIndex > -1) {
                        newAttributes[attrIndex] = { ...newAttributes[attrIndex], values: [{ value: suggestion.russian }] };
                    } else {
                        newAttributes.push({ id: attrId, values: [{ value: suggestion.russian }] });
                    }
                    updatedProduct.attributes = newAttributes;
                }
            }

            // 获取优化前的性能数据（用于对比）
            const performanceBefore = {
                timestamp: new Date().toISOString(),
                // 这里可以添加当前的销售数据、点击率等指标
            };

            // 调用OZON API更新商品信息
            let apiSuccess = false;
            if (selectedStore) {
                let apiEndpoint, updateData;

                if (fieldKey === 'name') {
                    // 更新商品标题
                    apiEndpoint = '/v1/product/update';
                    updateData = {
                        offer_id: selectedProduct.offer_id,
                        name: suggestion.russian
                    };
                } else {
                    // 更新商品属性
                    apiEndpoint = '/v1/product/attributes/update';
                    const attributeIdMap: {[key: string]: number} = {
                        description: ATTRIBUTE_IDS.DESCRIPTION,
                        theme: ATTRIBUTE_IDS.THEME,
                    };

                    updateData = {
                        items: [{
                            offer_id: selectedProduct.offer_id,
                            attributes: [{
                                id: attributeIdMap[fieldKey],
                                values: [{ value: suggestion.russian }]
                            }]
                        }]
                    };
                }

                const response = await fetch('/proxy', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        storeId: selectedStore.id,
                        api: 'seller',
                        path: apiEndpoint,
                        method: 'POST',
                        body: updateData
                    })
                });

                if (!response.ok) {
                    throw new Error(`API更新失败: ${response.statusText}`);
                }

                const result = await response.json();

                if (result.errors && result.errors.length > 0) {
                    throw new Error(`OZON API错误: ${result.errors[0].message}`);
                }

                console.log('OZON API更新成功:', result);
                apiSuccess = true;
            }

            // 保存AI优化记录到数据库
            if (apiSuccess) {
                const originalText = fieldKey === 'name'
                    ? selectedProduct.name
                    : getAttributeValue(selectedProduct.attributes,
                        fieldKey === 'description' ? ATTRIBUTE_IDS.DESCRIPTION : ATTRIBUTE_IDS.THEME);

                const keywordsUsed = [...selectedKeywords, ...customKeywords.split(',').map(k => k.trim()).filter(k => k)].join(', ');

                try {
                    await fetch('/api/db/ai-optimizations', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({
                            store_id: selectedStore?.id,
                            product_offer_id: selectedProduct.offer_id,
                            field_type: fieldKey,
                            original_text: originalText,
                            optimized_text: suggestion.russian,
                            chinese_translation: suggestion.chinese,
                            keywords_used: keywordsUsed || null,
                            applied_at: new Date().toISOString(),
                            performance_before: JSON.stringify(performanceBefore)
                        })
                    });
                    console.log('AI优化记录已保存到数据库');
                } catch (dbError) {
                    console.warn('保存AI优化记录失败:', dbError);
                    // 不影响主流程，继续执行
                }
            }

            // 更新本地状态
            setProducts(products.map(p => p.id === updatedProduct.id ? updatedProduct : p));
            setSelectedProduct(updatedProduct);
            handleCloseAiModal();

        } catch (error) {
            console.error("应用建议失败:", error);
            alert(`应用失败: ${error.message}`);
        } finally {
            setApplyingChanges(prev => ({ ...prev, [suggestionId]: false }));
        }
    };


  return (
    <div>
      <div className="p-8">
        <div className="bg-white p-6 rounded-lg shadow-md">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
                <div className="flex items-center gap-4">
                    <h1 className="text-2xl font-bold text-slate-800">商品列表</h1>
                    <div className="flex items-center gap-2">
                        <label htmlFor="store-switcher" className="text-sm font-medium">当前店铺:</label>
                        <select 
                            id="store-switcher" 
                            className="pl-3 pr-10 py-2 text-base border-gray-300 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm rounded-md"
                            value={selectedStore?.id || ''}
                            onChange={(e) => selectStore(e.target.value)}
                        >
                            <option value="" disabled>选择店铺</option>
                            {stores.map(store => (
                                <option key={store.id} value={store.id}>{store.name}</option>
                            ))}
                        </select>
                    </div>
                </div>
            </div>

            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
                <div className="flex gap-2 items-center">
                    <button 
                        onClick={() => fetchProducts(true)} 
                        disabled={isLoading}
                        className="py-2 px-6 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300"
                    >
                        {isLoading ? '加载中...' : '刷新商品列表'}
                    </button>
                    <button 
                        onClick={() => {
                            if (selectedStore) {
                                localStorage.removeItem(`ozon_products_paginated_${selectedStore.id}`);
                                localStorage.removeItem(`ozon_final_products_${selectedStore.id}`);
                            }
                            fetchProducts(true);
                        }}
                        disabled={isLoading}
                        className="py-2 px-4 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 disabled:bg-gray-100"
                    >
                        清空缓存
                    </button>
                    {products.length === 0 && !isLoading && selectedStore && (
                        <div className="flex items-center text-sm text-amber-600 bg-amber-50 px-3 py-2 rounded-md">
                            <svg className="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                            </svg>
                            点击"刷新商品列表"加载数据
                        </div>
                    )}
                </div>
                <div className="flex items-center gap-4 text-sm">
                    <div className="flex flex-col gap-1">
                        <span>已加载商品: {filteredProducts.length} 个</span>
                        {selectedStore && (() => {
                            const cacheInfo = getCacheInfo();
                            const currentCache = cacheInfo[selectedStore.id];
                            return currentCache?.hasCache ? (
                                <span className="text-green-600 text-xs">
                                    缓存: {currentCache.size} 个商品
                                </span>
                            ) : (
                                <span className="text-gray-500 text-xs">无缓存</span>
                            );
                        })()}
                    </div>

                    <input 
                        type="text" 
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                        placeholder="输入货号或SKU进行筛选 (多个用逗号隔开)" 
                        className="w-full md:w-80 px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500"
                    />
                </div>
            </div>

            {/* 简化的加载提示 */}
            {isLoading && (
                <div className="mb-4 bg-blue-50 border border-blue-200 p-4 rounded-lg">
                    <div className="flex items-center">
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600 mr-3"></div>
                        <span className="text-blue-800 text-sm font-medium">
                            正在加载商品数据，请稍候...
                        </span>
                    </div>
                    {loadingProgress.total > 0 && (
                        <div className="mt-3">
                            <div className="w-full bg-blue-200 rounded-full h-1">
                                <div 
                                    className="h-1 rounded-full bg-blue-600 transition-all duration-300 ease-out"
                                    style={{ width: `${Math.min((loadingProgress.loaded / loadingProgress.total) * 100, 100)}%` }}
                                ></div>
                            </div>
                            <div className="mt-1 text-xs text-blue-600">
                                {Math.round((loadingProgress.loaded / loadingProgress.total) * 100)}% 完成
                            </div>
                        </div>
                    )}
                </div>
            )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1200px]">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-2 py-3 text-left font-semibold text-sm text-slate-600 w-[80px]">首图</th>
                  <th className="px-3 py-3 text-left font-semibold text-sm text-slate-600 w-[18%]">货号 / SKU</th>
                  <th className="px-3 py-3 text-left font-semibold text-sm text-slate-600 w-[26%]">商品标题</th>
                  <th className="px-3 py-3 text-left font-semibold text-sm text-slate-600 w-[30%]">简介</th>
                  <th className="px-3 py-3 text-left font-semibold text-sm text-slate-600 w-[18%]">主题</th>
                  <th className="px-3 py-3 text-left font-semibold text-sm text-slate-600 w-[8%]">配置</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-slate-200">
                {isLoading ? (
                    Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
                ) : error ? (
                    <tr><td colSpan={6} className="text-center py-10 text-red-500">{error}</td></tr>
                ) : filteredProducts.length === 0 ? (
                    <tr><td colSpan={6} className="text-center py-10 text-slate-500">没有找到商品。</td></tr>
                ) : (
                    filteredProducts.map(product => (
                      <tr key={product.id} onClick={() => handleOpenDetailModal(product)} className="hover:bg-slate-50 cursor-pointer transition-colors min-h-[90px]">
                        <td className="px-2 py-4 align-middle">
                          <div className="flex justify-center">
                            <div className="relative w-12 rounded-lg overflow-hidden shadow-sm border border-slate-200 hover:shadow-md transition-all duration-200 hover:scale-105" style={{aspectRatio: '3/4'}}>
                              {product.primary_image ? (
                                <img 
                                  src={product.primary_image} 
                                  alt={product.name} 
                                  className="absolute inset-0 w-full h-full object-cover" 
                                  loading="lazy"
                                  onError={(e) => {
                                    const target = e.currentTarget as HTMLImageElement;
                                    const container = target.parentElement;
                                    if (container) {
                                      container.innerHTML = `
                                        <div class="absolute inset-0 bg-slate-100 border-2 border-dashed border-slate-300 flex items-center justify-center text-slate-400 text-xs font-medium">
                                          无图片
                                        </div>
                                      `;
                                    }
                                  }}
                                />
                              ) : (
                                <div className="absolute inset-0 bg-slate-100 border-2 border-dashed border-slate-300 flex items-center justify-center text-slate-400 text-xs font-medium">
                                  无图片
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-4 align-top">
                          <div className="font-medium text-slate-900 text-sm truncate" title={`货号: ${product.offer_id}`}>
                            货号: {product.offer_id || 'N/A'}
                          </div>
                          <div className="text-xs text-slate-500 mt-1" title={`SKU: ${product.sku ?? '待获取'}`}>
                            SKU: {product.sku ?? '加载中...'}
                          </div>
                          <div className="text-xs text-slate-400 mt-1">
                            {product.created_at ? (
                              <div>
                                <div className="font-medium">
                                  创建: {new Date(product.created_at).toLocaleDateString('zh-CN')}
                                </div>
                                <div className="text-xs">
                                  {new Date(product.created_at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">创建时间: 未知</span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-4 align-top max-w-xs">
                          <div className="text-sm font-semibold text-slate-800 line-clamp-3 leading-tight mb-1" title={product.name}>
                            {product.name}
                          </div>
                          <div className="text-xs text-slate-500 truncate" title={product.categoryName || '类目信息获取中...'}>
                            {product.categoryName || '类目信息获取中...'}
                          </div>
                        </td>
                        <td className="px-3 py-4 align-top max-w-sm">
                          <p className="text-sm text-slate-600 line-clamp-3 leading-tight" title={getAttributeValue(product.attributes, ATTRIBUTE_IDS.DESCRIPTION)}>
                            {getAttributeValue(product.attributes, ATTRIBUTE_IDS.DESCRIPTION)}
                          </p>
                        </td>
                        <td className="px-3 py-4 align-top max-w-xs">
                          <p className="text-sm text-slate-600 line-clamp-3 leading-tight" title={getAttributeValue(product.attributes, ATTRIBUTE_IDS.THEME)}>
                            {getAttributeValue(product.attributes, ATTRIBUTE_IDS.THEME)}
                          </p>
                        </td>
                        <td className="px-3 py-4 align-top max-w-sm">
                          <p className="text-sm text-slate-600 line-clamp-3 leading-tight" title={getAttributeValue(product.attributes, ATTRIBUTE_IDS.RICH_CONTENT)}>
                            {getAttributeValue(product.attributes, ATTRIBUTE_IDS.RICH_CONTENT)}
                          </p>
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <Modal
        isOpen={!!selectedProduct}
        onClose={handleCloseDetailModal}
        title="商品详情"
        size="xl"
      >
        {selectedProduct && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="md:col-span-1">
                  {selectedProduct.primary_image ? (
                    <img src={selectedProduct.primary_image} alt={selectedProduct.name} className="w-full h-auto object-cover rounded-lg shadow-md" />
                  ) : (
                    <div className="w-full h-64 bg-slate-200 rounded-lg shadow-md flex items-center justify-center text-slate-500">
                      无图片
                    </div>
                  )}
                </div>
                <div className="md:col-span-2 space-y-4">
                    <div>
                        <div className="flex items-start justify-between">
                            <h4 className="text-2xl font-bold text-gray-800 flex-1 pr-4">{selectedProduct.name}</h4>
                            <button onClick={() => handleOpenAiModal('name', '商品标题')} className="text-purple-500 hover:text-purple-700"><EditIcon className="w-6 h-6"/></button>
                        </div>
                        <div className="mt-1">
                            <span className="text-base text-gray-700 font-semibold">{selectedProduct.offer_id}</span>
                            <span className="ml-4 text-sm text-gray-500">SKU: {selectedProduct.sku}</span>
                        </div>
                        <div className="mt-2 text-sm text-gray-600 bg-gray-100 px-2 py-1 rounded inline-block">{selectedProduct.categoryName}</div>
                    </div>
                    {Object.entries({
                        description: { label: '简介', attrId: ATTRIBUTE_IDS.DESCRIPTION },
                        theme: { label: '主题', attrId: ATTRIBUTE_IDS.THEME },
                        richContent: { label: '配置', attrId: ATTRIBUTE_IDS.RICH_CONTENT },
                    }).map(([key, {label, attrId}]) => (
                        <div className="border-t pt-4" key={key}>
                            <div className="flex items-center justify-between">
                                <h5 className="text-sm font-bold text-gray-500 uppercase tracking-wider">{label}</h5>
                                {key !== 'richContent' && <button onClick={() => handleOpenAiModal(key, label)} className="text-purple-500 hover:text-purple-700"><EditIcon className="w-6 h-6"/></button>}
                            </div>
                            <p className="mt-1 text-gray-700 whitespace-pre-wrap break-words">{getAttributeValue(selectedProduct.attributes, attrId)}</p>
                        </div>
                    ))}
                </div>
            </div>
        )}
      </Modal>

      <Modal
        isOpen={isAiModalOpen}
        onClose={handleCloseAiModal}
        title={`AI 优化 - ${currentAiField?.label}`}
        size="xl"
      >
        <div className="space-y-6">
          {/* 关键词增强模块 */}
          <div className="border rounded-lg p-4 bg-gray-50">
            <h6 className="text-sm font-semibold text-gray-700 mb-3">关键词增强 (可选)</h6>

            {/* 预设关键词 */}
            <div className="mb-3">
              <p className="text-xs text-gray-500 mb-2">常用关键词:</p>
              <div className="flex flex-wrap gap-2">
                {['高质量', '耐用', '时尚', '舒适', '经济实惠', '环保', '创新', '多功能'].map(keyword => (
                  <label key={keyword} className="flex items-center space-x-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedKeywords.includes(keyword)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedKeywords([...selectedKeywords, keyword]);
                        } else {
                          setSelectedKeywords(selectedKeywords.filter(k => k !== keyword));
                        }
                      }}
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-sm text-gray-600">{keyword}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* 自定义关键词 */}
            <div>
              <label className="block text-xs text-gray-500 mb-1">自定义关键词 (用逗号分隔):</label>
              <input
                type="text"
                value={customKeywords}
                onChange={(e) => setCustomKeywords(e.target.value)}
                placeholder="输入自定义关键词..."
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* 生成按钮 */}
          <button
            onClick={generateSuggestions}
            disabled={isAiLoading}
            className="w-full py-3 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-teal-600 hover:bg-teal-700 disabled:bg-teal-300"
          >
            {isAiLoading ? 'AI 正在创作中...' : '开始生成优化建议'}
          </button>

          {/* AI建议列表 - 中俄文对照 */}
          <div className="space-y-4">
            {isAiLoading && (
              <div className="text-center text-gray-500 py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600 mx-auto mb-2"></div>
                <p>AI正在生成优化建议，请稍候...</p>
              </div>
            )}

            {aiSuggestions.map((suggestion, index) => {
              const suggestionId = `${selectedProduct?.id}_${currentAiField?.field}`;
              const isApplying = applyingChanges[suggestionId];

              return (
                <div key={index} className="border rounded-lg p-4 bg-white hover:bg-gray-50 transition-colors">
                  {/* 俄文内容 */}
                  <div className="mb-3">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-blue-600 bg-blue-50 px-2 py-1 rounded">俄文原文</span>
                      <span className="text-xs text-gray-400">建议 {index + 1}</span>
                    </div>
                    <p className="text-gray-800 font-medium leading-relaxed">{suggestion.russian}</p>
                  </div>

                  {/* 中文翻译 */}
                  <div className="mb-4">
                    <span className="text-xs font-medium text-green-600 bg-green-50 px-2 py-1 rounded">中文翻译</span>
                    <p className="text-gray-600 mt-1 leading-relaxed">{suggestion.chinese}</p>
                  </div>

                  {/* 应用按钮 */}
                  <div className="flex justify-end">
                    <button
                      onClick={() => applySuggestion(suggestion)}
                      disabled={isApplying}
                      className="px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-md hover:bg-blue-700 disabled:bg-blue-300 flex items-center space-x-2"
                    >
                      {isApplying && (
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                      )}
                      <span>{isApplying ? '应用中...' : '应用到OZON'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default ProductOptimizationPage;
// FIX: Import new types for Reviews and Questions
import { 
    ApiCampaign, 
    Store, 
    ApiProduct, 
    ProductAttribute, 
    ApiStockInfo, 
    ApiPriceInfo, 
    ApiPromotion, 
    ApiAnalyticsData, 
    ApiReview, 
    ApiQuestion,
    FbsPosting,
    FbsPostingListResponse,
    FbsPostingFilter
} from '../types';
import { formatDateForOzonApi } from '../utils/mappers';
import { orderCacheManager } from '../utils/orderCacheManager';

// 移除localStorage缓存机制，改用IndexedDB缓存
// localStorage缓存工具函数已被弃用，使用orderCacheManager替代

// 临时的简单缓存函数（基于内存，用于兼容性）
const memoryCache = new Map<string, { data: any; timestamp: number }>();
const CACHE_TTL = 5 * 60 * 1000; // 5分钟缓存

const setCache = <T>(key: string, data: T): void => {
    memoryCache.set(key, { data, timestamp: Date.now() });
};

const getCache = <T>(key: string): T | null => {
    const cached = memoryCache.get(key);
    if (!cached) return null;
    
    // 检查缓存是否过期
    if (Date.now() - cached.timestamp > CACHE_TTL) {
        memoryCache.delete(key);
        return null;
    }
    
    return cached.data as T;
};

// --- Generic Backend Request Handler ---
// 串行队列：用于限制 Performance API 在“同一店铺”上的并发（Ozon 限制同一客户端活跃请求=1）
type AsyncTask<T> = () => Promise<T>;
const performanceQueues: Map<string, AsyncTask<any>[]> = new Map();
const performanceRunning: Set<string> = new Set();
const GLOBAL_PERFORMANCE_KEY = 'GLOBAL_PERFORMANCE';
// 记录当前队列的重入深度，避免在队列任务内部再次入队造成死锁
const performanceContextDepth: Map<string, number> = new Map();

/**
 * 将任务加入指定店铺的队列，确保同一店铺的 Performance 请求串行执行
 * @param storeId 店铺ID
 * @param task 需要串行执行的异步任务
 */
const enqueuePerformanceTask = <T>(queueKey: string, task: AsyncTask<T>): Promise<T> => {
    return new Promise<T>((resolve, reject) => {
        const wrapped: AsyncTask<T> = async (): Promise<T> => {
            try {
                const result = await task();
                resolve(result);
                return result;
            } catch (err) {
                reject(err);
                throw err;
            }
        };

        const queue = performanceQueues.get(queueKey) || [];
        queue.push(wrapped);
        performanceQueues.set(queueKey, queue);
        runNextPerformanceTask(queueKey);
    });
};

/**
 * 运行队列中的下一个任务（若当前没有任务在执行）
 * @param storeId 店铺ID
 */
const runNextPerformanceTask = async (queueKey: string): Promise<void> => {
    if (performanceRunning.has(queueKey)) return;
    const queue = performanceQueues.get(queueKey);
    if (!queue || queue.length === 0) return;

    const next = queue.shift();
    if (!next) return;

    performanceRunning.add(queueKey);
    const currentDepth = performanceContextDepth.get(queueKey) || 0;
    performanceContextDepth.set(queueKey, currentDepth + 1);
    try {
        await next();
    } finally {
        const depth = (performanceContextDepth.get(queueKey) || 1) - 1;
        if (depth <= 0) {
            performanceContextDepth.delete(queueKey);
        } else {
            performanceContextDepth.set(queueKey, depth);
        }
        performanceRunning.delete(queueKey);
        // 继续处理该店铺队列中的后续任务
        runNextPerformanceTask(queueKey);
    }
};
const backendApiRequest = async <T>(
    store: Store,
    api: 'seller' | 'performance',
    path: string,
    options: RequestInit = {}
): Promise<T> => {
    const backendUrl = 'http://localhost:3004/proxy';

    const doRequest = async (): Promise<T> => {
        const requestPayload = {
            storeId: store.id,
            api,
            path,
            method: options.method || 'GET',
            body: options.body ? JSON.parse(options.body as string) : undefined,
        };

        console.log(`🔄 API请求: 店铺[${store.id}:${store.name}] -> ${api}${path}`);

        // 带 429 退避重试
        const maxRetries = 5;
        let attempt = 0;
        let lastError: any = null;
        while (attempt <= maxRetries) {
            const response = await fetch(backendUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                body: JSON.stringify(requestPayload)
            });

            if (response.status === 429) {
                // 读取 Retry-After 或指数退避
                const retryAfterHeader = response.headers.get('Retry-After');
                const retryAfterMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : Math.min(2000 * Math.pow(2, attempt), 15000);
                attempt += 1;
                lastError = `Backend Proxy Error: 429 Too Many Requests`;
                if (attempt > maxRetries) {
                    let errMsg = `Backend Proxy Error: ${response.status} ${response.statusText}`;
                    try {
                        const errBody = await response.json();
                        errMsg = `${errMsg} - ${errBody.error || JSON.stringify(errBody)}`;
                    } catch (_) {}
                    throw new Error(errMsg);
                }
                await new Promise(r => setTimeout(r, retryAfterMs));
                continue;
            }

            if (!response.ok) {
                let errorMessage = `Backend Proxy Error: ${response.status} ${response.statusText}`;
                try {
                    const errorBody = await response.json();
                    errorMessage = `${errorMessage} - ${errorBody.error || JSON.stringify(errorBody)}`;
                } catch (e) { /* Ignore */ }
                throw new Error(errorMessage);
            }

            const text = await response.text();
            if (!text) {
                return {} as T;
            }

            try {
                const data = JSON.parse(text);
                console.log(`✅ API响应成功: 店铺[${store.id}:${store.name}] -> ${api}${path}`);
                return (data.result || data) as T;
            } catch (e) {
                return text as unknown as T;
            }
        }

        // 理论到不了
        throw new Error(lastError || 'Unknown error');
    };

    // 对 performance API 启用“按店铺串行”的并发限制，避免 429: Too Many Requests
    if (api === 'performance') {
        // 如果已经位于队列执行上下文中，则直接执行以避免死锁
        const depth = performanceContextDepth.get(GLOBAL_PERFORMANCE_KEY) || 0;
        if (depth > 0) {
            return doRequest();
        }
        // 否则入全局队列串行执行
        return enqueuePerformanceTask<T>(GLOBAL_PERFORMANCE_KEY, doRequest);
    }

    // 其他 API 不限流
    return doRequest();
};


// --- API Methods ---

export const getCampaigns = async (
    store: Store,
    limit?: number, // Optional limit
    offset?: number, // Optional offset
    forceRefresh = false
): Promise<{ list: ApiCampaign[]; total: number }> => { // Return type now includes total
    const cacheKey = `ozon_campaigns_${store.id}_${limit || 'all'}_${offset || '0'}`; // Update cache key
    if (!forceRefresh) {
        const cachedData = getCache<{ list: ApiCampaign[]; total: number }>(cacheKey);
        if (cachedData) return cachedData;
    }

    let apiPath = '/api/client/campaign';
    const queryParams = [];
    
    // 添加必要的参数：advObjectType=SKU 用于按点击付费的广告活动
    queryParams.push('advObjectType=SKU');
    queryParams.push('state=CAMPAIGN_STATE_UNKNOWN');
    
    if (limit !== undefined) {
        queryParams.push(`limit=${limit}`);
    }
    if (offset !== undefined) {
        queryParams.push(`offset=${offset}`);
    }
    
    if (queryParams.length > 0) {
        apiPath += `?${queryParams.join('&')}`;
    }

    const response = await backendApiRequest<{ list: ApiCampaign[]; total: number }>(store, 'performance', apiPath, { method: 'GET' });
    
    if (response?.list) {
        // 确保使用API返回的真实total值，如果没有则使用list长度
        const result = { 
            list: response.list, 
            total: response.total !== undefined ? response.total : response.list.length 
        };
        console.log(`API响应 - 列表长度: ${response.list.length}, 总数: ${result.total}`);
        setCache(cacheKey, result);
        return result;
    } else {
        // Handle cases where response.list might be empty or response is an array directly
        if (Array.isArray(response)) {
            const result = { list: response as ApiCampaign[], total: response.length };
            console.log(`API响应为数组 - 长度: ${response.length}`);
            setCache(cacheKey, result);
            return result;
        }
        console.log('API响应为空或无效');
        return { list: [], total: 0 };
    }
};

export const getCampaignDetails = async (store: Store, campaignId: string): Promise<ApiCampaign> => {
    // 修复405错误：使用正确的API端点获取活动详情
    // 根据Ozon Performance API文档，当指定campaignIds时，响应格式为 {campaigns: [...]}
    // 当不指定campaignIds时，响应格式为 {list: [...], total: "..."}
    // 重要：必须包含 advObjectType=SKU 参数，因为这是按点击付费的广告活动
    const response = await backendApiRequest<{ campaigns: ApiCampaign[] } | { list: ApiCampaign[]; total: string }>(store, 'performance', `/api/client/campaign?campaignIds=${campaignId}&advObjectType=SKU&state=CAMPAIGN_STATE_UNKNOWN`, { method: 'GET' });
    
    // 处理两种可能的响应格式
    if (response && 'campaigns' in response && response.campaigns && response.campaigns.length > 0) {
        return response.campaigns[0];
    } else if (response && 'list' in response && response.list && response.list.length > 0) {
        // 如果返回的是list格式，查找匹配的活动
        const campaign = response.list.find(c => String(c.id) === String(campaignId));
        if (campaign) {
            return campaign;
        }
    }
    
    // 提供更详细的错误信息，帮助用户理解问题
    throw new Error(`活动ID ${campaignId} 不存在或已被删除。请检查：1) 活动是否仍然存在 2) 活动是否属于当前店铺 3) API权限配置是否正确`);
};

/**
 * 获取活动中的推广对象列表（产品）
 * @param store 店铺信息
 * @param campaignId 活动ID
 * @returns 活动中的产品列表
 */
export const getCampaignObjects = async (store: Store, campaignId: string): Promise<any[]> => {
    console.log(`🔍 获取活动 ${campaignId} 中的商品列表...`);
    
    // 根据指南，使用正确的API端点获取"按点击付费"活动的商品
    const response = await backendApiRequest<{ products: any[] }>(store, 'performance', `/api/client/campaign/${campaignId}/v2/products`, { 
        method: 'GET'
    });
    
    console.log(`🔍 活动商品API响应:`, response);
    
    if (response && Array.isArray(response.products)) {
        console.log(`✅ 找到 ${response.products.length} 个商品`);
        return response.products;
    }
    
    console.log(`❌ 活动商品API返回格式错误:`, typeof response);
    return [];
};

/**
 * 获取"按订单付款"活动中的商品列表
 * @param store 店铺信息
 * @param campaignId 活动ID
 * @returns 活动中的商品列表
 */
export const getSearchPromoProducts = async (store: Store, campaignId: string): Promise<any[]> => {
    console.log(`🔍 获取按订单付款活动 ${campaignId} 中的商品列表...`);
    
    const body = {
        campaignId: campaignId,
        limit: 1000,
        offset: 0
    };
    
    const response = await backendApiRequest<any>(store, 'performance', '/api/client/campaign/search_promo/v2/products', { 
        method: 'POST',
        body: JSON.stringify(body)
    });
    
    console.log(`🔍 按订单付款活动商品API响应:`, response);
    
    if (response && Array.isArray(response.products)) {
        console.log(`✅ 找到 ${response.products.length} 个商品`);
        return response.products;
    }
    
    console.log(`❌ 按订单付款活动商品API返回格式错误:`, typeof response);
    return [];
};

export const requestCampaignStatistics = async (store: Store, campaignIds: string[], dateFrom: string, dateTo: string): Promise<string> => {
    const body = {
        campaigns: campaignIds,
        dateFrom: dateFrom,
        dateTo: dateTo,
        groupBy: "DATE"
    };

    const response = await backendApiRequest<{ UUID: string }>(store, 'performance', '/api/client/statistics/json', { // using /json endpoint
        method: 'POST',
        body: JSON.stringify(body)
    });

    if (response && response.UUID) {
        return response.UUID;
    } else {
        throw new Error('Failed to request campaign statistics report.');
    }
};

const getCampaignStatisticsCore = async (store: Store, campaignIds: string[], dateFrom: string, dateTo: string): Promise<any[]> => {
    const uuid = await requestCampaignStatistics(store, campaignIds, dateFrom, dateTo);

    // Polling mechanism to check for the report status
    const poll = async (retries = 15, delay = 5000): Promise<any> => {
        for (let i = 0; i < retries; i++) {
            console.log(`[Stats Poll] Attempt ${i + 1}/${retries} for UUID: ${uuid}`);
            try {
                const statusResponse = await backendApiRequest<any>(store, 'performance', `/api/client/statistics/${uuid}`);

                if (statusResponse.state === 'OK') {
                    console.log(`[Stats Poll] Report ready for UUID: ${uuid}.`, statusResponse);
                    // According to Ozon API, when status is OK, a 'link' is provided to download the report.
                    // The link is a path like "/api/client/statistics/report?UUID=..."
                    // We need to fetch the data from this link.
                    if (statusResponse.link) {
                        console.log(`[Stats Poll] Downloading report from link: ${statusResponse.link}`);
                        // The link might be a full URL or just the path. backendApiRequest expects a path.
                        // Let's extract the path and query from the link.
                        const url = new URL(statusResponse.link, `https://api-performance.ozon.ru`);
                        const reportPath = `${url.pathname}${url.search}`;
                        
                        const reportData = await backendApiRequest<any[]>(store, 'performance', reportPath);
                        console.log(`[Stats Poll] Successfully downloaded and parsed report for UUID: ${uuid}.`);
                        return reportData;
                    } else {
                        // Fallback for cases where data might be directly in the response (not standard but safe to check)
                         if (statusResponse.data) {
                            console.warn(`[Stats Poll] Report link missing, but data found directly in status response for UUID: ${uuid}.`);
                            return statusResponse.data;
                        }
                        throw new Error(`Report generation succeeded but no download link was provided for UUID: ${uuid}.`);
                    }
                } else if (statusResponse.state === 'ERROR') {
                    console.error(`[Stats Poll] Report generation failed for UUID: ${uuid}`, statusResponse);
                    throw new Error(`Report generation failed: ${statusResponse.error || 'Unknown error'}`);
                }
                
                // 根据状态调整等待时间
                let waitTime = delay;
                if (statusResponse.state === 'NOT_STARTED') {
                    waitTime = 5000; // NOT_STARTED状态等待更长时间
                } else if (statusResponse.state === 'IN_PROGRESS') {
                    waitTime = 3000; // IN_PROGRESS状态等待较短时间
                }
                
                console.log(`[Stats Poll] Report not ready for UUID: ${uuid}. State: ${statusResponse.state}. Retrying in ${waitTime}ms...`);
                await new Promise(resolve => setTimeout(resolve, waitTime));

            } catch (error) {
                console.error(`[Stats Poll] Error polling for UUID ${uuid} on attempt ${i + 1}:`, error);
                if (i === retries - 1) throw error; // Rethrow on last attempt
                await new Promise(resolve => setTimeout(resolve, delay));
            }
        }
        throw new Error(`Report generation timed out for UUID: ${uuid}.`);
    };

    return await poll();
};

export const getCampaignStatistics = async (store: Store, campaignIds: string[], dateFrom: string, dateTo: string): Promise<any[]> => {
    // 将“申请->轮询->下载”的完整流程放入全局队列，确保不会同时存在多个活动报告
    return enqueuePerformanceTask<any[]>(GLOBAL_PERFORMANCE_KEY, () => getCampaignStatisticsCore(store, campaignIds, dateFrom, dateTo));
};

export const getProducts = async (
    store: Store, 
    filter: Record<string, any> = {}, 
    forceRefresh = false
): Promise<ApiProduct[]> => {
    const cacheKey = `ozon_products_${store.id}`;
    if (!forceRefresh) {
        const cachedData = getCache<ApiProduct[]>(cacheKey);
        if (cachedData) return cachedData;
    }
    
    const body = {
        filter: { ...filter, visibility: "ALL" },
        limit: 1000,
        last_id: "",
    };

    const data = await backendApiRequest<{ items: ApiProduct[] }>(store, 'seller', '/v3/product/list', { 
        method: 'POST',
        body: JSON.stringify(body)
    });

    if (data?.items) {
        setCache(cacheKey, data.items);
        return data.items;
    } else {
        throw new Error('Unexpected API response structure for products.');
    }
};

// 分页获取商品列表，支持进度回调 - 修复大数据集分页问题
export const getProductsPaginated = async (
    store: Store,
    filter: Record<string, any> = {},
    onProgress?: (loaded: number, total: number, products: ApiProduct[]) => void,
    forceRefresh = false
): Promise<ApiProduct[]> => {
    const cacheKey = `ozon_products_paginated_${store.id}`;
    if (!forceRefresh) {
        const cachedData = getCache<ApiProduct[]>(cacheKey);
        if (cachedData) {
            onProgress?.(cachedData.length, cachedData.length, cachedData);
            return cachedData;
        }
    }

    const allProducts: ApiProduct[] = [];
    let lastId = "";
    let hasMore = true;
    const batchSize = 1000; // 增加每批次加载数量到API最大限制
    let pageCount = 0;
    const maxPages = 1000; // 防止无限循环的安全措施

    console.log(`🔄 开始分页获取商品数据: 店铺[${store.id}:${store.name}]`);

    while (hasMore && pageCount < maxPages) {
        pageCount++;
        
        const body = {
            filter: { ...filter, visibility: "ALL" },
            limit: batchSize,
            last_id: lastId,
        };

        try {
            console.log(`📄 获取第${pageCount}页，当前已加载${allProducts.length}个商品，last_id: ${lastId}`);
            
            const data = await backendApiRequest<{ items: ApiProduct[]; last_id?: string; has_next?: boolean }>(
                store, 
                'seller', 
                '/v3/product/list', 
                { 
                    method: 'POST',
                    body: JSON.stringify(body)
                }
            );

            if (data?.items && data.items.length > 0) {
                const newProducts = data.items;
                allProducts.push(...newProducts);
                
                console.log(`✅ 第${pageCount}页加载成功: 获取${newProducts.length}个商品，累计${allProducts.length}个`);
                
                // 更新分页参数
                lastId = data.last_id || "";
                
                // 判断是否还有更多数据
                // 如果返回的商品数量少于请求的数量，说明已经到末尾
                // 或者 has_next 明确为 false
                hasMore = (data.has_next === true) || 
                         (data.has_next !== false && newProducts.length === batchSize && lastId);
                
                // 调用进度回调
                onProgress?.(allProducts.length, allProducts.length + (hasMore ? batchSize : 0), [...allProducts]);
                
                // 如果没有 last_id 或者和上次相同，停止分页
                if (!lastId) {
                    console.log(`🛑 没有last_id，停止分页`);
                    hasMore = false;
                }
            } else {
                console.log(`🛑 第${pageCount}页没有返回数据，停止分页`);
                hasMore = false;
            }
        } catch (error) {
            console.error(`❌ 第${pageCount}页加载失败:`, error);
            hasMore = false;
        }
        
        // 防止过度频繁请求
        if (hasMore) {
            await new Promise(resolve => setTimeout(resolve, 100));
        }
    }

    console.log(`✅ 分页获取完成: 总共${pageCount}页，获得${allProducts.length}个商品`);
    
    // 缓存完整数据
    setCache(cacheKey, allProducts);
    return allProducts;
};

export const getProductInfoList = async (store: Store, product_ids: number[], forceRefresh = false): Promise<{ stocks: ApiStockInfo[], prices: ApiPriceInfo[] }> => {
    const cacheKey = `ozon_product_info_${store.id}_${product_ids.slice(0, 10).join('-')}`; // Simple cache key from first 10 ids
    if (!forceRefresh) {
        const cachedData = getCache<{ stocks: ApiStockInfo[], prices: ApiPriceInfo[] }>(cacheKey);
        if (cachedData) return cachedData;
    }

    if (product_ids.length === 0) {
        return { stocks: [], prices: [] };
    }

    const stocksPromise = backendApiRequest<any>(store, 'seller', '/v4/product/info/stocks', {
        method: 'POST',
        body: JSON.stringify({
            filter: {
                product_id: product_ids,
                visibility: "ALL"
            },
            limit: Math.min(product_ids.length, 1000)
        })
    });

    const pricesPromise = backendApiRequest<any>(store, 'seller', '/v5/product/info/prices', {
        method: 'POST',
        body: JSON.stringify({
            filter: { product_id: product_ids, visibility: "ALL" },
            limit: Math.min(product_ids.length, 1000),
        })
    });

    const [stocksResponse, pricesResponse] = await Promise.all([stocksPromise, pricesPromise]);
    
    // Helper to robustly extract items from API responses
    const extractItems = (response: any): any[] => {
        if (!response) return [];
        // Handles responses like { items: [...] } or { result: { items: [...] } } (latter is handled by backendApiRequest)
        if (response.items && Array.isArray(response.items)) {
            return response.items;
        }
        // Handles responses that are just a raw array [...]
        if (Array.isArray(response)) {
            return response;
        }
        return [];
    };

    const result = {
        stocks: extractItems(stocksResponse),
        prices: extractItems(pricesResponse)
    };
    
    setCache(cacheKey, result);
    return result;
};

export const getProductAttributes = async (
    store: Store,
    offer_id: string,
    product_id: number
): Promise<ProductAttribute[]> => {
    const body = {
      filter: { offer_id: [offer_id], product_id: [product_id], visibility: "ALL" },
      limit: 1
    };

    const data = await backendApiRequest<{ result: { attributes: ProductAttribute[] }[] }>(
        store, 
        'seller', 
        '/v3/products/info/attributes', 
        {
            method: 'POST',
            body: JSON.stringify(body)
        }
    );
    
    const item = data?.result?.[0];
    if (item?.attributes) {
        return item.attributes;
    }
    
    return [];
};

export const getPromotions = async (store: Store, forceRefresh = false): Promise<ApiPromotion[]> => {
    const cacheKey = `ozon_promotions_${store.id}`;
    if (!forceRefresh) {
        const cachedData = getCache<ApiPromotion[]>(cacheKey);
        if (cachedData) return cachedData;
    }
    const data = await backendApiRequest<ApiPromotion[]>(store, 'seller', '/v1/actions', { method: 'GET' });
    setCache(cacheKey, data);
    return data || [];
};

export const getPromotionProducts = async (store: Store, actionId: number, forceRefresh = false): Promise<ApiProduct[]> => {
    const cacheKey = `ozon_promotion_products_${store.id}_${actionId}`;
    if (!forceRefresh) {
        const cachedData = getCache<ApiProduct[]>(cacheKey);
        if (cachedData) return cachedData;
    }
    
    const data = await backendApiRequest<{result: ApiProduct[]}>(store, 'seller', '/v1/actions/products', {
        method: 'POST',
        body: JSON.stringify({
            action_id: actionId,
            limit: 1000,
            offset: 0
        })
    });
    
    const products = data?.result || [];
    setCache(cacheKey, products);
    return products;
};

export const activatePromotionProducts = async (
    store: Store, 
    actionId: number, 
    products: Array<{
        product_id: number;
        action_price: string;
        stock?: number;
    }>
): Promise<void> => {
    await backendApiRequest(store, 'seller', '/v1/actions/products/activate', {
        method: 'POST',
        body: JSON.stringify({
            action_id: actionId,
            products: products
        })
    });
};

export const deactivatePromotionProducts = async (
    store: Store, 
    actionId: number, 
    productIds: number[]
): Promise<void> => {
    await backendApiRequest(store, 'seller', '/v1/actions/products/deactivate', {
        method: 'POST',
        body: JSON.stringify({
            action_id: actionId,
            product_ids: productIds
        })
    });
};

export const getAnalyticsData = async (store: Store, date_from: string, date_to: string, metrics: string[]): Promise<ApiAnalyticsData> => {
    return backendApiRequest<ApiAnalyticsData>(store, 'seller', '/v1/analytics/data', {
        method: 'POST',
        body: JSON.stringify({
            date_from,
            date_to,
            metrics,
            dimension: ["day"],
            limit: 1000,
            offset: 0
        })
    });
};

// FIX: Add missing API functions for Reviews and Questions to resolve import errors
export const getReviews = async (store: Store, status: 'ALL' | 'PROCESSED' | 'UNPROCESSED', forceRefresh = false): Promise<ApiReview[]> => {
    const cacheKey = `ozon_reviews_${store.id}_${status}`;
    if (!forceRefresh) {
        const cachedData = getCache<ApiReview[]>(cacheKey);
        if (cachedData) return cachedData;
    }

    const body = {
        with_counters: false,
        filter: {
            interaction_status: status,
        },
        limit: 100,
        offset: 0,
    };

    const response = await backendApiRequest<{ reviews: ApiReview[] }>(store, 'seller', '/v2/feedback/list', {
        method: 'POST',
        body: JSON.stringify(body),
    });

    const reviews = response.reviews || [];
    setCache(cacheKey, reviews);
    return reviews;
};

export const postReviewAnswer = async (store: Store, review_id: string, text: string): Promise<void> => {
    const body = {
        review_id,
        text,
    };

    await backendApiRequest(store, 'seller', '/v1/feedback/answer', {
        method: 'POST',
        body: JSON.stringify(body),
    });
};

export const getQuestions = async (store: Store, forceRefresh = false): Promise<ApiQuestion[]> => {
    const cacheKey = `ozon_questions_${store.id}`;
    if (!forceRefresh) {
        const cachedData = getCache<ApiQuestion[]>(cacheKey);
        if (cachedData) return cachedData;
    }

    const body = {
        filter: {},
        limit: 100,
        offset: 0,
    };

    const response = await backendApiRequest<{ questions: ApiQuestion[] }>(store, 'seller', '/v2/question/list', {
        method: 'POST',
        body: JSON.stringify(body),
    });

    const questions = response.questions || [];
    setCache(cacheKey, questions);
    return questions;
};

export const postQuestionAnswer = async (store: Store, question_id: string, text: string): Promise<void> => {
    const body = {
        question_id,
        text,
    };

    await backendApiRequest(store, 'seller', '/v1/question/answer', {
        method: 'POST',
        body: JSON.stringify(body),
    });
};

// --- Order Management API Methods ---

/**
 * 获取FBS订单列表
 * @param store 店铺信息
 * @param filter 筛选条件
 * @param forceRefresh 是否强制刷新缓存
 * @returns FBS订单列表响应
 */
/**
 * 获取FBS订单列表 - 使用IndexedDB缓存策略
 * 
 * 缓存策略：
 * 1. 首先检查IndexedDB缓存
 * 2. 缓存未命中或强制刷新时调用API
 * 3. 将新数据缓存到IndexedDB
 * 4. 页面刷新时自动清理旧缓存
 */
export const getFbsPostingList = async (
    store: Store,
    filter: FbsPostingFilter = {},
    forceRefresh = false
): Promise<FbsPostingListResponse> => {
    // 构建缓存参数
    const cacheParams = {
        filter: {
            since: filter.since ? formatDateForOzonApi(filter.since, false) : new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
            to: filter.to ? formatDateForOzonApi(filter.to, true) : new Date().toISOString(), // 结束日期设置为当天的结束时间
            status: filter.status,
            delivery_method_id: filter.delivery_method_id,
            warehouse_id: filter.warehouse_id,
        },
        with: {
            analytics_data: true,
            financial_data: true,
            product_exemplars: true,
            product_info: true, // 添加商品信息，包括图片
            related_postings: false,
            barcodes: false,
            ...filter.with,
        }
    };

    // 检查IndexedDB缓存
    if (!forceRefresh) {
        const cachedData = await orderCacheManager.getCachedOrders(store.id, cacheParams);
        if (cachedData) {
            console.log(`📦 订单数据从缓存加载: 店铺[${store.id}:${store.name}]`);
            return cachedData;
        }
    }

    // 构建API请求体
    const body = {
        ...cacheParams,
        limit: 1000,
        offset: 0,
    };

    console.log(`🔄 从API获取订单数据: 店铺[${store.id}:${store.name}]`);
    const response = await backendApiRequest<FbsPostingListResponse>(
        store,
        'seller',
        '/v3/posting/fbs/list',
        {
            method: 'POST',
            body: JSON.stringify(body),
        }
    );

    if (response) {
        // 缓存到IndexedDB
        await orderCacheManager.cacheOrders(store.id, cacheParams, response);
        console.log(`📦 订单数据已缓存: 店铺[${store.id}:${store.name}], 订单数: ${response.postings?.length || 0}`);
        return response;
    }

    return { postings: [], total: 0, page_count: 0 };
};

/**
 * 获取待处理的FBS订单列表
 * @param store 店铺信息
 * @param forceRefresh 是否强制刷新缓存
 * @returns 待处理订单列表
 */
export const getFbsUnfulfilledPostings = async (
    store: Store,
    forceRefresh = false
): Promise<FbsPosting[]> => {
    const cacheKey = `ozon_fbs_unfulfilled_${store.id}`;
    if (!forceRefresh) {
        const cachedData = getCache<FbsPosting[]>(cacheKey);
        if (cachedData) return cachedData;
    }

    const body = {
        with: {
            analytics_data: true,
            financial_data: true,
            product_exemplars: true,
            product_info: true, // 添加商品信息，包括图片
            related_postings: false,
            barcodes: false,
        },
        limit: 1000,
        offset: 0,
    };

    const response = await backendApiRequest<{ postings: FbsPosting[] }>(
        store,
        'seller',
        '/v3/posting/fbs/unfulfilled/list',
        {
            method: 'POST',
            body: JSON.stringify(body),
        }
    );

    const postings = response?.postings || [];
    setCache(cacheKey, postings);
    return postings;
};

/**
 * 获取FBS订单详细信息
 * @param store 店铺信息
 * @param postingNumber 订单号
 * @param forceRefresh 是否强制刷新缓存
 * @returns 订单详细信息
 */
export const getFbsPostingDetails = async (
    store: Store,
    postingNumber: string,
    forceRefresh = false
): Promise<FbsPosting> => {
    const cacheKey = `ozon_fbs_posting_${store.id}_${postingNumber}`;
    if (!forceRefresh) {
        const cachedData = getCache<FbsPosting>(cacheKey);
        if (cachedData) return cachedData;
    }

    const body = {
        posting_number: postingNumber,
        with: {
            analytics_data: true,
            financial_data: true,
            product_exemplars: true,
            product_info: true, // 添加商品信息
            related_postings: false,
            barcodes: false,
        },
    };

    const response = await backendApiRequest<FbsPosting>(
        store,
        'seller',
        '/v3/posting/fbs/get',
        {
            method: 'POST',
            body: JSON.stringify(body),
        }
    );

    if (response) {
        setCache(cacheKey, response);
        return response;
    }

    throw new Error(`Failed to get posting details for ${postingNumber}`);
};

/**
 * 通过条形码获取FBS订单
 * @param store 店铺信息
 * @param barcode 条形码
 * @returns 订单信息
 */
export const getFbsPostingByBarcode = async (
    store: Store,
    barcode: string
): Promise<FbsPosting> => {
    const body = {
        barcode,
        with: {
            analytics_data: true,
            financial_data: true,
            product_exemplars: true,
            related_postings: false,
            barcodes: false,
        },
    };

    const response = await backendApiRequest<FbsPosting>(
        store,
        'seller',
        '/v2/posting/fbs/get-by-barcode',
        {
            method: 'POST',
            body: JSON.stringify(body),
        }
    );

    if (response) {
        return response;
    }

    throw new Error(`Failed to get posting by barcode: ${barcode}`);
};

/**
 * 确认FBS订单发货
 * @param store 店铺信息
 * @param postingNumber 订单号
 * @param packages 包裹信息
 * @returns 发货结果
 */
export const shipFbsPosting = async (
    store: Store,
    postingNumber: string,
    packages: Array<{
        items: Array<{
            product_id: number;
            quantity: number;
        }>;
    }> = []
): Promise<void> => {
    const body = {
        posting_number: postingNumber,
        packages: packages.length > 0 ? packages : undefined,
    };

    await backendApiRequest(
        store,
        'seller',
        '/v4/posting/fbs/ship',
        {
            method: 'POST',
            body: JSON.stringify(body),
        }
    );
};

/**
 * 取消FBS订单
 * @param store 店铺信息
 * @param postingNumber 订单号
 * @param cancelReasonId 取消原因ID
 * @param cancelReasonMessage 取消原因说明
 * @returns 取消结果
 */
export const cancelFbsPosting = async (
    store: Store,
    postingNumber: string,
    cancelReasonId: number = 352, // 默认取消原因：其他
    cancelReasonMessage: string = '客户要求取消订单'
): Promise<void> => {
    const body = {
        posting_number: postingNumber,
        cancel_reason_id: cancelReasonId,
        cancel_reason_message: cancelReasonMessage,
    };

    await backendApiRequest(
        store,
        'seller',
        '/v2/posting/fbs/cancel',
        {
            method: 'POST',
            body: JSON.stringify(body),
        }
    );
};

/**
 * 标记FBS订单为已发送
 * @param store 店铺信息
 * @param postingNumber 订单号
 * @returns 操作结果
 */
export const markFbsPostingAsSent = async (
    store: Store,
    postingNumber: string
): Promise<void> => {
    const body = {
        posting_number: postingNumber,
    };

    await backendApiRequest(
        store,
        'seller',
        '/v2/fbs/posting/sent-by-seller',
        {
            method: 'POST',
            body: JSON.stringify(body),
        }
    );
};

/**
 * 标记FBS订单为配送中
 * @param store 店铺信息
 * @param postingNumber 订单号
 * @returns 操作结果
 */
export const markFbsPostingAsDelivering = async (
    store: Store,
    postingNumber: string
): Promise<void> => {
    const body = {
        posting_number: postingNumber,
    };

    await backendApiRequest(
        store,
        'seller',
        '/v2/fbs/posting/delivering',
        {
            method: 'POST',
            body: JSON.stringify(body),
        }
    );
};

/**
 * 标记FBS订单为已送达
 * @param store 店铺信息
 * @param postingNumber 订单号
 * @returns 操作结果
 */
export const markFbsPostingAsDelivered = async (
    store: Store,
    postingNumber: string
): Promise<void> => {
    const body = {
        posting_number: postingNumber,
    };

    await backendApiRequest(
        store,
        'seller',
        '/v2/fbs/posting/delivered',
        {
            method: 'POST',
            body: JSON.stringify(body),
        }
    );
};

/**
 * 设置订单发货截止日期
 * @param store 店铺信息
 * @param postingNumber 订单号
 * @param shipmentDate 发货日期
 * @returns 操作结果
 */
export const setPostingCutoff = async (
    store: Store,
    postingNumber: string,
    shipmentDate: string
): Promise<void> => {
    const body = {
        posting_number: postingNumber,
        shipment_date: shipmentDate,
    };

    await backendApiRequest(
        store,
        'seller',
        '/v1/posting/cutoff/set',
        {
            method: 'POST',
            body: JSON.stringify(body),
        }
    );
};

/**
 * 设置商品样本信息
 * @param store 店铺信息
 * @param postingNumber 订单号
 * @param productExemplars 商品样本信息
 * @returns 操作结果
 */
export const setProductExemplars = async (
    store: Store,
    postingNumber: string,
    productExemplars: Array<{
        product_id: number;
        exemplars: Array<{
            exemplar_id: string;
            is_mandatory_mark_needed: boolean;
        }>;
    }>
): Promise<void> => {
    const body = {
        posting_number: postingNumber,
        product_exemplars: productExemplars,
    };

    await backendApiRequest(
        store,
        'seller',
        '/v5/fbs/posting/product/exemplar/set',
        {
            method: 'POST',
            body: JSON.stringify(body),
        }
    );
};

/**
 * 获取商品信息，包括图片
 * @param store 店铺信息
 * @param offerId 商品offer_id
 * @param forceRefresh 是否强制刷新缓存
 * @returns 商品信息
 */
export const getProductInfo = async (
    store: Store,
    offerId: string,
    forceRefresh = false
): Promise<any> => {
    const cacheKey = `ozon_product_info_${store.id}_${offerId}`;
    if (!forceRefresh) {
        const cachedData = getCache<any>(cacheKey);
        if (cachedData) return cachedData;
    }

    const body = {
        filter: {
            offer_ids: [offerId],
        },
        with: {
            price: true,
            stock_info: true,
            images: true,
        },
        limit: 1,
        last_id: "",
    };

    const response = await backendApiRequest<any>(
        store,
        'seller',
        '/v3/product/list',
        {
            method: 'POST',
            body: JSON.stringify(body),
        }
    );

    if (response) {
        setCache(cacheKey, response);
        return response;
    }

    return null;
};

/**
 * 使用 /v4/product/info/attributes 批量获取商品详细属性信息
 * @param store 店铺信息
 * @param products 包含 offer_id 和 product_id 的商品数组
 * @param onProgress 进度回调函数
 * @param forceRefresh 是否强制刷新缓存
 * @returns 包含详细信息的商品数组
 */
export const getBatchProductAttributes = async (
    store: Store,
    products: { offer_id: string; product_id: number }[],
    onProgress?: (loaded: number, total: number, detailedProducts: any[]) => void,
    forceRefresh = false
): Promise<any[]> => {
    if (products.length === 0) {
        return [];
    }

    const allDetailedProducts: any[] = [];
    const batchSize = 100; // 每批次处理100个商品
    
    for (let i = 0; i < products.length; i += batchSize) {
        const batch = products.slice(i, i + batchSize);
        
        const body = {
            filter: {
                product_id: batch.map(p => String(p.product_id)), // 需要转换为字符串
                visibility: "ALL"
            },
            limit: batchSize,
            sort_dir: "ASC"
        };

        try {
            console.log(`正在获取第${i + 1}-${Math.min(i + batchSize, products.length)}个商品的属性信息...`);
            console.log('请求体:', JSON.stringify(body, null, 2));
            
            const response = await backendApiRequest<any>(
                store,
                'seller',
                '/v4/product/info/attributes',
                {
                    method: 'POST',
                    body: JSON.stringify(body),
                }
            );
            
            console.log('完整API响应 (前500字符):', JSON.stringify(response, null, 2).substring(0, 500) + '...');
            console.log(`API响应结构 - 类型: ${typeof response}, 是否为数组: ${Array.isArray(response)}`);
            
            // 处理两种可能的响应格式
            let productsData: any[] = [];
            
            if (Array.isArray(response)) {
                // 直接是产品数组
                console.log('响应是直接的产品数组');
                productsData = response;
            } else if (response?.result && Array.isArray(response.result)) {
                // 包含result字段的对象
                console.log('响应包含result字段');
                productsData = response.result;
            } else {
                console.log('未知的响应格式:', typeof response, Object.keys(response || {}));
            }

            if (productsData.length > 0) {
                console.log(`成功获取${productsData.length}个产品的详细信息`);
                console.log('第一个产品的键:', Object.keys(productsData[0]));
                console.log('第一个产品预览:', JSON.stringify(productsData[0], null, 2).substring(0, 300) + '...');
                
                allDetailedProducts.push(...productsData);
                
                // 缓存每个商品的详细信息
                productsData.forEach((product: any) => {
                    if (product.id) {
                        const cacheKey = `ozon_product_attributes_${store.id}_${product.id}`;
                        setCache(cacheKey, product);
                    }
                });
            } else {
                console.log('未能获取到有效的产品数据');
            }

            // 调用进度回调
            const currentProcessed = Math.min(i + batchSize, products.length);
            onProgress?.(currentProcessed, products.length, [...allDetailedProducts]);

        } catch (error) {
            console.error(`Failed to get product attributes batch ${i}-${i + batchSize}:`, error);
            // 即使失败也要调用进度回调
            const currentProcessed = Math.min(i + batchSize, products.length);
            onProgress?.(currentProcessed, products.length, [...allDetailedProducts]);
        }
    }

    return allDetailedProducts;
};

/**
 * 批量获取商品信息 (旧版本，保持兼容性)
 * @param store 店铺信息
 * @param offerIds 商品offer_id数组
 * @param forceRefresh 是否强制刷新缓存
 * @returns 商品信息映射
 */
/**
 * 批量获取商品图片信息
 * 使用 /v2/product/pictures/info API 通过 product_id 获取图片信息
 * @param store 店铺信息
 * @param offerIds 商品offer_id数组
 * @param forceRefresh 是否强制刷新缓存
 * @returns 商品图片映射 {offer_id: primary_image_url}
 */
export const getBatchProductImagesByOfferId = async (
    store: Store,
    offerIds: string[],
    forceRefresh = false
): Promise<Record<string, string>> => {
    if (offerIds.length === 0) {
        return {};
    }

    console.log(`🖼️ 从API获取商品图片: 店铺[${store.id}:${store.name}], 商品数: ${offerIds.length}`);

    try {
        // 第一步：通过 offer_id 获取 product_id 映射关系
        const mappingBody = {
            filter: {
                offer_id: offerIds,
                visibility: "ALL"
            },
            limit: Math.min(offerIds.length, 1000),
            sort_dir: "ASC"
        };

        console.log('🖼️ 获取商品映射关系:', JSON.stringify(mappingBody, null, 2));
        
        const mappingResponse = await backendApiRequest<any>(
            store,
            'seller',
            '/v4/product/info/attributes',
            {
                method: 'POST',
                body: JSON.stringify(mappingBody),
            }
        );

        // 处理映射响应格式
        let mappingData: any[] = [];
        if (Array.isArray(mappingResponse)) {
            mappingData = mappingResponse;
        } else if (mappingResponse?.result && Array.isArray(mappingResponse.result)) {
            mappingData = mappingResponse.result;
        }

        // 构建 offer_id -> product_id 映射和收集 product_ids
        const offerToProductMap: Record<string, number> = {};
        const productIds: string[] = [];

        mappingData.forEach((product: any) => {
            if (product.offer_id && product.id) {
                offerToProductMap[product.offer_id] = product.id;
                productIds.push(product.id.toString());
            }
        });

        if (productIds.length === 0) {
            console.log('🖼️ 未找到有效的product_id映射');
            return {};
        }

        // 第二步：使用更简单的图片API获取图片信息
        const pictureBody = {
            product_id: productIds
        };

        console.log('🖼️ 获取商品图片请求:', JSON.stringify(pictureBody, null, 2));

        const pictureResponse = await backendApiRequest<{
            items: Array<{
                product_id: number;
                primary_photo: string[];
                photo: string[];
            }>
        }>(
            store,
            'seller',
            '/v2/product/pictures/info',
            {
                method: 'POST',
                body: JSON.stringify(pictureBody),
            }
        );

        console.log('🖼️ 图片API响应:', JSON.stringify(pictureResponse, null, 2));

        // 构建最终的 offer_id -> primary_image 映射
        const imageMap: Record<string, string> = {};

        if (pictureResponse?.items && Array.isArray(pictureResponse.items)) {
            pictureResponse.items.forEach(item => {
                // 找到对应的 offer_id
                const offerId = Object.keys(offerToProductMap).find(
                    oid => offerToProductMap[oid] === item.product_id
                );

                if (offerId && item.primary_photo && item.primary_photo.length > 0) {
                    imageMap[offerId] = item.primary_photo[0]; // 使用第一张主图
                    console.log(`🖼️ 获取商品图片: offer_id[${offerId}] -> product_id[${item.product_id}] -> ${item.primary_photo[0]}`);
                }
            });
        }

        console.log(`🖼️ 总计获取 ${Object.keys(imageMap).length} 个商品图片`);
        return imageMap;

    } catch (error) {
        console.error('获取商品图片失败:', error);
        return {};
    }
};

/**
 * 批量获取商品信息 - 使用IndexedDB缓存策略
 * 
 * 缓存策略：
 * 1. 首先检查IndexedDB缓存
 * 2. 缓存未命中时调用API
 * 3. 将商品信息缓存到IndexedDB
 * 4. 只保留图片相关的关键信息
 */
export const getBatchProductInfo = async (
    store: Store,
    offerIds: string[],
    forceRefresh = false
): Promise<Record<string, any>> => {
    if (offerIds.length === 0) {
        return {};
    }

    // 检查IndexedDB缓存
    if (!forceRefresh) {
        const cachedData = await orderCacheManager.getCachedProductInfo(store.id, offerIds);
        if (cachedData) {
            console.log(`📦 商品信息从缓存加载: 店铺[${store.id}:${store.name}], 商品数: ${Object.keys(cachedData).length}`);
            return cachedData;
        }
    }

    // 使用批量API调用，一次性获取所有商品信息
    const body = {
        filter: {
            offer_ids: offerIds, // 使用filter中的offer_ids
        },
        with: {
            price: true,
            stock_info: true,
            images: true,
        },
        limit: 1000,
        last_id: "",
    };

    try {
        console.log(`🔄 从API获取商品信息: 店铺[${store.id}:${store.name}], 商品数: ${offerIds.length}`);
        const response = await backendApiRequest<any>(
            store,
            'seller',
            '/v3/product/list', // 使用商品列表API
            {
                method: 'POST',
                body: JSON.stringify(body),
            }
        );

        // 将响应转换为以offer_id为键的映射
        const result: Record<string, any> = {};
        
        // 添加调试日志，了解API返回的数据结构
        console.log('getBatchProductInfo API 完整响应:', JSON.stringify(response, null, 2));
        console.log('响应类型:', typeof response, '是否有items:', !!response?.items);
        
        if (response?.items) {
            console.log(`找到 ${response.items.length} 个商品`);
            response.items.forEach((item: any, index: number) => {
                if (item.offer_id) {
                    result[item.offer_id] = item;
                    // 打印第一个商品的结构，了解图片字段位置
                    if (index === 0) {
                        console.log('第一个商品数据结构:', Object.keys(item));
                        console.log('图片相关字段:', {
                            images: item.images,
                            primary_image: item.primary_image,
                            main_image: item.main_image,
                            image_url: item.image_url,
                            media: item.media,
                            has_images: !!item.images,
                            images_length: item.images?.length || 0,
                            all_image_fields: Object.keys(item).filter(key => key.toLowerCase().includes('image') || key.toLowerCase().includes('media'))
                        });
                    }
                }
            });
        }

        // 缓存商品信息到IndexedDB
        if (Object.keys(result).length > 0) {
            await orderCacheManager.cacheProductInfo(store.id, offerIds, result);
            console.log(`📦 商品信息已缓存: 店铺[${store.id}:${store.name}], 商品数: ${Object.keys(result).length}`);
        }

        return result;
    } catch (error) {
        console.error('Failed to get batch product info:', error);
        return {};
    }
};

/**
 * 第三步：批量获取商品完整信息，包含created_at字段
 * 使用 /v3/product/info/list API 通过 product_id 获取包含创建时间的商品详细信息
 * @param store 店铺信息
 * @param productIds 商品product_id数组
 * @param onProgress 进度回调函数
 * @param forceRefresh 是否强制刷新缓存
 * @returns 包含created_at字段的商品详细信息数组
 */
export const getBatchProductInfoList = async (
    store: Store,
    productIds: number[],
    onProgress?: (loaded: number, total: number, detailedProducts: any[]) => void,
    forceRefresh = false
): Promise<any[]> => {
    if (productIds.length === 0) {
        return [];
    }

    const allDetailedProducts: any[] = [];
    const batchSize = 100; // 每批次处理100个商品
    
    for (let i = 0; i < productIds.length; i += batchSize) {
        const batch = productIds.slice(i, i + batchSize);
        
        const body = {
            product_id: batch, // 使用product_id数组
            limit: batchSize
        };

        try {
            console.log(`正在获取第${i + 1}-${Math.min(i + batchSize, productIds.length)}个商品的完整信息（包含created_at）...`);
            console.log('第三步API请求体:', JSON.stringify(body, null, 2));
            
            const response = await backendApiRequest<any>(
                store,
                'seller',
                '/v3/product/info/list', // 这个API包含created_at字段
                {
                    method: 'POST',
                    body: JSON.stringify(body),
                }
            );
            
            console.log('第三步API完整响应 (前500字符):', JSON.stringify(response, null, 2).substring(0, 500) + '...');
            console.log(`第三步API响应结构 - 类型: ${typeof response}, 是否为数组: ${Array.isArray(response)}`);
            
            // 处理响应格式
            let productsData: any[] = [];
            
            if (Array.isArray(response)) {
                // 直接是产品数组
                console.log('第三步响应是直接的产品数组');
                productsData = response;
            } else if (response?.result && Array.isArray(response.result)) {
                // 包含result字段的对象
                console.log('第三步响应包含result字段');
                productsData = response.result;
            } else if (response?.items && Array.isArray(response.items)) {
                // 包含items字段的对象
                console.log('第三步响应包含items字段');
                productsData = response.items;
            } else {
                console.log('第三步未知的响应格式:', typeof response, Object.keys(response || {}));
            }

            if (productsData.length > 0) {
                console.log(`第三步成功获取${productsData.length}个产品的完整信息`);
                console.log('第三步第一个产品的键:', Object.keys(productsData[0]));
                console.log('第三步第一个产品预览:', JSON.stringify(productsData[0], null, 2).substring(0, 400) + '...');
                
                // 检查created_at字段
                const firstProduct = productsData[0];
                if (firstProduct?.created_at) {
                    console.log('✅ 第三步API成功获取到created_at字段:', firstProduct.created_at);
                } else {
                    console.log('❌ 第三步API没有找到created_at字段，可用字段:', Object.keys(firstProduct || {}));
                }
                
                allDetailedProducts.push(...productsData);
                
                // 缓存每个商品的完整信息
                productsData.forEach((product: any) => {
                    if (product.id) {
                        const cacheKey = `ozon_product_info_list_${store.id}_${product.id}`;
                        setCache(cacheKey, product);
                    }
                });
            } else {
                console.log('第三步未能获取到有效的产品数据');
            }

            // 调用进度回调
            const currentProcessed = Math.min(i + batchSize, productIds.length);
            onProgress?.(currentProcessed, productIds.length, [...allDetailedProducts]);

        } catch (error) {
            console.error(`第三步API调用失败 batch ${i}-${i + batchSize}:`, error);
            // 即使失败也要调用进度回调
            const currentProcessed = Math.min(i + batchSize, productIds.length);
            onProgress?.(currentProcessed, productIds.length, [...allDetailedProducts]);
        }
    }

    return allDetailedProducts;
};

// --- 广告商品详情报表 API Methods ---

/**
 * 创建广告商品详情报表
 * @param store 店铺信息
 * @param dateFrom 开始日期 (YYYY-MM-DD)
 * @param dateTo 结束日期 (YYYY-MM-DD) 
 * @param entity 实体类型 (默认为 "product")
 * @param columns 需要的列 
 * @param groupBy 分组条件
 * @returns 报表ID
 */
export const createProductPerformanceReport = async (
    store: Store,
    dateFrom: string,
    dateTo: string,
    entity: string = "product",
    columns: string[] = ["date", "campaign_id", "product_id", "shows", "clicks", "ctr", "cpc", "expense"],
    groupBy: string[] = ["product_id"]
): Promise<string> => {
    const body = {
        entity,
        columns,
        dateFrom,
        dateTo,
        groupBy
    };

    console.log(`🔄 创建广告商品报表: 店铺[${store.id}:${store.name}], 日期: ${dateFrom} ~ ${dateTo}`);
    
    const response = await backendApiRequest<{ report_id: string }>(
        store, 
        'performance', 
        '/report/create', 
        { 
            method: 'POST',
            body: JSON.stringify(body)
        }
    );

    if (response && response.report_id) {
        console.log(`✅ 报表创建成功: reportId=${response.report_id}`);
        return response.report_id;
    } else {
        throw new Error('Failed to create product performance report.');
    }
};

/**
 * 查询报表状态
 * @param store 店铺信息  
 * @param reportId 报表ID
 * @returns 报表状态信息
 */
export const getReportStatus = async (
    store: Store,
    reportId: string
): Promise<{ status: string; file?: string }> => {
    const body = { report_id: reportId };

    const response = await backendApiRequest<{ status: string; file?: string }>(
        store,
        'performance', 
        '/report/info',
        {
            method: 'POST',
            body: JSON.stringify(body)
        }
    );

    console.log(`🔍 报表状态查询: reportId=${reportId}, status=${response.status}`);
    return response;
};

/**
 * 下载并解析报表CSV数据
 * @param store 店铺信息
 * @param fileUrl CSV文件下载地址
 * @returns 解析后的JSON数据数组
 */
export const downloadAndParseReport = async (
    store: Store,
    fileUrl: string
): Promise<any[]> => {
    console.log(`📥 下载并解析报表: ${fileUrl}`);
    
    // 通过后端代理下载CSV文件
    const response = await backendApiRequest<any>(
        store,
        'performance',
        `/report/download?url=${encodeURIComponent(fileUrl)}`,
        { method: 'GET' }
    );

    return response || [];
};

/**
 * 获取广告商品表现报表的完整流程
 * @param store 店铺信息
 * @param dateFrom 开始日期
 * @param dateTo 结束日期  
 * @returns 商品表现数据数组
 */
export const getProductPerformanceReport = async (
    store: Store,
    dateFrom: string,
    dateTo: string
): Promise<any[]> => {
    console.log(`🎯 开始获取广告商品表现报表: 店铺[${store.id}:${store.name}]`);
    
    try {
        // 1. 创建报表
        const reportId = await createProductPerformanceReport(store, dateFrom, dateTo);
        
        // 2. 轮询报表状态
        let fileUrl: string | null = null;
        let attempts = 0;
        const maxAttempts = 20;
        
        while (!fileUrl && attempts < maxAttempts) {
            attempts++;
            console.log(`⏳ 等待报表生成... (${attempts}/${maxAttempts})`);
            
            const status = await getReportStatus(store, reportId);
            
            if (status.status === 'ready' && status.file) {
                fileUrl = status.file;
                console.log(`✅ 报表已准备就绪: ${fileUrl}`);
            } else if (status.status === 'error') {
                throw new Error('Report generation failed');
            } else {
                // 等待3秒再检查
                await new Promise(resolve => setTimeout(resolve, 3000));
            }
        }
        
        if (!fileUrl) {
            throw new Error('Report generation timeout');
        }
        
        // 3. 下载并解析CSV
        const reportData = await downloadAndParseReport(store, fileUrl);
        
        console.log(`🎉 广告商品报表获取完成: ${reportData.length} 条记录`);
        return reportData;
        
    } catch (error) {
        console.error('❌ 获取广告商品报表失败:', error);
        throw error;
    }
};

// ===== 增强的商品管理API函数 =====

/**
 * 批量更新商品价格
 */
export const updateProductPrices = async (
    store: Store,
    priceUpdates: Array<{ product_id: number; price: string; old_price?: string; min_price?: string }>
): Promise<void> => {
    const body = {
        prices: priceUpdates.map(update => ({
            product_id: update.product_id,
            price: update.price,
            old_price: update.old_price || "0",
            min_price: update.min_price || "0"
        }))
    };

    await backendApiRequest(
        store,
        'seller',
        '/v1/product/import/prices',
        {
            method: 'POST',
            body: JSON.stringify(body)
        }
    );

    console.log(`✅ 批量更新价格成功: ${priceUpdates.length} 个商品`);
};

/**
 * 批量更新商品库存
 */
export const updateProductStocks = async (
    store: Store,
    stockUpdates: Array<{ product_id: number; stock: number; warehouse_id?: number }>
): Promise<void> => {
    const body = {
        stocks: stockUpdates.map(update => ({
            product_id: update.product_id,
            stock: update.stock,
            warehouse_id: update.warehouse_id || 1
        }))
    };

    await backendApiRequest(
        store,
        'seller',
        '/v2/products/stocks',
        {
            method: 'POST',
            body: JSON.stringify(body)
        }
    );

    console.log(`✅ 批量更新库存成功: ${stockUpdates.length} 个商品`);
};

/**
 * 归档商品
 */
export const archiveProduct = async (store: Store, productId: number): Promise<void> => {
    const body = {
        product_id: productId
    };

    await backendApiRequest(
        store,
        'seller',
        '/v1/product/archive',
        {
            method: 'POST',
            body: JSON.stringify(body)
        }
    );

    console.log(`✅ 商品归档成功: ${productId}`);
};

/**
 * 取消归档商品
 */
export const unarchiveProduct = async (store: Store, productId: number): Promise<void> => {
    const body = {
        product_id: productId
    };

    await backendApiRequest(
        store,
        'seller',
        '/v1/product/unarchive',
        {
            method: 'POST',
            body: JSON.stringify(body)
        }
    );

    console.log(`✅ 商品取消归档成功: ${productId}`);
};

/**
 * 上传商品图片
 */
export const uploadProductImages = async (
    store: Store,
    productId: number,
    imageUrls: string[]
): Promise<void> => {
    const body = {
        product_id: productId,
        images: imageUrls.map((url, index) => ({
            file_name: `image_${index + 1}.jpg`,
            url: url
        }))
    };

    await backendApiRequest(
        store,
        'seller',
        '/v1/product/pictures/import',
        {
            method: 'POST',
            body: JSON.stringify(body)
        }
    );

    console.log(`✅ 商品图片上传成功: ${productId}, ${imageUrls.length} 张图片`);
};

/**
 * 更新商品属性
 */
export const updateProductAttributes = async (
    store: Store,
    productId: number,
    attributes: ProductAttribute[]
): Promise<void> => {
    const body = {
        items: [{
            product_id: productId,
            attributes: attributes.map(attr => ({
                attribute_id: attr.attribute_id,
                complex_id: attr.complex_id || 0,
                values: [{
                    dictionary_value_id: attr.dictionary_value_id || 0,
                    value: attr.value
                }]
            }))
        }]
    };

    await backendApiRequest(
        store,
        'seller',
        '/v1/product/attributes/update',
        {
            method: 'POST',
            body: JSON.stringify(body)
        }
    );

    console.log(`✅ 商品属性更新成功: ${productId}`);
};

/**
 * 获取商品详细属性信息
 */
export const getProductDetailedAttributes = async (
    store: Store,
    productIds: number[],
    forceRefresh = false
): Promise<any[]> => {
    const cacheKey = `product_attributes_${store.id}_${productIds.join('_')}`;
    if (!forceRefresh) {
        const cached = getCache<any[]>(cacheKey);
        if (cached) return cached;
    }

    const body = {
        filter: {
            product_id: productIds,
            visibility: "ALL"
        },
        limit: productIds.length,
        last_id: ""
    };

    const response = await backendApiRequest<{ result: any[] }>(
        store,
        'seller',
        '/v3/products/info/attributes',
        {
            method: 'POST',
            body: JSON.stringify(body)
        }
    );

    if (response?.result) {
        setCache(cacheKey, response.result);
        return response.result;
    }

    return [];
};

/**
 * 获取商品库存详细信息（包括各仓库库存）
 */
export const getProductDetailedStocks = async (
    store: Store,
    productIds: number[],
    forceRefresh = false
): Promise<any[]> => {
    const cacheKey = `product_detailed_stocks_${store.id}_${productIds.join('_')}`;
    if (!forceRefresh) {
        const cached = getCache<any[]>(cacheKey);
        if (cached) return cached;
    }

    const body = {
        filter: {
            product_id: productIds,
            visibility: "ALL"
        },
        limit: productIds.length
    };

    const response = await backendApiRequest<{ result: any[] }>(
        store,
        'seller',
        '/v4/product/info/stocks',
        {
            method: 'POST',
            body: JSON.stringify(body)
        }
    );

    if (response?.result) {
        setCache(cacheKey, response.result);
        return response.result;
    }

    return [];
};

/**
 * 获取商品价格详细信息
 */
export const getProductDetailedPrices = async (
    store: Store,
    productIds: number[],
    forceRefresh = false
): Promise<any[]> => {
    const cacheKey = `product_detailed_prices_${store.id}_${productIds.join('_')}`;
    if (!forceRefresh) {
        const cached = getCache<any[]>(cacheKey);
        if (cached) return cached;
    }

    const body = {
        filter: {
            product_id: productIds,
            visibility: "ALL"
        },
        limit: productIds.length,
        last_id: ""
    };

    const response = await backendApiRequest<{ result: any[] }>(
        store,
        'seller',
        '/v5/product/info/prices',
        {
            method: 'POST',
            body: JSON.stringify(body)
        }
    );

    if (response?.result) {
        setCache(cacheKey, response.result);
        return response.result;
    }

    return [];
};

/**
 * 批量删除商品（仅限未通过审核的商品）
 */
export const deleteProducts = async (
    store: Store,
    productIds: number[]
): Promise<void> => {
    const body = {
        products: productIds.map(id => ({ product_id: id }))
    };

    await backendApiRequest(
        store,
        'seller',
        '/v2/products/delete',
        {
            method: 'POST',
            body: JSON.stringify(body)
        }
    );

    console.log(`✅ 批量删除商品成功: ${productIds.length} 个商品`);
};

/**
 * 获取商品分析数据
 */
export const getProductAnalytics = async (
    store: Store,
    productIds: number[],
    dateFrom: string,
    dateTo: string,
    metrics: string[] = ['hits_view', 'hits_view_search', 'hits_view_pdp', 'hits_tocart', 'hits_tocart_search', 'hits_tocart_pdp', 'session_view', 'session_view_search', 'session_view_pdp', 'session_tocart', 'session_tocart_search', 'session_tocart_pdp', 'conv_tocart', 'conv_tocart_search', 'conv_tocart_pdp', 'revenue', 'ordered_units']
): Promise<any[]> => {
    const body = {
        date_from: dateFrom,
        date_to: dateTo,
        metrics: metrics,
        dimension: ["sku"],
        filters: [{
            key: "sku",
            op: "IN",
            value: productIds.map(id => id.toString())
        }],
        sort: [{
            key: "hits_view",
            order: "DESC"
        }],
        limit: productIds.length
    };

    const response = await backendApiRequest<{ result: { data: any[] } }>(
        store,
        'seller',
        '/v1/analytics/data',
        {
            method: 'POST',
            body: JSON.stringify(body)
        }
    );

    return response?.result?.data || [];
};

/**
 * 获取可用的促销活动候选商品
 */
export const getPromoCandidates = async (
    store: Store,
    actionId: number,
    forceRefresh = false
): Promise<ApiProduct[]> => {
    const cacheKey = `promo_candidates_${store.id}_${actionId}`;
    if (!forceRefresh) {
        const cached = getCache<ApiProduct[]>(cacheKey);
        if (cached) return cached;
    }

    const body = {
        action_id: actionId
    };

    const response = await backendApiRequest<{ result: ApiProduct[] }>(
        store,
        'seller',
        '/v1/actions/candidates',
        {
            method: 'POST',
            body: JSON.stringify(body)
        }
    );

    if (response?.result) {
        setCache(cacheKey, response.result);
        return response.result;
    }

    return [];
};

// --- Category API Methods ---

/**
 * 获取类目树 - 使用后端代理API
 * @param store 店铺信息
 * @param forceRefresh 是否强制刷新缓存
 * @returns 类目树列表
 */
export const getCategoryTree = async (store: Store, forceRefresh = false): Promise<any[]> => {
    const cacheKey = `ozon_category_tree_${store.id}`;
    if (!forceRefresh) {
        const cachedData = getCache<any[]>(cacheKey);
        if (cachedData) {
            console.log('🏷️ 使用缓存的类目树数据:', { 数量: cachedData.length });
            return cachedData;
        }
    }

    try {
        console.log('🏷️ 开始获取类目树数据，店铺:', store.name);
        // 通过通用后端代理直连 OZON Seller API，避免依赖可能不可用的专用端点
        const response = await backendApiRequest<any>(
            store,
            'seller',
            '/v1/description-category/tree',
            {
                method: 'POST',
                body: JSON.stringify({})
            }
        );

        // 后端通用代理会将 data.result 或 data 统一返回，这里同时兼容数组/对象两种格式
        const categories: any[] = Array.isArray(response)
            ? response
            : (response?.result || []);

        if (!Array.isArray(categories) || categories.length === 0) {
            console.warn('⚠️ 类目树数据为空');
            return [];
        }

        console.log('🏷️ 类目树获取成功:', {
            类目数量: categories.length,
            前3个类目: categories.slice(0, 3).map(c => ({
                description_category_id: c.description_category_id,
                category_name: c.category_name,
                type_id: c.type_id,
                type_name: c.type_name,
                hasChildren: !!c.children
            }))
        });

        setCache(cacheKey, categories);
        return categories;
    } catch (error) {
        console.error('❌ 获取类目树失败:', {
            error: error.message,
            stack: error.stack,
            store: store.name
        });
        
        // 如果是网络错误或API错误，返回空数组而不是抛出异常
        // 这样不会阻断整个商品加载流程
        return [];
    }
};

/**
 * 创建类目ID到名称的映射 - 处理OZON API格式
 * @param categoryTree 类目树
 * @returns 类目ID到名称的映射
 */
export const createCategoryIdToNameMap = (categoryTree: any[]): Map<number, string> => {
    const map = new Map<number, string>();
    
    if (!Array.isArray(categoryTree) || categoryTree.length === 0) {
        console.warn('⚠️ 类目树数据为空或格式错误，无法创建映射');
        return map;
    }
    
    const traverse = (categories: any[], parentPath = '') => {
        categories.forEach(category => {
            if (category && typeof category === 'object') {
                // 处理description_category_id映射
                if (category.description_category_id && category.category_name) {
                    const fullPath = parentPath ? `${parentPath} > ${category.category_name}` : category.category_name;
                    map.set(category.description_category_id, fullPath);
                }
                
                // 处理type_id映射（更精确的类目）
                if (category.type_id && category.type_name) {
                    const typePath = parentPath ? `${parentPath} > ${category.type_name}` : category.type_name;
                    map.set(category.type_id, typePath);
                }
                
                // 递归处理子类目
                if (category.children && Array.isArray(category.children)) {
                    const currentPath = category.category_name || category.type_name || '';
                    const newParentPath = parentPath ? `${parentPath} > ${currentPath}` : currentPath;
                    traverse(category.children, newParentPath);
                }
            }
        });
    };
    
    try {
        traverse(categoryTree);
        
        console.log('🏷️ 类目ID映射创建完成:', {
            映射条目总数: map.size,
            前10个映射: Array.from(map.entries()).slice(0, 10).map(([id, name]) => ({ id, name }))
        });
        
        if (map.size === 0) {
            console.warn('⚠️ 警告：类目映射为空，可能是类目数据格式有问题');
        }
        
    } catch (error) {
        console.error('❌ 创建类目映射失败:', error);
    }
    
    return map;
};
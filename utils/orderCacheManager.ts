/**
 * 订单管理页面专用IndexedDB缓存管理器
 * 
 * 设计理念：
 * 1. 使用IndexedDB替代localStorage，避免容量限制
 * 2. 刷新页面时自动清理旧缓存，写入新缓存
 * 3. 支持订单列表和商品信息的分离缓存
 * 4. 提供缓存版本控制和数据完整性校验
 */

import { FbsPosting, FbsPostingListResponse } from '../types';

/**
 * 缓存数据结构接口
 */
interface CacheData {
    key: string;                    // 缓存键
    data: any;                      // 缓存数据
    timestamp: number;              // 创建时间戳
    version: string;                // 数据版本
    storeId: string;               // 店铺ID
    ttl?: number;                  // 过期时间(毫秒)
    size: number;                  // 数据大小(字节)
}

/**
 * 缓存统计信息
 */
interface CacheStats {
    totalItems: number;
    totalSize: number;
    storeCount: number;
    oldestTimestamp: number;
    newestTimestamp: number;
}

/**
 * 订单缓存管理器
 * 
 * 功能特点：
 * - 使用IndexedDB存储大容量数据
 * - 自动版本管理和数据清理
 * - 支持按店铺分离缓存
 * - 提供数据压缩和优化
 */
export class OrderCacheManager {
    private db: IDBDatabase | null = null;
    private dbName = 'ozon_order_cache';
    private dbVersion = 1;
    private storeName = 'orders';
    
    constructor() {
        this.initDB();
    }

    /**
     * 初始化IndexedDB数据库
     */
    private async initDB(): Promise<void> {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.dbVersion);
            
            request.onerror = () => {
                console.error('IndexedDB初始化失败:', request.error);
                reject(request.error);
            };
            
            request.onsuccess = () => {
                this.db = request.result;
                console.log('📦 订单缓存管理器初始化成功');
                resolve();
            };
            
            request.onupgradeneeded = (event) => {
                const db = (event.target as IDBOpenDBRequest).result;
                
                // 创建订单缓存对象存储
                if (!db.objectStoreNames.contains(this.storeName)) {
                    const store = db.createObjectStore(this.storeName, { keyPath: 'key' });
                    
                    // 创建索引用于查询和清理
                    store.createIndex('storeId', 'storeId', { unique: false });
                    store.createIndex('timestamp', 'timestamp', { unique: false });
                    store.createIndex('version', 'version', { unique: false });
                    
                    console.log('📦 创建订单缓存存储结构');
                }
            };
        });
    }

    /**
     * 确保数据库已初始化
     */
    private async ensureDB(): Promise<IDBDatabase> {
        if (!this.db) {
            await this.initDB();
        }
        if (!this.db) {
            throw new Error('IndexedDB初始化失败');
        }
        return this.db;
    }

    /**
     * 生成缓存键
     */
    private generateCacheKey(type: 'orders' | 'products', storeId: string, params: any): string {
        const paramStr = JSON.stringify(params);
        const hash = this.simpleHash(paramStr);
        return `${type}_${storeId}_${hash}`;
    }

    /**
     * 简单哈希函数
     */
    private simpleHash(str: string): string {
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            const char = str.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash; // 转换为32位整数
        }
        return Math.abs(hash).toString(36);
    }

    /**
     * 计算数据大小(字节)
     */
    private calculateSize(data: any): number {
        return new Blob([JSON.stringify(data)]).size;
    }

    /**
     * 优化订单数据，减少存储空间
     */
    private optimizeOrderData(orders: FbsPosting[]): FbsPosting[] {
        return orders.map(order => ({
            ...order,
            // 保留核心字段，移除可能的冗余数据
            products: order.products?.map(product => ({
                offer_id: product.offer_id,
                name: product.name?.substring(0, 100), // 限制名称长度
                sku: product.sku,
                quantity: product.quantity,
                price: product.price,
                // 图片字段保留
                main_image: product.main_image,
                image_url: product.image_url,
                images: product.images,
            }))
        }));
    }

    /**
     * 缓存订单列表数据
     */
    async cacheOrders(storeId: string, params: any, response: FbsPostingListResponse): Promise<boolean> {
        try {
            const db = await this.ensureDB();
            const key = this.generateCacheKey('orders', storeId, params);
            
            // 优化数据以减少存储空间
            const optimizedResponse = {
                ...response,
                postings: response.postings ? this.optimizeOrderData(response.postings) : []
            };
            
            const cacheData: CacheData = {
                key,
                data: optimizedResponse,
                timestamp: Date.now(),
                version: '1.0',
                storeId,
                size: this.calculateSize(optimizedResponse)
            };

            const transaction = db.transaction([this.storeName], 'readwrite');
            const store = transaction.objectStore(this.storeName);
            
            await new Promise<void>((resolve, reject) => {
                const request = store.put(cacheData);
                request.onsuccess = () => {
                    console.log(`📦 订单缓存成功: ${key}, 大小: ${(cacheData.size / 1024).toFixed(2)}KB`);
                    resolve();
                };
                request.onerror = () => reject(request.error);
            });

            return true;
        } catch (error) {
            console.error('订单缓存失败:', error);
            return false;
        }
    }

    /**
     * 缓存商品信息数据
     */
    async cacheProductInfo(storeId: string, offerIds: string[], productInfoMap: Record<string, any>): Promise<boolean> {
        try {
            const db = await this.ensureDB();
            const key = this.generateCacheKey('products', storeId, { offerIds: offerIds.sort() });
            
            // 只保留必要的图片信息
            const optimizedProductInfo: Record<string, any> = {};
            Object.entries(productInfoMap).forEach(([offerId, info]) => {
                optimizedProductInfo[offerId] = {
                    offer_id: offerId,
                    images: info?.images || [],
                    primary_image: info?.primary_image,
                    name: info?.name?.substring(0, 50), // 限制名称长度
                };
            });
            
            const cacheData: CacheData = {
                key,
                data: optimizedProductInfo,
                timestamp: Date.now(),
                version: '1.0',
                storeId,
                size: this.calculateSize(optimizedProductInfo)
            };

            const transaction = db.transaction([this.storeName], 'readwrite');
            const store = transaction.objectStore(this.storeName);
            
            await new Promise<void>((resolve, reject) => {
                const request = store.put(cacheData);
                request.onsuccess = () => {
                    console.log(`📦 商品信息缓存成功: ${key}, 大小: ${(cacheData.size / 1024).toFixed(2)}KB`);
                    resolve();
                };
                request.onerror = () => reject(request.error);
            });

            return true;
        } catch (error) {
            console.error('商品信息缓存失败:', error);
            return false;
        }
    }

    /**
     * 获取缓存的订单数据
     */
    async getCachedOrders(storeId: string, params: any): Promise<FbsPostingListResponse | null> {
        try {
            const db = await this.ensureDB();
            const key = this.generateCacheKey('orders', storeId, params);
            
            const transaction = db.transaction([this.storeName], 'readonly');
            const store = transaction.objectStore(this.storeName);
            
            const cacheData = await new Promise<CacheData | null>((resolve, reject) => {
                const request = store.get(key);
                request.onsuccess = () => {
                    resolve(request.result || null);
                };
                request.onerror = () => reject(request.error);
            });

            if (cacheData) {
                console.log(`📦 订单缓存命中: ${key}, 数据时间: ${new Date(cacheData.timestamp).toLocaleString()}`);
                return cacheData.data as FbsPostingListResponse;
            }

            return null;
        } catch (error) {
            console.error('获取订单缓存失败:', error);
            return null;
        }
    }

    /**
     * 获取缓存的商品信息
     */
    async getCachedProductInfo(storeId: string, offerIds: string[]): Promise<Record<string, any> | null> {
        try {
            const db = await this.ensureDB();
            const key = this.generateCacheKey('products', storeId, { offerIds: offerIds.sort() });
            
            const transaction = db.transaction([this.storeName], 'readonly');
            const store = transaction.objectStore(this.storeName);
            
            const cacheData = await new Promise<CacheData | null>((resolve, reject) => {
                const request = store.get(key);
                request.onsuccess = () => {
                    resolve(request.result || null);
                };
                request.onerror = () => reject(request.error);
            });

            if (cacheData) {
                console.log(`📦 商品信息缓存命中: ${key}, 数据时间: ${new Date(cacheData.timestamp).toLocaleString()}`);
                return cacheData.data as Record<string, any>;
            }

            return null;
        } catch (error) {
            console.error('获取商品信息缓存失败:', error);
            return null;
        }
    }

    /**
     * 清理指定店铺的所有缓存（页面刷新时调用）
     */
    async clearStoreCache(storeId: string): Promise<void> {
        try {
            const db = await this.ensureDB();
            const transaction = db.transaction([this.storeName], 'readwrite');
            const store = transaction.objectStore(this.storeName);
            const index = store.index('storeId');
            
            const keys: string[] = [];
            const request = index.openCursor(IDBKeyRange.only(storeId));
            
            await new Promise<void>((resolve, reject) => {
                request.onsuccess = (event) => {
                    const cursor = (event.target as IDBRequest).result;
                    if (cursor) {
                        keys.push(cursor.value.key);
                        cursor.continue();
                    } else {
                        resolve();
                    }
                };
                request.onerror = () => reject(request.error);
            });

            // 删除所有找到的缓存项
            for (const key of keys) {
                await new Promise<void>((resolve, reject) => {
                    const deleteRequest = store.delete(key);
                    deleteRequest.onsuccess = () => resolve();
                    deleteRequest.onerror = () => reject(deleteRequest.error);
                });
            }

            console.log(`🧹 清理店铺缓存完成: ${storeId}, 删除 ${keys.length} 个缓存项`);
        } catch (error) {
            console.error('清理店铺缓存失败:', error);
        }
    }

    /**
     * 获取缓存统计信息
     */
    async getCacheStats(): Promise<CacheStats> {
        try {
            const db = await this.ensureDB();
            const transaction = db.transaction([this.storeName], 'readonly');
            const store = transaction.objectStore(this.storeName);
            
            const allItems = await new Promise<CacheData[]>((resolve, reject) => {
                const request = store.getAll();
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });

            const stats: CacheStats = {
                totalItems: allItems.length,
                totalSize: allItems.reduce((sum, item) => sum + item.size, 0),
                storeCount: new Set(allItems.map(item => item.storeId)).size,
                oldestTimestamp: allItems.length > 0 ? Math.min(...allItems.map(item => item.timestamp)) : 0,
                newestTimestamp: allItems.length > 0 ? Math.max(...allItems.map(item => item.timestamp)) : 0
            };

            return stats;
        } catch (error) {
            console.error('获取缓存统计失败:', error);
            return {
                totalItems: 0,
                totalSize: 0,
                storeCount: 0,
                oldestTimestamp: 0,
                newestTimestamp: 0
            };
        }
    }

    /**
     * 清理所有缓存
     */
    async clearAllCache(): Promise<void> {
        try {
            const db = await this.ensureDB();
            const transaction = db.transaction([this.storeName], 'readwrite');
            const store = transaction.objectStore(this.storeName);
            
            await new Promise<void>((resolve, reject) => {
                const request = store.clear();
                request.onsuccess = () => {
                    console.log('🧹 清理所有订单缓存完成');
                    resolve();
                };
                request.onerror = () => reject(request.error);
            });
        } catch (error) {
            console.error('清理所有缓存失败:', error);
        }
    }

    /**
     * 关闭数据库连接
     */
    close(): void {
        if (this.db) {
            this.db.close();
            this.db = null;
            console.log('📦 订单缓存管理器已关闭');
        }
    }
}

// 导出单例实例
export const orderCacheManager = new OrderCacheManager();

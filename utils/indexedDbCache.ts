// IndexedDB 大容量缓存解决方案
export interface CacheMetadata {
    key: string;
    timestamp: number;
    size: number;
    ttl: number; // 生存时间(毫秒)
}

export interface ProductCacheData {
    products: any[];
    metadata: CacheMetadata;
    storeId: string;
    totalCount: number;
}

class IndexedDBCache {
    private dbName = 'ozon_erp_cache';
    private version = 1;
    private db: IDBDatabase | null = null;

    async init(): Promise<void> {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.version);

            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                this.db = request.result;
                resolve();
            };

            request.onupgradeneeded = (event) => {
                const db = (event.target as IDBOpenDBRequest).result;
                
                // 商品数据存储
                if (!db.objectStoreNames.contains('products')) {
                    const productStore = db.createObjectStore('products', { keyPath: 'storeId' });
                    productStore.createIndex('timestamp', 'metadata.timestamp', { unique: false });
                }

                // 商品属性存储
                if (!db.objectStoreNames.contains('attributes')) {
                    const attrStore = db.createObjectStore('attributes', { keyPath: 'productId' });
                }

                // 缓存元数据
                if (!db.objectStoreNames.contains('metadata')) {
                    db.createObjectStore('metadata', { keyPath: 'key' });
                }
            };
        });
    }

    // 缓存完整商品数据（永不过期）
    async cacheProducts(storeId: string, products: any[], ttl: number = Infinity): Promise<boolean> {
        if (!this.db) await this.init();

        try {
            const transaction = this.db!.transaction(['products'], 'readwrite');
            const store = transaction.objectStore('products');

            const cacheData: ProductCacheData = {
                storeId,
                products,
                totalCount: products.length,
                metadata: {
                    key: `products_${storeId}`,
                    timestamp: Date.now(),
                    size: JSON.stringify(products).length,
                    ttl
                }
            };

            await new Promise<void>((resolve, reject) => {
                const request = store.put(cacheData);
                request.onsuccess = () => resolve();
                request.onerror = () => reject(request.error);
            });

            console.log(`IndexedDB缓存成功: ${products.length}个商品, ${(cacheData.metadata.size / 1024).toFixed(2)}KB`);
            return true;

        } catch (error) {
            console.error('IndexedDB缓存失败:', error);
            return false;
        }
    }

    // 读取缓存的商品数据
    async getCachedProducts(storeId: string): Promise<any[] | null> {
        if (!this.db) await this.init();

        try {
            const transaction = this.db!.transaction(['products'], 'readonly');
            const store = transaction.objectStore('products');

            const cacheData = await new Promise<ProductCacheData | null>((resolve, reject) => {
                const request = store.get(storeId);
                request.onsuccess = () => resolve(request.result || null);
                request.onerror = () => reject(request.error);
            });

            if (!cacheData) return null;

            // 检查是否过期（永不过期，除非手动清除）
            if (cacheData.metadata.ttl !== Infinity && Date.now() - cacheData.metadata.timestamp > cacheData.metadata.ttl) {
                await this.deleteCachedProducts(storeId);
                return null;
            }

            console.log(`从IndexedDB读取缓存: ${cacheData.products.length}个商品`);
            return cacheData.products;

        } catch (error) {
            console.error('IndexedDB读取失败:', error);
            return null;
        }
    }

    // 删除缓存
    async deleteCachedProducts(storeId: string): Promise<void> {
        if (!this.db) await this.init();

        const transaction = this.db!.transaction(['products'], 'readwrite');
        const store = transaction.objectStore('products');
        
        await new Promise<void>((resolve, reject) => {
            const request = store.delete(storeId);
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    }

    // 获取缓存统计信息
    async getCacheStats(): Promise<{ totalStores: number; totalSize: number; stores: any[] }> {
        if (!this.db) await this.init();

        const transaction = this.db!.transaction(['products'], 'readonly');
        const store = transaction.objectStore('products');

        return new Promise((resolve, reject) => {
            const request = store.getAll();
            request.onsuccess = () => {
                const allCaches = request.result;
                const stats = {
                    totalStores: allCaches.length,
                    totalSize: allCaches.reduce((sum, cache) => sum + cache.metadata.size, 0),
                    stores: allCaches.map(cache => ({
                        storeId: cache.storeId,
                        productCount: cache.totalCount,
                        size: `${(cache.metadata.size / 1024).toFixed(2)}KB`,
                        timestamp: new Date(cache.metadata.timestamp).toLocaleString(),
                        age: `${Math.floor((Date.now() - cache.metadata.timestamp) / 1000)}秒前`
                    }))
                };
                resolve(stats);
            };
            request.onerror = () => reject(request.error);
        });
    }

    // 清空所有缓存
    async clearAllCache(): Promise<void> {
        if (!this.db) await this.init();

        const transaction = this.db!.transaction(['products', 'attributes', 'metadata'], 'readwrite');
        
        await Promise.all([
            new Promise<void>((resolve) => {
                const request = transaction.objectStore('products').clear();
                request.onsuccess = () => resolve();
            }),
            new Promise<void>((resolve) => {
                const request = transaction.objectStore('attributes').clear();
                request.onsuccess = () => resolve();
            }),
            new Promise<void>((resolve) => {
                const request = transaction.objectStore('metadata').clear();
                request.onsuccess = () => resolve();
            })
        ]);

        console.log('IndexedDB缓存已清空');
    }
}

// 导出单例实例
export const indexedDBCache = new IndexedDBCache();

// 混合缓存策略：IndexedDB + localStorage
export class HybridCacheManager {
    private indexedDB = indexedDBCache;
    private storeId: string;

    constructor(storeId: string) {
        this.storeId = storeId;
    }

    async cacheProducts(products: any[]): Promise<void> {
        // 策略1: IndexedDB缓存完整数据
        await this.indexedDB.cacheProducts(this.storeId, products);

        // 策略2: localStorage缓存热点数据(前100个)
        try {
            const hotProducts = products.slice(0, 100).map(product => ({
                id: product.id,
                name: product.name?.substring(0, 50),
                offer_id: product.offer_id,
                sku: product.sku,
                created_at: product.created_at,
                primary_image: product.primary_image
            }));

            const hotCacheData = {
                data: hotProducts,
                timestamp: Date.now(),
                source: 'hot_cache'
            };

            localStorage.setItem(`ozon_hot_products_${this.storeId}`, JSON.stringify(hotCacheData));
            console.log('热点数据缓存到localStorage:', hotProducts.length);

        } catch (error) {
            console.warn('localStorage热点缓存失败，但IndexedDB缓存成功');
        }
    }

    async getProducts(): Promise<any[] | null> {
        // 首先尝试从IndexedDB获取完整数据
        try {
            const fullProducts = await this.indexedDB.getCachedProducts(this.storeId);
            if (fullProducts) {
                console.log('从IndexedDB获取完整数据:', fullProducts.length);
                return fullProducts;
            }
        } catch (error) {
            console.warn('IndexedDB读取失败，尝试localStorage');
        }

        // 回退到localStorage热点数据（永不过期）
        try {
            const hotCache = localStorage.getItem(`ozon_hot_products_${this.storeId}`);
            if (hotCache) {
                const parsed = JSON.parse(hotCache);
                // 移除过期检查，永久有效
                console.log('从localStorage获取热点数据:', parsed.data.length);
                return parsed.data;
            }
        } catch (error) {
            console.warn('localStorage读取也失败');
        }

        return null;
    }

    async clearCache(): Promise<void> {
        await this.indexedDB.deleteCachedProducts(this.storeId);
        try {
            localStorage.removeItem(`ozon_hot_products_${this.storeId}`);
        } catch (e) {}
    }

    async getCacheStats() {
        return await this.indexedDB.getCacheStats();
    }
}

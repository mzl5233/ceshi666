// 优化的缓存策略
export interface CacheConfig {
    localStorageLimit: number; // KB
    pageSize: number; // 每页商品数量
    maxPages: number; // 最大缓存页数
}

export const CACHE_CONFIG: CacheConfig = {
    localStorageLimit: 50, // 50KB 限制
    pageSize: 100, // 每页100个商品
    maxPages: 5 // 最多缓存5页
};

export interface ProductPage {
    page: number;
    products: any[];
    timestamp: number;
    size: number; // KB
}

export class OptimizedCacheManager {
    private storeId: string;
    
    constructor(storeId: string) {
        this.storeId = storeId;
    }

    // 分页缓存商品数据
    cacheProductPage(page: number, products: any[]): boolean {
        try {
            const optimizedProducts = this.optimizeProducts(products);
            const pageData: ProductPage = {
                page,
                products: optimizedProducts,
                timestamp: Date.now(),
                size: 0
            };

            const cacheString = JSON.stringify(pageData);
            pageData.size = Math.round(cacheString.length / 1024);

            // 检查是否超出单页限制
            if (pageData.size > CACHE_CONFIG.localStorageLimit / CACHE_CONFIG.maxPages) {
                console.warn(`第${page}页数据过大 (${pageData.size}KB)，尝试进一步优化`);
                const ultraOptimized = this.ultraOptimizeProducts(products);
                const ultraPageData = { ...pageData, products: ultraOptimized };
                const ultraCacheString = JSON.stringify(ultraPageData);
                
                localStorage.setItem(`ozon_products_page_${page}_${this.storeId}`, ultraCacheString);
                return true;
            }

            localStorage.setItem(`ozon_products_page_${page}_${this.storeId}`, cacheString);
            console.log(`缓存第${page}页成功: ${pageData.size}KB, ${products.length}个商品`);
            return true;

        } catch (error) {
            if (error.name === 'QuotaExceededError') {
                console.warn(`第${page}页缓存失败，尝试清理旧缓存`);
                this.cleanOldPages();
                return false;
            }
            throw error;
        }
    }

    // 获取缓存页
    getCachedPage(page: number): any[] | null {
        try {
            const cached = localStorage.getItem(`ozon_products_page_${page}_${this.storeId}`);
            if (!cached) return null;

            const pageData: ProductPage = JSON.parse(cached);
            
            // 检查缓存是否过期（5分钟）
            if (Date.now() - pageData.timestamp > 5 * 60 * 1000) {
                localStorage.removeItem(`ozon_products_page_${page}_${this.storeId}`);
                return null;
            }

            return pageData.products;
        } catch (error) {
            console.error(`读取第${page}页缓存失败:`, error);
            return null;
        }
    }

    // 优化产品数据
    private optimizeProducts(products: any[]): any[] {
        return products.map(product => ({
            id: product.id,
            name: product.name?.substring(0, 50), // 限制名称长度
            offer_id: product.offer_id,
            sku: product.sku,
            primary_image: product.primary_image,
            created_at: product.created_at,
            categoryName: product.categoryName
        }));
    }

    // 超级优化：只保留最核心信息
    private ultraOptimizeProducts(products: any[]): any[] {
        return products.map(product => ({
            id: product.id,
            name: product.name?.substring(0, 30),
            offer_id: product.offer_id,
            sku: product.sku,
            created_at: product.created_at
        }));
    }

    // 清理旧页面
    private cleanOldPages(): void {
        for (let i = CACHE_CONFIG.maxPages; i <= 10; i++) {
            try {
                localStorage.removeItem(`ozon_products_page_${i}_${this.storeId}`);
            } catch (e) {}
        }
    }

    // 获取所有缓存页
    getAllCachedProducts(): any[] {
        const allProducts: any[] = [];
        
        for (let page = 1; page <= CACHE_CONFIG.maxPages; page++) {
            const pageProducts = this.getCachedPage(page);
            if (pageProducts) {
                allProducts.push(...pageProducts);
            }
        }
        
        return allProducts;
    }

    // 清空所有缓存
    clearAllCache(): void {
        for (let page = 1; page <= 10; page++) {
            try {
                localStorage.removeItem(`ozon_products_page_${page}_${this.storeId}`);
            } catch (e) {}
        }
        
        // 清理旧的缓存键
        const oldKeys = [
            `ozon_products_${this.storeId}`,
            `ozon_products_paginated_${this.storeId}`,
            `ozon_final_products_${this.storeId}`
        ];
        
        oldKeys.forEach(key => {
            try {
                localStorage.removeItem(key);
            } catch (e) {}
        });
    }
}

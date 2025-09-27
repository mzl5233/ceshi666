/**
 * 商品图片缓存管理器
 * 提供图片URL的内存缓存和IndexedDB持久化缓存
 */

interface ImageCacheEntry {
  url: string;
  timestamp: number;
  storeId: string;
}

class ProductImageCacheManager {
  private memoryCache = new Map<string, ImageCacheEntry>();
  private readonly CACHE_NAME = 'productImages';
  private readonly CACHE_VERSION = 1;
  private readonly CACHE_TTL = 24 * 60 * 60 * 1000; // 24小时
  private db: IDBDatabase | null = null;

  async init(): Promise<void> {
    if (this.db) return;

    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.CACHE_NAME, this.CACHE_VERSION);
      
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        this.db = request.result;
        resolve();
      };
      
      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains('images')) {
          const store = db.createObjectStore('images', { keyPath: 'key' });
          store.createIndex('storeId', 'storeId', { unique: false });
          store.createIndex('timestamp', 'timestamp', { unique: false });
        }
      };
    });
  }

  private getCacheKey(identifier: string, storeId: string): string {
    return `${storeId}:${identifier}`;
  }

  /**
   * 获取缓存的图片URL
   */
  async getImage(identifier: string, storeId: string): Promise<string | null> {
    const key = this.getCacheKey(identifier, storeId);
    
    // 先查内存缓存
    const memoryEntry = this.memoryCache.get(key);
    if (memoryEntry && this.isValidCache(memoryEntry)) {
      return memoryEntry.url;
    }

    // 查IndexedDB缓存
    try {
      await this.init();
      if (!this.db) return null;

      return new Promise((resolve) => {
        const transaction = this.db!.transaction(['images'], 'readonly');
        const store = transaction.objectStore('images');
        const request = store.get(key);
        
        request.onsuccess = () => {
          const result = request.result;
          if (result && this.isValidCache(result)) {
            // 加载到内存缓存
            this.memoryCache.set(key, result);
            resolve(result.url);
          } else {
            resolve(null);
          }
        };
        
        request.onerror = () => resolve(null);
      });
    } catch (error) {
      console.warn('获取图片缓存失败:', error);
      return null;
    }
  }

  /**
   * 设置图片缓存
   */
  async setImage(identifier: string, storeId: string, url: string): Promise<void> {
    const key = this.getCacheKey(identifier, storeId);
    const entry: ImageCacheEntry = {
      url,
      timestamp: Date.now(),
      storeId
    };

    // 设置内存缓存
    this.memoryCache.set(key, entry);

    // 设置IndexedDB缓存
    try {
      await this.init();
      if (!this.db) return;

      const transaction = this.db.transaction(['images'], 'readwrite');
      const store = transaction.objectStore('images');
      await new Promise<void>((resolve, reject) => {
        const request = store.put({ key, ...entry });
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    } catch (error) {
      console.warn('设置图片缓存失败:', error);
    }
  }

  /**
   * 批量设置图片缓存
   */
  async setBatchImages(imageMap: Record<string, string>, storeId: string): Promise<void> {
    const promises = Object.entries(imageMap).map(([identifier, url]) =>
      this.setImage(identifier, storeId, url)
    );
    await Promise.allSettled(promises);
  }

  /**
   * 检查缓存是否有效
   */
  private isValidCache(entry: ImageCacheEntry): boolean {
    return Date.now() - entry.timestamp < this.CACHE_TTL;
  }

  /**
   * 清理过期缓存
   */
  async clearExpired(): Promise<void> {
    // 清理内存缓存
    for (const [key, entry] of this.memoryCache.entries()) {
      if (!this.isValidCache(entry)) {
        this.memoryCache.delete(key);
      }
    }

    // 清理IndexedDB缓存
    try {
      await this.init();
      if (!this.db) return;

      const transaction = this.db.transaction(['images'], 'readwrite');
      const store = transaction.objectStore('images');
      const index = store.index('timestamp');
      const cutoffTime = Date.now() - this.CACHE_TTL;
      
      const range = IDBKeyRange.upperBound(cutoffTime);
      const request = index.openCursor(range);
      
      request.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest).result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
    } catch (error) {
      console.warn('清理过期缓存失败:', error);
    }
  }

  /**
   * 清理指定店铺的缓存
   */
  async clearStoreCache(storeId: string): Promise<void> {
    // 清理内存缓存
    for (const [key, entry] of this.memoryCache.entries()) {
      if (entry.storeId === storeId) {
        this.memoryCache.delete(key);
      }
    }

    // 清理IndexedDB缓存
    try {
      await this.init();
      if (!this.db) return;

      const transaction = this.db.transaction(['images'], 'readwrite');
      const store = transaction.objectStore('images');
      const index = store.index('storeId');
      
      const request = index.openCursor(IDBKeyRange.only(storeId));
      request.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest).result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
    } catch (error) {
      console.warn('清理店铺缓存失败:', error);
    }
  }

  /**
   * 预加载图片
   */
  async preloadImage(url: string): Promise<boolean> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = url;
    });
  }

  /**
   * 获取缓存统计信息
   */
  getCacheStats() {
    return {
      memorySize: this.memoryCache.size,
      memoryKeys: Array.from(this.memoryCache.keys())
    };
  }
}

// 导出单例实例
export const productImageCache = new ProductImageCacheManager();

// 初始化缓存管理器
productImageCache.init().catch(console.error);

// 定期清理过期缓存（每小时）
setInterval(() => {
  productImageCache.clearExpired().catch(console.error);
}, 60 * 60 * 1000);
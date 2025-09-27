import { useState, useEffect, useCallback } from 'react';
import { useStore } from '../contexts/StoreContext';
import { getBatchProductImagesByOfferId } from '../services/ozonApi';
import { productImageCache } from '../utils/productImageCache';

export interface ProductImageHookProps {
  product?: {
    primary_image?: string;
    offer_id?: string;
    product_id?: number | string;
    name?: string;
  };
  storeId?: string;
  enabled?: boolean;
}

export interface UseProductImageReturn {
  imageUrl: string | null;
  loading: boolean;
  error: string | null;
  loadImage: () => void;
  clearCache: () => void;
}

export const useProductImage = ({
  product,
  storeId,
  enabled = true
}: ProductImageHookProps): UseProductImageReturn => {
  const { stores, selectedStore } = useStore();
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 确定实际使用的店铺ID
  const finalStoreId = storeId || selectedStore?.id;
  const store = stores.find(s => s.id === finalStoreId);

  // 获取唯一标识符 (优先使用 offer_id，其次是 product_id)
  const getProductIdentifier = useCallback(() => {
    if (product?.offer_id) return product.offer_id;
    if (product?.product_id) return String(product.product_id);
    return null;
  }, [product]);

  // 从缓存加载图片
  const loadFromCache = useCallback(async () => {
    if (!finalStoreId || !product) return null;

    const identifier = getProductIdentifier();
    if (!identifier) return null;

    try {
      return await productImageCache.getImage(identifier, finalStoreId);
    } catch (error) {
      console.warn('从缓存加载图片失败:', error);
      return null;
    }
  }, [finalStoreId, product, getProductIdentifier]);

  // 从API加载图片
  const loadFromApi = useCallback(async () => {
    if (!store || !product?.offer_id) return null;

    try {
      setLoading(true);
      setError(null);

      const imageMap = await getBatchProductImagesByOfferId(store, [product.offer_id], true);
      const url = imageMap[product.offer_id];

      if (url) {
        // 缓存图片
        await productImageCache.setImage(product.offer_id, store.id, url);
        return url;
      }
      
      return null;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '加载图片失败';
      setError(errorMessage);
      console.error('从API加载图片失败:', err);
      return null;
    } finally {
      setLoading(false);
    }
  }, [store, product]);

  // 主要的图片加载函数
  const loadImage = useCallback(async () => {
    console.log('🖼️ useProductImage loadImage called:', {
      enabled,
      product: product ? { id: product.product_id, offer_id: product.offer_id, primary_image: product.primary_image } : null,
      finalStoreId,
      store: store ? { id: store.id, name: store.name } : null
    });

    if (!enabled || !product || !finalStoreId) {
      console.log('🖼️ useProductImage: 跳过加载，条件不满足');
      setImageUrl(null);
      setLoading(false);
      setError(null);
      return;
    }

    // 1. 首先检查商品是否已经有 primary_image
    if (product.primary_image) {
      setImageUrl(product.primary_image);
      setLoading(false);
      setError(null);
      
      // 同时缓存这个图片URL
      const identifier = getProductIdentifier();
      if (identifier) {
        productImageCache.setImage(identifier, finalStoreId, product.primary_image);
      }
      return;
    }

    // 2. 从缓存加载
    const cachedUrl = await loadFromCache();
    if (cachedUrl) {
      setImageUrl(cachedUrl);
      setLoading(false);
      setError(null);
      return;
    }

    // 3. 从API加载
    const apiUrl = await loadFromApi();
    if (apiUrl) {
      setImageUrl(apiUrl);
    } else if (!error) {
      setError('未找到图片');
    }
  }, [enabled, product, finalStoreId, getProductIdentifier, loadFromCache, loadFromApi, error]);

  // 清除缓存
  const clearCache = useCallback(async () => {
    if (!finalStoreId || !product) return;

    const identifier = getProductIdentifier();
    if (identifier) {
      // 这里可以扩展为清除单个图片的缓存
      await productImageCache.clearStoreCache(finalStoreId);
    }
  }, [finalStoreId, product, getProductIdentifier]);

  // 自动加载图片
  useEffect(() => {
    loadImage();
  }, [loadImage]);

  // 预加载图片以提升用户体验
  useEffect(() => {
    if (imageUrl && imageUrl !== product?.primary_image) {
      productImageCache.preloadImage(imageUrl).catch(console.error);
    }
  }, [imageUrl, product?.primary_image]);

  return {
    imageUrl,
    loading,
    error,
    loadImage,
    clearCache
  };
};

// 批量图片加载Hook
export interface UseBatchProductImagesProps {
  products: Array<{
    primary_image?: string;
    offer_id?: string;
    product_id?: number | string;
  }>;
  storeId?: string;
  enabled?: boolean;
}

export const useBatchProductImages = ({
  products,
  storeId,
  enabled = true
}: UseBatchProductImagesProps) => {
  const { stores, selectedStore } = useStore();
  const [imageMap, setImageMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finalStoreId = storeId || selectedStore?.id;
  const store = stores.find(s => s.id === finalStoreId);

  const loadImages = useCallback(async () => {
    if (!enabled || !store || products.length === 0) {
      setImageMap({});
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const newImageMap: Record<string, string> = {};

      // 1. 收集已有 primary_image 的商品
      for (const product of products) {
        if (product.primary_image && product.offer_id) {
          newImageMap[product.offer_id] = product.primary_image;
        }
      }

      // 2. 收集需要从缓存/API加载的商品
      const needLoadProducts = products.filter(p => 
        !p.primary_image && p.offer_id
      );

      if (needLoadProducts.length > 0) {
        const offerIds = needLoadProducts.map(p => p.offer_id!);
        
        // 从缓存批量加载
        const cachedImages = await Promise.all(
          offerIds.map(async (offerId) => {
            const cached = await productImageCache.getImage(offerId, store.id);
            return cached ? [offerId, cached] : null;
          })
        );

        // 添加缓存的图片
        cachedImages.forEach(item => {
          if (item) {
            newImageMap[item[0]] = item[1];
          }
        });

        // 找出仍需要从API加载的商品
        const stillNeedLoad = offerIds.filter(id => !newImageMap[id]);
        
        if (stillNeedLoad.length > 0) {
          // 从API批量加载
          const apiImages = await getBatchProductImagesByOfferId(store, stillNeedLoad, true);
          
          // 缓存API加载的图片
          await productImageCache.setBatchImages(apiImages, store.id);
          
          // 合并到结果中
          Object.assign(newImageMap, apiImages);
        }
      }

      setImageMap(newImageMap);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '批量加载图片失败';
      setError(errorMessage);
      console.error('批量加载图片失败:', err);
    } finally {
      setLoading(false);
    }
  }, [enabled, store, products]);

  useEffect(() => {
    loadImages();
  }, [loadImages]);

  return {
    imageMap,
    loading,
    error,
    loadImages
  };
};
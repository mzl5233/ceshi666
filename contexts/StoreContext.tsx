import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { Store } from '../types';

// 全局店铺状态管理
interface StoreContextType {
  stores: Store[];
  selectedStore: Store | null;
  loading: boolean;
  error: string | null;
  selectStore: (storeIdOrAll: string) => void;
  refreshStores: () => Promise<void>;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

// 全局店铺加载函数
const loadStoresFromBackend = async (): Promise<Store[]> => {
  try {
    const response = await fetch('/api/stores', {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });
    
    if (!response.ok) {
      throw new Error(`Failed to load stores: ${response.statusText}`);
    }
    
    const text = await response.text();
    let data: any = {};
    try { 
      data = JSON.parse(text); 
    } catch (_) {
      console.error('加载店铺配置失败: 响应不是JSON:', text?.slice(0, 200));
      data = {};
    }
    
    const list = Array.isArray(data?.stores) ? data.stores : Array.isArray(data) ? data : [];
    console.log('🏪 /api/stores 响应: ', data);
    console.log(`🏪 从后端API加载 ${list.length} 个店铺`);
    
    // 缓存店铺列表以便离线/后端异常时回退
    try { 
      localStorage.setItem('ozon_cached_stores', JSON.stringify(list)); 
    } catch (_) {}
    
    return list as Store[];
  } catch (error) {
    console.error('加载店铺配置失败:', error);
    // 回退：尝试使用本地缓存的店铺列表
    try {
      const cached = localStorage.getItem('ozon_cached_stores');
      if (cached) {
        const list = JSON.parse(cached);
        console.warn('使用本地缓存店铺列表:', list);
        return Array.isArray(list) ? list as Store[] : [];
      }
    } catch (_) {}
    return [];
  }
};

// 全局店铺提供者组件
export const StoreProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [stores, setStores] = useState<Store[]>([]);
  const [selectedStore, setSelectedStore] = useState<Store | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isInitialized, setIsInitialized] = useState(false);

  const loadStores = async () => {
    try {
      setLoading(true);
      setError(null);
      const storesList = await loadStoresFromBackend();
      setStores(storesList);
      
      // 持久化选择：优先使用本地保存的店铺ID
      if (storesList.length > 0 && !isInitialized) {
        const savedStoreId = localStorage.getItem('ozon_selected_store_id');
        const matched = savedStoreId ? storesList.find(s => s.id === savedStoreId) : undefined;
        if (matched) {
          setSelectedStore(matched);
        } else {
          // 若无已选，默认第一个
          setSelectedStore(storesList[0]);
          localStorage.setItem('ozon_selected_store_id', storesList[0].id);
        }
        setIsInitialized(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load stores from backend API');
      console.error('Error loading stores:', err);
    } finally {
      setLoading(false);
    }
  };

  // 只在应用启动时加载一次
  useEffect(() => {
    if (!isInitialized) {
      loadStores();
    }
  }, []); // 空依赖数组，只在组件挂载时执行一次

  const selectStore = (storeIdOrAll: string) => {
    if (storeIdOrAll === 'all') {
      setSelectedStore(null);
      localStorage.removeItem('ozon_selected_store_id');
    } else {
      const store = stores.find(s => s.id === storeIdOrAll);
      if (store) {
        setSelectedStore(store);
        localStorage.setItem('ozon_selected_store_id', store.id);
      }
    }
  };

  const refreshStores = async () => {
    await loadStores();
  };

  const value: StoreContextType = {
    stores,
    selectedStore,
    loading,
    error,
    selectStore,
    refreshStores
  };

  return (
    <StoreContext.Provider value={value}>
      {children}
    </StoreContext.Provider>
  );
};

// 使用店铺上下文的 hook
export const useStore = (): StoreContextType => {
  const context = useContext(StoreContext);
  if (context === undefined) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};

// 向后兼容的 hook
export const useStoreLegacy = useStore;

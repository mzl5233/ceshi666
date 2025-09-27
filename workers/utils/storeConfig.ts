/**
 * 工具函数：店铺配置管理
 */

import { Env, Store } from '../types/env';

/**
 * 获取所有店铺配置
 */
export async function getAllStores(env: Env): Promise<Store[]> {
  const stores: Store[] = [];
  
  // 从环境变量中读取店铺配置（支持最多10个店铺）
  for (let i = 1; i <= 10; i++) {
    const storeId = env[`OZON_STORE_${i}_ID` as keyof Env];
    const storeName = env[`OZON_STORE_${i}_NAME` as keyof Env];
    const clientId = env[`OZON_STORE_${i}_CLIENT_ID` as keyof Env];
    const apiKey = env[`OZON_STORE_${i}_API_KEY` as keyof Env];
    const adsClientId = env[`OZON_STORE_${i}_ADS_CLIENT_ID` as keyof Env];
    const adsApiKey = env[`OZON_STORE_${i}_ADS_API_KEY` as keyof Env];
    
    if (storeId && storeName && clientId && apiKey) {
      stores.push({
        id: storeId as string,
        name: storeName as string,
        client_id: clientId as string,
        api_key: apiKey as string,
        ads_client_id: adsClientId as string,
        ads_api_key: adsApiKey as string,
        status: 'active',
        settings: {}
      });
    }
  }
  
  // 也可以从数据库中读取（如果存储在 stores 表中）
  try {
    const { results } = await env.DB.prepare(`
      SELECT * FROM stores WHERE status = 'active' ORDER BY name
    `).all();
    
    // 合并环境变量和数据库中的配置
    const dbStores = results as Store[];
    dbStores.forEach(dbStore => {
      const existingIndex = stores.findIndex(s => s.id === dbStore.id);
      if (existingIndex >= 0) {
        // 更新现有配置
        stores[existingIndex] = { ...stores[existingIndex], ...dbStore };
      } else {
        // 添加新配置
        stores.push(dbStore);
      }
    });
  } catch (error) {
    console.warn('Failed to load stores from database:', error);
  }
  
  return stores;
}

/**
 * 获取单个店铺配置
 */
export async function getStoreConfig(storeId: string, env: Env): Promise<Store | null> {
  const stores = await getAllStores(env);
  return stores.find(store => store.id === storeId) || null;
}

/**
 * 验证店铺配置
 */
export function validateStoreConfig(store: Store): boolean {
  return !!(store.id && store.name && store.client_id && store.api_key);
}

/**
 * 保存店铺配置到数据库
 */
export async function saveStoreConfig(store: Store, env: Env): Promise<boolean> {
  try {
    await env.DB.prepare(`
      INSERT OR REPLACE INTO stores (
        id, name, client_id, ads_client_id, status, settings, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(
      store.id,
      store.name,
      store.client_id,
      store.ads_client_id,
      store.status || 'active',
      JSON.stringify(store.settings || {}),
      new Date().toISOString()
    ).run();
    
    return true;
  } catch (error) {
    console.error('Failed to save store config:', error);
    return false;
  }
}
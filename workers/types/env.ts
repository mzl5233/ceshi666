/**
 * Cloudflare Workers 环境类型定义
 */

export interface Env {
  // D1 数据库绑定
  DB: D1Database;
  
  // KV 存储绑定
  CACHE: KVNamespace;
  CONFIG: KVNamespace;
  
  // 环境变量
  ENVIRONMENT: 'development' | 'staging' | 'production';
  
  // OZON API 配置
  OZON_API_BASE_URL: string;
  OZON_PERFORMANCE_API_BASE_URL: string;
  
  // 店铺配置（支持最多10个店铺）
  OZON_STORE_1_ID?: string;
  OZON_STORE_1_NAME?: string;
  OZON_STORE_1_CLIENT_ID?: string;
  OZON_STORE_1_API_KEY?: string;
  OZON_STORE_1_ADS_CLIENT_ID?: string;
  OZON_STORE_1_ADS_API_KEY?: string;
  
  OZON_STORE_2_ID?: string;
  OZON_STORE_2_NAME?: string;
  OZON_STORE_2_CLIENT_ID?: string;
  OZON_STORE_2_API_KEY?: string;
  OZON_STORE_2_ADS_CLIENT_ID?: string;
  OZON_STORE_2_ADS_API_KEY?: string;
  
  // ... 支持更多店铺
  
  // JWT/认证配置（如果需要）
  JWT_SECRET?: string;
  
  // 外部服务配置
  GEMINI_API_KEY?: string;
}

export interface Store {
  id: string;
  name: string;
  client_id: string;
  api_key: string;
  ads_client_id?: string;
  ads_api_key?: string;
  status: 'active' | 'inactive';
  settings?: Record<string, any>;
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
  timestamp: string;
}

export interface PaginationParams {
  page?: number;
  limit?: number;
  offset?: number;
}

export interface OrderFilter extends PaginationParams {
  store_ids?: string[];
  date_from?: string;
  date_to?: string;
  status?: string[];
  cities?: string[];
  delivery_types?: string[];
  search?: string;
}
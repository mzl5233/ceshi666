/**
 * OZON API代理处理器
 * 迁移现有的代理逻辑到 Cloudflare Workers
 */

import { Env, Store, ApiResponse } from '../types/env';
import { corsHeaders } from '../utils/cors';
import { getStoreConfig } from '../utils/storeConfig';

export async function handleOzonProxy(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace('/api/ozon', '');
  
  try {
    // 解析请求体
    const requestBody = await request.json();
    const { storeId, api, path: apiPath, method = 'GET', body } = requestBody;

    // 获取店铺配置
    const store = await getStoreConfig(storeId, env);
    if (!store) {
      return Response.json(
        { success: false, error: 'Store not found' },
        { status: 404, headers: corsHeaders }
      );
    }

    // 验证 API 类型
    if (api !== 'seller' && api !== 'performance') {
      return Response.json(
        { success: false, error: 'Invalid API type' },
        { status: 400, headers: corsHeaders }
      );
    }

    // 调用相应的 API
    const result = await callOzonApi(store, api, apiPath, method, body, env);
    
    const response: ApiResponse = {
      success: true,
      data: result,
      timestamp: new Date().toISOString()
    };

    return Response.json(response, { headers: corsHeaders });

  } catch (error) {
    console.error('OZON Proxy Error:', error);
    return Response.json(
      { 
        success: false, 
        error: 'Proxy request failed',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * 调用 OZON API
 */
async function callOzonApi(
  store: Store, 
  api: 'seller' | 'performance', 
  path: string, 
  method: string = 'GET',
  body?: any,
  env: Env
): Promise<any> {
  const baseUrl = api === 'seller' ? env.OZON_API_BASE_URL : env.OZON_PERFORMANCE_API_BASE_URL;
  const url = `${baseUrl}${path}`;
  
  // 构建请求头
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'User-Agent': 'OZON-ERP-Tool/1.0'
  };

  // 根据 API 类型设置认证头
  if (api === 'seller') {
    headers['Client-Id'] = store.client_id;
    headers['Api-Key'] = store.api_key;
  } else if (api === 'performance' && store.ads_client_id && store.ads_api_key) {
    // Performance API 可能需要 OAuth token，这里简化处理
    headers['Client-Id'] = store.ads_client_id;
    headers['Authorization'] = `Bearer ${store.ads_api_key}`;
  } else {
    throw new Error('Performance API credentials not configured');
  }

  // 发起请求
  const requestOptions: RequestInit = {
    method,
    headers,
  };

  if (body && (method === 'POST' || method === 'PUT')) {
    requestOptions.body = JSON.stringify(body);
  }

  console.log(`🔄 OZON API请求: 店铺[${store.id}:${store.name}] -> ${api}${path}`);
  
  const response = await fetch(url, requestOptions);
  
  if (!response.ok) {
    let errorMessage = `OZON API Error: ${response.status} ${response.statusText}`;
    try {
      const errorBody = await response.json();
      errorMessage = `${errorMessage} - ${errorBody.error || JSON.stringify(errorBody)}`;
    } catch (e) {
      // Ignore JSON parse errors
    }
    throw new Error(errorMessage);
  }

  const text = await response.text();
  if (!text) {
    return {};
  }

  try {
    const data = JSON.parse(text);
    console.log(`✅ OZON API响应成功: 店铺[${store.id}:${store.name}] -> ${api}${path}`);
    return data.result || data;
  } catch (e) {
    return text;
  }
}
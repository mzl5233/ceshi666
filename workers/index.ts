/**
 * Cloudflare Workers API 主入口
 * 处理所有ERP相关的API请求，包括OZON代理和数据存储
 */

import { Env } from './types/env';
import { handleOzonProxy } from './handlers/ozonProxy';
import { handleAnalytics } from './handlers/analytics';
import { handleOrders } from './handlers/orders';
import { handleProducts } from './handlers/products';
import { handleStores } from './handlers/stores';
import { corsHeaders } from './utils/cors';

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      // 处理CORS预检请求
      if (request.method === 'OPTIONS') {
        return new Response(null, { headers: corsHeaders });
      }

      const url = new URL(request.url);
      const path = url.pathname;

      // 根据路径路由到不同的处理器
      if (path.startsWith('/api/ozon/')) {
        // OZON API代理（原有功能）
        return await handleOzonProxy(request, env);
      } else if (path.startsWith('/api/analytics/')) {
        // 数据分析API
        return await handleAnalytics(request, env);
      } else if (path.startsWith('/api/orders/')) {
        // 订单管理API
        return await handleOrders(request, env);
      } else if (path.startsWith('/api/products/')) {
        // 商品管理API
        return await handleProducts(request, env);
      } else if (path.startsWith('/api/stores/')) {
        // 店铺管理API
        return await handleStores(request, env);
      } else if (path === '/api/health') {
        // 健康检查
        return Response.json({ 
          status: 'ok', 
          timestamp: new Date().toISOString(),
          version: '1.0.0'
        });
      }

      return new Response('Not Found', { status: 404 });

    } catch (error) {
      console.error('Workers API Error:', error);
      return Response.json(
        { 
          error: 'Internal Server Error', 
          message: error instanceof Error ? error.message : 'Unknown error'
        },
        { status: 500, headers: corsHeaders }
      );
    }
  },
};
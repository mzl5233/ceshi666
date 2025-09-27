/**
 * 订单管理API处理器
 * 负责订单的存储、查询和分析
 */

import { Env, OrderFilter, ApiResponse, Store } from '../types/env';
import { corsHeaders } from '../utils/cors';
import { getStoreConfig } from '../utils/storeConfig';

export async function handleOrders(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace('/api/orders', '');
  const method = request.method;

  try {
    switch (method) {
      case 'GET':
        if (path === '/list') {
          return await getOrdersList(request, env);
        } else if (path.startsWith('/detail/')) {
          const postingNumber = path.replace('/detail/', '');
          return await getOrderDetail(postingNumber, env);
        } else if (path === '/stats') {
          return await getOrderStats(request, env);
        }
        break;

      case 'POST':
        if (path === '/sync') {
          return await syncOrders(request, env);
        } else if (path === '/batch-store') {
          return await batchStoreOrders(request, env);
        }
        break;

      case 'PUT':
        if (path.startsWith('/status/')) {
          const postingNumber = path.replace('/status/', '');
          return await updateOrderStatus(postingNumber, request, env);
        }
        break;
    }

    return new Response('Not Found', { status: 404, headers: corsHeaders });
  } catch (error) {
    console.error('Orders API Error:', error);
    return Response.json(
      { 
        success: false, 
        error: 'Internal Server Error',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * 获取订单列表
 */
async function getOrdersList(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const params: OrderFilter = {
    page: parseInt(url.searchParams.get('page') || '1'),
    limit: parseInt(url.searchParams.get('limit') || '50'),
    store_ids: url.searchParams.get('store_ids')?.split(','),
    date_from: url.searchParams.get('date_from') || undefined,
    date_to: url.searchParams.get('date_to') || undefined,
    status: url.searchParams.get('status')?.split(','),
    cities: url.searchParams.get('cities')?.split(','),
    search: url.searchParams.get('search') || undefined,
  };

  const offset = ((params.page || 1) - 1) * (params.limit || 50);

  // 构建SQL查询
  let query = `
    SELECT 
      o.*,
      COUNT(*) OVER() as total_count
    FROM orders o
    WHERE 1=1
  `;
  
  const queryParams: any[] = [];
  
  // 添加过滤条件
  if (params.store_ids && params.store_ids.length > 0) {
    query += ` AND o.store_id IN (${params.store_ids.map(() => '?').join(',')})`;
    queryParams.push(...params.store_ids);
  }
  
  if (params.date_from) {
    query += ` AND o.order_date >= ?`;
    queryParams.push(params.date_from);
  }
  
  if (params.date_to) {
    query += ` AND o.order_date <= ?`;
    queryParams.push(params.date_to);
  }
  
  if (params.status && params.status.length > 0) {
    query += ` AND o.status IN (${params.status.map(() => '?').join(',')})`;
    queryParams.push(...params.status);
  }
  
  if (params.cities && params.cities.length > 0) {
    query += ` AND o.customer_city IN (${params.cities.map(() => '?').join(',')})`;
    queryParams.push(...params.cities);
  }
  
  if (params.search) {
    query += ` AND (
      o.posting_number LIKE ? OR 
      o.customer_name LIKE ? OR
      o.customer_phone LIKE ?
    )`;
    const searchPattern = `%${params.search}%`;
    queryParams.push(searchPattern, searchPattern, searchPattern);
  }
  
  query += ` ORDER BY o.order_date DESC, o.created_at DESC`;
  query += ` LIMIT ? OFFSET ?`;
  queryParams.push(params.limit || 50, offset);

  const { results } = await env.DB.prepare(query).bind(...queryParams).all();
  
  // 获取订单商品
  const orderIds = results.map((order: any) => order.id);
  let products: any[] = [];
  
  if (orderIds.length > 0) {
    const productsQuery = `
      SELECT * FROM order_products 
      WHERE order_id IN (${orderIds.map(() => '?').join(',')})
      ORDER BY order_id
    `;
    const productsResult = await env.DB.prepare(productsQuery).bind(...orderIds).all();
    products = productsResult.results;
  }

  // 组装数据
  const ordersWithProducts = results.map((order: any) => ({
    ...order,
    products: products.filter((p: any) => p.order_id === order.id)
  }));

  const response: ApiResponse = {
    success: true,
    data: {
      orders: ordersWithProducts,
      pagination: {
        page: params.page || 1,
        limit: params.limit || 50,
        total: results.length > 0 ? results[0].total_count : 0,
        pages: Math.ceil((results.length > 0 ? results[0].total_count : 0) / (params.limit || 50))
      }
    },
    timestamp: new Date().toISOString()
  };

  return Response.json(response, { headers: corsHeaders });
}

/**
 * 获取订单详情
 */
async function getOrderDetail(postingNumber: string, env: Env): Promise<Response> {
  const orderQuery = `SELECT * FROM orders WHERE posting_number = ?`;
  const orderResult = await env.DB.prepare(orderQuery).bind(postingNumber).first();
  
  if (!orderResult) {
    return Response.json(
      { success: false, error: 'Order not found' },
      { status: 404, headers: corsHeaders }
    );
  }
  
  // 获取商品信息
  const productsQuery = `SELECT * FROM order_products WHERE order_id = ?`;
  const productsResult = await env.DB.prepare(productsQuery).bind(orderResult.id).all();
  
  const response: ApiResponse = {
    success: true,
    data: {
      ...orderResult,
      products: productsResult.results
    },
    timestamp: new Date().toISOString()
  };

  return Response.json(response, { headers: corsHeaders });
}

/**
 * 获取订单统计
 */
async function getOrderStats(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const storeIds = url.searchParams.get('store_ids')?.split(',');
  const dateFrom = url.searchParams.get('date_from');
  const dateTo = url.searchParams.get('date_to');

  // 基础统计查询
  let baseQuery = `
    SELECT 
      COUNT(*) as total_orders,
      SUM(total_amount) as total_revenue,
      AVG(total_amount) as avg_order_value,
      COUNT(DISTINCT customer_city) as unique_cities
    FROM orders
    WHERE 1=1
  `;
  
  const queryParams: any[] = [];
  
  if (storeIds && storeIds.length > 0) {
    baseQuery += ` AND store_id IN (${storeIds.map(() => '?').join(',')})`;
    queryParams.push(...storeIds);
  }
  
  if (dateFrom) {
    baseQuery += ` AND order_date >= ?`;
    queryParams.push(dateFrom);
  }
  
  if (dateTo) {
    baseQuery += ` AND order_date <= ?`;
    queryParams.push(dateTo);
  }

  const basicStats = await env.DB.prepare(baseQuery).bind(...queryParams).first();

  // 按状态统计
  let statusQuery = baseQuery.replace(
    'COUNT(*) as total_orders, SUM(total_amount) as total_revenue, AVG(total_amount) as avg_order_value, COUNT(DISTINCT customer_city) as unique_cities',
    'status, status_display, COUNT(*) as count, SUM(total_amount) as revenue'
  ) + ' GROUP BY status, status_display';
  
  const statusStats = await env.DB.prepare(statusQuery).bind(...queryParams).all();

  // 按城市统计（Top 10）
  let cityQuery = baseQuery.replace(
    'COUNT(*) as total_orders, SUM(total_amount) as total_revenue, AVG(total_amount) as avg_order_value, COUNT(DISTINCT customer_city) as unique_cities',
    'customer_city, COUNT(*) as count, SUM(total_amount) as revenue'
  ) + ' AND customer_city IS NOT NULL GROUP BY customer_city ORDER BY count DESC LIMIT 10';
  
  const cityStats = await env.DB.prepare(cityQuery).bind(...queryParams).all();

  // 按日期统计（最近30天）
  let dateQuery = baseQuery.replace(
    'COUNT(*) as total_orders, SUM(total_amount) as total_revenue, AVG(total_amount) as avg_order_value, COUNT(DISTINCT customer_city) as unique_cities',
    'order_date, COUNT(*) as count, SUM(total_amount) as revenue'
  ) + ' GROUP BY order_date ORDER BY order_date DESC LIMIT 30';
  
  const dateStats = await env.DB.prepare(dateQuery).bind(...queryParams).all();

  const response: ApiResponse = {
    success: true,
    data: {
      summary: basicStats,
      by_status: statusStats.results,
      by_city: cityStats.results,
      by_date: dateStats.results
    },
    timestamp: new Date().toISOString()
  };

  return Response.json(response, { headers: corsHeaders });
}

/**
 * 同步订单数据（从OZON API）
 */
async function syncOrders(request: Request, env: Env): Promise<Response> {
  const { store_id, date_from, date_to, force_refresh } = await request.json();
  
  // 获取店铺配置
  const store = await getStoreConfig(store_id, env);
  if (!store) {
    return Response.json(
      { success: false, error: 'Store not found' },
      { status: 404, headers: corsHeaders }
    );
  }

  // 记录同步开始
  const syncId = `sync_${store_id}_${Date.now()}`;
  const syncStarted = new Date().toISOString();
  
  try {
    // 调用OZON API获取订单数据（这里需要复用现有的代理逻辑）
    const ozonResponse = await fetch(`${env.OZON_API_BASE_URL}/v3/posting/fbs/list`, {
      method: 'POST',
      headers: {
        'Client-Id': store.client_id,
        'Api-Key': store.api_key,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        filter: {
          since: date_from,
          to: date_to
        },
        with: {
          analytics_data: true,
          financial_data: true,
          product_exemplars: true,
          product_info: true
        },
        limit: 1000,
        offset: 0
      })
    });

    const ozonData = await ozonResponse.json();
    
    if (!ozonData.postings) {
      throw new Error('No orders data received from OZON API');
    }

    // 存储订单数据
    const storedCount = await storeOrdersData(ozonData.postings, store, env);
    
    // 记录同步完成
    await env.DB.prepare(`
      INSERT INTO sync_logs (
        id, store_id, sync_type, date_from, date_to,
        status, records_processed, records_inserted,
        started_at, completed_at, duration_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      syncId, store_id, 'orders', date_from, date_to,
      'success', ozonData.postings.length, storedCount,
      syncStarted, new Date().toISOString(), 
      Date.now() - new Date(syncStarted).getTime()
    ).run();

    const response: ApiResponse = {
      success: true,
      data: {
        sync_id: syncId,
        processed: ozonData.postings.length,
        stored: storedCount,
        store_id,
        date_range: { from: date_from, to: date_to }
      },
      message: `Successfully synced ${storedCount} orders`,
      timestamp: new Date().toISOString()
    };

    return Response.json(response, { headers: corsHeaders });
    
  } catch (error) {
    // 记录同步失败
    await env.DB.prepare(`
      INSERT INTO sync_logs (
        id, store_id, sync_type, date_from, date_to,
        status, error_message, started_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      syncId, store_id, 'orders', date_from, date_to,
      'failed', error instanceof Error ? error.message : 'Unknown error',
      syncStarted, new Date().toISOString()
    ).run();

    throw error;
  }
}

/**
 * 批量存储订单数据
 */
async function batchStoreOrders(request: Request, env: Env): Promise<Response> {
  const { orders, store_id, store_name } = await request.json();
  
  if (!Array.isArray(orders)) {
    return Response.json(
      { success: false, error: 'Orders must be an array' },
      { status: 400, headers: corsHeaders }
    );
  }

  const store: Store = { id: store_id, name: store_name } as Store;
  const storedCount = await storeOrdersData(orders, store, env);
  
  const response: ApiResponse = {
    success: true,
    data: {
      processed: orders.length,
      stored: storedCount,
      store_id
    },
    message: `Successfully stored ${storedCount} orders`,
    timestamp: new Date().toISOString()
  };

  return Response.json(response, { headers: corsHeaders });
}

/**
 * 更新订单状态
 */
async function updateOrderStatus(
  postingNumber: string, 
  request: Request, 
  env: Env
): Promise<Response> {
  const { status, status_display, tracking_number } = await request.json();
  
  let updateQuery = `
    UPDATE orders 
    SET status = ?, status_display = ?, updated_at = ?
  `;
  const params = [status, status_display, new Date().toISOString()];
  
  if (tracking_number) {
    updateQuery += `, tracking_number = ?`;
    params.push(tracking_number);
  }
  
  updateQuery += ` WHERE posting_number = ?`;
  params.push(postingNumber);
  
  const result = await env.DB.prepare(updateQuery).bind(...params).run();
  
  if (result.changes === 0) {
    return Response.json(
      { success: false, error: 'Order not found' },
      { status: 404, headers: corsHeaders }
    );
  }

  const response: ApiResponse = {
    success: true,
    data: { posting_number: postingNumber, status, updated: true },
    timestamp: new Date().toISOString()
  };

  return Response.json(response, { headers: corsHeaders });
}

/**
 * 将OZON订单数据转换并存储到数据库
 */
async function storeOrdersData(orders: any[], store: Store, env: Env): Promise<number> {
  let storedCount = 0;
  
  for (const order of orders) {
    try {
      const orderId = `${store.id}_${order.posting_number}`;
      const orderDate = order.in_process_at || order.created_at;
      
      // 计算总金额
      const totalAmount = order.products?.reduce((sum: number, p: any) => 
        sum + (parseFloat(p.price) * p.quantity), 0
      ) || 0;
      
      const totalCommission = order.financial_data?.products?.reduce((sum: number, p: any) => 
        sum + parseFloat(p.commission || '0'), 0
      ) || 0;

      // 插入或更新订单主表
      await env.DB.prepare(`
        INSERT OR REPLACE INTO orders (
          id, posting_number, order_number, store_id, store_name,
          order_date, order_time, shipment_date,
          status, status_display, tracking_number,
          customer_name, customer_phone, customer_email,
          customer_country, customer_region, customer_city, 
          customer_address, customer_zip_code, pvz_code,
          delivery_type, delivery_method, warehouse, tpl_provider,
          total_amount, total_commission, currency,
          is_premium, payment_type,
          raw_data, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        orderId,
        order.posting_number,
        order.order_number,
        store.id,
        store.name,
        orderDate ? new Date(orderDate).toISOString().split('T')[0] : null,
        orderDate,
        order.shipment_date,
        order.status,
        getStatusDisplayName(order.status),
        order.tracking_number,
        order.customer?.name,
        order.customer?.phone,
        order.customer?.customer_email,
        order.customer?.address?.country,
        order.customer?.address?.region,
        order.customer?.address?.city || order.analytics_data?.city,
        order.customer?.address?.address_tail,
        order.customer?.address?.zip_code,
        order.customer?.address?.pvz_code,
        order.analytics_data?.delivery_type,
        order.delivery_method?.name,
        order.delivery_method?.warehouse,
        order.delivery_method?.tpl_provider,
        totalAmount,
        totalCommission,
        'RUB',
        order.analytics_data?.is_premium ? 1 : 0,
        order.analytics_data?.payment_type_group_name,
        JSON.stringify(order),
        new Date().toISOString(),
        new Date().toISOString()
      ).run();

      // 删除旧的商品记录
      await env.DB.prepare(`DELETE FROM order_products WHERE order_id = ?`)
        .bind(orderId).run();

      // 插入商品记录
      if (order.products && order.products.length > 0) {
        for (const product of order.products) {
          const productId = `${orderId}_${product.offer_id}`;
          await env.DB.prepare(`
            INSERT INTO order_products (
              id, order_id, posting_number, store_id,
              offer_id, product_name, sku,
              quantity, price, total_price, commission,
              created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).bind(
            productId,
            orderId,
            order.posting_number,
            store.id,
            product.offer_id,
            product.name,
            product.sku,
            product.quantity,
            parseFloat(product.price),
            parseFloat(product.price) * product.quantity,
            parseFloat(product.commission || '0'),
            new Date().toISOString()
          ).run();
        }
      }
      
      storedCount++;
    } catch (error) {
      console.error(`Failed to store order ${order.posting_number}:`, error);
    }
  }
  
  return storedCount;
}

/**
 * 状态显示名称映射
 */
function getStatusDisplayName(status: string): string {
  const statusMap: Record<string, string> = {
    'awaiting_packaging': '待处理',
    'awaiting packaging': '待处理',
    'awaiting_deliver': '待发货',
    'awaiting deliver': '待发货',
    'delivering': '运输中',
    'delivered': '已完成',
    'cancelled': '已取消',
    'returned': '售后申请'
  };
  return statusMap[status] || status;
}
/**
 * 数据分析API处理器
 * 提供订单数据的多维度分析和统计功能
 */

import { Env, OrderFilter, ApiResponse } from '../types/env';
import { corsHeaders } from '../utils/cors';

export async function handleAnalytics(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace('/api/analytics', '');
  const method = request.method;

  try {
    switch (method) {
      case 'GET':
        if (path === '/summary') {
          return await getAnalyticsSummary(request, env);
        } else if (path === '/trends') {
          return await getTrends(request, env);
        } else if (path === '/products') {
          return await getProductAnalytics(request, env);
        } else if (path === '/cities') {
          return await getCityAnalytics(request, env);
        } else if (path === '/export') {
          return await exportData(request, env);
        } else if (path === '/dashboard') {
          return await getDashboardData(request, env);
        }
        break;

      case 'POST':
        if (path === '/custom-query') {
          return await executeCustomQuery(request, env);
        }
        break;
    }

    return new Response('Not Found', { status: 404, headers: corsHeaders });
  } catch (error) {
    console.error('Analytics API Error:', error);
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
 * 获取数据概览
 */
async function getAnalyticsSummary(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const storeIds = url.searchParams.get('store_ids')?.split(',');
  const dateFrom = url.searchParams.get('date_from');
  const dateTo = url.searchParams.get('date_to');

  // 构建基础查询条件
  let whereClause = 'WHERE 1=1';
  const queryParams: any[] = [];
  
  if (storeIds && storeIds.length > 0) {
    whereClause += ` AND store_id IN (${storeIds.map(() => '?').join(',')})`;
    queryParams.push(...storeIds);
  }
  
  if (dateFrom) {
    whereClause += ` AND order_date >= ?`;
    queryParams.push(dateFrom);
  }
  
  if (dateTo) {
    whereClause += ` AND order_date <= ?`;
    queryParams.push(dateTo);
  }

  // 1. 基础统计
  const basicStatsQuery = `
    SELECT 
      COUNT(*) as total_orders,
      COUNT(DISTINCT store_id) as total_stores,
      SUM(total_amount) as total_revenue,
      AVG(total_amount) as avg_order_value,
      COUNT(DISTINCT customer_city) as unique_cities,
      COUNT(DISTINCT DATE(order_date)) as active_days,
      MIN(order_date) as first_order_date,
      MAX(order_date) as last_order_date
    FROM orders ${whereClause}
  `;
  
  const basicStats = await env.DB.prepare(basicStatsQuery).bind(...queryParams).first();

  // 2. 状态分布
  const statusQuery = `
    SELECT 
      status,
      status_display,
      COUNT(*) as count,
      SUM(total_amount) as revenue,
      ROUND(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER(), 2) as percentage
    FROM orders ${whereClause}
    GROUP BY status, status_display
    ORDER BY count DESC
  `;
  
  const statusStats = await env.DB.prepare(statusQuery).bind(...queryParams).all();

  // 3. 店铺表现
  const storeQuery = `
    SELECT 
      store_id,
      store_name,
      COUNT(*) as order_count,
      SUM(total_amount) as revenue,
      AVG(total_amount) as avg_order_value,
      COUNT(DISTINCT customer_city) as city_coverage
    FROM orders ${whereClause}
    GROUP BY store_id, store_name
    ORDER BY revenue DESC
  `;
  
  const storeStats = await env.DB.prepare(storeQuery).bind(...queryParams).all();

  // 4. 月度趋势（最近12个月）
  const monthlyQuery = `
    SELECT 
      strftime('%Y-%m', order_date) as month,
      COUNT(*) as order_count,
      SUM(total_amount) as revenue,
      COUNT(DISTINCT customer_city) as unique_cities
    FROM orders ${whereClause}
    GROUP BY strftime('%Y-%m', order_date)
    ORDER BY month DESC
    LIMIT 12
  `;
  
  const monthlyTrends = await env.DB.prepare(monthlyQuery).bind(...queryParams).all();

  // 5. 热销商品（Top 10）
  const topProductsQuery = `
    SELECT 
      p.offer_id,
      p.product_name,
      SUM(p.quantity) as total_quantity,
      SUM(p.total_price) as total_revenue,
      COUNT(DISTINCT p.order_id) as order_count,
      AVG(p.price) as avg_price
    FROM order_products p
    JOIN orders o ON p.order_id = o.id
    ${whereClause.replace('WHERE', 'WHERE o.id IS NOT NULL AND')}
    GROUP BY p.offer_id, p.product_name
    ORDER BY total_revenue DESC
    LIMIT 10
  `;
  
  const topProducts = await env.DB.prepare(topProductsQuery).bind(...queryParams).all();

  const response: ApiResponse = {
    success: true,
    data: {
      summary: {
        ...basicStats,
        growth_rate: null, // 需要对比数据计算
      },
      status_distribution: statusStats.results,
      store_performance: storeStats.results,
      monthly_trends: monthlyTrends.results.reverse(), // 按时间正序
      top_products: topProducts.results,
      period: {
        from: dateFrom || basicStats.first_order_date,
        to: dateTo || basicStats.last_order_date
      }
    },
    timestamp: new Date().toISOString()
  };

  return Response.json(response, { headers: corsHeaders });
}

/**
 * 获取趋势分析
 */
async function getTrends(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const storeIds = url.searchParams.get('store_ids')?.split(',');
  const dateFrom = url.searchParams.get('date_from');
  const dateTo = url.searchParams.get('date_to');
  const granularity = url.searchParams.get('granularity') || 'daily'; // daily, weekly, monthly

  let dateFormat: string;
  let groupByClause: string;
  
  switch (granularity) {
    case 'weekly':
      dateFormat = '%Y-W%W';
      groupByClause = "strftime('%Y-W%W', order_date)";
      break;
    case 'monthly':
      dateFormat = '%Y-%m';
      groupByClause = "strftime('%Y-%m', order_date)";
      break;
    default:
      dateFormat = '%Y-%m-%d';
      groupByClause = "DATE(order_date)";
  }

  let whereClause = 'WHERE 1=1';
  const queryParams: any[] = [];
  
  if (storeIds && storeIds.length > 0) {
    whereClause += ` AND store_id IN (${storeIds.map(() => '?').join(',')})`;
    queryParams.push(...storeIds);
  }
  
  if (dateFrom) {
    whereClause += ` AND order_date >= ?`;
    queryParams.push(dateFrom);
  }
  
  if (dateTo) {
    whereClause += ` AND order_date <= ?`;
    queryParams.push(dateTo);
  }

  // 订单量和收入趋势
  const trendsQuery = `
    SELECT 
      ${groupByClause} as period,
      COUNT(*) as order_count,
      SUM(total_amount) as revenue,
      AVG(total_amount) as avg_order_value,
      COUNT(DISTINCT customer_city) as unique_cities,
      COUNT(DISTINCT store_id) as active_stores
    FROM orders ${whereClause}
    GROUP BY ${groupByClause}
    ORDER BY period ASC
  `;
  
  const trends = await env.DB.prepare(trendsQuery).bind(...queryParams).all();

  // 状态趋势
  const statusTrendsQuery = `
    SELECT 
      ${groupByClause} as period,
      status_display,
      COUNT(*) as count
    FROM orders ${whereClause}
    GROUP BY ${groupByClause}, status_display
    ORDER BY period ASC, count DESC
  `;
  
  const statusTrends = await env.DB.prepare(statusTrendsQuery).bind(...queryParams).all();

  // 新老客户趋势（基于城市去重，简单估算）
  const customerTrendsQuery = `
    SELECT 
      ${groupByClause} as period,
      COUNT(*) as total_customers,
      COUNT(CASE WHEN customer_first_order.first_order_date = o.order_date THEN 1 END) as new_customers
    FROM orders o
    LEFT JOIN (
      SELECT 
        customer_city,
        MIN(order_date) as first_order_date
      FROM orders
      GROUP BY customer_city
    ) customer_first_order ON o.customer_city = customer_first_order.customer_city
    ${whereClause}
    GROUP BY ${groupByClause}
    ORDER BY period ASC
  `;
  
  const customerTrends = await env.DB.prepare(customerTrendsQuery).bind(...queryParams).all();

  const response: ApiResponse = {
    success: true,
    data: {
      granularity,
      period: { from: dateFrom, to: dateTo },
      order_revenue_trends: trends.results,
      status_trends: statusTrends.results,
      customer_trends: customerTrends.results,
      // 计算增长率
      growth_metrics: calculateGrowthMetrics(trends.results as any[])
    },
    timestamp: new Date().toISOString()
  };

  return Response.json(response, { headers: corsHeaders });
}

/**
 * 获取商品分析
 */
async function getProductAnalytics(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const storeIds = url.searchParams.get('store_ids')?.split(',');
  const dateFrom = url.searchParams.get('date_from');
  const dateTo = url.searchParams.get('date_to');
  const limit = parseInt(url.searchParams.get('limit') || '20');

  let whereClause = 'WHERE 1=1';
  const queryParams: any[] = [];
  
  if (storeIds && storeIds.length > 0) {
    whereClause += ` AND o.store_id IN (${storeIds.map(() => '?').join(',')})`;
    queryParams.push(...storeIds);
  }
  
  if (dateFrom) {
    whereClause += ` AND o.order_date >= ?`;
    queryParams.push(dateFrom);
  }
  
  if (dateTo) {
    whereClause += ` AND o.order_date <= ?`;
    queryParams.push(dateTo);
  }

  // 商品销售排行
  const productRankingQuery = `
    SELECT 
      p.offer_id,
      p.product_name,
      p.sku,
      SUM(p.quantity) as total_quantity,
      SUM(p.total_price) as total_revenue,
      COUNT(DISTINCT p.order_id) as order_count,
      AVG(p.price) as avg_price,
      MAX(o.order_date) as last_order_date,
      COUNT(DISTINCT o.customer_city) as city_coverage
    FROM order_products p
    JOIN orders o ON p.order_id = o.id
    ${whereClause}
    GROUP BY p.offer_id, p.product_name, p.sku
    ORDER BY total_revenue DESC
    LIMIT ?
  `;
  
  queryParams.push(limit);
  const productRanking = await env.DB.prepare(productRankingQuery).bind(...queryParams).all();

  // 按数量排行
  queryParams[queryParams.length - 1] = limit; // 替换最后一个limit参数
  const quantityRankingQuery = productRankingQuery.replace('ORDER BY total_revenue DESC', 'ORDER BY total_quantity DESC');
  const quantityRanking = await env.DB.prepare(quantityRankingQuery).bind(...queryParams).all();

  // 商品类别分析（基于商品名称关键词简单分类）
  const categoryQuery = `
    SELECT 
      CASE 
        WHEN LOWER(p.product_name) LIKE '%phone%' OR LOWER(p.product_name) LIKE '%mobile%' THEN '手机数码'
        WHEN LOWER(p.product_name) LIKE '%cloth%' OR LOWER(p.product_name) LIKE '%dress%' THEN '服装'
        WHEN LOWER(p.product_name) LIKE '%book%' THEN '图书'
        WHEN LOWER(p.product_name) LIKE '%home%' OR LOWER(p.product_name) LIKE '%kitchen%' THEN '家居'
        WHEN LOWER(p.product_name) LIKE '%beauty%' OR LOWER(p.product_name) LIKE '%cosmetic%' THEN '美妆'
        ELSE '其他'
      END as category,
      COUNT(DISTINCT p.offer_id) as product_count,
      SUM(p.quantity) as total_quantity,
      SUM(p.total_price) as total_revenue
    FROM order_products p
    JOIN orders o ON p.order_id = o.id
    ${whereClause}
    GROUP BY category
    ORDER BY total_revenue DESC
  `;
  
  queryParams.pop(); // 移除limit参数
  const categoryAnalysis = await env.DB.prepare(categoryQuery).bind(...queryParams).all();

  // 价格区间分析
  const priceRangeQuery = `
    SELECT 
      CASE 
        WHEN p.price < 100 THEN '0-100'
        WHEN p.price < 500 THEN '100-500'
        WHEN p.price < 1000 THEN '500-1000'
        WHEN p.price < 5000 THEN '1000-5000'
        ELSE '5000+'
      END as price_range,
      COUNT(*) as product_count,
      SUM(p.quantity) as total_quantity,
      SUM(p.total_price) as total_revenue
    FROM order_products p
    JOIN orders o ON p.order_id = o.id
    ${whereClause}
    GROUP BY price_range
    ORDER BY 
      CASE 
        WHEN price_range = '0-100' THEN 1
        WHEN price_range = '100-500' THEN 2
        WHEN price_range = '500-1000' THEN 3
        WHEN price_range = '1000-5000' THEN 4
        ELSE 5
      END
  `;
  
  const priceRangeAnalysis = await env.DB.prepare(priceRangeQuery).bind(...queryParams).all();

  const response: ApiResponse = {
    success: true,
    data: {
      top_products_by_revenue: productRanking.results,
      top_products_by_quantity: quantityRanking.results,
      category_analysis: categoryAnalysis.results,
      price_range_analysis: priceRangeAnalysis.results,
      total_unique_products: await getTotalUniqueProducts(whereClause, queryParams, env)
    },
    timestamp: new Date().toISOString()
  };

  return Response.json(response, { headers: corsHeaders });
}

/**
 * 获取城市分析
 */
async function getCityAnalytics(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const storeIds = url.searchParams.get('store_ids')?.split(',');
  const dateFrom = url.searchParams.get('date_from');
  const dateTo = url.searchParams.get('date_to');
  const limit = parseInt(url.searchParams.get('limit') || '20');

  let whereClause = 'WHERE customer_city IS NOT NULL';
  const queryParams: any[] = [];
  
  if (storeIds && storeIds.length > 0) {
    whereClause += ` AND store_id IN (${storeIds.map(() => '?').join(',')})`;
    queryParams.push(...storeIds);
  }
  
  if (dateFrom) {
    whereClause += ` AND order_date >= ?`;
    queryParams.push(dateFrom);
  }
  
  if (dateTo) {
    whereClause += ` AND order_date <= ?`;
    queryParams.push(dateTo);
  }

  // 城市订单分析
  const cityAnalysisQuery = `
    SELECT 
      customer_city,
      customer_region,
      COUNT(*) as order_count,
      SUM(total_amount) as total_revenue,
      AVG(total_amount) as avg_order_value,
      COUNT(DISTINCT customer_name) as unique_customers,
      COUNT(DISTINCT store_id) as store_coverage,
      MIN(order_date) as first_order_date,
      MAX(order_date) as last_order_date,
      ROUND(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER(), 2) as percentage
    FROM orders
    ${whereClause}
    GROUP BY customer_city, customer_region
    ORDER BY total_revenue DESC
    LIMIT ?
  `;
  
  queryParams.push(limit);
  const cityAnalysis = await env.DB.prepare(cityAnalysisQuery).bind(...queryParams).all();

  // 地区汇总分析
  queryParams.pop(); // 移除limit参数
  const regionQuery = `
    SELECT 
      customer_region,
      COUNT(DISTINCT customer_city) as city_count,
      COUNT(*) as order_count,
      SUM(total_amount) as total_revenue,
      AVG(total_amount) as avg_order_value
    FROM orders
    ${whereClause} AND customer_region IS NOT NULL
    GROUP BY customer_region
    ORDER BY total_revenue DESC
  `;
  
  const regionAnalysis = await env.DB.prepare(regionQuery).bind(...queryParams).all();

  // 配送方式分析
  const deliveryAnalysisQuery = `
    SELECT 
      delivery_type,
      COUNT(*) as order_count,
      SUM(total_amount) as total_revenue,
      COUNT(DISTINCT customer_city) as city_coverage,
      AVG(total_amount) as avg_order_value
    FROM orders
    ${whereClause} AND delivery_type IS NOT NULL
    GROUP BY delivery_type
    ORDER BY order_count DESC
  `;
  
  const deliveryAnalysis = await env.DB.prepare(deliveryAnalysisQuery).bind(...queryParams).all();

  const response: ApiResponse = {
    success: true,
    data: {
      top_cities: cityAnalysis.results,
      region_summary: regionAnalysis.results,
      delivery_analysis: deliveryAnalysis.results,
      total_cities: await getTotalCityCount(whereClause, queryParams, env),
      coverage_map: await getCoverageMap(whereClause, queryParams, env)
    },
    timestamp: new Date().toISOString()
  };

  return Response.json(response, { headers: corsHeaders });
}

/**
 * 数据导出
 */
async function exportData(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const format = url.searchParams.get('format') || 'csv';
  const type = url.searchParams.get('type') || 'orders'; // orders, products, summary
  const storeIds = url.searchParams.get('store_ids')?.split(',');
  const dateFrom = url.searchParams.get('date_from');
  const dateTo = url.searchParams.get('date_to');

  let whereClause = 'WHERE 1=1';
  const queryParams: any[] = [];
  
  if (storeIds && storeIds.length > 0) {
    whereClause += ` AND store_id IN (${storeIds.map(() => '?').join(',')})`;
    queryParams.push(...storeIds);
  }
  
  if (dateFrom) {
    whereClause += ` AND order_date >= ?`;
    queryParams.push(dateFrom);
  }
  
  if (dateTo) {
    whereClause += ` AND order_date <= ?`;
    queryParams.push(dateTo);
  }

  let data: any[] = [];
  let filename = '';
  
  switch (type) {
    case 'orders':
      const ordersQuery = `
        SELECT 
          o.posting_number,
          o.store_name,
          o.order_date,
          o.status_display,
          o.customer_name,
          o.customer_city,
          o.customer_region,
          o.delivery_type,
          o.total_amount,
          o.is_premium
        FROM orders o
        ${whereClause}
        ORDER BY o.order_date DESC
      `;
      const ordersResult = await env.DB.prepare(ordersQuery).bind(...queryParams).all();
      data = ordersResult.results;
      filename = `orders_export_${new Date().toISOString().split('T')[0]}`;
      break;

    case 'products':
      const productsQuery = `
        SELECT 
          p.offer_id,
          p.product_name,
          p.sku,
          SUM(p.quantity) as total_quantity,
          SUM(p.total_price) as total_revenue,
          COUNT(DISTINCT p.order_id) as order_count,
          AVG(p.price) as avg_price
        FROM order_products p
        JOIN orders o ON p.order_id = o.id
        ${whereClause}
        GROUP BY p.offer_id, p.product_name, p.sku
        ORDER BY total_revenue DESC
      `;
      const productsResult = await env.DB.prepare(productsQuery).bind(...queryParams).all();
      data = productsResult.results;
      filename = `products_export_${new Date().toISOString().split('T')[0]}`;
      break;
  }

  if (format === 'csv') {
    const csv = convertToCSV(data);
    return new Response(csv, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/csv',
        'Content-Disposition': `attachment; filename="${filename}.csv"`
      }
    });
  } else {
    const response: ApiResponse = {
      success: true,
      data: { 
        records: data,
        count: data.length,
        exported_at: new Date().toISOString()
      },
      timestamp: new Date().toISOString()
    };
    
    return Response.json(response, { headers: corsHeaders });
  }
}

/**
 * 获取仪表板数据
 */
async function getDashboardData(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const storeIds = url.searchParams.get('store_ids')?.split(',');
  
  // 获取最近30天和前30天的数据进行对比
  const today = new Date();
  const thirtyDaysAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
  const sixtyDaysAgo = new Date(today.getTime() - 60 * 24 * 60 * 60 * 1000);
  
  const currentPeriod = {
    from: thirtyDaysAgo.toISOString().split('T')[0],
    to: today.toISOString().split('T')[0]
  };
  
  const previousPeriod = {
    from: sixtyDaysAgo.toISOString().split('T')[0],  
    to: thirtyDaysAgo.toISOString().split('T')[0]
  };

  // 构建查询条件
  let storeCondition = '';
  const storeParams: any[] = [];
  
  if (storeIds && storeIds.length > 0) {
    storeCondition = ` AND store_id IN (${storeIds.map(() => '?').join(',')})`;
    storeParams.push(...storeIds);
  }

  // 当前期间数据
  const currentStatsQuery = `
    SELECT 
      COUNT(*) as total_orders,
      SUM(total_amount) as total_revenue,
      AVG(total_amount) as avg_order_value,
      COUNT(DISTINCT customer_city) as unique_cities
    FROM orders
    WHERE order_date >= ? AND order_date <= ? ${storeCondition}
  `;
  
  const currentStats = await env.DB.prepare(currentStatsQuery)
    .bind(currentPeriod.from, currentPeriod.to, ...storeParams).first();

  // 上一期间数据
  const previousStats = await env.DB.prepare(currentStatsQuery)
    .bind(previousPeriod.from, previousPeriod.to, ...storeParams).first();

  // 计算增长率
  const calculateGrowth = (current: number, previous: number) => {
    if (previous === 0) return current > 0 ? 100 : 0;
    return Number(((current - previous) / previous * 100).toFixed(2));
  };

  // 最近7天趋势
  const weeklyTrendQuery = `
    SELECT 
      DATE(order_date) as date,
      COUNT(*) as order_count,
      SUM(total_amount) as revenue
    FROM orders
    WHERE order_date >= ? ${storeCondition}
    GROUP BY DATE(order_date)
    ORDER BY date ASC
  `;
  
  const sevenDaysAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
  const weeklyTrend = await env.DB.prepare(weeklyTrendQuery)
    .bind(sevenDaysAgo.toISOString().split('T')[0], ...storeParams).all();

  // 状态分布
  const statusDistQuery = `
    SELECT 
      status_display,
      COUNT(*) as count,
      SUM(total_amount) as revenue
    FROM orders
    WHERE order_date >= ? ${storeCondition}
    GROUP BY status_display
    ORDER BY count DESC
  `;
  
  const statusDistribution = await env.DB.prepare(statusDistQuery)
    .bind(currentPeriod.from, ...storeParams).all();

  const response: ApiResponse = {
    success: true,
    data: {
      kpi_metrics: {
        total_orders: {
          current: currentStats.total_orders,
          previous: previousStats.total_orders,
          growth: calculateGrowth(currentStats.total_orders, previousStats.total_orders)
        },
        total_revenue: {
          current: currentStats.total_revenue,
          previous: previousStats.total_revenue,
          growth: calculateGrowth(currentStats.total_revenue, previousStats.total_revenue)
        },
        avg_order_value: {
          current: Number(currentStats.avg_order_value?.toFixed(2)),
          previous: Number(previousStats.avg_order_value?.toFixed(2)),
          growth: calculateGrowth(currentStats.avg_order_value, previousStats.avg_order_value)
        },
        unique_cities: {
          current: currentStats.unique_cities,
          previous: previousStats.unique_cities,
          growth: calculateGrowth(currentStats.unique_cities, previousStats.unique_cities)
        }
      },
      weekly_trend: weeklyTrend.results,
      status_distribution: statusDistribution.results,
      period: currentPeriod
    },
    timestamp: new Date().toISOString()
  };

  return Response.json(response, { headers: corsHeaders });
}

/**
 * 执行自定义查询
 */
async function executeCustomQuery(request: Request, env: Env): Promise<Response> {
  const { query, params = [] } = await request.json();
  
  // 安全检查：只允许 SELECT 查询
  const trimmedQuery = query.trim().toLowerCase();
  if (!trimmedQuery.startsWith('select')) {
    return Response.json(
      { success: false, error: 'Only SELECT queries are allowed' },
      { status: 400, headers: corsHeaders }
    );
  }

  try {
    const result = await env.DB.prepare(query).bind(...params).all();
    
    const response: ApiResponse = {
      success: true,
      data: {
        results: result.results,
        count: result.results.length,
        query: query
      },
      timestamp: new Date().toISOString()
    };

    return Response.json(response, { headers: corsHeaders });
  } catch (error) {
    return Response.json(
      { 
        success: false, 
        error: 'Query execution failed',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 400, headers: corsHeaders }
    );
  }
}

// 辅助函数

function calculateGrowthMetrics(trends: any[]): any {
  if (trends.length < 2) return null;
  
  const latest = trends[trends.length - 1];
  const previous = trends[trends.length - 2];
  
  return {
    order_growth: previous.order_count ? 
      Number(((latest.order_count - previous.order_count) / previous.order_count * 100).toFixed(2)) : 0,
    revenue_growth: previous.revenue ? 
      Number(((latest.revenue - previous.revenue) / previous.revenue * 100).toFixed(2)) : 0,
    avg_order_growth: previous.avg_order_value ? 
      Number(((latest.avg_order_value - previous.avg_order_value) / previous.avg_order_value * 100).toFixed(2)) : 0
  };
}

async function getTotalUniqueProducts(whereClause: string, params: any[], env: Env): Promise<number> {
  const query = `
    SELECT COUNT(DISTINCT p.offer_id) as count
    FROM order_products p
    JOIN orders o ON p.order_id = o.id
    ${whereClause}
  `;
  const result = await env.DB.prepare(query).bind(...params).first();
  return result?.count || 0;
}

async function getTotalCityCount(whereClause: string, params: any[], env: Env): Promise<number> {
  const query = `SELECT COUNT(DISTINCT customer_city) as count FROM orders ${whereClause}`;
  const result = await env.DB.prepare(query).bind(...params).first();
  return result?.count || 0;
}

async function getCoverageMap(whereClause: string, params: any[], env: Env): Promise<any[]> {
  const query = `
    SELECT 
      customer_region,
      customer_city,
      COUNT(*) as order_count,
      SUM(total_amount) as revenue
    FROM orders 
    ${whereClause} AND customer_city IS NOT NULL
    GROUP BY customer_region, customer_city
    ORDER BY order_count DESC
    LIMIT 100
  `;
  const result = await env.DB.prepare(query).bind(...params).all();
  return result.results;
}

function convertToCSV(data: any[]): string {
  if (data.length === 0) return '';
  
  const headers = Object.keys(data[0]);
  const csvHeaders = headers.join(',');
  
  const csvRows = data.map(row => 
    headers.map(header => {
      const value = row[header];
      // 处理包含逗号或引号的值
      if (typeof value === 'string' && (value.includes(',') || value.includes('"'))) {
        return `"${value.replace(/"/g, '""')}"`;
      }
      return value ?? '';
    }).join(',')
  );
  
  return [csvHeaders, ...csvRows].join('\n');
}
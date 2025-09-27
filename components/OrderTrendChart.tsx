import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useStore } from '../contexts/StoreContext';
import { getFbsPostingList } from '../services/ozonApi';
import type { FbsPosting, Store } from '../types';
import type { Chart as ChartJS } from 'chart.js';

declare var Chart: any;

export interface OrderTrendData {
  date: string;
  amount: number;
  count: number;
}

interface OrderTrendChartProps {
  className?: string;
  height?: number;
  showOrderCount?: boolean; // 是否显示订单数量的第二条线
}

const OrderTrendChart: React.FC<OrderTrendChartProps> = ({
  className = '',
  height = 400,
  showOrderCount = false
}) => {
  const { stores, selectedStore } = useStore();
  const [trendData, setTrendData] = useState<OrderTrendData[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const chartRef = useRef<HTMLCanvasElement>(null);
  const chartInstance = useRef<ChartJS | null>(null);

  // 生成最近30天的日期列表
  const generateDateRange = useCallback(() => {
    const dates = [];
    const today = new Date();
    
    for (let i = 29; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(today.getDate() - i);
      dates.push(date.toISOString().split('T')[0]); // YYYY-MM-DD 格式
    }
    
    return dates;
  }, []);

  // 从订单中提取金额
  const extractOrderAmount = useCallback((posting: FbsPosting): number => {
    if (!posting.financial_data?.products) return 0;
    
    return posting.financial_data.products.reduce((total, product) => {
      const price = parseFloat(product.price) || 0;
      return total + price;
    }, 0);
  }, []);

  // 获取订单数据并聚合
  const fetchOrderTrendData = useCallback(async () => {
    setLoading(true);
    setError(null);
    
    try {
      const dates = generateDateRange();
      const startDate = dates[0];
      const endDate = dates[dates.length - 1];
      
      console.log(`📈 开始获取订单趋势数据: ${startDate} 到 ${endDate}`);
      
      // 确定要查询的店铺
      const storesToQuery = selectedStore ? [selectedStore] : stores;
      
      const allTrendData = new Map<string, { amount: number; count: number }>();
      
      // 初始化所有日期的数据
      dates.forEach(date => {
        allTrendData.set(date, { amount: 0, count: 0 });
      });

      // 为每个店铺获取订单数据
      for (const store of storesToQuery) {
        try {
          console.log(`🏪 获取店铺 [${store.name}] 的订单数据...`);
          
          // 获取订单列表
          const response = await getFbsPostingList(store, {
            dir: 'desc',
            filter: {},
            limit: 1000, // 获取更多数据以确保覆盖30天
            offset: 0,
            'with': {
              analytics_data: true,
              financial_data: true
            }
          });

          const postings = response.postings || [];
          console.log(`📦 店铺 [${store.name}] 获取到 ${postings.length} 个订单`);

          // 按创建日期聚合订单数据
          postings.forEach(posting => {
            if (!posting.created_at) return;
            
            // 解析订单创建日期
            const createdDate = new Date(posting.created_at).toISOString().split('T')[0];
            
            // 只处理最近30天的订单
            if (dates.includes(createdDate)) {
              const amount = extractOrderAmount(posting);
              const existing = allTrendData.get(createdDate) || { amount: 0, count: 0 };
              
              allTrendData.set(createdDate, {
                amount: existing.amount + amount,
                count: existing.count + 1
              });
            }
          });

        } catch (error) {
          console.error(`获取店铺 [${store.name}] 订单数据失败:`, error);
        }
      }

      // 转换为图表数据格式
      const chartData: OrderTrendData[] = dates.map(date => {
        const data = allTrendData.get(date) || { amount: 0, count: 0 };
        return {
          date,
          amount: data.amount,
          count: data.count
        };
      });

      console.log(`📊 订单趋势数据处理完成，共 ${chartData.length} 天数据`);
      console.log('数据示例:', chartData.slice(0, 5));

      setTrendData(chartData);

    } catch (error) {
      console.error('获取订单趋势数据失败:', error);
      setError(error instanceof Error ? error.message : '获取订单数据失败');
    } finally {
      setLoading(false);
    }
  }, [stores, selectedStore, generateDateRange, extractOrderAmount]);

  // 创建或更新图表
  useEffect(() => {
    if (!chartRef.current || !trendData.length) return;

    // 销毁现有图表
    if (chartInstance.current) {
      chartInstance.current.destroy();
    }

    // 准备图表数据
    const labels = trendData.map(item => {
      const date = new Date(item.date);
      return `${date.getMonth() + 1}/${date.getDate()}`;
    });

    const datasets = [
      {
        label: '订单金额 (¥)',
        data: trendData.map(item => item.amount),
        borderColor: '#3b82f6',
        backgroundColor: 'rgba(59, 130, 246, 0.1)',
        fill: true,
        tension: 0.4,
        yAxisID: 'y'
      }
    ];

    // 如果需要显示订单数量，添加第二个数据集
    if (showOrderCount) {
      datasets.push({
        label: '订单数量',
        data: trendData.map(item => item.count),
        borderColor: '#10b981',
        backgroundColor: 'rgba(16, 185, 129, 0.1)',
        fill: false,
        tension: 0.4,
        yAxisID: 'y1'
      });
    }

    // 创建新图表
    chartInstance.current = new Chart(chartRef.current, {
      type: 'line',
      data: {
        labels,
        datasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index' as const,
          intersect: false,
        },
        scales: {
          x: {
            display: true,
            title: {
              display: true,
              text: '日期'
            },
            ticks: {
              color: '#64748b'
            },
            grid: {
              color: '#e2e8f0'
            }
          },
          y: {
            type: 'linear' as const,
            display: true,
            position: 'left' as const,
            title: {
              display: true,
              text: '订单金额 (¥)'
            },
            ticks: {
              color: '#64748b',
              callback: function(value: any) {
                return '¥' + Number(value).toLocaleString();
              }
            },
            grid: {
              color: '#e2e8f0'
            },
            // 设置最小值为0，避免显示负数
            min: 0,
            // 根据实际数据设置合理的最大值
            suggestedMax: (() => {
              const maxValue = Math.max(...trendData.map(item => item.amount));
              return Math.max(maxValue * 1.2, 1000); // 至少显示到1000，并留20%边距
            })()
          },
          ...(showOrderCount ? {
            y1: {
              type: 'linear' as const,
              display: true,
              position: 'right' as const,
              title: {
                display: true,
                text: '订单数量'
              },
              ticks: {
                color: '#64748b'
              },
              grid: {
                drawOnChartArea: false,
              },
            }
          } : {})
        },
        plugins: {
          title: {
            display: true,
            text: '最近30天订单趋势',
            font: {
              size: 16,
              weight: 'bold'
            },
            color: '#1f2937'
          },
          legend: {
            display: true,
            position: 'top' as const,
            labels: {
              color: '#475569',
              usePointStyle: true,
              padding: 20
            }
          },
          tooltip: {
            callbacks: {
              title: function(context: any) {
                return `日期: ${context[0].label}`;
              },
              label: function(context: any) {
                const datasetLabel = context.dataset.label;
                if (datasetLabel.includes('金额')) {
                  return `${datasetLabel}: ¥${Number(context.parsed.y).toLocaleString()}`;
                } else {
                  return `${datasetLabel}: ${context.parsed.y}`;
                }
              }
            }
          }
        }
      }
    });

    return () => {
      if (chartInstance.current) {
        chartInstance.current.destroy();
      }
    };
  }, [trendData, showOrderCount]);

  // 初始化数据
  useEffect(() => {
    fetchOrderTrendData();
  }, [fetchOrderTrendData]);

  // 计算统计信息
  const totalAmount = trendData.reduce((sum, item) => sum + item.amount, 0);
  const totalOrders = trendData.reduce((sum, item) => sum + item.count, 0);
  const avgOrderValue = totalOrders > 0 ? totalAmount / totalOrders : 0;

  return (
    <div className={`bg-white border border-slate-200 rounded-lg shadow-sm p-6 ${className}`}>
      {loading && (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
          <span className="ml-2 text-slate-600">加载订单数据中...</span>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-center h-64 text-red-600">
          <div className="text-center">
            <p className="font-medium">数据加载失败</p>
            <p className="text-sm mt-1">{error}</p>
            <button
              onClick={fetchOrderTrendData}
              className="mt-3 px-4 py-2 text-sm bg-blue-600 text-white rounded hover:bg-blue-700"
            >
              重试
            </button>
          </div>
        </div>
      )}

      {!loading && !error && (
        <>
          {/* 统计信息 */}
          <div className="flex justify-between items-center mb-6">
            <div className="flex gap-6 text-sm">
              <div className="text-center">
                <p className="text-slate-500">总金额</p>
                <p className="font-bold text-lg text-blue-600">
                  ¥{totalAmount.toLocaleString()}
                </p>
              </div>
              <div className="text-center">
                <p className="text-slate-500">总订单</p>
                <p className="font-bold text-lg text-green-600">
                  {totalOrders.toLocaleString()}
                </p>
              </div>
              <div className="text-center">
                <p className="text-slate-500">平均客单价</p>
                <p className="font-bold text-lg text-purple-600">
                  ¥{avgOrderValue.toLocaleString()}
                </p>
              </div>
            </div>
            
            <button
              onClick={fetchOrderTrendData}
              disabled={loading}
              className="flex items-center gap-2 px-3 py-2 text-sm border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
            >
              <svg className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              刷新
            </button>
          </div>

          {/* 图表 */}
          <div style={{ height: `${height}px` }}>
            <canvas ref={chartRef}></canvas>
          </div>
        </>
      )}
    </div>
  );
};

export default OrderTrendChart;
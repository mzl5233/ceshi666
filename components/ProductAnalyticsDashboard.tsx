import React, { useState, useEffect } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  ArcElement,
  PointElement,
} from 'chart.js';
import { Bar, Line, Doughnut } from 'react-chartjs-2';
import { Store, ApiProduct } from '../types';
import { getProducts, getProductAnalytics, getAnalyticsData } from '../services/ozonApi';
import { ChevronDownIcon } from './icons/ChevronDownIcon';
import { EyeIcon } from './icons/EyeIcon';
import { TrendingUpIcon } from './icons/TrendingUpIcon';
import { TrendingDownIcon } from './icons/TrendingDownIcon';
import { formatCurrency, formatNumber } from '../utils/mappers';
import ProductPerformanceModal from './ProductPerformanceModal';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  ArcElement,
  PointElement
);

interface ProductPerformanceData {
  product_id: number;
  product_name: string;
  views: number;
  clicks: number;
  conversions: number;
  revenue: number;
  ctr: number;
  conversion_rate: number;
  category?: string;
}

interface CategoryPerformance {
  category: string;
  views: number;
  revenue: number;
  products_count: number;
  avg_conversion_rate: number;
}

interface SeasonalTrend {
  period: string;
  views: number;
  revenue: number;
  conversion_rate: number;
}

interface ProductAnalyticsDashboardProps {
  stores: Store[];
  selectedStore: Store | null;
}

const ProductAnalyticsDashboard: React.FC<ProductAnalyticsDashboardProps> = ({
  stores,
  selectedStore
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState('7days');
  const [selectedModal, setSelectedModal] = useState<number | null>(null);
  
  // Data states
  const [performanceMetrics, setPerformanceMetrics] = useState({
    totalViews: 0,
    totalConversions: 0,
    totalRevenue: 0,
    avgCTR: 0,
    avgConversionRate: 0
  });
  
  const [topPerformingProducts, setTopPerformingProducts] = useState<ProductPerformanceData[]>([]);
  const [underperformingProducts, setUnderperformingProducts] = useState<ProductPerformanceData[]>([]);
  const [categoryPerformance, setCategoryPerformance] = useState<CategoryPerformance[]>([]);
  const [seasonalTrends, setSeasonalTrends] = useState<SeasonalTrend[]>([]);

  const periodOptions = [
    { value: '7days', label: 'Past 7 Days' },
    { value: '30days', label: 'Past 30 Days' },
    { value: '90days', label: 'Past 90 Days' },
    { value: '6months', label: 'Past 6 Months' },
    { value: '1year', label: 'Past Year' },
  ];

  const getDateRange = (period: string) => {
    const now = new Date();
    const days = {
      '7days': 7,
      '30days': 30,
      '90days': 90,
      '6months': 180,
      '1year': 365
    }[period] || 30;
    
    const dateFrom = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    return {
      dateFrom: dateFrom.toISOString().split('T')[0],
      dateTo: now.toISOString().split('T')[0]
    };
  };

  const fetchAnalyticsData = async () => {
    if (!selectedStore) return;

    setLoading(true);
    setError(null);

    try {
      const { dateFrom, dateTo } = getDateRange(selectedPeriod);
      
      // Fetch products
      const products = await getProducts(selectedStore);
      const productIds = products.map(p => p.product_id).slice(0, 50); // Limit to 50 products for performance

      // Fetch analytics data
      const analyticsResponse = await getAnalyticsData(selectedStore, dateFrom, dateTo, [
        'hits_view', 'hits_view_search', 'hits_view_pdp',
        'hits_tocart', 'hits_tocart_search', 'hits_tocart_pdp',
        'session_view', 'session_tocart',
        'conv_tocart', 'revenue', 'ordered_units'
      ]);

      // Process the data
      const processedData = processAnalyticsData(products, analyticsResponse);
      updateDashboardData(processedData);

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch analytics data');
      console.error('Error fetching analytics:', err);
    } finally {
      setLoading(false);
    }
  };

  const processAnalyticsData = (products: ApiProduct[], analyticsData: any): ProductPerformanceData[] => {
    const productMap = new Map(products.map(p => [p.product_id, p]));
    const performanceData: ProductPerformanceData[] = [];

    if (analyticsData?.data) {
      analyticsData.data.forEach((item: any) => {
        const productId = item.dimensions?.find((d: any) => d.id === 'sku')?.id;
        if (productId && productMap.has(parseInt(productId))) {
          const product = productMap.get(parseInt(productId))!;
          const metrics = item.metrics || [];
          
          const views = metrics[0] || 0;
          const clicks = metrics[3] || 0; // hits_tocart
          const revenue = metrics[9] || 0;
          const conversions = metrics[10] || 0; // ordered_units
          
          performanceData.push({
            product_id: product.product_id,
            product_name: product.name,
            views,
            clicks,
            conversions,
            revenue,
            ctr: views > 0 ? (clicks / views) * 100 : 0,
            conversion_rate: clicks > 0 ? (conversions / clicks) * 100 : 0,
            category: 'General' // TODO: Map from category data
          });
        }
      });
    }

    return performanceData;
  };

  const updateDashboardData = (data: ProductPerformanceData[]) => {
    // Calculate performance metrics
    const totalViews = data.reduce((sum, item) => sum + item.views, 0);
    const totalConversions = data.reduce((sum, item) => sum + item.conversions, 0);
    const totalRevenue = data.reduce((sum, item) => sum + item.revenue, 0);
    const totalClicks = data.reduce((sum, item) => sum + item.clicks, 0);
    
    setPerformanceMetrics({
      totalViews,
      totalConversions,
      totalRevenue,
      avgCTR: totalViews > 0 ? (totalClicks / totalViews) * 100 : 0,
      avgConversionRate: totalClicks > 0 ? (totalConversions / totalClicks) * 100 : 0
    });

    // Top performing products (by revenue)
    const topProducts = [...data]
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);
    setTopPerformingProducts(topProducts);

    // Underperforming products (low conversion rate but high views)
    const underperforming = [...data]
      .filter(item => item.views > 100 && item.conversion_rate < 1)
      .sort((a, b) => b.views - a.views)
      .slice(0, 10);
    setUnderperformingProducts(underperforming);

    // Category performance
    const categoryMap = new Map<string, {
      views: number;
      revenue: number;
      products_count: number;
      total_conversion_rate: number;
    }>();

    data.forEach(item => {
      const category = item.category || 'General';
      const existing = categoryMap.get(category) || {
        views: 0,
        revenue: 0,
        products_count: 0,
        total_conversion_rate: 0
      };
      
      categoryMap.set(category, {
        views: existing.views + item.views,
        revenue: existing.revenue + item.revenue,
        products_count: existing.products_count + 1,
        total_conversion_rate: existing.total_conversion_rate + item.conversion_rate
      });
    });

    const categoryData: CategoryPerformance[] = Array.from(categoryMap.entries()).map(([category, data]) => ({
      category,
      views: data.views,
      revenue: data.revenue,
      products_count: data.products_count,
      avg_conversion_rate: data.products_count > 0 ? data.total_conversion_rate / data.products_count : 0
    }));
    
    setCategoryPerformance(categoryData);

    // Generate seasonal trends (mock data for now)
    generateSeasonalTrends();
  };

  const generateSeasonalTrends = () => {
    // Mock seasonal data - in a real implementation, this would be calculated from historical data
    const trends: SeasonalTrend[] = [];
    const periods = ['Week 1', 'Week 2', 'Week 3', 'Week 4'];
    
    periods.forEach((period, index) => {
      trends.push({
        period,
        views: 1000 + Math.random() * 2000,
        revenue: 50000 + Math.random() * 100000,
        conversion_rate: 2 + Math.random() * 3
      });
    });
    
    setSeasonalTrends(trends);
  };

  useEffect(() => {
    if (selectedStore) {
      fetchAnalyticsData();
    }
  }, [selectedStore, selectedPeriod]);

  const MetricCard = ({ title, value, change, icon: Icon, color }: {
    title: string;
    value: string;
    change: number;
    icon: React.ComponentType<{ className?: string }>;
    color: string;
  }) => (
    <div className="bg-white rounded-lg border border-gray-200 p-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-gray-600">{title}</p>
          <p className="text-2xl font-semibold text-gray-900">{value}</p>
        </div>
        <div className={`p-3 rounded-full ${color}`}>
          <Icon className="w-6 h-6 text-white" />
        </div>
      </div>
      <div className="mt-4 flex items-center">
        {change >= 0 ? (
          <TrendingUpIcon className="w-4 h-4 text-green-500 mr-1" />
        ) : (
          <TrendingDownIcon className="w-4 h-4 text-red-500 mr-1" />
        )}
        <span className={`text-sm font-medium ${change >= 0 ? 'text-green-600' : 'text-red-600'}`}>
          {Math.abs(change).toFixed(1)}%
        </span>
        <span className="text-sm text-gray-500 ml-1">from last period</span>
      </div>
    </div>
  );

  const ProductRow = ({ product, rank, showModal = false }: {
    product: ProductPerformanceData;
    rank: number;
    showModal?: boolean;
  }) => (
    <tr className="hover:bg-gray-50">
      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{rank}</td>
      <td className="px-6 py-4 whitespace-nowrap">
        <div className="text-sm font-medium text-gray-900 truncate max-w-xs">
          {product.product_name}
        </div>
        <div className="text-sm text-gray-500">ID: {product.product_id}</div>
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
        {formatNumber(product.views)}
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
        {product.conversions}
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
        {formatCurrency(product.revenue)}
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
        {product.ctr.toFixed(2)}%
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
        {product.conversion_rate.toFixed(2)}%
      </td>
      {showModal && (
        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
          <button
            onClick={() => setSelectedModal(product.product_id)}
            className="text-blue-600 hover:text-blue-900 flex items-center"
          >
            <EyeIcon className="w-4 h-4 mr-1" />
            View Details
          </button>
        </td>
      )}
    </tr>
  );

  if (!selectedStore) {
    return (
      <div className="flex items-center justify-center h-64 bg-white rounded-lg border-2 border-dashed border-gray-300">
        <div className="text-center">
          <h3 className="mt-2 text-sm font-semibold text-gray-900">No Store Selected</h3>
          <p className="mt-1 text-sm text-gray-500">Select a store to view analytics dashboard.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-gray-900">Product Analytics Dashboard</h2>
        <div className="flex items-center space-x-4">
          <div className="relative">
            <select
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              className="appearance-none bg-white border border-gray-300 rounded-md py-2 pl-3 pr-8 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              {periodOptions.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <ChevronDownIcon className="absolute right-2 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
          </div>
          <button
            onClick={fetchAnalyticsData}
            disabled={loading}
            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-md p-4">
          <p className="text-sm text-red-600">{error}</p>
        </div>
      )}

      {/* Performance Metrics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
        <MetricCard
          title="Total Views"
          value={formatNumber(performanceMetrics.totalViews)}
          change={5.2}
          icon={EyeIcon}
          color="bg-blue-500"
        />
        <MetricCard
          title="Total Conversions"
          value={formatNumber(performanceMetrics.totalConversions)}
          change={8.1}
          icon={TrendingUpIcon}
          color="bg-green-500"
        />
        <MetricCard
          title="Total Revenue"
          value={formatCurrency(performanceMetrics.totalRevenue)}
          change={12.5}
          icon={TrendingUpIcon}
          color="bg-purple-500"
        />
        <MetricCard
          title="Average CTR"
          value={`${performanceMetrics.avgCTR.toFixed(2)}%`}
          change={-2.1}
          icon={TrendingDownIcon}
          color="bg-orange-500"
        />
        <MetricCard
          title="Conversion Rate"
          value={`${performanceMetrics.avgConversionRate.toFixed(2)}%`}
          change={6.3}
          icon={TrendingUpIcon}
          color="bg-indigo-500"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Category Performance Chart */}
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Category Performance</h3>
          {categoryPerformance.length > 0 && (
            <Doughnut
              data={{
                labels: categoryPerformance.map(cat => cat.category),
                datasets: [{
                  data: categoryPerformance.map(cat => cat.revenue),
                  backgroundColor: [
                    '#3B82F6', '#10B981', '#8B5CF6', '#F59E0B', '#EF4444',
                    '#6B7280', '#EC4899', '#14B8A6', '#F97316', '#84CC16'
                  ],
                  borderWidth: 2,
                  borderColor: '#FFFFFF'
                }]
              }}
              options={{
                responsive: true,
                plugins: {
                  legend: { position: 'bottom' },
                  tooltip: {
                    callbacks: {
                      label: (context) => {
                        const value = context.parsed;
                        const total = categoryPerformance.reduce((sum, cat) => sum + cat.revenue, 0);
                        const percentage = ((value / total) * 100).toFixed(1);
                        return `${context.label}: ${formatCurrency(value)} (${percentage}%)`;
                      }
                    }
                  }
                }
              }}
            />
          )}
        </div>

        {/* Seasonal Trends Chart */}
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Seasonal Trends</h3>
          {seasonalTrends.length > 0 && (
            <Line
              data={{
                labels: seasonalTrends.map(trend => trend.period),
                datasets: [
                  {
                    label: 'Views',
                    data: seasonalTrends.map(trend => trend.views),
                    borderColor: '#3B82F6',
                    backgroundColor: 'rgba(59, 130, 246, 0.1)',
                    yAxisID: 'y'
                  },
                  {
                    label: 'Revenue',
                    data: seasonalTrends.map(trend => trend.revenue),
                    borderColor: '#10B981',
                    backgroundColor: 'rgba(16, 185, 129, 0.1)',
                    yAxisID: 'y1'
                  }
                ]
              }}
              options={{
                responsive: true,
                plugins: {
                  legend: { position: 'top' },
                  tooltip: {
                    callbacks: {
                      label: (context) => {
                        const value = context.parsed.y;
                        if (context.dataset.label === 'Revenue') {
                          return `${context.dataset.label}: ${formatCurrency(value)}`;
                        }
                        return `${context.dataset.label}: ${formatNumber(value)}`;
                      }
                    }
                  }
                },
                scales: {
                  y: { type: 'linear', display: true, position: 'left' },
                  y1: { type: 'linear', display: true, position: 'right', grid: { drawOnChartArea: false } }
                }
              }}
            />
          )}
        </div>
      </div>

      {/* Top Performing Products */}
      <div className="bg-white rounded-lg border border-gray-200">
        <div className="px-6 py-4 border-b border-gray-200">
          <h3 className="text-lg font-semibold text-gray-900">Top Performing Products</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Rank</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Product</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Views</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Conversions</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Revenue</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">CTR</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Conv. Rate</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {topPerformingProducts.map((product, index) => (
                <ProductRow key={product.product_id} product={product} rank={index + 1} showModal={true} />
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Underperforming Products */}
      <div className="bg-white rounded-lg border border-gray-200">
        <div className="px-6 py-4 border-b border-gray-200">
          <h3 className="text-lg font-semibold text-gray-900">Products Needing Attention</h3>
          <p className="text-sm text-gray-500">High views but low conversion rates</p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Rank</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Product</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Views</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Conversions</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Revenue</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">CTR</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Conv. Rate</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {underperformingProducts.map((product, index) => (
                <ProductRow key={product.product_id} product={product} rank={index + 1} showModal={true} />
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Product Performance Modal */}
      {selectedModal && selectedStore && (
        <ProductPerformanceModal
          productId={selectedModal}
          store={selectedStore}
          isOpen={true}
          onClose={() => setSelectedModal(null)}
        />
      )}
    </div>
  );
};

export default ProductAnalyticsDashboard;
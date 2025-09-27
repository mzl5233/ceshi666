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
  Filler,
} from 'chart.js';
import { Bar, Line, Doughnut } from 'react-chartjs-2';
import { Store } from '../types';
import { getProductInfoList, getProductAnalytics } from '../services/ozonApi';
import { formatCurrency, formatNumber } from '../utils/mappers';
import { XIcon } from './icons/XIcon';
import { StarIcon } from './icons/StarIcon';
import { TrendingUpIcon } from './icons/TrendingUpIcon';
import { TrendingDownIcon } from './icons/TrendingDownIcon';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  ArcElement,
  PointElement,
  Filler
);

interface ProductPerformanceModalProps {
  productId: number;
  store: Store;
  isOpen: boolean;
  onClose: () => void;
}

interface TrafficSource {
  source: string;
  visitors: number;
  conversions: number;
  revenue: number;
  conversionRate: number;
}

interface SearchKeyword {
  keyword: string;
  impressions: number;
  clicks: number;
  ctr: number;
  avgPosition: number;
}

interface CompetitorPrice {
  competitor: string;
  price: number;
  availability: string;
  rating: number;
}

interface ReviewAnalytics {
  totalReviews: number;
  averageRating: number;
  ratingDistribution: number[];
  sentiment: 'positive' | 'neutral' | 'negative';
  keyTopics: string[];
}

interface InventoryMetrics {
  currentStock: number;
  reservedStock: number;
  avgDailySales: number;
  daysOfStock: number;
  turnoverRate: number;
  stockoutRisk: 'low' | 'medium' | 'high';
}

const ProductPerformanceModal: React.FC<ProductPerformanceModalProps> = ({
  productId,
  store,
  isOpen,
  onClose
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('traffic');
  
  // Data states
  const [productInfo, setProductInfo] = useState<any>(null);
  const [trafficSources, setTrafficSources] = useState<TrafficSource[]>([]);
  const [searchKeywords, setSearchKeywords] = useState<SearchKeyword[]>([]);
  const [competitorPrices, setCompetitorPrices] = useState<CompetitorPrice[]>([]);
  const [reviewAnalytics, setReviewAnalytics] = useState<ReviewAnalytics | null>(null);
  const [inventoryMetrics, setInventoryMetrics] = useState<InventoryMetrics | null>(null);
  const [conversionFunnel, setConversionFunnel] = useState<{
    impressions: number;
    clicks: number;
    cartAdds: number;
    purchases: number;
  } | null>(null);

  const tabs = [
    { id: 'traffic', name: 'Traffic & Conversion', icon: TrendingUpIcon },
    { id: 'keywords', name: 'Search Keywords', icon: StarIcon },
    { id: 'competitors', name: 'Competitor Analysis', icon: TrendingDownIcon },
    { id: 'reviews', name: 'Reviews & Ratings', icon: StarIcon },
    { id: 'inventory', name: 'Inventory Metrics', icon: TrendingUpIcon },
  ];

  const fetchProductData = async () => {
    setLoading(true);
    setError(null);

    try {
      // Get basic product info
      const [stocksAndPrices] = await getProductInfoList(store, [productId]);
      if (stocksAndPrices.stocks.length > 0 || stocksAndPrices.prices.length > 0) {
        const stock = stocksAndPrices.stocks.find(s => s.product_id === productId);
        const price = stocksAndPrices.prices.find(p => p.product_id === productId);
        setProductInfo({ stock, price });
      }

      // Generate mock data for demonstration
      generateMockTrafficData();
      generateMockSearchKeywords();
      generateMockCompetitorPrices();
      generateMockReviewAnalytics();
      generateMockInventoryMetrics();
      generateMockConversionFunnel();

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch product data');
      console.error('Error fetching product performance data:', err);
    } finally {
      setLoading(false);
    }
  };

  const generateMockTrafficData = () => {
    const sources: TrafficSource[] = [
      {
        source: 'Organic Search',
        visitors: 2500,
        conversions: 125,
        revenue: 125000,
        conversionRate: 5.0
      },
      {
        source: 'Direct',
        visitors: 1800,
        conversions: 90,
        revenue: 90000,
        conversionRate: 5.0
      },
      {
        source: 'OZON Ads',
        visitors: 1200,
        conversions: 84,
        revenue: 84000,
        conversionRate: 7.0
      },
      {
        source: 'Category Browse',
        visitors: 950,
        conversions: 38,
        revenue: 38000,
        conversionRate: 4.0
      },
      {
        source: 'Recommendations',
        visitors: 700,
        conversions: 28,
        revenue: 28000,
        conversionRate: 4.0
      }
    ];
    setTrafficSources(sources);
  };

  const generateMockSearchKeywords = () => {
    const keywords: SearchKeyword[] = [
      { keyword: 'wireless headphones', impressions: 15000, clicks: 750, ctr: 5.0, avgPosition: 3.2 },
      { keyword: 'bluetooth earbuds', impressions: 12000, clicks: 600, ctr: 5.0, avgPosition: 2.8 },
      { keyword: 'noise cancelling headphones', impressions: 8000, clicks: 320, ctr: 4.0, avgPosition: 4.1 },
      { keyword: 'gaming headset', impressions: 6500, clicks: 195, ctr: 3.0, avgPosition: 5.2 },
      { keyword: 'sports headphones', impressions: 5200, clicks: 156, ctr: 3.0, avgPosition: 6.1 }
    ];
    setSearchKeywords(keywords);
  };

  const generateMockCompetitorPrices = () => {
    const competitors: CompetitorPrice[] = [
      { competitor: 'Competitor A', price: 2499, availability: 'In Stock', rating: 4.3 },
      { competitor: 'Competitor B', price: 2699, availability: 'Low Stock', rating: 4.1 },
      { competitor: 'Competitor C', price: 2399, availability: 'In Stock', rating: 4.5 },
      { competitor: 'Competitor D', price: 2799, availability: 'Out of Stock', rating: 4.0 },
      { competitor: 'Our Price', price: 2599, availability: 'In Stock', rating: 4.4 }
    ];
    setCompetitorPrices(competitors);
  };

  const generateMockReviewAnalytics = () => {
    setReviewAnalytics({
      totalReviews: 234,
      averageRating: 4.3,
      ratingDistribution: [12, 8, 15, 67, 132], // 1-5 stars
      sentiment: 'positive',
      keyTopics: ['sound quality', 'comfort', 'battery life', 'build quality', 'value for money']
    });
  };

  const generateMockInventoryMetrics = () => {
    setInventoryMetrics({
      currentStock: 156,
      reservedStock: 23,
      avgDailySales: 8.5,
      daysOfStock: 18,
      turnoverRate: 20.3,
      stockoutRisk: 'medium'
    });
  };

  const generateMockConversionFunnel = () => {
    setConversionFunnel({
      impressions: 45000,
      clicks: 2250,
      cartAdds: 450,
      purchases: 135
    });
  };

  useEffect(() => {
    if (isOpen && productId) {
      fetchProductData();
    }
  }, [isOpen, productId]);

  if (!isOpen) return null;

  const renderTrafficTab = () => (
    <div className="space-y-6">
      {/* Conversion Funnel */}
      <div className="bg-gray-50 rounded-lg p-6">
        <h4 className="text-lg font-semibold text-gray-900 mb-4">Conversion Funnel</h4>
        {conversionFunnel && (
          <div className="grid grid-cols-4 gap-4">
            <div className="text-center">
              <div className="bg-blue-500 text-white p-4 rounded-lg">
                <div className="text-2xl font-bold">{formatNumber(conversionFunnel.impressions)}</div>
                <div className="text-sm">Impressions</div>
              </div>
            </div>
            <div className="text-center">
              <div className="bg-green-500 text-white p-4 rounded-lg">
                <div className="text-2xl font-bold">{formatNumber(conversionFunnel.clicks)}</div>
                <div className="text-sm">Clicks</div>
                <div className="text-xs mt-1">
                  {((conversionFunnel.clicks / conversionFunnel.impressions) * 100).toFixed(1)}% CTR
                </div>
              </div>
            </div>
            <div className="text-center">
              <div className="bg-orange-500 text-white p-4 rounded-lg">
                <div className="text-2xl font-bold">{formatNumber(conversionFunnel.cartAdds)}</div>
                <div className="text-sm">Cart Adds</div>
                <div className="text-xs mt-1">
                  {((conversionFunnel.cartAdds / conversionFunnel.clicks) * 100).toFixed(1)}% Rate
                </div>
              </div>
            </div>
            <div className="text-center">
              <div className="bg-purple-500 text-white p-4 rounded-lg">
                <div className="text-2xl font-bold">{formatNumber(conversionFunnel.purchases)}</div>
                <div className="text-sm">Purchases</div>
                <div className="text-xs mt-1">
                  {((conversionFunnel.purchases / conversionFunnel.cartAdds) * 100).toFixed(1)}% Rate
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Traffic Sources */}
      <div>
        <h4 className="text-lg font-semibold text-gray-900 mb-4">Traffic Sources</h4>
        <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Source</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Visitors</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Conversions</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Revenue</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Conv. Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {trafficSources.map((source, index) => (
                <tr key={index}>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                    {source.source}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {formatNumber(source.visitors)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {source.conversions}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {formatCurrency(source.revenue)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {source.conversionRate.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const renderKeywordsTab = () => (
    <div className="space-y-6">
      <div>
        <h4 className="text-lg font-semibold text-gray-900 mb-4">Top Search Keywords</h4>
        <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Keyword</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Impressions</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Clicks</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">CTR</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Avg Position</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {searchKeywords.map((keyword, index) => (
                <tr key={index}>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                    {keyword.keyword}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {formatNumber(keyword.impressions)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {formatNumber(keyword.clicks)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {keyword.ctr.toFixed(1)}%
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {keyword.avgPosition.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const renderCompetitorsTab = () => (
    <div className="space-y-6">
      <div>
        <h4 className="text-lg font-semibold text-gray-900 mb-4">Competitor Price Comparison</h4>
        <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Competitor</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Price</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Availability</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Rating</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Position</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {competitorPrices.map((competitor, index) => (
                <tr key={index} className={competitor.competitor === 'Our Price' ? 'bg-blue-50' : ''}>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                    {competitor.competitor}
                    {competitor.competitor === 'Our Price' && (
                      <span className="ml-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                        Us
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {formatCurrency(competitor.price)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      competitor.availability === 'In Stock' ? 'bg-green-100 text-green-800' :
                      competitor.availability === 'Low Stock' ? 'bg-yellow-100 text-yellow-800' :
                      'bg-red-100 text-red-800'
                    }`}>
                      {competitor.availability}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    <div className="flex items-center">
                      <StarIcon className="w-4 h-4 text-yellow-400 mr-1" />
                      {competitor.rating.toFixed(1)}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {index + 1}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const renderReviewsTab = () => (
    <div className="space-y-6">
      {reviewAnalytics && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <h4 className="text-sm font-medium text-gray-500 mb-2">Total Reviews</h4>
              <p className="text-3xl font-bold text-gray-900">{reviewAnalytics.totalReviews}</p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <h4 className="text-sm font-medium text-gray-500 mb-2">Average Rating</h4>
              <div className="flex items-center">
                <p className="text-3xl font-bold text-gray-900 mr-2">{reviewAnalytics.averageRating}</p>
                <div className="flex">
                  {[...Array(5)].map((_, i) => (
                    <StarIcon
                      key={i}
                      className={`w-6 h-6 ${
                        i < Math.floor(reviewAnalytics.averageRating) ? 'text-yellow-400' : 'text-gray-300'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <h4 className="text-sm font-medium text-gray-500 mb-2">Sentiment</h4>
              <span className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-medium ${
                reviewAnalytics.sentiment === 'positive' ? 'bg-green-100 text-green-800' :
                reviewAnalytics.sentiment === 'neutral' ? 'bg-yellow-100 text-yellow-800' :
                'bg-red-100 text-red-800'
              }`}>
                {reviewAnalytics.sentiment.charAt(0).toUpperCase() + reviewAnalytics.sentiment.slice(1)}
              </span>
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-lg p-6">
            <h4 className="text-lg font-semibold text-gray-900 mb-4">Rating Distribution</h4>
            <Bar
              data={{
                labels: ['1 Star', '2 Stars', '3 Stars', '4 Stars', '5 Stars'],
                datasets: [{
                  data: reviewAnalytics.ratingDistribution,
                  backgroundColor: ['#EF4444', '#F97316', '#F59E0B', '#10B981', '#059669'],
                  borderWidth: 1
                }]
              }}
              options={{
                responsive: true,
                plugins: { legend: { display: false } },
                scales: { y: { beginAtZero: true } }
              }}
            />
          </div>

          <div className="bg-white border border-gray-200 rounded-lg p-6">
            <h4 className="text-lg font-semibold text-gray-900 mb-4">Key Topics Mentioned</h4>
            <div className="flex flex-wrap gap-2">
              {reviewAnalytics.keyTopics.map((topic, index) => (
                <span
                  key={index}
                  className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-blue-100 text-blue-800"
                >
                  {topic}
                </span>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );

  const renderInventoryTab = () => (
    <div className="space-y-6">
      {inventoryMetrics && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-6">
            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <h4 className="text-sm font-medium text-gray-500 mb-2">Current Stock</h4>
              <p className="text-3xl font-bold text-gray-900">{inventoryMetrics.currentStock}</p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <h4 className="text-sm font-medium text-gray-500 mb-2">Reserved</h4>
              <p className="text-3xl font-bold text-gray-900">{inventoryMetrics.reservedStock}</p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <h4 className="text-sm font-medium text-gray-500 mb-2">Available</h4>
              <p className="text-3xl font-bold text-gray-900">
                {inventoryMetrics.currentStock - inventoryMetrics.reservedStock}
              </p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <h4 className="text-sm font-medium text-gray-500 mb-2">Avg Daily Sales</h4>
              <p className="text-3xl font-bold text-gray-900">{inventoryMetrics.avgDailySales}</p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <h4 className="text-sm font-medium text-gray-500 mb-2">Days of Stock</h4>
              <p className="text-3xl font-bold text-gray-900">{inventoryMetrics.daysOfStock}</p>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <h4 className="text-sm font-medium text-gray-500 mb-2">Stockout Risk</h4>
              <span className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-medium ${
                inventoryMetrics.stockoutRisk === 'low' ? 'bg-green-100 text-green-800' :
                inventoryMetrics.stockoutRisk === 'medium' ? 'bg-yellow-100 text-yellow-800' :
                'bg-red-100 text-red-800'
              }`}>
                {inventoryMetrics.stockoutRisk.charAt(0).toUpperCase() + inventoryMetrics.stockoutRisk.slice(1)}
              </span>
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-lg p-6">
            <h4 className="text-lg font-semibold text-gray-900 mb-4">Inventory Turnover</h4>
            <div className="text-center">
              <p className="text-4xl font-bold text-blue-600">{inventoryMetrics.turnoverRate}</p>
              <p className="text-sm text-gray-500 mt-2">Times per year</p>
            </div>
          </div>
        </>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
      <div className="relative top-20 mx-auto p-5 border w-11/12 max-w-6xl shadow-lg rounded-md bg-white">
        {/* Header */}
        <div className="flex justify-between items-center pb-4 border-b border-gray-200">
          <h3 className="text-lg font-semibold text-gray-900">
            Product Performance Analysis - ID: {productId}
          </h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <XIcon className="w-6 h-6" />
          </button>
        </div>

        {loading && (
          <div className="flex justify-center items-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-md p-4 my-4">
            <p className="text-sm text-red-600">{error}</p>
          </div>
        )}

        {!loading && !error && (
          <>
            {/* Tabs */}
            <div className="border-b border-gray-200 mt-4">
              <nav className="-mb-px flex space-x-8">
                {tabs.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center py-2 px-1 border-b-2 font-medium text-sm ${
                      activeTab === tab.id
                        ? 'border-blue-500 text-blue-600'
                        : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                    }`}
                  >
                    <tab.icon className="w-4 h-4 mr-2" />
                    {tab.name}
                  </button>
                ))}
              </nav>
            </div>

            {/* Tab Content */}
            <div className="mt-6">
              {activeTab === 'traffic' && renderTrafficTab()}
              {activeTab === 'keywords' && renderKeywordsTab()}
              {activeTab === 'competitors' && renderCompetitorsTab()}
              {activeTab === 'reviews' && renderReviewsTab()}
              {activeTab === 'inventory' && renderInventoryTab()}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default ProductPerformanceModal;
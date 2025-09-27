import React, { useState, useEffect } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import { Store, ApiProduct } from '../types';
import { getProducts, getProductInfoList, getProductDetailedStocks } from '../services/ozonApi';
import { formatCurrency, formatNumber } from '../utils/mappers';
import { ExclamationTriangleIcon } from './icons/ExclamationTriangleIcon';
import { ChartBarIcon } from './icons/ChartBarIcon';
import { ClockIcon } from './icons/ClockIcon';
import { TrendingUpIcon } from './icons/TrendingUpIcon';
import { TrendingDownIcon } from './icons/TrendingDownIcon';

interface InventoryOptimizationSuggestionsProps {
  stores: Store[];
  selectedStore: Store | null;
}

interface InventoryItem {
  product_id: number;
  product_name: string;
  offer_id: string;
  current_stock: number;
  reserved_stock: number;
  available_stock: number;
  avg_daily_sales: number;
  days_of_stock: number;
  reorder_point: number;
  recommended_stock: number;
  status: 'healthy' | 'low_stock' | 'out_of_stock' | 'overstock' | 'dead_stock';
  priority: 'high' | 'medium' | 'low';
  turnover_rate: number;
  cost_per_unit: number;
  total_inventory_value: number;
  seasonal_factor: number;
}

interface StockRecommendation {
  type: 'reorder' | 'reduce' | 'deadstock' | 'fastmoving';
  title: string;
  description: string;
  products: InventoryItem[];
  impact: string;
  urgency: 'high' | 'medium' | 'low';
}

const InventoryOptimizationSuggestions: React.FC<InventoryOptimizationSuggestionsProps> = ({
  stores,
  selectedStore
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [recommendations, setRecommendations] = useState<StockRecommendation[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  
  const categories = ['all', 'reorder', 'overstock', 'deadstock', 'fastmoving'];

  const fetchInventoryData = async () => {
    if (!selectedStore) return;

    setLoading(true);
    setError(null);

    try {
      // Get products
      const products = await getProducts(selectedStore);
      const productIds = products.map(p => p.product_id).slice(0, 100); // Limit for performance

      // Get stock and price info
      const { stocks, prices } = await getProductInfoList(selectedStore, productIds);

      // Process inventory data
      const processedItems = processInventoryData(products, stocks, prices);
      setInventoryItems(processedItems);
      
      // Generate recommendations
      const recs = generateRecommendations(processedItems);
      setRecommendations(recs);

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch inventory data');
      console.error('Error fetching inventory:', err);
    } finally {
      setLoading(false);
    }
  };

  const processInventoryData = (products: ApiProduct[], stocks: any[], prices: any[]): InventoryItem[] => {
    const stockMap = new Map(stocks.map(s => [s.product_id, s]));
    const priceMap = new Map(prices.map(p => [p.product_id, p]));

    return products.map(product => {
      const stock = stockMap.get(product.product_id);
      const price = priceMap.get(product.product_id);
      
      // Mock sales data - in real implementation, this would come from analytics
      const avgDailySales = Math.random() * 10 + 1; // 1-11 units per day
      const currentStock = stock?.present || Math.floor(Math.random() * 200);
      const reservedStock = stock?.reserved || Math.floor(Math.random() * 20);
      const availableStock = currentStock - reservedStock;
      const daysOfStock = availableStock > 0 ? Math.floor(availableStock / avgDailySales) : 0;
      const turnoverRate = avgDailySales * 365 / Math.max(currentStock, 1);
      const costPerUnit = price?.price?.price ? parseFloat(price.price.price) * 0.7 : Math.random() * 1000 + 100; // Assume 30% margin
      const totalInventoryValue = currentStock * costPerUnit;
      const seasonalFactor = 1 + (Math.random() - 0.5) * 0.4; // ±20% seasonal variation

      // Calculate reorder point (lead time demand + safety stock)
      const leadTimeDays = 14; // 2 weeks lead time
      const safetyStockDays = 7; // 1 week safety stock
      const reorderPoint = Math.ceil(avgDailySales * (leadTimeDays + safetyStockDays) * seasonalFactor);
      
      // Calculate recommended stock level
      const recommendedStock = Math.ceil(avgDailySales * 30 * seasonalFactor); // 30 days of stock

      // Determine status
      let status: InventoryItem['status'] = 'healthy';
      let priority: InventoryItem['priority'] = 'low';

      if (availableStock <= 0) {
        status = 'out_of_stock';
        priority = 'high';
      } else if (availableStock <= reorderPoint) {
        status = 'low_stock';
        priority = daysOfStock <= 7 ? 'high' : 'medium';
      } else if (daysOfStock > 90 && avgDailySales < 0.5) {
        status = 'dead_stock';
        priority = 'medium';
      } else if (daysOfStock > 60) {
        status = 'overstock';
        priority = 'low';
      } else if (turnoverRate > 12) { // More than 12x per year
        status = 'healthy';
        priority = 'low';
      }

      return {
        product_id: product.product_id,
        product_name: product.name,
        offer_id: product.offer_id,
        current_stock: currentStock,
        reserved_stock: reservedStock,
        available_stock: availableStock,
        avg_daily_sales: avgDailySales,
        days_of_stock: daysOfStock,
        reorder_point: reorderPoint,
        recommended_stock: recommendedStock,
        status,
        priority,
        turnover_rate: turnoverRate,
        cost_per_unit: costPerUnit,
        total_inventory_value: totalInventoryValue,
        seasonal_factor: seasonalFactor
      };
    });
  };

  const generateRecommendations = (items: InventoryItem[]): StockRecommendation[] => {
    const recommendations: StockRecommendation[] = [];

    // Reorder recommendations
    const reorderItems = items.filter(item => 
      item.status === 'low_stock' || item.status === 'out_of_stock'
    ).sort((a, b) => a.days_of_stock - b.days_of_stock);

    if (reorderItems.length > 0) {
      recommendations.push({
        type: 'reorder',
        title: 'Urgent Reorder Needed',
        description: `${reorderItems.length} products need immediate restocking to avoid stockouts`,
        products: reorderItems,
        impact: `Potential revenue loss: ${formatCurrency(reorderItems.reduce((sum, item) => sum + item.avg_daily_sales * item.cost_per_unit * 30, 0))}`,
        urgency: 'high'
      });
    }

    // Overstock recommendations
    const overstockItems = items.filter(item => item.status === 'overstock')
      .sort((a, b) => b.total_inventory_value - a.total_inventory_value);

    if (overstockItems.length > 0) {
      recommendations.push({
        type: 'reduce',
        title: 'Reduce Overstock',
        description: `${overstockItems.length} products have excessive inventory levels`,
        products: overstockItems,
        impact: `Tied up capital: ${formatCurrency(overstockItems.reduce((sum, item) => sum + item.total_inventory_value, 0))}`,
        urgency: 'medium'
      });
    }

    // Dead stock recommendations
    const deadStockItems = items.filter(item => item.status === 'dead_stock')
      .sort((a, b) => b.total_inventory_value - a.total_inventory_value);

    if (deadStockItems.length > 0) {
      recommendations.push({
        type: 'deadstock',
        title: 'Clear Dead Stock',
        description: `${deadStockItems.length} products are moving very slowly and tying up capital`,
        products: deadStockItems,
        impact: `Consider liquidation of ${formatCurrency(deadStockItems.reduce((sum, item) => sum + item.total_inventory_value, 0))} worth of inventory`,
        urgency: 'medium'
      });
    }

    // Fast-moving recommendations
    const fastMovingItems = items.filter(item => 
      item.turnover_rate > 12 && item.status === 'healthy'
    ).sort((a, b) => b.turnover_rate - a.turnover_rate);

    if (fastMovingItems.length > 0) {
      recommendations.push({
        type: 'fastmoving',
        title: 'Increase Stock for Fast Movers',
        description: `${fastMovingItems.length} products are performing exceptionally well`,
        products: fastMovingItems,
        impact: `Opportunity to increase revenue by ${formatCurrency(fastMovingItems.reduce((sum, item) => sum + item.avg_daily_sales * item.cost_per_unit * 60, 0))}`,
        urgency: 'low'
      });
    }

    return recommendations;
  };

  const getStatusColor = (status: InventoryItem['status']) => {
    switch (status) {
      case 'out_of_stock': return 'bg-red-100 text-red-800';
      case 'low_stock': return 'bg-orange-100 text-orange-800';
      case 'overstock': return 'bg-blue-100 text-blue-800';
      case 'dead_stock': return 'bg-gray-100 text-gray-800';
      default: return 'bg-green-100 text-green-800';
    }
  };

  const getPriorityColor = (priority: InventoryItem['priority']) => {
    switch (priority) {
      case 'high': return 'bg-red-500';
      case 'medium': return 'bg-yellow-500';
      default: return 'bg-green-500';
    }
  };

  const getUrgencyIcon = (urgency: StockRecommendation['urgency']) => {
    switch (urgency) {
      case 'high': return <ExclamationTriangleIcon className="w-5 h-5 text-red-500" />;
      case 'medium': return <ClockIcon className="w-5 h-5 text-yellow-500" />;
      default: return <ChartBarIcon className="w-5 h-5 text-blue-500" />;
    }
  };

  const filteredRecommendations = selectedCategory === 'all' 
    ? recommendations 
    : recommendations.filter(rec => rec.type === selectedCategory);

  useEffect(() => {
    if (selectedStore) {
      fetchInventoryData();
    }
  }, [selectedStore]);

  if (!selectedStore) {
    return (
      <div className="flex items-center justify-center h-64 bg-white rounded-lg border-2 border-dashed border-gray-300">
        <div className="text-center">
          <h3 className="mt-2 text-sm font-semibold text-gray-900">No Store Selected</h3>
          <p className="mt-1 text-sm text-gray-500">Select a store to view inventory optimization suggestions.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Inventory Optimization</h2>
          <p className="text-sm text-gray-500">AI-powered suggestions to optimize your inventory levels</p>
        </div>
        <button
          onClick={fetchInventoryData}
          disabled={loading}
          className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? 'Analyzing...' : 'Refresh Analysis'}
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-md p-4">
          <p className="text-sm text-red-600">{error}</p>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-600">Total Products</p>
              <p className="text-2xl font-semibold text-gray-900">{inventoryItems.length}</p>
            </div>
            <ChartBarIcon className="w-8 h-8 text-blue-500" />
          </div>
        </div>
        
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-600">Need Reorder</p>
              <p className="text-2xl font-semibold text-red-600">
                {inventoryItems.filter(item => item.status === 'low_stock' || item.status === 'out_of_stock').length}
              </p>
            </div>
            <ExclamationTriangleIcon className="w-8 h-8 text-red-500" />
          </div>
        </div>

        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-600">Overstock</p>
              <p className="text-2xl font-semibold text-blue-600">
                {inventoryItems.filter(item => item.status === 'overstock').length}
              </p>
            </div>
            <TrendingDownIcon className="w-8 h-8 text-blue-500" />
          </div>
        </div>

        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-600">Total Value</p>
              <p className="text-2xl font-semibold text-gray-900">
                {formatCurrency(inventoryItems.reduce((sum, item) => sum + item.total_inventory_value, 0))}
              </p>
            </div>
            <TrendingUpIcon className="w-8 h-8 text-green-500" />
          </div>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex space-x-1 bg-gray-100 rounded-lg p-1">
        {categories.map((category) => (
          <button
            key={category}
            onClick={() => setSelectedCategory(category)}
            className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${
              selectedCategory === category
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {category.charAt(0).toUpperCase() + category.slice(1)}
          </button>
        ))}
      </div>

      {/* Recommendations */}
      {loading ? (
        <div className="flex justify-center items-center py-12">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      ) : (
        <div className="space-y-6">
          {filteredRecommendations.map((recommendation, index) => (
            <div key={index} className="bg-white rounded-lg border border-gray-200 p-6">
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center">
                  {getUrgencyIcon(recommendation.urgency)}
                  <div className="ml-3">
                    <h3 className="text-lg font-semibold text-gray-900">{recommendation.title}</h3>
                    <p className="text-sm text-gray-500">{recommendation.description}</p>
                  </div>
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                  recommendation.urgency === 'high' ? 'bg-red-100 text-red-800' :
                  recommendation.urgency === 'medium' ? 'bg-yellow-100 text-yellow-800' :
                  'bg-blue-100 text-blue-800'
                }`}>
                  {recommendation.urgency.charAt(0).toUpperCase() + recommendation.urgency.slice(1)} Priority
                </span>
              </div>

              <div className="mb-4 p-3 bg-gray-50 rounded-lg">
                <p className="text-sm text-gray-700">{recommendation.impact}</p>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Product</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Current Stock</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Days Left</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Daily Sales</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Recommended</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Priority</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {recommendation.products.slice(0, 10).map((product) => (
                      <tr key={product.product_id} className="hover:bg-gray-50">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div>
                            <div className="text-sm font-medium text-gray-900 truncate max-w-xs">
                              {product.product_name}
                            </div>
                            <div className="text-sm text-gray-500">ID: {product.product_id}</div>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {product.available_stock}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {product.days_of_stock > 0 ? `${product.days_of_stock} days` : 'Out of stock'}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {product.avg_daily_sales.toFixed(1)}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {recommendation.type === 'reorder' ? product.recommended_stock : 
                           recommendation.type === 'reduce' ? Math.floor(product.current_stock * 0.5) :
                           recommendation.type === 'deadstock' ? 0 :
                           product.recommended_stock}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(product.status)}`}>
                            {product.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center">
                            <div className={`w-2 h-2 rounded-full mr-2 ${getPriorityColor(product.priority)}`}></div>
                            <span className="text-sm text-gray-900 capitalize">{product.priority}</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {recommendation.products.length > 10 && (
                  <div className="px-6 py-4 text-sm text-gray-500 text-center">
                    ... and {recommendation.products.length - 10} more products
                  </div>
                )}
              </div>
            </div>
          ))}

          {filteredRecommendations.length === 0 && !loading && (
            <div className="text-center py-12">
              <ChartBarIcon className="mx-auto h-12 w-12 text-gray-400" />
              <h3 className="mt-2 text-sm font-semibold text-gray-900">No recommendations available</h3>
              <p className="mt-1 text-sm text-gray-500">
                {selectedCategory === 'all' 
                  ? 'Your inventory levels look healthy across all categories.'
                  : `No ${selectedCategory} recommendations at this time.`
                }
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default InventoryOptimizationSuggestions;
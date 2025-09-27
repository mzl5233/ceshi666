import React, { useState } from 'react';

/**
 * ProductTable组件 - 用于显示活动中的产品列表
 * 
 * 功能：
 * - 显示产品信息（图片、名称、ID等）
 * - 支持全选和单选功能
 * - 显示产品统计数据（库存、出价、订单等）
 * - 支持可扩展栏位开关
 * - 提供删除操作
 */

interface Product {
  id: number;
  sku: number;
  partnerId: number;
  name: string;
  imageUrl: string;
  category: string;
  stock: number;
  expandable: boolean;
  bid: number;
  avgValue: number;
  adSpend: number;
  adOrders: number;
  cost: number;
}

interface ProductTableProps {
  products: Product[];
  loading: boolean;
}

/**
 * 表格头部单元格组件 - 支持排序指示器
 */
const TableHeaderCell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider relative group">
    <div className="flex items-center">
      <span>{children}</span>
      <div className="flex flex-col ml-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <svg className="w-3 h-3 text-gray-400" fill="currentColor" viewBox="0 0 20 20">
          <path d="M10 6l-4 4h8l-4-4z"/>
        </svg>
        <svg className="w-3 h-3 text-gray-400" fill="currentColor" viewBox="0 0 20 20">
          <path d="M10 14l4-4H6l4 4z"/>
        </svg>
      </div>
    </div>
  </th>
);

/**
 * 产品表格组件
 */
const ProductTable: React.FC<ProductTableProps> = ({ products, loading }) => {
  const [allSelected, setAllSelected] = useState(false);
  const [selectedProducts, setSelectedProducts] = useState<Set<number>>(new Set());
  
  /**
   * 处理全选/取消全选
   */
  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    const checked = e.target.checked;
    setAllSelected(checked);
    if (checked) {
      setSelectedProducts(new Set(products.map(p => p.id)));
    } else {
      setSelectedProducts(new Set());
    }
  };

  /**
   * 处理单个产品选择
   */
  const handleSelectOne = (e: React.ChangeEvent<HTMLInputElement>, productId: number) => {
    const checked = e.target.checked;
    const newSelected = new Set(selectedProducts);
    if (checked) {
      newSelected.add(productId);
    } else {
      newSelected.delete(productId);
    }
    setSelectedProducts(newSelected);
    setAllSelected(newSelected.size === products.length);
  };

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-gray-200">
        <thead className="bg-gray-50">
          <tr>
            <th className="px-4 py-3">
              <input 
                type="checkbox" 
                className="h-4 w-4 text-blue-600 border-gray-300 rounded" 
                checked={allSelected} 
                onChange={handleSelectAll}
              />
            </th>
            <TableHeaderCell>产品信息</TableHeaderCell>
            <TableHeaderCell>类目</TableHeaderCell>
            <TableHeaderCell>仓库库存量</TableHeaderCell>
            <TableHeaderCell>是否开启按订单付款</TableHeaderCell>
            <TableHeaderCell>每次点击的平均价格, P?</TableHeaderCell>
            <TableHeaderCell>广告订单销售额, P?</TableHeaderCell>
            <TableHeaderCell>广告订单数</TableHeaderCell>
            <TableHeaderCell>费用, P?</TableHeaderCell>
            <TableHeaderCell>操作</TableHeaderCell>
          </tr>
        </thead>
        <tbody className="bg-white divide-y divide-gray-200">
          {loading ? (
            <tr>
              <td colSpan={10} className="text-center py-10">加载产品中...</td>
            </tr>
          ) : products.map((product) => (
            <tr key={product.id}>
              <td className="px-4 py-4 whitespace-nowrap">
                <input 
                  type="checkbox" 
                  className="h-4 w-4 text-blue-600 border-gray-300 rounded" 
                  checked={selectedProducts.has(product.id)} 
                  onChange={(e) => handleSelectOne(e, product.id)} 
                />
              </td>
              <td className="px-4 py-4 whitespace-nowrap">
                <div className="flex items-center">
                  <div className="flex-shrink-0 h-16 w-16">
                    {product.imageUrl ? (
                      <img 
                        className="h-16 w-16 rounded-md object-cover" 
                        src={product.imageUrl} 
                        alt={product.name}
                        onError={(e) => {
                          // 图片加载失败时显示默认图片
                          (e.target as HTMLImageElement).src = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjQiIGhlaWdodD0iNjQiIHZpZXdCb3g9IjAgMCA2NCA2NCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiBmaWxsPSIjRjNGNEY2Ii8+CjxwYXRoIGQ9Ik0yMCAyMEg0NFY0NEgyMFYyMFoiIHN0cm9rZT0iIzlDQTNBRiIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz4KPHBhdGggZD0iTTI4IDI4TDM2IDM2TDQ0IDI4IiBzdHJva2U9IiM5Q0EzQUYiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+Cjwvc3ZnPgo=';
                        }}
                      />
                    ) : (
                      // 没有图片时显示默认占位符
                      <div className="h-16 w-16 rounded-md bg-gray-200 flex items-center justify-center">
                        <svg className="h-8 w-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                      </div>
                    )}
                  </div>
                  <div className="ml-4 max-w-xs">
                    <div className="text-sm font-medium text-gray-900 truncate" title={product.name}>
                      {product.name}
                    </div>
                    <div className="text-sm text-gray-500">产品ID: {product.id}</div>
                    <div className="text-sm text-gray-500">合并ID: {product.partnerId}</div>
                    <div className="text-sm text-gray-500">平台SKU: {product.sku}</div>
                    <div className="text-sm text-gray-500">SKUID: {product.sku}</div>
                  </div>
                </div>
              </td>
              <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-500">
                {product.category}
              </td>
              <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-900">
                {product.stock}
              </td>
              <td className="px-4 py-4 whitespace-nowrap">
                <label htmlFor={`toggle-${product.id}`} className="flex items-center cursor-pointer">
                  <div className="relative">
                    <input 
                      type="checkbox" 
                      id={`toggle-${product.id}`} 
                      className="sr-only" 
                      defaultChecked={product.expandable}
                    />
                    <div className="block bg-gray-200 w-10 h-6 rounded-full"></div>
                    <div className="dot absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition"></div>
                  </div>
                </label>
              </td>
              <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-500">
                {product.bid} / {product.avgValue}
              </td>
              <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-500">
                {product.adSpend}
              </td>
              <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-500">
                {product.adOrders}
              </td>
              <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-500">
                {product.cost}
              </td>
              <td className="px-4 py-4 whitespace-nowrap text-sm font-medium">
                <a href="#" className="text-blue-600 hover:text-blue-900">删除</a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <style>{`
        input[type="checkbox"]:checked + div + .dot {
          transform: translateX(100%);
          background-color: #3B82F6;
        }
        input[type="checkbox"]:checked + .block {
          background-color: #BFDBFE;
        }
      `}</style>
    </div>
  );
};

export default ProductTable;

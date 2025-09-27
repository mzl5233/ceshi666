import React, { useState, useEffect } from 'react';
import { FbsPosting, Store } from '../types';
import { getStatusDisplayName } from '../pages/OrderManagementPage';
import { getFbsPostingDetails } from '../services/ozonApi';

interface OrderDetailModalProps {
  order: FbsPosting | null;
  isOpen: boolean;
  onClose: () => void;
  productImages: Record<string, string>; // 添加商品图片映射
  stores: Store[]; // 添加店铺列表
}

const OrderDetailModal: React.FC<OrderDetailModalProps> = ({ order, isOpen, onClose, productImages, stores }) => {
  const [detailedOrder, setDetailedOrder] = useState<FbsPosting | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);

  // 获取详细订单信息
  useEffect(() => {
    const fetchDetailedOrder = async () => {
      if (!order || !isOpen) return;

      // 查找对应的店铺
      const store = stores.find(s => s.id === (order as any).storeId);
      if (!store) {
        console.error('找不到对应的店铺信息');
        return;
      }

      setIsLoadingDetails(true);
      try {
        console.log(`🔍 获取订单详细信息: ${order.posting_number}`);
        const details = await getFbsPostingDetails(store, order.posting_number, true); // 强制刷新
        console.log('详细订单信息:', details);
        console.log('客户信息:', details.customer);
        console.log('地址信息:', details.delivery_address);
        console.log('配送方式:', details.delivery_method);
        console.log('所有字段:', Object.keys(details));
        setDetailedOrder({
          ...details,
          storeId: (order as any).storeId,
          storeName: (order as any).storeName
        });
      } catch (error) {
        console.error('获取订单详细信息失败:', error);
        setDetailedOrder(order); // 降级使用原始订单数据
      } finally {
        setIsLoadingDetails(false);
      }
    };

    fetchDetailedOrder();
  }, [order?.posting_number, isOpen, stores]);


  // 使用详细订单数据，如果获取失败则使用原始数据
  const displayOrder = detailedOrder || order;

  if (!isOpen || !displayOrder) return null;

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4" onClick={handleBackdropClick}>
      <div className="bg-white rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <h2 className="text-2xl font-bold text-gray-900">
            订单详情
            {isLoadingDetails && <span className="ml-3 text-sm text-blue-600">正在加载详细信息...</span>}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Basic Order Info */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-gray-900">基本信息</h3>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-600">订单号：</span>
                  <span className="font-medium">{displayOrder.posting_number}</span>
                </div>
                {displayOrder.order_number && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">内部订单号：</span>
                    <span className="font-medium">{displayOrder.order_number}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-gray-600">店铺：</span>
                  <span className="font-medium">{(displayOrder as any).storeName || '未知店铺'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">状态：</span>
                  <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                    {getStatusDisplayName(displayOrder.status)}
                  </span>
                </div>
                {displayOrder.in_process_at && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">下单时间：</span>
                    <span className="font-medium">
                      {new Date(displayOrder.in_process_at).toLocaleString('zh-CN')}
                    </span>
                  </div>
                )}
                {displayOrder.shipment_date && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">发货时限：</span>
                    <span className="font-medium">
                      {new Date(displayOrder.shipment_date).toLocaleString('zh-CN')}
                    </span>
                  </div>
                )}
                {displayOrder.tracking_number && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">运单号：</span>
                    <span className="font-medium">{displayOrder.tracking_number}</span>
                  </div>
                )}
              </div>

              {/* 物流跟踪信息 - 移到左侧 */}
              <div className="bg-blue-50 p-3 rounded-md">
                <div className="text-sm text-blue-600 mb-2 font-medium">物流跟踪</div>
                {displayOrder.tracking_number && (
                  <div className="text-sm text-gray-700 mb-2">
                    <span className="font-medium">运单号：</span>{displayOrder.tracking_number}
                    <a 
                      href={`https://tracking.ozon.ru/?track=${displayOrder.tracking_number}&local=zh-Hans`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-2 text-blue-600 hover:text-blue-800 underline text-xs"
                    >
                      查看详细物流信息 ↗
                    </a>
                  </div>
                )}
                <div className="space-y-2">
                  {(() => {
                    // 根据订单状态显示当前最新状态
                    const getCurrentStatus = (status: string, inProcessAt?: string, shipmentDate?: string) => {
                      let currentStatus = {
                        status: '未知状态',
                        time: '',
                        description: '',
                        color: 'text-gray-600',
                        bgColor: 'bg-gray-100',
                        icon: '📦'
                      };
                      
                      switch (status) {
                        case 'awaiting_packaging':
                        case 'awaiting packaging':
                          currentStatus = {
                            status: '商品待打包',
                            time: inProcessAt ? new Date(inProcessAt).toLocaleString('zh-CN') : '',
                            description: '您的订单已确认，正在准备打包商品',
                            color: 'text-yellow-700',
                            bgColor: 'bg-yellow-100',
                            icon: '📦'
                          };
                          break;
                        
                        case 'awaiting_deliver':
                        case 'awaiting deliver':
                          currentStatus = {
                            status: '等待发货',
                            time: shipmentDate ? `发货时限: ${new Date(shipmentDate).toLocaleString('zh-CN')}` : '',
                            description: '商品已打包完成，等待物流公司取件发货',
                            color: 'text-blue-700',
                            bgColor: 'bg-blue-100',
                            icon: '🚛'
                          };
                          break;
                        
                        case 'delivering':
                          currentStatus = {
                            status: '运输途中',
                            time: '配送中',
                            description: '商品已发货，正在运输途中，请耐心等待',
                            color: 'text-purple-700',
                            bgColor: 'bg-purple-100',
                            icon: '🚚'
                          };
                          break;
                        
                        case 'delivered':
                          currentStatus = {
                            status: '已送达',
                            time: '签收完成',
                            description: '订单已完成配送，感谢您的购买！',
                            color: 'text-green-700',
                            bgColor: 'bg-green-100',
                            icon: '✅'
                          };
                          break;
                        
                        case 'cancelled':
                          currentStatus = {
                            status: '订单已取消',
                            time: '已取消',
                            description: '订单已被取消，如有疑问请联系客服',
                            color: 'text-red-700',
                            bgColor: 'bg-red-100',
                            icon: '❌'
                          };
                          break;
                        
                        case 'returned':
                          currentStatus = {
                            status: '售后处理中',
                            time: '处理中',
                            description: '订单正在进行售后处理，请关注处理进度',
                            color: 'text-orange-700',
                            bgColor: 'bg-orange-100',
                            icon: '🔄'
                          };
                          break;
                      }
                      
                      return currentStatus;
                    };
                    
                    const currentStatus = getCurrentStatus(displayOrder.status, displayOrder.in_process_at, displayOrder.shipment_date);
                    
                    return (
                      <div className={`${currentStatus.bgColor} p-4 rounded-lg`}>
                        <div className="flex items-start space-x-3">
                          <div className="text-2xl">{currentStatus.icon}</div>
                          <div className="flex-1">
                            <div className={`font-medium ${currentStatus.color} text-lg`}>
                              {currentStatus.status}
                            </div>
                            {currentStatus.time && (
                              <div className="text-sm text-gray-600 mt-1">
                                {currentStatus.time}
                              </div>
                            )}
                            <div className="text-sm text-gray-700 mt-2">
                              {currentStatus.description}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>

            {/* Customer Info */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-gray-900">客户信息</h3>
              <div className="space-y-3">
                {displayOrder.customer?.name && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">客户姓名：</span>
                    <span className="font-medium">{displayOrder.customer.name}</span>
                  </div>
                )}
                {displayOrder.customer?.phone && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">联系电话：</span>
                    <span className="font-medium">{displayOrder.customer.phone}</span>
                  </div>
                )}
                {displayOrder.customer?.customer_email && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">邮箱：</span>
                    <span className="font-medium">{displayOrder.customer.customer_email}</span>
                  </div>
                )}
                
                {/* 收货地址信息 */}
                {displayOrder.customer?.address && (
                  <div className="bg-gray-50 p-4 rounded-md border-l-4 border-blue-400 mt-4">
                    <div className="flex items-start space-x-3">
                      <div className="text-xl">📍</div>
                      <div className="flex-1">
                        <div className="text-sm font-medium text-gray-700 mb-2">收货信息</div>
                        <div className="space-y-2">
                          {displayOrder.customer.address.region && (
                            <div className="flex justify-between">
                              <span className="text-gray-600 text-sm">地区：</span>
                              <span className="font-medium text-sm">
                                {displayOrder.customer.address.region}, {displayOrder.customer.address.country}
                              </span>
                            </div>
                          )}
                          <div className="flex justify-between">
                            <span className="text-gray-600 text-sm">城市：</span>
                            <span className="font-medium text-sm">
                              {displayOrder.customer.address.city}
                              {displayOrder.customer.address.zip_code && (
                                <span className="ml-2 text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">
                                  {displayOrder.customer.address.zip_code}
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-600 text-sm">详细地址：</span>
                            <span className="font-medium text-sm text-right max-w-[60%]">
                              {displayOrder.customer.address.address_tail}
                            </span>
                          </div>
                          {displayOrder.customer.address.pvz_code && (
                            <div className="flex justify-between">
                              <span className="text-gray-600 text-sm">📦 自提点代码：</span>
                              <span className="font-medium text-sm text-blue-600">
                                {displayOrder.customer.address.pvz_code}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 配送方式信息 */}
                {displayOrder.delivery_method && (
                  <div className="bg-gray-50 p-4 rounded-md mt-4">
                    <div className="text-sm font-medium text-gray-700 mb-2">配送方式</div>
                    <div className="space-y-2">
                      <div className="flex justify-between">
                        <span className="text-gray-600 text-sm">配送方式：</span>
                        <span className="font-medium text-sm">{displayOrder.delivery_method.name}</span>
                      </div>
                      {displayOrder.delivery_method.warehouse && (
                        <div className="flex justify-between">
                          <span className="text-gray-600 text-sm">仓库：</span>
                          <span className="font-medium text-sm">🏪 {displayOrder.delivery_method.warehouse}</span>
                        </div>
                      )}
                      {displayOrder.delivery_method.tpl_provider && (
                        <div className="flex justify-between">
                          <span className="text-gray-600 text-sm">物流商：</span>
                          <span className="font-medium text-sm">🚚 {displayOrder.delivery_method.tpl_provider}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 显示分析数据中的城市信息作为补充 */}
                {!displayOrder.customer?.address && !displayOrder.delivery_address && displayOrder.analytics_data?.city && (
                  <div className="bg-gray-50 p-4 rounded-md">
                    <div className="flex justify-between">
                      <span className="text-gray-600">配送城市：</span>
                      <span className="font-medium">🏙️ {displayOrder.analytics_data.city}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Products */}
          {displayOrder.products && displayOrder.products.length > 0 && (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-gray-900">商品明细</h3>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">商品</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">SKU</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">货号</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">数量</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">单价</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">小计</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {displayOrder.products.map((product, index) => (
                      <tr key={index}>
                        <td className="px-6 py-4">
                          <div className="flex items-center">
                            <div className="flex-shrink-0 h-10 w-10">
                              {(() => {
                                // 优先级：productImages中的primary_image -> 产品自带的图片字段 -> 默认占位符
                                const primaryImage = productImages[product.offer_id];
                                const imageUrl = primaryImage || product.main_image || product.image_url || (product.images && product.images[0]);
                                
                                return imageUrl ? (
                                  <img 
                                    className="h-10 w-10 rounded object-cover" 
                                    src={imageUrl} 
                                    alt={product.name}
                                    onError={(e) => {
                                      const target = e.target as HTMLImageElement;
                                      target.style.display = 'none';
                                      const placeholder = target.nextElementSibling as HTMLElement;
                                      if (placeholder) placeholder.style.display = 'flex';
                                    }}
                                  />
                                ) : null;
                              })()} 
                              <div className="h-10 w-10 bg-gray-200 rounded flex items-center justify-center text-xs text-gray-400" style={{ display: productImages[product.offer_id] || product.main_image || product.image_url || (product.images && product.images[0]) ? 'none' : 'flex' }}>
                                暂无图片
                              </div>
                            </div>
                            <div className="ml-4">
                              <div className="text-sm font-medium text-gray-900 line-clamp-2">
                                {product.name}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-900">{product.sku}</td>
                        <td className="px-6 py-4 text-sm text-gray-900">{product.offer_id}</td>
                        <td className="px-6 py-4 text-sm text-gray-900">{product.quantity}</td>
                        <td className="px-6 py-4 text-sm text-gray-900">¥{parseFloat(product.price).toFixed(2)}</td>
                        <td className="px-6 py-4 text-sm font-medium text-gray-900">
                          ¥{(parseFloat(product.price) * product.quantity).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Financial Data */}
          {displayOrder.financial_data && (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-gray-900">财务信息</h3>
              <div className="bg-gray-50 p-4 rounded-lg">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="text-gray-600">商品总金额：</span>
                    <span className="font-medium ml-2">
                      ¥{displayOrder.financial_data.products?.reduce((sum, p) => sum + parseFloat(p.price || '0'), 0).toFixed(2)}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-600">佣金：</span>
                    <span className="font-medium ml-2">
                      ¥{displayOrder.financial_data.products?.reduce((sum, p) => sum + parseFloat(p.commission || '0'), 0).toFixed(2)}
                    </span>
                  </div>
                </div>
                {displayOrder.financial_data.posting_services && displayOrder.financial_data.posting_services.length > 0 && (
                  <div className="mt-4">
                    <h4 className="text-sm font-medium text-gray-900 mb-2">服务费用</h4>
                    {displayOrder.financial_data.posting_services.map((service, index) => (
                      <div key={index} className="flex justify-between text-sm">
                        <span className="text-gray-600">{service.name}：</span>
                        <span>¥{parseFloat(service.price).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Analytics Data */}
          {displayOrder.analytics_data && (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-gray-900">分析数据</h3>
              <div className="bg-gray-50 p-4 rounded-lg grid grid-cols-2 gap-4">
                <div className="flex justify-between">
                  <span className="text-gray-600">城市：</span>
                  <span className="font-medium">{displayOrder.analytics_data.city}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">配送类型：</span>
                  <span className="font-medium">{displayOrder.analytics_data.delivery_type}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">高级会员：</span>
                  <span className="font-medium">{displayOrder.analytics_data.is_premium ? '是' : '否'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">支付方式：</span>
                  <span className="font-medium">{displayOrder.analytics_data.payment_type_group_name}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end items-center p-6 border-t border-gray-200">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
};

export default OrderDetailModal;
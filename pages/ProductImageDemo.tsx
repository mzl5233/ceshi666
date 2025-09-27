import React from 'react';
import ProductImage from '../components/ProductImage';

const ProductImageDemo: React.FC = () => {
  // 示例商品数据
  const sampleProducts = [
    {
      primary_image: 'https://example.com/image1.jpg',
      offer_id: 'OFFER_001',
      product_id: '12345',
      name: '示例商品1'
    },
    {
      // 没有图片的商品
      offer_id: 'OFFER_002',
      product_id: '12346',
      name: '示例商品2'
    },
    {
      primary_image: 'https://invalid-url.com/broken.jpg',
      offer_id: 'OFFER_003',
      product_id: '12347',
      name: '错误图片商品'
    }
  ];

  return (
    <div className="p-8 space-y-8">
      <h1 className="text-2xl font-bold text-slate-800">商品图片组件使用示例</h1>
      
      {/* 不同尺寸示例 */}
      <div className="space-y-4">
        <h2 className="text-xl font-semibold text-slate-700">尺寸示例</h2>
        <div className="flex items-center gap-4">
          <div className="text-center">
            <ProductImage 
              product={sampleProducts[0]} 
              size="xs" 
              storeId="demo-store"
            />
            <div className="text-xs text-slate-500 mt-1">xs (24px)</div>
          </div>
          <div className="text-center">
            <ProductImage 
              product={sampleProducts[0]} 
              size="sm" 
              storeId="demo-store"
            />
            <div className="text-xs text-slate-500 mt-1">sm (32px)</div>
          </div>
          <div className="text-center">
            <ProductImage 
              product={sampleProducts[0]} 
              size="md" 
              storeId="demo-store"
            />
            <div className="text-xs text-slate-500 mt-1">md (48px)</div>
          </div>
          <div className="text-center">
            <ProductImage 
              product={sampleProducts[0]} 
              size="lg" 
              storeId="demo-store"
            />
            <div className="text-xs text-slate-500 mt-1">lg (64px)</div>
          </div>
          <div className="text-center">
            <ProductImage 
              product={sampleProducts[0]} 
              size="xl" 
              storeId="demo-store"
            />
            <div className="text-xs text-slate-500 mt-1">xl (96px)</div>
          </div>
          <div className="text-center">
            <ProductImage 
              product={sampleProducts[0]} 
              size="xxl" 
              storeId="demo-store"
            />
            <div className="text-xs text-slate-500 mt-1">xxl (128px)</div>
          </div>
        </div>
      </div>

      {/* 不同状态示例 */}
      <div className="space-y-4">
        <h2 className="text-xl font-semibold text-slate-700">状态示例</h2>
        <div className="grid grid-cols-3 gap-8">
          <div className="text-center">
            <ProductImage 
              product={sampleProducts[0]} 
              size="xl" 
              storeId="demo-store"
            />
            <div className="text-sm text-slate-600 mt-2">正常图片</div>
          </div>
          <div className="text-center">
            <ProductImage 
              product={sampleProducts[1]} 
              size="xl" 
              storeId="demo-store"
            />
            <div className="text-sm text-slate-600 mt-2">无图片</div>
          </div>
          <div className="text-center">
            <ProductImage 
              product={sampleProducts[2]} 
              size="xl" 
              storeId="demo-store"
            />
            <div className="text-sm text-slate-600 mt-2">错误图片</div>
          </div>
        </div>
      </div>

      {/* 功能选项示例 */}
      <div className="space-y-4">
        <h2 className="text-xl font-semibold text-slate-700">功能选项</h2>
        <div className="grid grid-cols-2 gap-8">
          <div className="text-center">
            <ProductImage 
              product={sampleProducts[0]} 
              size="xl" 
              storeId="demo-store"
              rounded={false}
            />
            <div className="text-sm text-slate-600 mt-2">不圆角</div>
          </div>
          <div className="text-center">
            <ProductImage 
              product={sampleProducts[0]} 
              size="xl" 
              storeId="demo-store"
              showLoader={false}
            />
            <div className="text-sm text-slate-600 mt-2">无加载器</div>
          </div>
        </div>
      </div>

      {/* 点击功能示例 */}
      <div className="space-y-4">
        <h2 className="text-xl font-semibold text-slate-700">点击功能</h2>
        <div className="text-center">
          <ProductImage 
            product={sampleProducts[0]} 
            size="xl" 
            storeId="demo-store"
            onClick={() => alert('图片被点击了！')}
          />
          <div className="text-sm text-slate-600 mt-2">点击试试</div>
        </div>
      </div>

      {/* 使用说明 */}
      <div className="bg-slate-50 rounded-lg p-6">
        <h2 className="text-xl font-semibold text-slate-700 mb-4">使用说明</h2>
        <div className="space-y-3 text-sm text-slate-600">
          <div><strong>基础用法：</strong> 只需要传入product对象和storeId即可</div>
          <div><strong>懒加载：</strong> 默认开启懒加载，可通过lazy=false禁用</div>
          <div><strong>缓存机制：</strong> 自动缓存图片URL，避免重复API调用</div>
          <div><strong>错误处理：</strong> 自动处理加载失败，显示重试按钮</div>
          <div><strong>性能优化：</strong> 使用Intersection Observer实现懒加载</div>
        </div>
      </div>
    </div>
  );
};

export default ProductImageDemo;
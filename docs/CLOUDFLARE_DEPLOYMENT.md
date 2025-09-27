# OZON ERP Cloudflare 部署指南

## 🚀 快速开始

### 第一步：环境准备

```bash
# 1. 安装 Wrangler CLI
npm install -g wrangler

# 2. 登录 Cloudflare
wrangler login

# 3. 进入 workers 目录
cd workers

# 4. 安装依赖
npm install
```

### 第二步：创建 Cloudflare 资源

```bash
# 1. 创建 D1 数据库
wrangler d1 create ozon-erp-db

# 复制输出的 database_id，更新 wrangler.toml 文件中的 database_id

# 2. 创建 KV 命名空间
wrangler kv:namespace create CACHE
wrangler kv:namespace create CONFIG

# 复制输出的 namespace_id，更新 wrangler.toml 文件

# 3. 初始化数据库
wrangler d1 execute ozon-erp-db --file=../database/schema.sql
```

### 第三步：配置环境变量

在 Cloudflare Dashboard 中设置以下环境变量：

```bash
# 店铺配置（示例）
OZON_STORE_1_ID=your_store_id
OZON_STORE_1_NAME=Your Store Name
OZON_STORE_1_CLIENT_ID=your_client_id
OZON_STORE_1_API_KEY=your_api_key
OZON_STORE_1_ADS_CLIENT_ID=your_ads_client_id
OZON_STORE_1_ADS_API_KEY=your_ads_api_key

# Gemini API（可选）
GEMINI_API_KEY=your_gemini_key
```

### 第四步：部署

```bash
# 开发环境测试
npm run dev:workers

# 生产环境部署
npm run deploy:workers
```

## 📊 数据迁移策略

### 方案1：渐进式迁移（推荐）

**阶段1：双写模式（2周）**
- 前端同时写入 IndexedDB 和 Cloudflare API
- 用户无感知，确保数据同步正常
- 观察性能和稳定性

```typescript
// 修改 OrderManagementPage.tsx
const saveToMultipleStorage = async (orders: FbsPosting[]) => {
  // 原有 IndexedDB 存储
  await orderCacheManager.cacheOrders(storeId, params, response);
  
  // 新增 Cloudflare API 存储
  try {
    await fetch('/api/orders/batch-store', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orders: orders,
        store_id: storeId,
        store_name: storeName
      })
    });
  } catch (error) {
    console.warn('Cloud storage failed, fallback to local:', error);
  }
};
```

**阶段2：读取切换（1周）**
- 优先从 Cloudflare API 读取数据
- IndexedDB 作为降级方案

```typescript
const loadOrders = async () => {
  try {
    // 优先从云端加载
    const response = await fetch(`/api/orders/list?${params}`);
    const data = await response.json();
    if (data.success) {
      return data.data.orders;
    }
  } catch (error) {
    console.warn('Cloud loading failed, fallback to local:', error);
  }
  
  // 降级到本地缓存
  return await orderCacheManager.getCachedOrders(storeId, params);
};
```

**阶段3：完全切换**
- 移除 IndexedDB 相关代码
- 全面使用云端存储

### 方案2：一次性迁移

**导出现有数据**
```typescript
// 添加导出功能到 orderCacheManager
async exportAllData(): Promise<any[]> {
  const db = await this.ensureDB();
  const transaction = db.transaction([this.storeName], 'readonly');
  const store = transaction.objectStore(this.storeName);
  
  return new Promise((resolve) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result);
  });
}
```

**批量导入到云端**
```typescript
const migrateData = async () => {
  const localData = await orderCacheManager.exportAllData();
  
  // 按店铺分组
  const dataByStore = groupBy(localData, 'storeId');
  
  for (const [storeId, orders] of Object.entries(dataByStore)) {
    await fetch('/api/orders/batch-store', {
      method: 'POST',
      body: JSON.stringify({
        orders: orders,
        store_id: storeId,
        store_name: getStoreName(storeId)
      })
    });
  }
};
```

## 🔧 开发配置

### TypeScript 配置

```json
// tsconfig.json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "bundler",
    "allowSyntheticDefaultImports": true,
    "esModuleInterop": true,
    "strict": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "types": ["@cloudflare/workers-types"]
  },
  "include": ["workers/**/*"],
  "exclude": ["node_modules"]
}
```

### 本地开发

```bash
# 启动本地开发服务器
npm run dev:workers

# 本地数据库操作
wrangler d1 execute ozon-erp-db --local --command="SELECT * FROM orders LIMIT 10"

# 查看实时日志
npm run logs
```

## 📈 性能优化

### 1. 数据库索引优化
```sql
-- 基于查询模式优化索引
CREATE INDEX idx_orders_performance ON orders(store_id, status, order_date DESC);
CREATE INDEX idx_products_sales ON order_products(store_id, total_price DESC);
```

### 2. 缓存策略
```typescript
// KV 缓存热点数据
const cacheKey = `stats:${storeId}:${dateRange}`;
const cached = await env.CACHE.get(cacheKey);
if (cached) return JSON.parse(cached);

const stats = await calculateStats();
await env.CACHE.put(cacheKey, JSON.stringify(stats), { expirationTtl: 3600 });
```

### 3. 分页优化
```sql
-- 使用 OFFSET 的替代方案
SELECT * FROM orders 
WHERE (order_date, id) < (?, ?)
ORDER BY order_date DESC, id DESC
LIMIT 50;
```

## 🔍 监控和调试

### 1. 健康检查
```typescript
// 在前端添加健康检查
const checkApiHealth = async () => {
  try {
    const response = await fetch('/api/health');
    const data = await response.json();
    console.log('API Status:', data.status);
  } catch (error) {
    console.error('API Health Check Failed:', error);
  }
};
```

### 2. 错误追踪
```typescript
// 添加结构化日志
console.log(JSON.stringify({
  level: 'info',
  action: 'order_sync',
  store_id: storeId,
  count: orders.length,
  timestamp: new Date().toISOString()
}));
```

### 3. 性能监控
```typescript
// 添加性能指标
const start = Date.now();
await storeOrdersData(orders, store, env);
const duration = Date.now() - start;

// 记录到 KV 或发送到外部服务
await env.CACHE.put(`perf:store_orders:${Date.now()}`, String(duration));
```

## 🔒 安全考虑

### 1. API 密钥保护
- 所有 OZON API 密钥仅存储在 Cloudflare Workers 环境变量中
- 前端永远不接触真实的 API 密钥
- 定期轮换密钥

### 2. 请求验证
```typescript
// 添加简单的请求验证
const validateRequest = (request: Request): boolean => {
  const origin = request.headers.get('Origin');
  const allowedOrigins = ['https://your-domain.com', 'https://localhost:3000'];
  return allowedOrigins.includes(origin);
};
```

### 3. 数据加密
```typescript
// 敏感数据加密存储
const encryptSensitiveData = async (data: any): Promise<string> => {
  // 使用 Web Crypto API 加密
  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  // ... 加密逻辑
};
```

## 💰 成本预估和监控

### 免费额度监控脚本
```typescript
// 添加到 cron 触发器
export default {
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    // 检查 D1 使用量
    const orderCount = await env.DB.prepare('SELECT COUNT(*) as count FROM orders').first();
    
    // 检查 Workers 调用次数（通过 KV 计数器）
    const callCount = await env.CACHE.get('daily_calls') || '0';
    
    // 如果接近限制，发送告警
    if (parseInt(callCount) > 80000) { // 80% 的免费额度
      console.warn('Approaching free tier limit!');
    }
  }
};
```

## 🎯 下一步计划

1. **第一周**：完成基础架构部署
2. **第二周**：实现数据迁移工具
3. **第三周**：添加数据分析 API
4. **第四周**：前端适配和测试

这个架构设计为你提供了：
- 💰 **低成本**：大部分功能都在免费额度内
- 🚀 **高性能**：全球 CDN 和 Edge 计算
- 🔧 **易维护**：无服务器架构，零运维
- 📈 **可扩展**：支持后续商业化需求

你觉得这个方案怎么样？我们可以先从最简单的部分开始实现。
# OZON ERP 数据存储架构

## 📖 项目概述

OZON ERP 工具的长期数据存储解决方案，基于 Cloudflare 全栈架构，实现订单数据的持久化存储、分析和管理。

## 🏗️ 架构设计

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   React 前端    │───▶│ Cloudflare Pages │───▶│ Cloudflare CDN  │
│   (Vite + TS)   │    │   (静态托管)      │    │   (全球分发)    │
└─────────────────┘    └──────────────────┘    └─────────────────┘
         │
         ▼
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   API 请求      │───▶│ Cloudflare       │───▶│ OZON API        │
│                 │    │ Workers (代理)    │    │ (seller/perf)   │
└─────────────────┘    └──────────────────┘    └─────────────────┘
         │                       │
         ▼                       ▼
┌─────────────────┐    ┌──────────────────┐
│ Cloudflare D1   │    │ Cloudflare KV    │
│ (SQLite 数据库)  │    │ (缓存/配置)      │
└─────────────────┘    └──────────────────┘
```

## 🗃️ 数据库设计

### 核心表结构

#### 1. 店铺表 (`stores`)
```sql
stores (id, name, client_id, ads_client_id, status, settings, created_at, updated_at)
```

#### 2. 订单主表 (`orders`) 
```sql
orders (
    id,                    -- {store_id}_{posting_number}
    posting_number,        -- OZON订单号
    store_id, store_name,  -- 店铺信息
    order_date,            -- 下单日期
    status,                -- 订单状态
    customer_*,            -- 客户信息 (name, phone, city, region, etc.)
    delivery_*,            -- 配送信息 (type, method, warehouse, etc.)
    total_amount,          -- 订单金额
    is_premium,            -- 是否高级会员
    raw_data,              -- 原始JSON数据
    created_at, updated_at
)
```

#### 3. 商品明细表 (`order_products`)
```sql
order_products (
    id,                    -- {order_id}_{offer_id}  
    order_id,              -- 关联订单ID
    offer_id,              -- 商品货号
    product_name, sku,     -- 商品信息
    quantity, price,       -- 数量和价格
    total_price,           -- 小计
    created_at
)
```

#### 4. 同步日志表 (`sync_logs`)
```sql
sync_logs (
    id, store_id, sync_type,
    date_from, date_to,
    status, records_processed,
    started_at, completed_at
)
```

### 分析视图
- `daily_order_stats` - 每日订单统计
- `city_order_stats` - 城市订单分析  
- `product_sales_ranking` - 商品销售排行
- `monthly_trends` - 月度趋势分析

## 🔧 API 接口设计

### 订单管理 API (`/api/orders/`)

```typescript
GET    /api/orders/list          // 获取订单列表
GET    /api/orders/detail/{id}   // 获取订单详情  
GET    /api/orders/stats         // 获取订单统计
POST   /api/orders/sync          // 同步订单数据
POST   /api/orders/batch-store   // 批量存储订单
PUT    /api/orders/status/{id}   // 更新订单状态
```

### 分析 API (`/api/analytics/`)
```typescript
GET    /api/analytics/summary    // 数据概览
GET    /api/analytics/trends     // 趋势分析
GET    /api/analytics/products   // 商品分析
GET    /api/analytics/export     // 数据导出
```

### 店铺管理 API (`/api/stores/`)
```typescript
GET    /api/stores/list          // 获取店铺列表
GET    /api/stores/{id}/config   // 获取店铺配置
PUT    /api/stores/{id}/config   // 更新店铺配置
```

## 💰 成本结构

### Cloudflare 服务成本

| 服务 | 免费额度 | 付费价格 | 项目预估 |
|------|----------|----------|----------|
| **Pages** | 500次构建/月，1GB存储 | $20/月 | 免费够用 ✅ |
| **Workers** | 10万请求/天 | $5/月 | 免费够用 ✅ |
| **D1 数据库** | 5个DB，10万读/天，50万写/天，5GB | $5/月 | 免费够用 ✅ |
| **KV 存储** | 10万读/天，1000写/天，1GB | $5/月 | 免费够用 ✅ |

**总成本预估：**
- 🟢 **个人使用**: $0/月 (完全免费)
- 🟡 **团队使用**: $5-10/月 
- 🔴 **商业化**: $15-25/月

## 🚀 当前进度

### ✅ 已完成

- [x] **数据库架构设计** (`database/schema.sql`)
  - 完整的表结构和索引
  - 分析视图和触发器
  - 数据优化和约束

- [x] **Workers API 框架** (`workers/`)
  - 主入口和路由配置 (`index.ts`)
  - 订单管理处理器 (`handlers/orders.ts`)
  - 类型定义 (`types/env.ts`)
  - 工具函数 (`utils/`)

- [x] **部署配置**
  - Wrangler 配置 (`wrangler.toml`)
  - 包管理配置 (`workers/package.json`)
  - TypeScript 配置

- [x] **文档**
  - 详细部署指南 (`docs/CLOUDFLARE_DEPLOYMENT.md`)
  - 迁移策略和最佳实践
  - 性能优化建议

### 🔄 待实现

- [ ] **其他 API 处理器**
  - `handlers/analytics.ts` - 数据分析接口
  - `handlers/products.ts` - 商品管理接口  
  - `handlers/stores.ts` - 店铺管理接口
  - `handlers/ozonProxy.ts` - OZON API代理(迁移现有逻辑)

- [ ] **前端适配**
  - 创建新的数据服务层 (`services/cloudflareApi.ts`)
  - 实现渐进式迁移逻辑
  - 添加数据分析页面

- [ ] **数据迁移工具**
  - IndexedDB 到 D1 的迁移脚本
  - 数据验证和完整性检查
  - 批量导入/导出功能

## 🎯 下一步行动计划

### 第1步：基础设施搭建 (预估1天)
```bash
# 1. 创建 Cloudflare 资源
wrangler d1 create ozon-erp-db
wrangler kv:namespace create CACHE
wrangler kv:namespace create CONFIG

# 2. 初始化数据库
wrangler d1 execute ozon-erp-db --file=./database/schema.sql

# 3. 部署 Workers
npm run deploy:workers
```

### 第2步：完善 API 处理器 (预估2-3天)
- 实现 `handlers/analytics.ts`
- 实现 `handlers/ozonProxy.ts` (迁移现有代理逻辑)
- 添加错误处理和日志记录
- 编写单元测试

### 第3步：前端适配 (预估2-3天)  
- 创建 `services/cloudflareApi.ts`
- 实现双写模式 (IndexedDB + Cloudflare)
- 添加数据分析界面
- 实现缓存降级策略

### 第4步：数据迁移 (预估1-2天)
- 创建迁移工具
- 数据验证和测试
- 生产环境切换

### 第5步：优化和监控 (持续)
- 性能监控仪表板
- 成本监控告警
- 用户体验优化

## 🔧 开发环境

### 快速启动
```bash
# 克隆项目
cd ozon-erp/workers

# 安装依赖
npm install

# 本地开发
npm run dev:workers

# 部署到生产
npm run deploy:workers
```

### 环境变量配置
```bash
# 在 Cloudflare Dashboard 中配置
OZON_STORE_1_ID=your_store_id
OZON_STORE_1_NAME=Your Store Name
OZON_STORE_1_CLIENT_ID=your_client_id
OZON_STORE_1_API_KEY=your_api_key
OZON_STORE_1_ADS_CLIENT_ID=your_ads_client_id
OZON_STORE_1_ADS_API_KEY=your_ads_api_key
```

## 📚 相关文档

- [Cloudflare D1 文档](https://developers.cloudflare.com/d1/)
- [Cloudflare Workers 文档](https://developers.cloudflare.com/workers/)
- [详细部署指南](./docs/CLOUDFLARE_DEPLOYMENT.md)
- [API 接口文档](./docs/API.md) *(待创建)*

## 🤝 开发指南

### 代码结构
```
workers/
├── index.ts              # 主入口
├── types/
│   └── env.ts            # 类型定义
├── handlers/
│   ├── orders.ts         # 订单处理器 ✅
│   ├── analytics.ts      # 分析处理器 🔄
│   ├── products.ts       # 商品处理器 🔄
│   ├── stores.ts         # 店铺处理器 🔄
│   └── ozonProxy.ts      # OZON代理 🔄
└── utils/
    ├── cors.ts           # CORS处理 ✅
    └── storeConfig.ts    # 店铺配置 ✅

database/
└── schema.sql            # 数据库结构 ✅

docs/
└── CLOUDFLARE_DEPLOYMENT.md  # 部署指南 ✅
```

### Git 工作流
```bash
# 功能分支开发
git checkout -b feature/analytics-api
git add .
git commit -m "feat: add analytics API handler"
git push origin feature/analytics-api

# 合并到主分支
git checkout main
git merge feature/analytics-api
```

---

**💡 准备开始 Vibe Coding？**

直接运行以下命令开始下一个功能开发：

```bash
cd workers
npm install
npm run dev:workers
```

然后选择实现：
1. `handlers/analytics.ts` - 数据分析API 
2. `handlers/ozonProxy.ts` - OZON API代理迁移
3. `services/cloudflareApi.ts` - 前端适配层

**当前最佳切入点：实现 `handlers/analytics.ts`，因为它能最快展示数据存储的价值！** 🚀
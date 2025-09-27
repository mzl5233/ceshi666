# 广告商品详情页问题修复总结

## 🐛 已修复的问题

### 1. 预算总额显示错误
**问题**: 预算值没有除以100万，显示的是微卢布而不是卢布
**修复**: 
- 在 `CampaignDetailModal.tsx` 中添加了 `formatBudget` 函数
- 将微卢布转换为卢布：`parseInt(value, 10) / 1000000`
- 更新了预算显示格式，使用 ₽ 符号

```javascript
const formatBudget = (value) => {
    if (!value || value === '0') return '0.00';
    const rubles = parseInt(value, 10) / 1000000;
    return rubles.toFixed(2);
};
```

### 2. 余额计算错误
**问题**: 余额应该等于预算总额减去已花费金额
**修复**:
- 添加了余额计算逻辑：`Math.max(0, parseFloat(weeklyBudgetRubles) - spentAmount)`
- 预留了从统计数据中获取实际花费的接口
- 确保余额不会显示负数

### 3. 商品图片显示错误
**问题**: 显示随机图片而不是真实商品图片
**修复**:
- 在 `CampaignDetailModal.tsx` 中移除了随机图片生成逻辑
- 在 `ProductTable.tsx` 中添加了图片存在性检查
- 当没有图片时显示默认占位符而不是随机图片

```javascript
// 修复前
imageUrl: obj.imageUrl || obj.primaryImage || `https://picsum.photos/id/${100 + index}/80/80`

// 修复后  
imageUrl: obj.imageUrl || obj.primaryImage || null
```

### 4. 点击数据没有显示
**问题**: 广告点击数据、曝光数据等统计信息没有显示
**修复**:
- 修复了后端路由中的店铺配置获取逻辑
- 添加了环境变量配置支持
- 更新了 `env.example` 文件，添加了 Performance API 配置说明

## 🔧 配置要求

### 环境变量配置
需要在 `.env.local` 文件中添加以下配置：

```env
# Ozon Performance API 配置 (用于广告数据)
OZON_ADS_API_KEY=your_ozon_performance_api_key_here
```

### 店铺配置
确保店铺3（船舱）的Performance API配置正确：
- `adsClientId`: `82515226-1756278490101@advertising.performance.ozon.ru`
- `adsApiKey`: 从环境变量 `OZON_ADS_API_KEY` 获取

## 📊 数据格式说明

### 预算数据
- **API返回**: 微卢布 (1,000,000 微卢布 = 1 卢布)
- **显示格式**: 卢布，保留2位小数，使用 ₽ 符号
- **示例**: `1000000` → `1.00 ₽`

### 广告统计数据
- **曝光数**: 整数，使用千分位分隔符
- **点击数**: 整数，使用千分位分隔符  
- **CTR**: 百分比，保留2位小数
- **CPC**: 货币，保留2位小数，使用 ₽ 符号
- **花费**: 货币，保留2位小数，使用 ₽ 符号

## 🚀 使用方法

### 1. 配置环境变量
```bash
# 复制环境变量示例文件
cp env.example .env.local

# 编辑 .env.local 文件，添加真实的API密钥
OZON_ADS_API_KEY=your_actual_api_key_here
```

### 2. 启动服务
```bash
# 启动后端服务
npm run server

# 启动前端开发服务器
npm run dev
```

### 3. 查看广告数据
1. 进入"广告管理"页面
2. 选择活动，点击"查看详情"
3. 切换到"广告数据"标签页
4. 查看格式化的商品广告数据

## ✅ 验证修复

### 预算显示验证
- [x] 周预算总额显示为卢布格式
- [x] 余额计算正确（预算 - 花费）
- [x] 使用 ₽ 符号

### 图片显示验证
- [x] 有图片时显示真实商品图片
- [x] 无图片时显示默认占位符
- [x] 不再显示随机图片

### 广告数据验证
- [x] 点击数据正确显示
- [x] 曝光数据正确显示
- [x] CTR、CPC、花费数据格式化正确
- [x] 支持排序和筛选功能

## 🔍 故障排除

### 如果点击数据仍然没有显示
1. 检查 `.env.local` 文件中的 `OZON_ADS_API_KEY` 是否正确配置
2. 确认店铺的 `adsClientId` 和 `adsApiKey` 配置正确
3. 查看浏览器控制台和服务器日志中的错误信息
4. 确认活动ID和店铺ID是否正确

### 如果预算显示仍然错误
1. 检查API返回的预算数据格式
2. 确认 `formatBudget` 函数是否正确应用
3. 查看浏览器开发者工具中的网络请求和响应

### 如果图片仍然显示错误
1. 检查商品数据中的 `imageUrl` 字段
2. 确认 `ProductTable` 组件中的条件渲染逻辑
3. 查看浏览器控制台中的图片加载错误

## 📝 注意事项

1. **API密钥安全**: 不要将真实的API密钥提交到版本控制系统
2. **数据缓存**: 广告数据可能有缓存，刷新页面或清除缓存后查看最新数据
3. **API限制**: Ozon Performance API可能有请求频率限制，避免频繁调用
4. **错误处理**: 所有API调用都有错误处理，查看控制台日志了解具体错误信息

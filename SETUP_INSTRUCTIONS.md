# 🚀 快速启动指南

## 问题诊断
您遇到的 "Backend Proxy Error: 404 Not Found" 错误是因为：
1. 后端服务器没有运行
2. 缺少 OZON API 密钥配置

## 🔧 解决步骤

### 步骤 1: 创建环境变量配置文件
在 `ozon-erp` 目录下创建 `.env.local` 文件：

```bash
# Windows PowerShell
New-Item -Path ".env.local" -ItemType File

# 或者手动创建 .env.local 文件
```

### 步骤 2: 配置 OZON API 密钥
在 `.env.local` 文件中添加以下内容：

```bash
# OZON API 配置
OZON_STORE_3_ID=3
OZON_STORE_3_NAME=船舱
OZON_STORE_3_CLIENT_ID=您的真实Client-ID
OZON_STORE_3_API_KEY=您的真实API-Key
OZON_STORE_3_ADS_CLIENT_ID=您的真实Ads-Client-ID
OZON_STORE_3_ADS_API_KEY=您的真实Ads-API-Key

# 服务器配置
PORT=3001
NODE_ENV=development
```

### 步骤 3: 获取 OZON API 密钥
1. 登录 [OZON 卖家中心](https://seller.ozon.ru/)
2. 进入 **设置 → 卖家 API**
3. 点击 **生成密钥**
4. 复制 `Client ID` 和 `API Key`

### 步骤 4: 启动后端服务器
打开新的终端窗口，在 `ozon-erp` 目录下运行：

```bash
npm run server
```

您应该看到：
```
🚀 OZON ERP Backend proxy 启动成功
📍 监听地址: http://localhost:3001
🔧 环境: development
🏪 已加载店铺数量: 1
📁 配置文件: ✅ 配置完整
```

### 步骤 5: 启动前端应用
在另一个终端窗口运行：

```bash
npm run dev
```

## ✅ 验证修复
1. 后端服务器运行在端口 3001
2. 前端应用正常运行
3. 产品优化页面可以正常获取商品列表

## 🚨 常见问题

### 问题 1: "API 密钥未配置"
**解决方案**: 检查 `.env.local` 文件中的配置是否正确

### 问题 2: "Invalid Api-Key"
**解决方案**: 验证 API 密钥是否正确，检查是否过期

### 问题 3: 端口被占用
**解决方案**: 修改 `.env.local` 中的 `PORT` 值，或关闭占用端口的程序

## 📞 需要帮助？
如果问题仍然存在，请检查：
1. 服务器控制台输出
2. 浏览器开发者工具的网络请求
3. 环境变量是否正确加载

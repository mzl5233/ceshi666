# OZON API 配置设置指南

## 🚨 重要安全提醒

**绝对不要**将真实的 OZON API 密钥提交到版本控制系统（Git）中！

## 📁 配置文件结构

```
ozon-erp/
├── .env.local          # 本地环境变量（包含敏感信息）
├── .env                # 通用环境变量
├── config/
│   └── stores.js       # 店铺配置文件
└── server.js           # 服务器主文件
```

## 🔧 配置步骤

### 1. 创建 .env.local 文件

在项目根目录创建 `.env.local` 文件：

```bash
# 在 ozon-erp 目录下执行
touch .env.local  # Linux/Mac
# 或者在 Windows 中创建 .env.local 文件
```

### 2. 配置 API 密钥

在 `.env.local` 文件中填入您的真实 OZON API 密钥：

```bash
# 店铺1 - 老店
OZON_STORE_1_ID=1
OZON_STORE_1_NAME=老店
OZON_STORE_1_CLIENT_ID=您的真实Client-ID
OZON_STORE_1_API_KEY=您的真实API-Key
OZON_STORE_1_ADS_CLIENT_ID=
OZON_STORE_1_ADS_API_KEY=

# 店铺2 - xindianpu
OZON_STORE_2_ID=2
OZON_STORE_2_NAME=xindianpu
OZON_STORE_2_CLIENT_ID=您的真实Client-ID
OZON_STORE_2_API_KEY=您的真实API-Key
OZON_STORE_2_ADS_CLIENT_ID=
OZON_STORE_2_ADS_API_KEY=

# 店铺3 - 船舱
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

### 3. 获取真实的 OZON API 密钥

1. 登录 [OZON 卖家中心](https://seller.ozon.ru/)
2. 进入 **设置 → 卖家 API**
3. 点击 **生成密钥**
4. 复制 `Client ID` 和 `API Key`

### 4. 验证配置

启动服务器后，控制台会显示配置状态：

```
✅ 成功加载 3 个店铺配置
⚠️ 店铺 "老店" (ID: 1) 的 API 密钥未配置
   请检查 .env.local 文件中的配置
⚠️ 店铺 "xindianpu" (ID: 2) 的 API 密钥未配置
   请检查 .env.local 文件中的配置
⚠️ 店铺 "船舱" (ID: 3) 的 API 密钥未配置
   请检查 .env.local 文件中的配置
```

## 🔒 安全最佳实践

### 1. 使用 .env.local 而不是 .env

- `.env.local` 通常被 Git 忽略
- 优先级高于 `.env`
- 明确表示这是本地配置

### 2. 检查 .gitignore

确保以下文件被 Git 忽略：

```gitignore
# 环境变量文件
.env
.env.local
.env.*.local

# 配置文件（如果包含敏感信息）
config/stores.js
```

### 3. 生产环境配置

在生产环境中：

- 使用环境变量或配置管理服务
- 不要使用文件存储敏感信息
- 定期轮换 API 密钥

## 🧪 测试配置

### 1. 启动服务器

```bash
npm start
# 或
node server.js
```

### 2. 检查控制台输出

```
🚀 OZON ERP Backend proxy 启动成功
📍 监听地址: http://localhost:3001
🔧 环境: development
🏪 已加载店铺数量: 3
📁 配置文件: ⚠️ 部分配置缺失
```

### 3. 测试 API 调用

如果配置正确，订单获取应该能正常工作。

## ❌ 常见问题

### 1. "无法加载店铺配置文件"

**解决方案**：确保 `config/stores.js` 文件存在且语法正确。

### 2. "API 密钥未配置"

**解决方案**：检查 `.env.local` 文件中的配置是否正确。

### 3. "Invalid Api-Key"

**解决方案**：
- 验证 API 密钥是否正确
- 检查密钥是否已过期
- 确认账户状态是否正常

## 📞 获取帮助

如果遇到问题：

1. 检查 OZON 卖家中心的 API 密钥状态
2. 验证 `.env.local` 文件格式
3. 查看服务器控制台错误信息
4. 确认网络连接和防火墙设置

---

**记住**：安全第一！永远不要将 API 密钥提交到公共代码仓库。

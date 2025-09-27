import express from 'express';
import cors from 'cors';
import fetch from 'node-fetch';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import adsRouter from './routes/ads.js';

// 加载环境变量（优先加载 .env.local）
dotenv.config({ path: '.env.local' });
dotenv.config(); // 然后加载 .env

console.log('🔍 环境变量加载完成，检查店铺配置...');
console.log('📋 OZON_STORE_1_ID:', process.env.OZON_STORE_1_ID);
console.log('📋 OZON_STORE_1_NAME:', process.env.OZON_STORE_1_NAME);
console.log('📋 OZON_STORE_1_CLIENT_ID:', process.env.OZON_STORE_1_CLIENT_ID);
console.log('📋 OZON_STORE_1_API_KEY 是否存在:', !!process.env.OZON_STORE_1_API_KEY);

// 连接MongoDB
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/ozon-erp';
console.log('🗄️ 连接MongoDB:', MONGODB_URI);

mongoose.connect(MONGODB_URI)
    .then(() => console.log('✅ MongoDB连接成功'))
    .catch(err => console.error('❌ MongoDB连接失败:', err));

const app = express();
const port = process.env.PORT || 3004;

app.use(cors());
app.use(express.json());

// =============================================================================
// MongoDB测试API - 简化版本 - 在广告路由之前注册
// =============================================================================

// MongoDB专用路由
app.get('/api/mongodb/status', async (req, res) => {
    console.log('📊 MongoDB状态检查请求');
    try {
        const mongoStatus = {
            connected: mongoose.connection.readyState === 1,
            dbName: mongoose.connection.name,
            host: mongoose.connection.host,
            port: mongoose.connection.port
        };

        console.log('✅ MongoDB状态获取成功', mongoStatus);
        res.json({ success: true, mongodb: mongoStatus });
    } catch (error) {
        console.error('❌ MongoDB状态检查失败:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// AI优化记录API
app.post('/api/mongodb/ai-optimizations', async (req, res) => {
    console.log('📝 AI优化记录请求', req.body);
    try {
        const { AiOptimization } = await import('./models/index.js');

        const optimizationData = {
            storeId: req.body.store_id,
            productOfferId: req.body.product_offer_id,
            fieldType: req.body.field_type,
            originalText: req.body.original_text,
            optimizedText: req.body.optimized_text,
            chineseTranslation: req.body.chinese_translation,
            keywordsUsed: req.body.keywords_used,
            appliedAt: new Date(req.body.applied_at),
            performanceBefore: req.body.performance_before ? JSON.parse(req.body.performance_before) : null
        };

        const optimization = new AiOptimization(optimizationData);
        await optimization.save();

        console.log('✅ AI优化记录保存成功', optimization._id);
        res.json({ success: true, id: optimization._id });
    } catch (error) {
        console.error('❌ AI优化记录保存失败:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

console.log('🔧 MongoDB API路由已注册完成');

// 广告管理路由
app.use('/api', adsRouter);

// 健康检查端点
app.get('/api/health', (req, res) => {
    res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        stores: storesData.length,
        version: '1.0.0'
    });
});

// API信息端点
app.get('/api/info', (req, res) => {
    res.json({
        name: 'OZON ERP Backend Proxy',
        version: '1.0.0',
        endpoints: [
            'POST /proxy - Main proxy endpoint',
            'GET /api/stores - Get configured stores', 
            'POST /api/auth/login - Authentication',
            'GET /api/health - Health check',
            'GET /api/info - API information'
        ],
        stores: storesData.map(s => ({
            id: s.id,
            name: s.name,
            hasApiKey: !!s.apiKey,
            hasAdsApiKey: !!s.adsApiKey
        }))
    });
});

// 直接从环境变量加载店铺配置
const generateStoresFromEnv = () => {
    const stores = [];
    console.log('🔍 从环境变量生成店铺配置...');
    
    for (let i = 1; i <= 10; i++) {
        const id = process.env[`OZON_STORE_${i}_ID`];
        const name = process.env[`OZON_STORE_${i}_NAME`];
        const clientId = process.env[`OZON_STORE_${i}_CLIENT_ID`];
        const apiKey = process.env[`OZON_STORE_${i}_API_KEY`];
        const adsClientId = process.env[`OZON_STORE_${i}_ADS_CLIENT_ID`];
        const adsApiKey = process.env[`OZON_STORE_${i}_ADS_API_KEY`];
        
        if (id && name && clientId && apiKey) {
            stores.push({
                id,
                name,
                clientId,
                apiKey,
                adsClientId: adsClientId || '',
                adsApiKey: adsApiKey || ''
            });
            console.log(`✅ 添加店铺: ${name} (ID: ${id})`);
        } else if (id || name || clientId || apiKey) {
            console.log(`⚠️ 店铺${i} 配置不完整，跳过`);
        }
    }
    
    console.log(`🏪 总计生成 ${stores.length} 个店铺配置`);
    return stores;
};

const storesData = generateStoresFromEnv();

// 验证店铺配置
storesData.forEach(store => {
    if (!store.clientId || !store.apiKey) {
        console.warn(`⚠️ 店铺 "${store.name}" (ID: ${store.id}) 的 API 密钥未配置`);
        console.warn(`   请检查 .env.local 文件中的配置`);
    }
});

const performanceTokens = new Map();
// 简易内存员工库（演示用途）。生产应替换为数据库存储，密码仅保存哈希。
const employees = new Map(); // key=id, value={ id, username, role, status, passwordHash? }
let employeeAutoId = 1;

async function getPerformanceApiToken(store) {
    if (!store.adsClientId || !store.adsApiKey) {
        throw new Error('Store is not configured for Performance API.');
    }

    const cacheKey = store.adsClientId;
    if (performanceTokens.has(cacheKey) && performanceTokens.get(cacheKey).expiresAt > Date.now()) {
        return performanceTokens.get(cacheKey).token;
    }

    const body = new URLSearchParams();
    body.append('client_id', store.adsClientId);
    body.append('client_secret', store.adsApiKey);
    body.append('grant_type', 'client_credentials');

    const response = await fetch('https://api-performance.ozon.ru/api/client/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
    });

    if (!response.ok) {
        const errorText = await response.text();
        console.error('Failed to get performance token:', errorText);
        throw new Error(`Performance API authentication failed: ${response.status} ${response.statusText}`);
    }

    const tokenData = await response.json();
    const expiresInMs = (tokenData.expires_in - 60) * 1000; // 60s buffer

    const newToken = {
        token: tokenData.access_token,
        expiresAt: Date.now() + expiresInMs,
    };

    performanceTokens.set(cacheKey, newToken);
    return newToken.token;
}

app.post('/proxy', async (req, res) => {
    console.log(`📥 收到请求: ${req.method} ${req.url}`);
    console.log(`📋 请求体:`, req.body);
    const { storeId, api, path, method, body } = req.body;

    console.log(`🔍 查找店铺 ID: "${storeId}"`);
    console.log(`📦 可用店铺:`, storesData.map(s => ({id: s.id, name: s.name})));
    
    const store = storesData.find(s => s.id === storeId);

    if (!store) {
        console.log(`❌ 未找到店铺 ID: "${storeId}"`);
        return res.status(404).json({ error: 'Store not found' });
    }
    
    console.log(`✅ 找到店铺: ${store.name} (ID: ${store.id})`);

    // 验证 API 密钥是否已配置
    if (!store.clientId || !store.apiKey) {
        console.log(`❌ API凭证未配置: 店铺[${store.name}] clientId=${!!store.clientId} apiKey=${!!store.apiKey}`);
        return res.status(400).json({ 
            error: 'API credentials not configured',
            message: `店铺 "${store.name}" 的 API 密钥未配置，请检查 .env.local 文件`
        });
    }

    let targetUrl;
    const headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };

    try {
        if (api === 'seller') {
            // 确保路径以 / 开头
            const cleanPath = path.startsWith('/') ? path : `/${path}`;
            targetUrl = `https://api-seller.ozon.ru${cleanPath}`;
            headers['Client-Id'] = store.clientId;
            headers['Api-Key'] = store.apiKey;
            console.log(`🔗 Seller API请求: ${targetUrl}`);
        } else if (api === 'performance') {
            // 验证 Performance API 密钥是否已配置
            if (!store.adsClientId || !store.adsApiKey) {
                console.log(`❌ Performance API凭证未配置: 店铺[${store.name}] adsClientId=${!!store.adsClientId} adsApiKey=${!!store.adsApiKey}`);
                return res.status(400).json({ 
                    error: 'Performance API credentials not configured',
                    message: `店铺 "${store.name}" 的 Performance API 密钥未配置，请检查 .env.local 文件中的 OZON_STORE_${store.id}_ADS_CLIENT_ID 和 OZON_STORE_${store.id}_ADS_API_KEY`
                });
            }
            
            // 特殊处理CSV下载请求
            if (path && path.includes('/report/download')) {
                const urlParams = new URLSearchParams(path.split('?')[1]);
                const csvUrl = urlParams.get('url');
                
                if (!csvUrl) {
                    console.log(`❌ CSV下载请求缺少URL参数: ${path}`);
                    return res.status(400).json({ error: 'CSV URL parameter missing' });
                }

                console.log(`📥 下载CSV文件: ${csvUrl}`);

                // 下载CSV文件
                const csvResponse = await fetch(csvUrl);
                if (!csvResponse.ok) {
                    console.log(`❌ CSV下载失败: ${csvResponse.status} ${csvResponse.statusText}`);
                    throw new Error(`Failed to download CSV: ${csvResponse.status} ${csvResponse.statusText}`);
                }

                // 获取CSV文本内容
                const csvText = await csvResponse.text();
                console.log(`📄 CSV内容长度: ${csvText.length} 字符`);

                // 简单的CSV解析（手动解析，避免依赖csv-parser）
                const lines = csvText.trim().split('\n');
                if (lines.length === 0) {
                    return res.json([]);
                }

                // 获取表头
                const csvHeaders = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));
                console.log(`📊 CSV表头:`, csvHeaders);

                // 解析数据行
                const data = [];
                for (let i = 1; i < lines.length; i++) {
                    const values = lines[i].split(',').map(v => v.trim().replace(/"/g, ''));
                    if (values.length === csvHeaders.length) {
                        const row = {};
                        csvHeaders.forEach((header, index) => {
                            row[header] = values[index];
                        });
                        data.push(row);
                    }
                }

                console.log(`✅ CSV解析完成: ${data.length} 条数据记录`);
                return res.json(data);
            }
            
            // 确保路径以 / 开头
            const cleanPath = path.startsWith('/') ? path : `/${path}`;
            targetUrl = `https://api-performance.ozon.ru${cleanPath}`;
            const token = await getPerformanceApiToken(store);
            headers['Authorization'] = `Bearer ${token}`;
            console.log(`🔗 Performance API请求: ${targetUrl}`);
        } else {
            console.log(`❌ 无效的API类型: ${api}`);
            return res.status(400).json({ error: 'Invalid API type specified. Must be "seller" or "performance"' });
        }

        const options = {
            method: method || 'GET',
            headers,
            body: body ? JSON.stringify(body) : null,
        };

        // 过滤掉空的body，避免GET请求带body导致错误
        if (!body || (method || 'GET').toUpperCase() === 'GET') {
            delete options.body;
        }

        console.log(`🌐 发起请求到: ${targetUrl}`);
        console.log(`📋 请求方法: ${options.method}`);
        console.log(`📋 请求头:`, Object.keys(options.headers).reduce((safe, key) => {
            safe[key] = key.toLowerCase().includes('key') || key.toLowerCase().includes('authorization') ? '[REDACTED]' : options.headers[key];
            return safe;
        }, {}));
        console.log(`📦 请求体长度:`, options.body ? options.body.length : 0);
        
        const apiResponse = await fetch(targetUrl, options);
        
        console.log(`📈 API 响应状态: ${apiResponse.status} ${apiResponse.statusText}`);
        console.log(`📋 API 响应头:`, [...apiResponse.headers.entries()]);
        
        // 增强的错误处理
        if (!apiResponse.ok) {
            let errorDetail = '';
            try {
                const errorBody = await apiResponse.text();
                console.log(`❌ API错误响应内容: ${errorBody}`);
                errorDetail = errorBody;
            } catch (e) {
                console.log(`❌ 无法读取错误响应: ${e.message}`);
                errorDetail = 'Unable to read error response';
            }
            
            const error = {
                status: apiResponse.status,
                statusText: apiResponse.statusText,
                error: errorDetail,
                url: targetUrl,
                store: store.name,
                api: api
            };
            
            console.log(`❌ API调用失败:`, error);
            return res.status(apiResponse.status).json(error);
        }
        
        const responseData = await apiResponse.text();
        console.log(`📦 API 响应数据长度: ${responseData.length}`);
        console.log(`📦 API 响应前200字符:`, responseData.substring(0, 200));
        
        const contentType = apiResponse.headers.get('Content-Type');
        if (contentType) {
            res.header('Content-Type', contentType);
        }

        // 尝试解析JSON，如果失败则返回原始文本
        try {
            if (contentType && contentType.includes('application/json')) {
                const jsonData = JSON.parse(responseData);
                console.log(`✅ API调用成功: JSON数据类型=${typeof jsonData}, 是否为数组=${Array.isArray(jsonData)}`);
                return res.status(apiResponse.status).json(jsonData);
            }
        } catch (e) {
            console.log(`⚠️ JSON解析失败，返回原始文本: ${e.message}`);
        }
       
        res.status(apiResponse.status).send(responseData);

    } catch (error) {
        console.error('🚨 代理服务器内部错误:', error.message);
        console.error('🚨 错误详情:', error);
        
        const errorResponse = {
            error: 'Backend Proxy Internal Error',
            message: error.message,
            type: error.name,
            stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
        };
        
        res.status(500).json(errorResponse);
    }
});

app.get('/api/stores', (req, res) => {
    console.log('📋 获取店铺列表请求');
    // 安全返回：避免在前端暴露任何可用于请求第三方API的凭证（如 clientId / adsClientId）
    // 仅返回最小化的店铺识别信息与配置状态位
    res.json({
        success: true,
        stores: storesData.map(store => ({
            id: store.id,
            name: store.name,
            hasApiKey: !!(store.apiKey && store.apiKey.length > 0),
            hasAdsApiKey: !!(store.adsApiKey && store.adsApiKey.length > 0)
        }))
    });
});

// 简单的后端登录接口：使用环境变量校验，避免在前端暴露账号口令
app.post('/api/auth/login', (req, res) => {
    try {
        const { username, password } = req.body || {};
        const adminUser = process.env.ADMIN_USERNAME || '';
        const adminPass = process.env.ADMIN_PASSWORD || '';

        if (!adminUser || !adminPass) {
            return res.status(500).json({ error: 'Admin credentials not configured' });
        }

        if (username === adminUser && password === adminPass) {
            // 返回最小化token（演示用）；生产环境应签发JWT并设置HttpOnly Cookie
            const payload = { username, role: 'admin' };
            const token = Buffer.from(JSON.stringify(payload)).toString('base64');
            return res.json({ success: true, user: { username, role: 'admin' }, token });
        }
        return res.status(401).json({ error: 'Invalid credentials' });
    } catch (e) {
        return res.status(500).json({ error: 'Login failed' });
    }
});

// 员工列表（演示）：不返回密码，仅用于前端展示；真实系统应改为数据库
app.get('/api/employees', (req, res) => {
    const list = Array.from(employees.values()).map(e => ({ id: e.id, username: e.username, role: e.role, status: e.status }));
    res.json({ success: true, employees: list });
});

// 创建员工（需要管理员权限，演示先不做鉴权）
app.post('/api/employees', (req, res) => {
    const { username, role = '员工', status = '正常', password } = req.body || {};
    if (!username) return res.status(400).json({ error: 'username is required' });
    if (Array.from(employees.values()).some(e => e.username === username)) {
        return res.status(409).json({ error: 'username already exists' });
    }
    const id = String(employeeAutoId++);
    const record = { id, username, role, status, passwordHash: password ? `hash:${Buffer.from(password).toString('hex')}` : undefined };
    employees.set(id, record);
    return res.status(201).json({ success: true, employee: { id, username, role, status } });
});

// 更新员工（不支持在此端点修改密码）
app.put('/api/employees/:id', (req, res) => {
    const { id } = req.params;
    const { role, status } = req.body || {};
    const existing = employees.get(id);
    if (!existing) return res.status(404).json({ error: 'employee not found' });
    if (role) existing.role = role;
    if (status) existing.status = status;
    employees.set(id, existing);
    return res.json({ success: true, employee: { id: existing.id, username: existing.username, role: existing.role, status: existing.status } });
});

// 重置/设置密码（单独端点，不回传密码）
app.post('/api/employees/:id/password', (req, res) => {
    const { id } = req.params;
    const { password } = req.body || {};
    if (!password) return res.status(400).json({ error: 'password is required' });
    const existing = employees.get(id);
    if (!existing) return res.status(404).json({ error: 'employee not found' });
    existing.passwordHash = `hash:${Buffer.from(password).toString('hex')}`;
    employees.set(id, existing);
    return res.json({ success: true });
});

// 删除员工
app.delete('/api/employees/:id', (req, res) => {
    const { id } = req.params;
    if (!employees.has(id)) return res.status(404).json({ error: 'employee not found' });
    employees.delete(id);
    return res.json({ success: true });
});

// 获取类目树端点
app.post('/api/get-category-tree', async (req, res) => {
    console.log('🏷️ 收到获取类目树请求');
    console.log('📋 请求体:', req.body);
    
    try {
        const { id: storeId, name: storeName, hasApiKey, payload } = req.body;
        
        if (!storeId) {
            console.log('❌ 缺少店铺ID');
            return res.status(400).json({ error: 'Store ID is required' });
        }
        
        // 查找店铺配置
        const store = storesData.find(s => s.id === storeId);
        if (!store) {
            console.log(`❌ 未找到店铺 ID: "${storeId}"`);
            return res.status(404).json({ error: 'Store not found' });
        }
        
        console.log(`✅ 找到店铺: ${store.name} (ID: ${store.id})`);
        
        // 验证 API 密钥是否已配置
        if (!store.clientId || !store.apiKey) {
            console.log(`❌ API凭证未配置: 店铺[${store.name}] clientId=${!!store.clientId} apiKey=${!!store.apiKey}`);
            return res.status(400).json({ 
                error: 'API credentials not configured',
                message: `店铺 "${store.name}" 的 API 密钥未配置，请检查 .env.local 文件`
            });
        }
        
        // 构建API请求
        const targetUrl = 'https://api-seller.ozon.ru/v1/description-category/tree';
        const headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'Client-Id': store.clientId,
            'Api-Key': store.apiKey
        };
        
        const options = {
            method: 'POST',
            headers,
            body: JSON.stringify({})  // OZON API需要空payload
        };
        
        console.log(`🌐 发起类目树API请求到: ${targetUrl}`);
        console.log(`📋 请求头:`, Object.keys(options.headers).reduce((safe, key) => {
            safe[key] = key.toLowerCase().includes('key') ? '[REDACTED]' : options.headers[key];
            return safe;
        }, {}));
        
        const apiResponse = await fetch(targetUrl, options);
        
        console.log(`📈 类目树API响应状态: ${apiResponse.status} ${apiResponse.statusText}`);
        console.log(`📋 类目树API响应头:`, [...apiResponse.headers.entries()]);
        
        if (!apiResponse.ok) {
            let errorDetail = '';
            try {
                const errorBody = await apiResponse.text();
                console.log(`❌ 类目树API错误响应: ${errorBody}`);
                errorDetail = errorBody;
            } catch (e) {
                console.log(`❌ 无法读取类目树错误响应: ${e.message}`);
                errorDetail = 'Unable to read error response';
            }
            
            const error = {
                status: apiResponse.status,
                statusText: apiResponse.statusText,
                error: errorDetail,
                url: targetUrl,
                store: store.name,
                api: 'seller'
            };
            
            console.log(`❌ 类目树API调用失败:`, error);
            return res.status(apiResponse.status).json(error);
        }
        
        const responseData = await apiResponse.text();
        console.log(`📦 类目树API响应数据长度: ${responseData.length}`);
        console.log(`📦 类目树API响应前200字符:`, responseData.substring(0, 200));
        
        try {
            const jsonData = JSON.parse(responseData);
            console.log(`✅ 类目树API调用成功: 数据类型=${typeof jsonData}, 是否为数组=${Array.isArray(jsonData)}`);
            
            // 检查响应格式
            if (jsonData.result && Array.isArray(jsonData.result)) {
                console.log(`🏷️ 类目树获取成功: ${jsonData.result.length} 个顶级类目`);
                return res.json(jsonData);
            } else {
                console.log(`⚠️ 类目树响应格式异常:`, Object.keys(jsonData));
                return res.json(jsonData);
            }
        } catch (e) {
            console.log(`❌ 类目树JSON解析失败: ${e.message}`);
            return res.status(500).json({ 
                error: 'Failed to parse category tree response',
                message: e.message 
            });
        }
        
    } catch (error) {
        console.error('🚨 获取类目树时发生内部错误:', error.message);
        console.error('🚨 错误详情:', error);
        
        const errorResponse = {
            error: 'Internal Server Error',
            message: error.message,
            type: error.name,
            stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
        };
        
        return res.status(500).json(errorResponse);
    }
});

// AI生成API路由
app.post('/api/ai/generate', async (req, res) => {
    console.log('🤖 收到AI生成请求');
    console.log('📋 请求体:', req.body);

    try {
        const { prompt, model = 'gemini-1.5-flash' } = req.body;

        if (!prompt) {
            return res.status(400).json({ error: 'Prompt is required' });
        }

        // 获取Gemini API密钥
        const apiKey = process.env.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY;
        if (!apiKey) {
            console.log('❌ Gemini API密钥未配置');
            return res.status(500).json({ error: 'Gemini API key not configured' });
        }

        // 调用Gemini API
        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

        const requestBody = {
            contents: [{
                parts: [{ text: prompt }]
            }]
        };

        console.log(`🌐 发起Gemini API请求到: ${geminiUrl}`);
        console.log(`📋 请求数据:`, JSON.stringify(requestBody, null, 2));

        const apiResponse = await fetch(geminiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestBody)
        });

        console.log(`📈 Gemini API响应状态: ${apiResponse.status} ${apiResponse.statusText}`);

        if (!apiResponse.ok) {
            const errorText = await apiResponse.text();
            console.log(`❌ Gemini API错误响应: ${errorText}`);
            return res.status(apiResponse.status).json({
                error: 'Gemini API request failed',
                message: errorText
            });
        }

        const responseData = await apiResponse.json();
        console.log(`📦 Gemini API响应:`, responseData);

        // 提取生成的文本
        const text = responseData.candidates?.[0]?.content?.parts?.[0]?.text;

        if (!text) {
            console.log('❌ 未能从Gemini响应中提取文本');
            return res.status(500).json({ error: 'Failed to extract text from Gemini response' });
        }

        console.log(`✅ AI生成成功，文本长度: ${text.length}`);
        return res.json({ text, response: text });

    } catch (error) {
        console.error('🚨 AI生成时发生内部错误:', error.message);
        console.error('🚨 错误详情:', error);

        return res.status(500).json({
            error: 'Internal Server Error',
            message: error.message
        });
    }
});

app.listen(port, () => {
    console.log(`🚀 OZON ERP Backend proxy 启动成功`);
    console.log(`📍 监听地址: http://localhost:${port}`);
    console.log(`🔧 环境: ${process.env.NODE_ENV || 'development'}`);
    console.log(`🏪 已加载店铺数量: ${storesData.length}`);
    console.log(`📁 配置文件: ${storesData.some(s => !s.clientId || !s.apiKey) ? '⚠️ 部分配置缺失' : '✅ 配置完整'}`);
});

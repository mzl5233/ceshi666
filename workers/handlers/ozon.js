// OZON API代理处理器
export async function handleOzonProxy(request, env) {
    if (request.method !== 'POST') {
        return new Response('Method not allowed', { status: 405 });
    }

    try {
        const { storeId, api, path, method, body: requestBody } = await request.json();

        // 获取店铺配置
        const store = await getStoreConfig(storeId, env);
        if (!store) {
            return new Response(
                JSON.stringify({ error: 'Store not found' }),
                { status: 404, headers: { 'Content-Type': 'application/json' } }
            );
        }

        let targetUrl;
        let headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        };

        // 根据API类型设置URL和认证
        if (api === 'seller') {
            targetUrl = `${env.OZON_API_BASE_URL}${path}`;
            headers['Client-Id'] = store.client_id;
            headers['Api-Key'] = store.api_key;
        } else if (api === 'performance') {
            targetUrl = `${env.OZON_PERFORMANCE_API_BASE_URL}${path}`;
            // 获取Performance API token
            const token = await getPerformanceToken(store, env);
            headers['Authorization'] = `Bearer ${token}`;
        } else {
            return new Response(
                JSON.stringify({ error: 'Invalid API type' }),
                { status: 400, headers: { 'Content-Type': 'application/json' } }
            );
        }

        // 发送请求到OZON API
        const ozonResponse = await fetch(targetUrl, {
            method: method,
            headers: headers,
            body: requestBody ? JSON.stringify(requestBody) : null
        });

        const responseData = await ozonResponse.text();

        // 记录操作日志
        await logOperation(env, {
            store_id: storeId,
            operation_type: 'api_call',
            target_type: api,
            target_id: path,
            details: {
                method: method,
                status: ozonResponse.status,
                response_size: responseData.length
            }
        });

        return new Response(responseData, {
            status: ozonResponse.status,
            headers: {
                'Content-Type': 'application/json',
                ...Object.fromEntries(ozonResponse.headers.entries())
            }
        });

    } catch (error) {
        console.error('OZON proxy error:', error);
        return new Response(
            JSON.stringify({ error: 'Proxy request failed', message: error.message }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
    }
}

// 获取店铺配置（从KV或DB）
async function getStoreConfig(storeId, env) {
    // 先从KV缓存查找
    const cacheKey = `store_config_${storeId}`;
    let store = await env.CACHE.get(cacheKey, 'json');

    if (!store) {
        // 从数据库查询
        const stmt = env.DB.prepare('SELECT * FROM stores WHERE id = ? AND status = "active"');
        const result = await stmt.bind(storeId).first();

        if (result) {
            store = {
                id: result.id,
                name: result.name,
                client_id: result.client_id,
                api_key: result.api_key_hash, // 实际应该是解密后的值
                ads_client_id: result.ads_client_id,
                ads_api_key: result.ads_api_key_hash // 实际应该是解密后的值
            };

            // 缓存30分钟
            await env.CACHE.put(cacheKey, JSON.stringify(store), { expirationTtl: 1800 });
        }
    }

    return store;
}

// 获取Performance API token
async function getPerformanceToken(store, env) {
    if (!store.ads_client_id || !store.ads_api_key) {
        throw new Error('Performance API credentials not configured');
    }

    const cacheKey = `perf_token_${store.ads_client_id}`;
    let token = await env.CACHE.get(cacheKey);

    if (!token) {
        // 获取新token
        const tokenResponse = await fetch('https://api-performance.ozon.ru/api/client/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                client_id: store.ads_client_id,
                client_secret: store.ads_api_key,
                grant_type: 'client_credentials'
            })
        });

        if (!tokenResponse.ok) {
            throw new Error(`Performance API authentication failed: ${tokenResponse.status}`);
        }

        const tokenData = await tokenResponse.json();
        token = tokenData.access_token;

        // 缓存token（提前5分钟过期）
        const expiresInSeconds = tokenData.expires_in - 300;
        await env.CACHE.put(cacheKey, token, { expirationTtl: expiresInSeconds });
    }

    return token;
}

// 记录操作日志
async function logOperation(env, logData) {
    try {
        const stmt = env.DB.prepare(`
            INSERT INTO operation_logs
            (store_id, operation_type, target_type, target_id, details)
            VALUES (?, ?, ?, ?, ?)
        `);

        await stmt.bind(
            logData.store_id,
            logData.operation_type,
            logData.target_type,
            logData.target_id,
            JSON.stringify(logData.details)
        ).run();
    } catch (error) {
        console.error('Failed to log operation:', error);
    }
}
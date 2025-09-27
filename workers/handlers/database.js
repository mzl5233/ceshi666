// 数据库操作处理器
export async function handleDatabase(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    try {
        // AI优化记录相关接口
        if (path === '/api/db/ai-optimizations') {
            return await handleAiOptimizations(request, env);
        }

        // 产品数据相关接口
        if (path === '/api/db/products') {
            return await handleProducts(request, env);
        }

        // 关键词分析接口
        if (path === '/api/db/keyword-analytics') {
            return await handleKeywordAnalytics(request, env);
        }

        // 操作日志接口
        if (path === '/api/db/logs') {
            return await handleOperationLogs(request, env);
        }

        return new Response('Database endpoint not found', { status: 404 });

    } catch (error) {
        console.error('Database handler error:', error);
        return new Response(
            JSON.stringify({ error: 'Database operation failed', message: error.message }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
    }
}

// AI优化记录处理
async function handleAiOptimizations(request, env) {
    const { method } = request;

    if (method === 'POST') {
        // 创建AI优化记录
        const {
            store_id,
            product_offer_id,
            field_type,
            original_text,
            optimized_text,
            chinese_translation,
            keywords_used,
            applied_at
        } = await request.json();

        const stmt = env.DB.prepare(`
            INSERT INTO ai_optimizations
            (store_id, product_offer_id, field_type, original_text, optimized_text,
             chinese_translation, keywords_used, applied_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `);

        const result = await stmt.bind(
            store_id,
            product_offer_id,
            field_type,
            original_text,
            optimized_text,
            chinese_translation,
            keywords_used,
            applied_at
        ).run();

        return new Response(
            JSON.stringify({ success: true, id: result.meta.last_row_id }),
            { headers: { 'Content-Type': 'application/json' } }
        );

    } else if (method === 'GET') {
        // 查询AI优化记录
        const url = new URL(request.url);
        const store_id = url.searchParams.get('store_id');
        const product_offer_id = url.searchParams.get('product_offer_id');
        const limit = parseInt(url.searchParams.get('limit') || '50');

        let query = `
            SELECT ao.*, p.product_name
            FROM ai_optimizations ao
            LEFT JOIN products p ON ao.product_offer_id = p.offer_id
            WHERE 1=1
        `;
        const params = [];

        if (store_id) {
            query += ` AND ao.store_id = ?`;
            params.push(store_id);
        }

        if (product_offer_id) {
            query += ` AND ao.product_offer_id = ?`;
            params.push(product_offer_id);
        }

        query += ` ORDER BY ao.created_at DESC LIMIT ?`;
        params.push(limit);

        const stmt = env.DB.prepare(query);
        const result = await stmt.bind(...params).all();

        return new Response(
            JSON.stringify({ data: result.results }),
            { headers: { 'Content-Type': 'application/json' } }
        );
    }

    return new Response('Method not allowed', { status: 405 });
}

// 产品数据处理
async function handleProducts(request, env) {
    const { method } = request;

    if (method === 'POST') {
        // 批量插入/更新产品数据
        const products = await request.json();

        const stmt = env.DB.prepare(`
            INSERT OR REPLACE INTO products
            (offer_id, store_id, product_name, sku, category, brand, primary_image,
             description, theme, attributes, total_sales_quantity, total_sales_amount)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        // 批量插入
        const results = [];
        for (const product of products) {
            const result = await stmt.bind(
                product.offer_id,
                product.store_id,
                product.name,
                product.sku,
                product.category,
                product.brand,
                product.primary_image,
                product.description,
                product.theme,
                JSON.stringify(product.attributes || {}),
                product.total_sales_quantity || 0,
                product.total_sales_amount || 0
            ).run();
            results.push(result.meta.last_row_id);
        }

        return new Response(
            JSON.stringify({ success: true, inserted: results.length }),
            { headers: { 'Content-Type': 'application/json' } }
        );

    } else if (method === 'GET') {
        // 查询产品数据
        const url = new URL(request.url);
        const store_id = url.searchParams.get('store_id');
        const search = url.searchParams.get('search');
        const limit = parseInt(url.searchParams.get('limit') || '100');

        let query = `SELECT * FROM products WHERE 1=1`;
        const params = [];

        if (store_id) {
            query += ` AND store_id = ?`;
            params.push(store_id);
        }

        if (search) {
            query += ` AND (product_name LIKE ? OR sku LIKE ? OR offer_id LIKE ?)`;
            const searchPattern = `%${search}%`;
            params.push(searchPattern, searchPattern, searchPattern);
        }

        query += ` ORDER BY updated_at DESC LIMIT ?`;
        params.push(limit);

        const stmt = env.DB.prepare(query);
        const result = await stmt.bind(...params).all();

        return new Response(
            JSON.stringify({ data: result.results }),
            { headers: { 'Content-Type': 'application/json' } }
        );
    }

    return new Response('Method not allowed', { status: 405 });
}

// 关键词分析处理
async function handleKeywordAnalytics(request, env) {
    if (request.method === 'GET') {
        const url = new URL(request.url);
        const store_id = url.searchParams.get('store_id');

        const stmt = env.DB.prepare(`
            SELECT * FROM keyword_performance_ranking
            WHERE store_id = ?
            ORDER BY avg_improvement DESC, success_rate DESC
            LIMIT 50
        `);

        const result = await stmt.bind(store_id).all();

        return new Response(
            JSON.stringify({ data: result.results }),
            { headers: { 'Content-Type': 'application/json' } }
        );
    }

    return new Response('Method not allowed', { status: 405 });
}

// 操作日志处理
async function handleOperationLogs(request, env) {
    if (request.method === 'POST') {
        const {
            store_id,
            operation_type,
            target_type,
            target_id,
            details,
            ip_address,
            user_agent
        } = await request.json();

        const stmt = env.DB.prepare(`
            INSERT INTO operation_logs
            (store_id, operation_type, target_type, target_id, details, ip_address, user_agent)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `);

        const result = await stmt.bind(
            store_id,
            operation_type,
            target_type,
            target_id,
            JSON.stringify(details || {}),
            ip_address,
            user_agent
        ).run();

        return new Response(
            JSON.stringify({ success: true, id: result.meta.last_row_id }),
            { headers: { 'Content-Type': 'application/json' } }
        );
    }

    return new Response('Method not allowed', { status: 405 });
}
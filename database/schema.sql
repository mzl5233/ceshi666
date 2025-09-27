-- OZON ERP Cloudflare D1 数据库架构设计
-- 用于存储订单分析数据，支持多店铺，多维度分析

-- =============================================================================
-- 1. 店铺表
-- =============================================================================
CREATE TABLE stores (
    id TEXT PRIMARY KEY,              -- 店铺ID
    name TEXT NOT NULL,               -- 店铺名称
    client_id TEXT,                   -- Seller API Client ID
    ads_client_id TEXT,               -- Performance API Client ID
    status TEXT DEFAULT 'active',     -- active/inactive
    settings JSON,                    -- 店铺配置信息
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 店铺索引
CREATE INDEX idx_stores_status ON stores(status);
CREATE INDEX idx_stores_created_at ON stores(created_at);

-- =============================================================================
-- 2. 订单主表
-- =============================================================================
CREATE TABLE orders (
    id TEXT PRIMARY KEY,              -- 唯一ID: {store_id}_{posting_number}
    posting_number TEXT NOT NULL,    -- OZON订单号
    order_number TEXT,                -- 内部订单号
    store_id TEXT NOT NULL,           -- 店铺ID
    store_name TEXT NOT NULL,         -- 店铺名称（冗余存储，便于查询）
    
    -- 时间信息
    order_date DATE NOT NULL,         -- 下单日期 (YYYY-MM-DD)
    order_time DATETIME NOT NULL,     -- 下单时间 (ISO格式)
    shipment_date DATETIME,           -- 发货时限
    
    -- 订单状态
    status TEXT NOT NULL,             -- awaiting_packaging, awaiting_deliver, delivering, delivered, cancelled, returned
    status_display TEXT NOT NULL,    -- 中文状态显示
    tracking_number TEXT,             -- 运单号
    
    -- 客户信息
    customer_name TEXT,               -- 客户姓名
    customer_phone TEXT,              -- 客户电话
    customer_email TEXT,              -- 客户邮箱
    
    -- 地址信息
    customer_country TEXT,            -- 国家
    customer_region TEXT,             -- 地区/州
    customer_city TEXT,               -- 城市
    customer_address TEXT,            -- 详细地址
    customer_zip_code TEXT,           -- 邮政编码
    pvz_code TEXT,                    -- 自提点代码
    
    -- 配送信息
    delivery_type TEXT,               -- 配送类型
    delivery_method TEXT,             -- 配送方式
    warehouse TEXT,                   -- 仓库
    tpl_provider TEXT,                -- 物流商
    
    -- 财务信息
    total_amount REAL DEFAULT 0,      -- 订单总金额
    total_commission REAL DEFAULT 0,  -- 总佣金
    currency TEXT DEFAULT 'RUB',      -- 货币
    
    -- 分析标签
    is_premium INTEGER DEFAULT 0,     -- 是否高级会员 (0/1)
    payment_type TEXT,                -- 支付方式
    
    -- 元数据
    raw_data JSON,                    -- 原始订单数据(压缩存储)
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    
    FOREIGN KEY (store_id) REFERENCES stores (id)
);

-- 订单表索引
CREATE UNIQUE INDEX idx_orders_posting_number ON orders(posting_number);
CREATE INDEX idx_orders_store_id ON orders(store_id);
CREATE INDEX idx_orders_date ON orders(order_date);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_orders_city ON orders(customer_city);
CREATE INDEX idx_orders_created_at ON orders(created_at);
CREATE INDEX idx_orders_store_date ON orders(store_id, order_date);
CREATE INDEX idx_orders_status_date ON orders(status, order_date);

-- =============================================================================
-- 3. 订单商品明细表
-- =============================================================================
CREATE TABLE order_products (
    id TEXT PRIMARY KEY,              -- 唯一ID: {order_id}_{offer_id}
    order_id TEXT NOT NULL,           -- 订单ID
    posting_number TEXT NOT NULL,    -- 订单号（冗余，便于查询）
    store_id TEXT NOT NULL,           -- 店铺ID（冗余，便于查询）
    
    -- 商品信息
    offer_id TEXT NOT NULL,           -- 商品货号
    product_name TEXT NOT NULL,      -- 商品名称
    sku TEXT NOT NULL,                -- SKU
    
    -- 数量和价格
    quantity INTEGER NOT NULL,        -- 数量
    price REAL NOT NULL,             -- 单价
    total_price REAL NOT NULL,       -- 小计
    commission REAL DEFAULT 0,        -- 佣金
    
    -- 商品分类（用于分析）
    category TEXT,                    -- 商品类别
    brand TEXT,                      -- 品牌
    
    -- 元数据
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    
    FOREIGN KEY (order_id) REFERENCES orders (id),
    FOREIGN KEY (store_id) REFERENCES stores (id)
);

-- 商品明细表索引
CREATE INDEX idx_order_products_order_id ON order_products(order_id);
CREATE INDEX idx_order_products_offer_id ON order_products(offer_id);
CREATE INDEX idx_order_products_store_id ON order_products(store_id);
CREATE INDEX idx_order_products_posting_number ON order_products(posting_number);
CREATE INDEX idx_order_products_sku ON order_products(sku);

-- =============================================================================
-- 4. 商品主数据表（可选，用于统一管理商品信息）
-- =============================================================================
CREATE TABLE products (
    offer_id TEXT PRIMARY KEY,        -- 商品货号
    store_id TEXT NOT NULL,           -- 店铺ID
    product_name TEXT NOT NULL,      -- 商品名称
    sku TEXT NOT NULL,                -- SKU
    category TEXT,                    -- 类别
    brand TEXT,                      -- 品牌
    primary_image TEXT,              -- 主图URL
    
    -- 统计信息（定期更新）
    total_sales_quantity INTEGER DEFAULT 0,  -- 总销量
    total_sales_amount REAL DEFAULT 0,       -- 总销售额
    last_order_date DATE,                    -- 最后下单日期
    
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    
    FOREIGN KEY (store_id) REFERENCES stores (id)
);

CREATE INDEX idx_products_store_id ON products(store_id);
CREATE INDEX idx_products_sku ON products(sku);
CREATE INDEX idx_products_category ON products(category);
CREATE INDEX idx_products_sales_amount ON products(total_sales_amount DESC);

-- =============================================================================
-- 5. 数据同步记录表
-- =============================================================================
CREATE TABLE sync_logs (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    sync_type TEXT NOT NULL,         -- 'orders', 'products'
    date_from DATE NOT NULL,
    date_to DATE NOT NULL,
    
    -- 同步结果
    status TEXT NOT NULL,            -- 'success', 'failed', 'partial'
    records_processed INTEGER DEFAULT 0,
    records_inserted INTEGER DEFAULT 0,
    records_updated INTEGER DEFAULT 0,
    error_message TEXT,
    
    -- 时间信息
    started_at DATETIME NOT NULL,
    completed_at DATETIME,
    duration_ms INTEGER,
    
    FOREIGN KEY (store_id) REFERENCES stores (id)
);

CREATE INDEX idx_sync_logs_store_id ON sync_logs(store_id);
CREATE INDEX idx_sync_logs_status ON sync_logs(status);
CREATE INDEX idx_sync_logs_started_at ON sync_logs(started_at);

-- =============================================================================
-- 6. 分析视图（用于快速查询）
-- =============================================================================

-- 每日订单统计视图
CREATE VIEW daily_order_stats AS
SELECT 
    order_date,
    store_id,
    store_name,
    status,
    COUNT(*) as order_count,
    SUM(total_amount) as total_revenue,
    AVG(total_amount) as avg_order_value,
    COUNT(DISTINCT customer_city) as unique_cities
FROM orders 
GROUP BY order_date, store_id, store_name, status;

-- 城市订单分析视图
CREATE VIEW city_order_stats AS
SELECT 
    customer_city,
    customer_region,
    store_id,
    COUNT(*) as order_count,
    SUM(total_amount) as total_revenue,
    AVG(total_amount) as avg_order_value,
    COUNT(DISTINCT DATE(order_date)) as active_days
FROM orders 
WHERE customer_city IS NOT NULL
GROUP BY customer_city, customer_region, store_id;

-- 商品销售排行视图
CREATE VIEW product_sales_ranking AS
SELECT 
    p.store_id,
    p.offer_id,
    p.product_name,
    p.sku,
    SUM(p.quantity) as total_quantity,
    SUM(p.total_price) as total_revenue,
    COUNT(DISTINCT p.order_id) as order_count,
    AVG(p.price) as avg_price,
    MAX(o.order_date) as last_order_date
FROM order_products p
JOIN orders o ON p.order_id = o.id
GROUP BY p.store_id, p.offer_id, p.product_name, p.sku;

-- 月度趋势分析视图
CREATE VIEW monthly_trends AS
SELECT 
    strftime('%Y-%m', order_date) as month,
    store_id,
    store_name,
    COUNT(*) as order_count,
    SUM(total_amount) as total_revenue,
    AVG(total_amount) as avg_order_value,
    COUNT(DISTINCT customer_city) as unique_cities,
    COUNT(DISTINCT offer_id) as unique_products
FROM orders o
LEFT JOIN order_products p ON o.id = p.order_id
GROUP BY strftime('%Y-%m', order_date), store_id, store_name;

-- =============================================================================
-- 7. 触发器（自动更新统计数据）
-- =============================================================================

-- 订单插入时更新商品统计
CREATE TRIGGER update_product_stats_on_order_insert
AFTER INSERT ON order_products
BEGIN
    INSERT OR REPLACE INTO products (
        offer_id, store_id, product_name, sku,
        total_sales_quantity, total_sales_amount, last_order_date,
        updated_at
    )
    SELECT 
        NEW.offer_id,
        NEW.store_id,
        NEW.product_name,
        NEW.sku,
        COALESCE((SELECT total_sales_quantity FROM products WHERE offer_id = NEW.offer_id), 0) + NEW.quantity,
        COALESCE((SELECT total_sales_amount FROM products WHERE offer_id = NEW.offer_id), 0) + NEW.total_price,
        (SELECT order_date FROM orders WHERE id = NEW.order_id),
        CURRENT_TIMESTAMP;
END;

-- 更新时间触发器
CREATE TRIGGER update_orders_timestamp
AFTER UPDATE ON orders
BEGIN
    UPDATE orders SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

CREATE TRIGGER update_stores_timestamp
AFTER UPDATE ON stores
BEGIN
    UPDATE stores SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

-- =============================================================================
-- 8. 初始化数据
-- =============================================================================

-- 插入系统配置（可选）
CREATE TABLE system_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    description TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 默认配置
INSERT INTO system_config (key, value, description) VALUES
('version', '1.0.0', '数据库版本'),
('timezone', 'UTC', '默认时区'),
('retention_days', '365', '数据保留天数'),
('sync_interval', '3600', '自动同步间隔(秒)');

-- =============================================================================
-- 9. 索引优化建议
-- =============================================================================

-- 复合索引用于常见查询模式
CREATE INDEX idx_orders_store_status_date ON orders(store_id, status, order_date);
CREATE INDEX idx_orders_city_date ON orders(customer_city, order_date) WHERE customer_city IS NOT NULL;
CREATE INDEX idx_products_store_sales ON order_products(store_id, total_price DESC);

-- 部分索引（仅索引有意义的数据）
CREATE INDEX idx_orders_tracking ON orders(tracking_number) WHERE tracking_number IS NOT NULL;
CREATE INDEX idx_orders_pvz ON orders(pvz_code) WHERE pvz_code IS NOT NULL;
CREATE INDEX idx_orders_premium ON orders(is_premium) WHERE is_premium = 1;

-- =============================================================================
-- 10. AI优化功能扩展（新增）
-- =============================================================================

-- AI优化记录表
CREATE TABLE ai_optimizations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id TEXT NOT NULL,
    product_offer_id TEXT NOT NULL,    -- 关联products表的offer_id
    field_type TEXT CHECK(field_type IN ('name', 'description', 'theme')) NOT NULL,
    original_text TEXT NOT NULL,
    optimized_text TEXT NOT NULL,
    chinese_translation TEXT,          -- 中文翻译
    keywords_used TEXT,                -- 使用的关键词，逗号分隔
    ai_model TEXT DEFAULT 'gemini-1.5-flash',

    -- 优化效果跟踪
    applied_at DATETIME,               -- 应用时间
    performance_before JSON,           -- 优化前的性能指标
    performance_after JSON,            -- 优化后的性能指标
    improvement_score DECIMAL(5,2),    -- 改进评分

    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (store_id) REFERENCES stores(id),
    FOREIGN KEY (product_offer_id) REFERENCES products(offer_id)
);

CREATE INDEX idx_ai_opt_product ON ai_optimizations(product_offer_id);
CREATE INDEX idx_ai_opt_applied ON ai_optimizations(applied_at);
CREATE INDEX idx_ai_opt_field_type ON ai_optimizations(field_type);

-- 关键词效果分析表
CREATE TABLE keyword_analytics (
    keyword TEXT NOT NULL,
    store_id TEXT NOT NULL,
    usage_count INTEGER DEFAULT 1,
    success_count INTEGER DEFAULT 0,   -- 成功应用次数
    avg_improvement DECIMAL(5,2) DEFAULT 0,
    last_used DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (keyword, store_id)
);

-- 用户操作日志表
CREATE TABLE operation_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT,                      -- 操作用户（自用可为空）
    store_id TEXT,
    operation_type TEXT NOT NULL,      -- 'ai_optimize', 'product_update', 'order_sync'等
    target_type TEXT,                  -- 'product', 'order'等
    target_id TEXT,                    -- 目标对象ID
    details JSON DEFAULT '{}',         -- 操作详情
    ip_address TEXT,
    user_agent TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (store_id) REFERENCES stores(id)
);

CREATE INDEX idx_op_logs_type ON operation_logs(operation_type);
CREATE INDEX idx_op_logs_created ON operation_logs(created_at);

-- 产品表扩展（添加AI优化相关字段）
ALTER TABLE products ADD COLUMN ai_optimized_at DATETIME;
ALTER TABLE products ADD COLUMN optimization_count INTEGER DEFAULT 0;
ALTER TABLE products ADD COLUMN description TEXT;
ALTER TABLE products ADD COLUMN theme TEXT;
ALTER TABLE products ADD COLUMN attributes JSON DEFAULT '{}';

-- =============================================================================
-- 11. AI优化分析视图
-- =============================================================================

-- AI优化效果统计视图
CREATE VIEW ai_optimization_stats AS
SELECT
    store_id,
    field_type,
    COUNT(*) as total_optimizations,
    COUNT(CASE WHEN applied_at IS NOT NULL THEN 1 END) as applied_count,
    AVG(improvement_score) as avg_improvement,
    MAX(created_at) as last_optimization
FROM ai_optimizations
GROUP BY store_id, field_type;

-- 关键词效果排行视图
CREATE VIEW keyword_performance_ranking AS
SELECT
    k.keyword,
    k.store_id,
    k.usage_count,
    k.success_count,
    ROUND(k.success_count * 100.0 / k.usage_count, 2) as success_rate,
    k.avg_improvement,
    k.last_used
FROM keyword_analytics k
ORDER BY k.avg_improvement DESC, k.success_rate DESC;

-- 产品优化历史视图
CREATE VIEW product_optimization_history AS
SELECT
    p.offer_id,
    p.product_name,
    p.store_id,
    COUNT(ao.id) as optimization_count,
    MAX(ao.applied_at) as last_optimized,
    AVG(ao.improvement_score) as avg_improvement
FROM products p
LEFT JOIN ai_optimizations ao ON p.offer_id = ao.product_offer_id
GROUP BY p.offer_id, p.product_name, p.store_id;

-- =============================================================================
-- 12. AI优化触发器
-- =============================================================================

-- 更新产品优化计数
CREATE TRIGGER update_product_optimization_count
AFTER INSERT ON ai_optimizations
WHEN NEW.applied_at IS NOT NULL
BEGIN
    UPDATE products
    SET
        optimization_count = optimization_count + 1,
        ai_optimized_at = NEW.applied_at
    WHERE offer_id = NEW.product_offer_id;
END;

-- 更新关键词统计
CREATE TRIGGER update_keyword_analytics_on_optimization
AFTER INSERT ON ai_optimizations
WHEN NEW.applied_at IS NOT NULL AND NEW.keywords_used IS NOT NULL
BEGIN
    -- 这里需要拆分关键词并逐一处理，简化处理
    INSERT OR REPLACE INTO keyword_analytics (
        keyword, store_id, usage_count, success_count,
        avg_improvement, last_used
    )
    VALUES (
        NEW.keywords_used,
        NEW.store_id,
        COALESCE((SELECT usage_count FROM keyword_analytics
                  WHERE keyword = NEW.keywords_used AND store_id = NEW.store_id), 0) + 1,
        COALESCE((SELECT success_count FROM keyword_analytics
                  WHERE keyword = NEW.keywords_used AND store_id = NEW.store_id), 0) + 1,
        COALESCE(NEW.improvement_score, 0),
        NEW.applied_at
    );
END;
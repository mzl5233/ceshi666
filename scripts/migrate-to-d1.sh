#!/bin/bash
# Cloudflare D1 数据库迁移脚本

set -e

echo "🚀 开始Cloudflare D1数据库迁移..."

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# 检查wrangler是否安装
if ! command -v wrangler &> /dev/null; then
    echo -e "${RED}❌ wrangler CLI未安装，请运行: npm install -g wrangler${NC}"
    exit 1
fi

# 检查是否已登录
if ! wrangler whoami &> /dev/null; then
    echo -e "${YELLOW}⚠️  需要登录Cloudflare，请运行: wrangler auth login${NC}"
    exit 1
fi

echo -e "${GREEN}✅ 环境检查通过${NC}"

# 第1步：创建D1数据库
echo -e "${YELLOW}📊 创建D1数据库...${NC}"
DB_OUTPUT=$(wrangler d1 create ozon-erp-db 2>&1 || echo "")

if echo "$DB_OUTPUT" | grep -q "already exists"; then
    echo -e "${YELLOW}⚠️  数据库已存在，跳过创建${NC}"
    # 提取已存在数据库的ID
    DB_ID=$(wrangler d1 list | grep "ozon-erp-db" | awk '{print $1}' || echo "")
else
    # 提取新创建数据库的ID
    DB_ID=$(echo "$DB_OUTPUT" | grep -o 'database_id = "[^"]*"' | cut -d'"' -f2 || echo "")
fi

if [ -z "$DB_ID" ]; then
    echo -e "${RED}❌ 无法获取数据库ID${NC}"
    exit 1
fi

echo -e "${GREEN}✅ 数据库ID: $DB_ID${NC}"

# 第2步：创建KV命名空间
echo -e "${YELLOW}🗄️  创建KV命名空间...${NC}"

# 创建CACHE命名空间
CACHE_OUTPUT=$(wrangler kv:namespace create "CACHE" 2>&1 || echo "")
if echo "$CACHE_OUTPUT" | grep -q "already exists"; then
    CACHE_ID=$(wrangler kv:namespace list | grep "CACHE" | jq -r '.id' 2>/dev/null || echo "")
else
    CACHE_ID=$(echo "$CACHE_OUTPUT" | grep -o 'id = "[^"]*"' | cut -d'"' -f2 || echo "")
fi

# 创建CONFIG命名空间
CONFIG_OUTPUT=$(wrangler kv:namespace create "CONFIG" 2>&1 || echo "")
if echo "$CONFIG_OUTPUT" | grep -q "already exists"; then
    CONFIG_ID=$(wrangler kv:namespace list | grep "CONFIG" | jq -r '.id' 2>/dev/null || echo "")
else
    CONFIG_ID=$(echo "$CONFIG_OUTPUT" | grep -o 'id = "[^"]*"' | cut -d'"' -f2 || echo "")
fi

echo -e "${GREEN}✅ KV命名空间创建完成${NC}"
echo -e "   CACHE ID: $CACHE_ID"
echo -e "   CONFIG ID: $CONFIG_ID"

# 第3步：更新wrangler.toml配置
echo -e "${YELLOW}⚙️  更新wrangler.toml配置...${NC}"

# 备份原配置
cp wrangler.toml wrangler.toml.backup

# 更新数据库ID
sed -i.tmp "s/database_id = \".*\"/database_id = \"$DB_ID\"/" wrangler.toml

# 更新KV ID（如果获取到的话）
if [ -n "$CACHE_ID" ]; then
    sed -i.tmp "s/your-cache-kv-id/$CACHE_ID/" wrangler.toml
fi

if [ -n "$CONFIG_ID" ]; then
    sed -i.tmp "s/your-config-kv-id/$CONFIG_ID/" wrangler.toml
fi

rm -f wrangler.toml.tmp

echo -e "${GREEN}✅ 配置文件更新完成${NC}"

# 第4步：执行数据库schema
echo -e "${YELLOW}📋 应用数据库schema...${NC}"

if [ -f "database/schema.sql" ]; then
    wrangler d1 execute ozon-erp-db --file=database/schema.sql
    echo -e "${GREEN}✅ 数据库schema应用成功${NC}"
else
    echo -e "${RED}❌ 找不到database/schema.sql文件${NC}"
    exit 1
fi

# 第5步：验证数据库
echo -e "${YELLOW}🔍 验证数据库结构...${NC}"
TABLES=$(wrangler d1 execute ozon-erp-db --command="SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;" --json | jq -r '.[].name' 2>/dev/null || echo "")

if [ -n "$TABLES" ]; then
    echo -e "${GREEN}✅ 数据库表创建成功:${NC}"
    echo "$TABLES" | while read table; do
        echo -e "   📋 $table"
    done
else
    echo -e "${RED}❌ 数据库表验证失败${NC}"
    exit 1
fi

# 第6步：初始化基础数据
echo -e "${YELLOW}📝 初始化基础数据...${NC}"

# 插入系统配置
wrangler d1 execute ozon-erp-db --command="
INSERT OR REPLACE INTO system_config (key, value, description) VALUES
('db_version', '1.0.0', '数据库版本'),
('migration_date', datetime('now'), '迁移完成时间'),
('features', '{\"ai_optimization\": true, \"analytics\": true}', '启用的功能');
"

echo -e "${GREEN}✅ 基础数据初始化完成${NC}"

# 输出配置信息
echo -e "${GREEN}"
echo "🎉 Cloudflare D1迁移完成！"
echo ""
echo "📋 配置信息："
echo "   数据库ID: $DB_ID"
echo "   CACHE KV ID: $CACHE_ID"
echo "   CONFIG KV ID: $CONFIG_ID"
echo ""
echo "📝 下一步操作："
echo "   1. 设置环境变量: wrangler secret put GEMINI_API_KEY"
echo "   2. 设置OZON API密钥: wrangler secret put OZON_STORE_1_API_KEY"
echo "   3. 部署Workers: wrangler deploy"
echo "   4. 更新前端API地址指向新的Workers URL"
echo -e "${NC}"
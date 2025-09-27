#!/bin/bash
# 一键部署脚本 - Cloudflare全栈部署

set -e

echo "🚀 开始部署OZON ERP到Cloudflare..."

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

# 第1步：构建前端
echo -e "${YELLOW}📦 构建前端应用...${NC}"
npm run build

if [ $? -ne 0 ]; then
    echo -e "${RED}❌ 前端构建失败${NC}"
    exit 1
fi

echo -e "${GREEN}✅ 前端构建完成${NC}"

# 第2步：部署Workers
echo -e "${YELLOW}☁️  部署Cloudflare Workers...${NC}"
wrangler deploy

if [ $? -ne 0 ]; then
    echo -e "${RED}❌ Workers部署失败${NC}"
    exit 1
fi

echo -e "${GREEN}✅ Workers部署完成${NC}"

# 第3步：部署前端到Pages
echo -e "${YELLOW}🌐 部署前端到Cloudflare Pages...${NC}"

# 检查是否已经初始化Pages项目
if ! wrangler pages project list | grep -q "ozon-erp-frontend"; then
    echo -e "${YELLOW}📋 创建Pages项目...${NC}"
    wrangler pages project create ozon-erp-frontend
fi

# 部署到Pages
wrangler pages deploy dist --project-name=ozon-erp-frontend

if [ $? -ne 0 ]; then
    echo -e "${RED}❌ Pages部署失败${NC}"
    exit 1
fi

echo -e "${GREEN}✅ Pages部署完成${NC}"

# 第4步：输出部署信息
echo -e "${GREEN}"
echo "🎉 部署完成！"
echo ""
echo "📋 访问地址："
echo "   前端: https://ozon-erp-frontend.pages.dev"
echo "   API: https://ozon-erp-api.your-subdomain.workers.dev"
echo ""
echo "📝 后续配置："
echo "   1. 在Pages中配置自定义域名（可选）"
echo "   2. 更新前端API配置指向新的Workers URL"
echo "   3. 测试所有功能是否正常工作"
echo ""
echo "🔧 监控命令："
echo "   查看Workers日志: wrangler tail"
echo "   查看D1数据库: wrangler d1 execute ozon-erp-db --command='SELECT * FROM ai_optimizations LIMIT 10'"
echo -e "${NC}"
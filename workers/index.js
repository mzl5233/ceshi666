// Cloudflare Workers 主入口文件
// 替换原来的Express.js服务器

import { handleAiGenerate } from './handlers/ai';
import { handleOzonProxy } from './handlers/ozon';
import { handleDatabase } from './handlers/database';

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        const path = url.pathname;

        // CORS处理
        const corsHeaders = {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        };

        if (request.method === 'OPTIONS') {
            return new Response(null, { headers: corsHeaders });
        }

        try {
            let response;

            // 路由分发
            if (path.startsWith('/api/ai/')) {
                response = await handleAiGenerate(request, env);
            } else if (path.startsWith('/api/ozon/') || path === '/proxy') {
                response = await handleOzonProxy(request, env);
            } else if (path.startsWith('/api/db/')) {
                response = await handleDatabase(request, env);
            } else {
                response = new Response('Not Found', { status: 404 });
            }

            // 添加CORS头
            Object.entries(corsHeaders).forEach(([key, value]) => {
                response.headers.set(key, value);
            });

            return response;

        } catch (error) {
            console.error('Worker error:', error);
            return new Response(
                JSON.stringify({ error: 'Internal Server Error', message: error.message }),
                { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
        }
    },
};
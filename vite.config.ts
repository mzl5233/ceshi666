import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    // 从项目根目录加载环境变量，包括 .env.local
    const env = loadEnv(mode, process.cwd(), '');
    
    // 动态生成店铺环境变量定义
    const storeDefines = {};
    
    // 检查最多10个店铺的配置
    for (let i = 1; i <= 10; i++) {
        const storeId = env[`OZON_STORE_${i}_ID`];
        if (storeId) {
            // 使用原始的 OZON_STORE_* 格式，保持与其他页面的兼容性
            storeDefines[`import.meta.env.OZON_STORE_${i}_ID`] = JSON.stringify(storeId);
            storeDefines[`import.meta.env.OZON_STORE_${i}_NAME`] = JSON.stringify(env[`OZON_STORE_${i}_NAME`] || '');
            storeDefines[`import.meta.env.OZON_STORE_${i}_CLIENT_ID`] = JSON.stringify(env[`OZON_STORE_${i}_CLIENT_ID`] || '');
            storeDefines[`import.meta.env.OZON_STORE_${i}_API_KEY`] = JSON.stringify(env[`OZON_STORE_${i}_API_KEY`] || '');
            storeDefines[`import.meta.env.OZON_STORE_${i}_ADS_CLIENT_ID`] = JSON.stringify(env[`OZON_STORE_${i}_ADS_CLIENT_ID`] || '');
            storeDefines[`import.meta.env.OZON_STORE_${i}_ADS_API_KEY`] = JSON.stringify(env[`OZON_STORE_${i}_ADS_API_KEY`] || '');
        }
    }
    
    return {
      plugins: [react()],
      define: {
        // Gemini API 配置
        'import.meta.env.VITE_GEMINI_API_KEY': JSON.stringify(env.VITE_GEMINI_API_KEY || env.GEMINI_API_KEY),
        // 向后兼容
        'process.env.API_KEY': JSON.stringify(env.VITE_GEMINI_API_KEY || env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.VITE_GEMINI_API_KEY || env.GEMINI_API_KEY),
        // 动态店铺配置 - 使用原始的 OZON_STORE_* 格式
        ...storeDefines
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      },
      server: {
        port: 3000,
        open: true,
        proxy: {
          // 将前端的 /api/* 代理到后端 Node 服务，避免返回 index.html
          '/api': {
            target: 'http://localhost:3004',
            changeOrigin: true,
            // 不需要重写路径，保持 /api 前缀交由后端路由处理
          }
        }
      },
      // 确保环境变量能被正确加载
      envDir: process.cwd(),
      envPrefix: ['VITE_', 'OZON_', 'GEMINI_']
    };
});

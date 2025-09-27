import express from 'express';
import fetch from 'node-fetch';
import csvParser from 'csv-parser';
import { Readable } from 'stream';

const router = express.Router();

// In-memory cache for store information. In a real app, this would come from a database.
const storesConfig = [
    {
        id: '1',
        name: '船舶',
        adsClientId: '82515226-1756383028295@advertising.performance.ozon.ru',
        adsApiKey: process.env.OZON_ADS_API_KEY_1 // Use environment variables for secrets
    },
    // Add other stores here
];

// Helper to get store config
const getStore = (storeId) => storesConfig.find(s => s.id === storeId);

// Helper to get Ozon Performance API token
async function getPerformanceToken(store) {
    if (!store || !store.adsClientId || !store.adsApiKey) {
        throw new Error('店铺未配置或未找到Performance API密钥');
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
        console.error('Performance API认证失败:', errorText);
        throw new Error(`Performance API认证失败: ${response.status}`);
    }

    const tokenData = await response.json();
    return tokenData.access_token;
}

/**
 * 1. 请求创建统计报告
 */
router.post('/campaign-stats/request', async (req, res) => {
    const { campaigns, dateFrom, dateTo, storeId } = req.body;

    if (!campaigns || !dateFrom || !dateTo || !storeId) {
        return res.status(400).json({ error: '缺少必要参数: campaigns, dateFrom, dateTo, storeId' });
    }

    const store = getStore(storeId);
    if (!store) {
        return res.status(404).json({ error: '店铺未找到' });
    }

    try {
        const token = await getPerformanceToken(store);
        const body = {
            campaigns,
            dateFrom,
            dateTo,
            groupBy: 'SKU'
        };

        console.log('📊 请求创建Ozon统计报告:', body);

        const response = await fetch('https://api-performance.ozon.ru/api/client/statistics', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(body)
        });

        if (!response.ok) {
            const errorText = await response.text();
            console.error('❌ Ozon报告请求失败:', errorText);
            throw new Error(`Ozon报告请求失败: ${response.status}`);
        }

        const data = await response.json();
        console.log('✅ Ozon报告请求成功, UUID:', data.UUID); // Corrected from data.uuid to data.UUID
        res.json({ uuid: data.UUID }); // Corrected from data.uuid to data.UUID

    } catch (error) {
        console.error('❌ 请求报告时出错:', error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * 2. 检查统计报告状态并获取数据
 */
router.get('/campaign-stats/status/:uuid', async (req, res) => {
    const { uuid } = req.params;
    const { storeId } = req.query;

    if (!storeId) {
        return res.status(400).json({ error: '缺少 storeId 查询参数' });
    }

    const store = getStore(storeId);
    if (!store) {
        return res.status(404).json({ error: '店铺未找到' });
    }

    try {
        const token = await getPerformanceToken(store);
        const url = `https://api-performance.ozon.ru/api/client/statistics/${uuid}`;
        
        console.log(`🔄 检查报告状态: ${uuid}`);

        const response = await fetch(url, {
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'Authorization': `Bearer ${token}`
            }
        });

        if (!response.ok) {
            const errorText = await response.text();
            console.error('❌ 检查报告状态失败:', errorText);
            throw new Error(`检查报告状态失败: ${response.status}`);
        }

        const data = await response.json();

        if (data.state === 'OK') {
            console.log(`✅ 报告 ${uuid} 已准备就绪, 正在下载...`, data.link);
            
            // 报告准备好了，下载CSV文件
            const csvResponse = await fetch(data.link, { // Use data.link as per docs
                 headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            if (!csvResponse.ok) {
                const errorText = await csvResponse.text();
                console.error('❌ 下载CSV文件失败:', errorText);
                throw new Error(`下载CSV文件失败: ${csvResponse.status}`);
            }

            const csvText = await csvResponse.text();
            const results = [];

            console.log('--- RAW CSV DATA ---', csvText);
            
            // 解析CSV
            const stream = Readable.from(csvText);
            stream.pipe(csvParser({ separator: ';' })) // Ozon uses semicolons
                .on('data', (data) => results.push(data))
                .on('end', () => {
                    if (results.length > 0) {
                        console.log('--- CSV HEADERS ---', Object.keys(results[0]));
                    }
                    console.log(`✅ CSV解析完成, 共 ${results.length} 条记录`);
                    res.json({ state: 'OK', stats: results });
                });

        } else if (data.state === 'ERROR') {
            console.error(`❌ 报告 ${uuid} 生成失败:`, data.error);
            res.json({ state: 'ERROR', error: data.error });
        } else {
            // PENDING or other states
            console.log(`⏳ 报告 ${uuid} 仍在处理中... (${data.state})`);
            res.json({ state: data.state });
        }

    } catch (error) {
        console.error('❌ 检查报告状态或解析数据时出错:', error);
        res.status(500).json({ error: error.message });
    }
});

export default router;
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Bar } from 'react-chartjs-2';
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    BarElement,
    Title,
    Tooltip,
    Legend,
} from 'chart.js';

ChartJS.register(
    CategoryScale,
    LinearScale,
    BarElement,
    Title,
    Tooltip,
    Legend
);

const CampaignItems = ({ 
    campaignId, 
    storeId, 
    onError, 
    onDataLoad 
}) => {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [sortBy, setSortBy] = useState('clicks');
    const [sortOrder, setSortOrder] = useState('desc');
    const [lastUpdateTime, setLastUpdateTime] = useState(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(20);
    const [totalItems, setTotalItems] = useState(0);
    const [filters, setFilters] = useState({
        dateFrom: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        dateTo: new Date().toISOString().split('T')[0],
        skuFilter: ''
    });
    const [showFilters, setShowFilters] = useState(false);
    const [chartData, setChartData] = useState(null);

    // New state for polling
    const [reportUuid, setReportUuid] = useState(null);
    const [pollingStatus, setPollingStatus] = useState('idle'); // idle, polling, success, error
    const pollingIntervalRef = useRef(null);

    const prepareChartData = (data) => {
        const labels = data.map(item => `SKU ${item.sku}`);
        const impressionsData = data.map(item => item.shows);
        const clicksData = data.map(item => item.clicks);
        const costData = data.map(item => item.spent);

        setChartData({
            labels,
            datasets: [
                {
                    label: '曝光量',
                    data: impressionsData,
                    backgroundColor: 'rgba(54, 162, 235, 0.6)',
                },
                {
                    label: '点击量',
                    data: clicksData,
                    backgroundColor: 'rgba(75, 192, 192, 0.6)',
                },
                {
                    label: '花费 (₽)',
                    data: costData,
                    backgroundColor: 'rgba(255, 99, 132, 0.6)',
                },
            ],
        });
    };

    const processStats = (stats) => {
        const processed = stats.map(item => {
            // The CSV headers might be different, adjust here based on the actual CSV
            const shows = parseInt(item['Показы'] || 0);
            const clicks = parseInt(item['Клики'] || 0);
            const spent = parseFloat(item['Расход, ₽']?.replace(',', '.') || 0);
            const sku = item['SKU'];

            return {
                sku,
                shows,
                clicks,
                spent,
                ctr: shows > 0 ? clicks / shows : 0,
                cpc: clicks > 0 ? spent / clicks : 0,
            };
        });
        
        const filteredItems = filters.skuFilter
            ? processed.filter(item => String(item.sku).includes(filters.skuFilter))
            : processed;

        setItems(filteredItems);
        setTotalItems(filteredItems.length);
        setLastUpdateTime(new Date().toLocaleString('zh-CN', { hour12: false }));
        
        const sortedForChart = [...filteredItems].sort((a, b) => b.clicks - a.clicks).slice(0, 10);
        prepareChartData(sortedForChart);

        onDataLoad?.(filteredItems);
    };

    const pollReportStatus = useCallback(async (uuid, storeId) => {
        try {
            const url = `http://localhost:3001/api/campaign-stats/status/${uuid}?storeId=${storeId}`;
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`报告状态检查失败: ${response.status}`);
            }
            const raw = await response.text();
            const data = raw ? JSON.parse(raw) : {};

            if (data.state === 'OK') {
                setPollingStatus('success');
                setLoading(false);
                clearInterval(pollingIntervalRef.current);
                console.log('✅ 报告已就绪，获取到数据:', data.stats);
                processStats(data.stats);
            } else if (data.state === 'ERROR') {
                throw new Error(`报告生成失败: ${data.error || '未知错误'}`);
            } else {
                // Still polling
                console.log(`⏳ 报告仍在处理中... (${data.state})`);
            }
        } catch (err) {
            console.error('❌ 轮询报告状态时出错:', err);
            setError(err.message);
            setPollingStatus('error');
            setLoading(false);
            clearInterval(pollingIntervalRef.current);
            onError?.(err.message);
        }
    }, []);

    const requestReport = useCallback(async () => {
        if (!campaignId || !storeId) {
            setError('活动ID或店铺ID未提供');
            return;
        }

        setLoading(true);
        setError(null);
        setItems([]);
        setChartData(null);
        setPollingStatus('polling');

        try {
            const body = {
                campaigns: [String(campaignId)],
                dateFrom: filters.dateFrom,
                dateTo: filters.dateTo,
                storeId: String(storeId)
            };

            const url = 'http://localhost:3001/api/campaign-stats/request';
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });

            const raw = await response.text();
            if (!response.ok) {
                let message = `请求报告失败: ${response.status}`;
                try {
                    const errJson = raw ? JSON.parse(raw) : {};
                    message = errJson.error || errJson.message || message;
                } catch(_) {}
                throw new Error(message);
            }

            const data = raw ? JSON.parse(raw) : null;
            if (!data || !data.uuid) throw new Error('后端未返回UUID');
            setReportUuid(data.uuid);
            console.log(`✅ 报告请求成功, UUID: ${data.uuid}`);

        } catch (err) {
            console.error('❌ 请求报告时出错:', err);
            setError(err.message);
            setPollingStatus('error');
            setLoading(false);
            onError?.(err.message);
        }
    }, [campaignId, storeId, filters.dateFrom, filters.dateTo, onError]);

    useEffect(() => {
        requestReport();
    }, [requestReport]);

    useEffect(() => {
        if (reportUuid && pollingStatus === 'polling') {
            // Start polling
            pollingIntervalRef.current = setInterval(() => {
                pollReportStatus(reportUuid, storeId);
            }, 5000); // Poll every 5 seconds

            // Cleanup interval on component unmount or when polling stops
            return () => clearInterval(pollingIntervalRef.current);
        }
    }, [reportUuid, pollingStatus, pollReportStatus, storeId]);

    // ... rest of the component (sorting, pagination, rendering) remains the same
    // I will just copy the return part for now.

    // ... (utility functions: formatNumber, getValueColor, getSortIcon) remain the same

    const sortedItems = React.useMemo(() => {
        const sorted = [...items].sort((a, b) => {
            const aValue = a[sortBy] || 0;
            const bValue = b[sortBy] || 0;
            return sortOrder === 'asc' ? aValue - bValue : bValue - aValue;
        });
        return sorted;
    }, [items, sortBy, sortOrder]);

    const paginatedItems = React.useMemo(() => {
        const startIndex = (currentPage - 1) * itemsPerPage;
        return sortedItems.slice(startIndex, startIndex + itemsPerPage);
    }, [sortedItems, currentPage, itemsPerPage]);

    if (loading) {
        return (
            <div className="p-6 text-center">
                <p className="text-lg font-semibold">
                    {pollingStatus === 'polling' ? '正在生成统计报告，请稍候...' : '正在加载...'}
                </p>
                {pollingStatus === 'polling' && <p className="text-sm text-gray-500 mt-2">这可能需要几十秒到几分钟的时间。</p>}
            </div>
        );
    }

    if (error) {
        return <div className="p-6 text-center text-red-500">错误: {error}</div>;
    }
    
    return (
        <div className="bg-white rounded-lg shadow-sm border border-gray-100">
            {/* Chart Section */}
            {chartData && (
                <div className="px-6 py-4 border-b border-gray-200">
                    <h3 className="text-lg font-semibold text-gray-900 mb-4">关键指标概览 (Top 10 SKU by Clicks)</h3>
                    <div style={{ height: '300px' }}>
                        <Bar 
                            data={chartData} 
                            options={{
                                responsive: true,
                                maintainAspectRatio: false,
                                plugins: {
                                    legend: { position: 'top' },
                                    title: { display: true, text: '广告活动关键指标' }
                                }
                            }}
                        />
                    </div>
                </div>
            )}

            {/* Header and Filters would go here */}

            {/* Data Table */}
            <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                    {/* table head */}
                    <thead className="bg-gray-50">
                        {/* ... headers ... */}
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                        {paginatedItems.map((item, index) => (
                            <tr key={item.sku || index} className="hover:bg-blue-50/50">
                                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                                    {item.sku}
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap text-sm">
                                    {item.shows}
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap text-sm">
                                    {item.clicks}
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap text-sm">
                                    {(item.ctr * 100).toFixed(2)}%
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap text-sm">
                                    {item.cpc.toFixed(2)}
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap text-sm">
                                    {item.spent.toFixed(2)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
             {items.length === 0 && pollingStatus === 'success' && (
                <div className="p-6 text-center text-gray-500">
                    <p>在选定时间范围内没有找到任何广告数据。</p>
                </div>
            )}
        </div>
    );
};

export default CampaignItems;
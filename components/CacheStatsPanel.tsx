/**
 * 缓存统计面板组件
 * 
 * 功能特点：
 * - 显示缓存使用情况统计
 * - 提供缓存管理操作
 * - 实时监控缓存状态
 * - 支持手动清理缓存
 */

import React, { useState, useEffect } from 'react';
import { orderCacheManager } from '../utils/orderCacheManager';

interface CacheStats {
    totalItems: number;
    totalSize: number;
    storeCount: number;
    oldestTimestamp: number;
    newestTimestamp: number;
}

interface Props {
    currentStoreId?: string;
    onCacheCleared?: () => void;
}

const CacheStatsPanel: React.FC<Props> = ({ currentStoreId, onCacheCleared }) => {
    const [stats, setStats] = useState<CacheStats>({
        totalItems: 0,
        totalSize: 0,
        storeCount: 0,
        oldestTimestamp: 0,
        newestTimestamp: 0
    });
    const [isExpanded, setIsExpanded] = useState(false);
    const [isClearing, setIsClearing] = useState(false);

    /**
     * 获取缓存统计信息
     */
    const refreshStats = async () => {
        try {
            const newStats = await orderCacheManager.getCacheStats();
            setStats(newStats);
        } catch (error) {
            console.error('获取缓存统计失败:', error);
        }
    };

    /**
     * 清理当前店铺缓存
     */
    const clearCurrentStoreCache = async () => {
        if (!currentStoreId) return;
        
        setIsClearing(true);
        try {
            await orderCacheManager.clearStoreCache(currentStoreId);
            await refreshStats();
            onCacheCleared?.();
            console.log(`✅ 店铺[${currentStoreId}]缓存清理完成`);
        } catch (error) {
            console.error('清理店铺缓存失败:', error);
        } finally {
            setIsClearing(false);
        }
    };

    /**
     * 清理所有缓存
     */
    const clearAllCache = async () => {
        setIsClearing(true);
        try {
            await orderCacheManager.clearAllCache();
            await refreshStats();
            onCacheCleared?.();
            console.log('✅ 所有缓存清理完成');
        } catch (error) {
            console.error('清理所有缓存失败:', error);
        } finally {
            setIsClearing(false);
        }
    };

    /**
     * 格式化文件大小
     */
    const formatSize = (bytes: number): string => {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`;
    };

    /**
     * 格式化时间
     */
    const formatTime = (timestamp: number): string => {
        if (timestamp === 0) return '无数据';
        return new Date(timestamp).toLocaleString('zh-CN');
    };

    /**
     * 计算缓存年龄
     */
    const getCacheAge = (timestamp: number): string => {
        if (timestamp === 0) return '无数据';
        const ageMs = Date.now() - timestamp;
        const ageMinutes = Math.floor(ageMs / (1000 * 60));
        if (ageMinutes < 1) return '刚刚';
        if (ageMinutes < 60) return `${ageMinutes}分钟前`;
        const ageHours = Math.floor(ageMinutes / 60);
        if (ageHours < 24) return `${ageHours}小时前`;
        const ageDays = Math.floor(ageHours / 24);
        return `${ageDays}天前`;
    };

    // 组件挂载时获取统计信息
    useEffect(() => {
        refreshStats();
        
        // 定期刷新统计信息
        const interval = setInterval(refreshStats, 30000); // 30秒更新一次
        return () => clearInterval(interval);
    }, []);

    return (
        <div className="bg-white border border-gray-200 rounded-lg shadow-sm">
            {/* 面板头部 */}
            <div 
                className="px-4 py-3 border-b border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors"
                onClick={() => setIsExpanded(!isExpanded)}
            >
                <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                        <div className="flex items-center space-x-2">
                            <div className="w-2 h-2 bg-green-400 rounded-full"></div>
                            <h3 className="text-sm font-medium text-gray-900">缓存状态</h3>
                        </div>
                        <div className="text-xs text-gray-500">
                            {stats.totalItems} 项 · {formatSize(stats.totalSize)}
                        </div>
                    </div>
                    <div className="flex items-center space-x-2">
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                refreshStats();
                            }}
                            className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                        >
                            刷新
                        </button>
                        <svg 
                            className={`w-4 h-4 text-gray-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                            fill="none" 
                            stroke="currentColor" 
                            viewBox="0 0 24 24"
                        >
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                    </div>
                </div>
            </div>

            {/* 详细统计信息 */}
            {isExpanded && (
                <div className="px-4 py-3 space-y-4">
                    {/* 统计卡片 */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="bg-blue-50 rounded-lg p-3">
                            <div className="text-xs text-blue-600 font-medium">缓存项目</div>
                            <div className="text-lg font-semibold text-blue-900">{stats.totalItems}</div>
                            <div className="text-xs text-blue-600">个缓存条目</div>
                        </div>
                        <div className="bg-green-50 rounded-lg p-3">
                            <div className="text-xs text-green-600 font-medium">存储大小</div>
                            <div className="text-lg font-semibold text-green-900">{formatSize(stats.totalSize)}</div>
                            <div className="text-xs text-green-600">IndexedDB</div>
                        </div>
                    </div>

                    {/* 详细信息 */}
                    <div className="space-y-2 text-xs">
                        <div className="flex justify-between">
                            <span className="text-gray-600">缓存店铺数：</span>
                            <span className="font-medium">{stats.storeCount}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-gray-600">最新缓存：</span>
                            <span className="font-medium">{getCacheAge(stats.newestTimestamp)}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-gray-600">最旧缓存：</span>
                            <span className="font-medium">{getCacheAge(stats.oldestTimestamp)}</span>
                        </div>
                    </div>

                    {/* 操作按钮 */}
                    <div className="flex space-x-2 pt-2 border-t border-gray-100">
                        {currentStoreId && (
                            <button
                                onClick={clearCurrentStoreCache}
                                disabled={isClearing}
                                className="flex-1 px-3 py-2 text-xs font-medium text-orange-700 bg-orange-50 border border-orange-200 rounded hover:bg-orange-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            >
                                {isClearing ? '清理中...' : '清理当前店铺'}
                            </button>
                        )}
                        <button
                            onClick={clearAllCache}
                            disabled={isClearing}
                            className="flex-1 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                            {isClearing ? '清理中...' : '清理所有缓存'}
                        </button>
                    </div>

                    {/* 提示信息 */}
                    <div className="text-xs text-gray-500 bg-gray-50 rounded p-2">
                        💡 <strong>缓存策略：</strong>页面刷新时自动清理旧缓存，新数据将缓存到IndexedDB中，避免localStorage容量限制问题。
                    </div>
                </div>
            )}
        </div>
    );
};

export default CacheStatsPanel;

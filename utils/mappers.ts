// FIX: Import new types for Reviews and Questions
import { Campaign, Tab, ApiCampaign, Product, ApiProduct, Store, CampaignStatus, CustomerReview, ApiReview, CustomerQuestion, ApiQuestion } from '../types';

const statusMapToCn = (state?: string, fromDate?: string): CampaignStatus => {
    // Handle specific active/paused states first
    if (state === 'CAMPAIGN_STATE_RUNNING') return '进行中';
    if (state === 'CAMPAIGN_STATE_PAUSED') return '已暂停';
    if (state === 'CAMPAIGN_STATE_ARCHIVED') return '已归档';
    if (state === 'CAMPAIGN_STATE_COMPLETED') return '已完成';

    // If no definitive state, check the start date for 'Not Started'
    if (fromDate) {
        const startDate = new Date(fromDate);
        const now = new Date();
        // Reset time part to compare dates only
        startDate.setHours(0, 0, 0, 0);
        now.setHours(0, 0, 0, 0);

        if (startDate > now) {
             return '未开始';
        }
    }
    
    // Default to '无效' for all other cases (e.g., STOPPED, MODERATION, INACTIVE, etc.)
    return '无效';
};


const formatWeeklyBudget = (val?: string | number): string => {
    if (val == null) return '0 P';
    const num = Number(val);
    if (!isFinite(num)) return String(val) + ' P';
    // The value from API is in micro-units, so we divide by 1,000,000 to get rubles.
    return (num / 1000000).toLocaleString('ru-RU') + ' P';
};

const detectAdType = (item: ApiCampaign): Tab => {
    if (item.paymentType === 'CPO') {
        return 'ppo';
    }
    // Everything else, including 'CPC' and undefined, will be considered 'cpc'.
    return 'cpc';
};

const normalizeToCnStrategy = (adType: Tab, item: ApiCampaign): string => {
    const rawStrategy = item.productAutopilotStrategy || item.productCampaignMode || 'NO_AUTO_STRATEGY';
    const s = String(rawStrategy).toUpperCase();
    const map: { [key: string]: string } = {
        'TARGET BIDS': '手动出价',
        'NO_AUTO_STRATEGY': '手动出价',
        'MAX_CLICKS': '自动策略',
        'TOP_MAX_CLICKS': '自动策略',
    };
    if (map[s]) return map[s];

    if (adType === 'ppo') return '自动策略';
    return '手动出价'; // Default for 'cpc'
};

const payModeName = (item: ApiCampaign): string => {
    const t = item.paymentType || '';
    if (t === 'CPC') return '点击次数';
    if (t === 'CPO') return '自动策略';
    return t || '—';
};


export const mapApiCampaignsToViewModel = (list: ApiCampaign[], store: Store): Campaign[] => {
    if (!Array.isArray(list)) return [];
    
    return list.map((it) => {
        const adType = detectAdType(it);
        return {
            id: String(it.id ?? ''),
            storeId: store.id,
            storeApiId: store.clientId,
            name: it.title || '未命名活动',
            status: statusMapToCn(it.state, it.fromDate),
            adType: adType,
            payMode: payModeName(it),
            strategy: normalizeToCnStrategy(adType, it),
            weeklyBudget: formatWeeklyBudget(it.weeklyBudget),
            autoIncrease: (it.autoIncreasePercent != null) ? `${Number(it.autoIncreasePercent).toFixed(2)}%` : '0.00%',
            fromDate: it.fromDate || null,
            toDate: it.toDate || null,
            orders: 0, // Placeholder for future statistics API integration
            sales: '0 P' // Placeholder
        }
    });
};

export const mapApiProductsToViewModel = (list: ApiProduct[]): Product[] => {
    console.log('=== mapApiProductsToViewModel 开始 ===');
    console.log(`输入列表类型: ${typeof list}, 是数组: ${Array.isArray(list)}, 长度: ${list?.length || 0}`);
    
    if (!Array.isArray(list)) {
        console.log('输入不是数组，返回空数组');
        return [];
    }

    const result = list.map((item, index) => {
        if (index < 3) {
            console.log(`映射商品 ${index + 1}:`, {
                输入_product_id: item.product_id,
                输入_name: item.name?.substring(0, 30) + '...',
                输入_offer_id: item.offer_id,
                输入_sku: item.sku,
                输入_primary_image_exists: !!item.primary_image,
                输入_attributes_count: (item as any).attributes?.length || 0
            });
        }
        
        const mapped = {
            id: item.product_id,
            name: item.name || '',
            offer_id: item.offer_id || '', // 货号
            sku: item.sku, // 可能为undefined，将从详细信息API获取
            primary_image: item.primary_image || '',
            description_category_id: (item as any).description_category_id || 0,
            type_id: (item as any).type_id || 0,
            attributes: (item as any).attributes || [], // 支持从详细API获取的属性
            categoryName: (item as any).category_name || (item as any).categoryName || '', // 支持分类名称
            created_at: item.created_at || (item as any).created_at, // 商品创建时间
        };
        
        if (index < 3) {
            console.log(`映射结果 ${index + 1}:`, {
                输出_id: mapped.id,
                输出_name: mapped.name?.substring(0, 30) + '...',
                输出_offer_id: mapped.offer_id,
                输出_sku: mapped.sku,
                输出_primary_image_exists: !!mapped.primary_image,
                输出_attributes_count: mapped.attributes?.length || 0
            });
        }
        
        return mapped;
    });
    
    console.log(`=== mapApiProductsToViewModel 完成，输出 ${result.length} 个商品 ===`);
    return result;
};

// FIX: Add missing mapper functions for Reviews and Questions to resolve import errors
export const mapApiReviewsToViewModel = (list: ApiReview[]): CustomerReview[] => {
    if (!Array.isArray(list)) return [];
    return list.map(item => ({
        id: item.id,
        productImage: item.product_main_image_url,
        productName: item.product_name,
        rating: item.rating,
        customerName: item.author,
        date: new Date(item.date).toLocaleDateString('zh-CN'),
        reviewText: item.text,
        reply: item.answer ? item.answer.text : null,
    }));
};

export const mapApiQuestionsToViewModel = (list: ApiQuestion[]): CustomerQuestion[] => {
    if (!Array.isArray(list)) return [];
    return list.map(item => ({
        id: item.id,
        productImage: item.product.main_image,
        productName: item.product.name,
        customerName: item.author.name,
        date: new Date(item.created_at).toLocaleDateString('zh-CN'),
        questionText: item.text,
        answer: item.answer ? item.answer.text : null,
    }));
};

/**
 * 将简单日期字符串转换为 OZON API 期望的 ISO 8601 格式
 * OZON API 期望格式: "YYYY-MM-DDTHH:MM:SSZ"
 * 
 * @param dateString 日期字符串，支持 "YYYY-MM-DD" 或已经是 ISO 格式的字符串
 * @param isEndDate 是否为结束日期，如果是则设置为当天结束时间 (23:59:59)
 * @returns 格式化的 ISO 8601 日期字符串
 */
export const formatDateForOzonApi = (dateString: string, isEndDate: boolean = false): string => {
    if (!dateString) return '';
    
    // 如果已经是 ISO 格式，直接返回
    if (dateString.includes('T') && dateString.includes('Z')) {
        return dateString;
    }
    
    // 将 "YYYY-MM-DD" 格式转换为 "YYYY-MM-DDTHH:MM:SSZ" 格式
    let date: Date;
    if (isEndDate) {
        // 结束日期设置为当天的结束时间 (23:59:59 UTC)
        date = new Date(dateString + 'T23:59:59.999Z');
    } else {
        // 开始日期设置为当天的开始时间 (00:00:00 UTC)
        date = new Date(dateString + 'T00:00:00Z');
    }
    return date.toISOString();
};

/**
 * 将 ISO 8601 日期字符串转换为用户友好的显示格式
 * 
 * @param isoDateString ISO 8601 格式的日期字符串
 * @param locale 地区设置，默认为 'zh-CN'
 * @returns 格式化的日期字符串
 */
export const formatDateForDisplay = (isoDateString: string, locale: string = 'zh-CN'): string => {
    if (!isoDateString) return '';
    
    try {
        const date = new Date(isoDateString);
        return date.toLocaleDateString(locale, {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
    } catch (error) {
        console.error('Error formatting date:', error);
        return isoDateString;
    }
};

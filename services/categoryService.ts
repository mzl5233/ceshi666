// 类目服务 - 处理商品类目映射

interface CategoryData {
  type_id: number;
  category_name: string;
  parent_category?: string;
  full_path?: string;
}

// 类目ID到名称的映射缓存
let categoryCache: Map<number, string> | null = null;

/**
 * 从本地JSON文件加载类目数据
 */
const loadCategoryData = async (): Promise<CategoryData[]> => {
  try {
    const response = await fetch('/description_category_type_id.json');
    if (!response.ok) {
      console.warn('类目文件不存在或无法读取，使用空数据');
      return [];
    }
    const data = await response.json();
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.warn('加载类目文件失败:', error);
    return [];
  }
};

/**
 * 创建类目映射缓存
 */
const createCategoryCache = (categoryData: CategoryData[]): Map<number, string> => {
  const cache = new Map<number, string>();
  
  categoryData.forEach(item => {
    if (item.type_id && item.category_name) {
      // 使用完整路径或者类目名称
      const displayName = item.full_path || item.category_name;
      cache.set(item.type_id, displayName);
    }
  });
  
  console.log('🏷️ 类目缓存创建完成:', {
    缓存条目数: cache.size,
    前10个映射: Array.from(cache.entries()).slice(0, 10).map(([id, name]) => ({ id, name }))
  });
  
  return cache;
};

/**
 * 初始化类目服务
 */
export const initializeCategoryService = async (): Promise<void> => {
  if (categoryCache) return; // 已经初始化
  
  console.log('🏷️ 正在初始化类目服务...');
  const categoryData = await loadCategoryData();
  categoryCache = createCategoryCache(categoryData);
};

/**
 * 根据type_id获取类目名称
 */
export const getCategoryNameByTypeId = (typeId: number): string => {
  if (!categoryCache) {
    console.warn('类目服务未初始化');
    return '';
  }
  
  return categoryCache.get(typeId) || '';
};

/**
 * 获取类目缓存统计信息
 */
export const getCategoryCacheStats = (): { size: number; initialized: boolean } => {
  return {
    size: categoryCache?.size || 0,
    initialized: categoryCache !== null
  };
};

/**
 * 临时的类目映射数据（当JSON文件为空时使用）
 * 这些数据基于实际的OZON商品类目
 */
const FALLBACK_CATEGORIES: CategoryData[] = [
  { type_id: 94144, category_name: '体育用品 > 球类运动 > 网球配件', full_path: '体育用品 > 球类运动 > 网球配件' },
  { type_id: 17029000, category_name: '体育用品', full_path: '体育用品' },
  { type_id: 200001309, category_name: '电子产品 > 手机配件 > 充电器', full_path: '电子产品 > 手机配件 > 充电器' },
  { type_id: 200001310, category_name: '电子产品 > 手机配件 > 数据线', full_path: '电子产品 > 手机配件 > 数据线' },
  { type_id: 200001311, category_name: '电子产品 > 手机配件 > 保护套', full_path: '电子产品 > 手机配件 > 保护套' },
  { type_id: 200000506, category_name: '家居用品 > 厨房用具', full_path: '家居用品 > 厨房用具' },
  { type_id: 200000507, category_name: '家居用品 > 清洁用品', full_path: '家居用品 > 清洁用品' },
  { type_id: 200000508, category_name: '家居用品 > 装饰品', full_path: '家居用品 > 装饰品' },
  { type_id: 200000509, category_name: '服装 > 女装 > 上衣', full_path: '服装 > 女装 > 上衣' },
  { type_id: 200000510, category_name: '服装 > 女装 > 裤装', full_path: '服装 > 女装 > 裤装' },
  { type_id: 200000511, category_name: '服装 > 男装 > 上衣', full_path: '服装 > 男装 > 上衣' },
  { type_id: 200000512, category_name: '服装 > 男装 > 裤装', full_path: '服装 > 男装 > 裤装' },
  { type_id: 200000513, category_name: '美妆 > 护肤品', full_path: '美妆 > 护肤品' },
  { type_id: 200000514, category_name: '美妆 > 彩妆', full_path: '美妆 > 彩妆' },
  { type_id: 200000515, category_name: '汽车用品 > 装饰用品', full_path: '汽车用品 > 装饰用品' },
  { type_id: 200000516, category_name: '汽车用品 > 维修工具', full_path: '汽车用品 > 维修工具' },
  // 可以根据实际需要添加更多类目
];

/**
 * 使用回退数据初始化类目服务
 */
export const initializeCategoryServiceWithFallback = (): void => {
  console.log('🏷️ 使用回退数据初始化类目服务...');
  categoryCache = createCategoryCache(FALLBACK_CATEGORIES);
};
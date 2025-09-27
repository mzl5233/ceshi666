import React from 'react';

// --- Store Management Types ---
// Frontend Store interface (matches /api/stores response)
export interface Store {
  id: string;
  name: string;
  hasApiKey: boolean;
  hasAdsApiKey: boolean;
}

// Backend Store interface (for server-side use, includes sensitive keys)
export interface BackendStore {
  id: string;
  name: string;
  clientId: string;
  apiKey: string;
  adsClientId: string;
  adsApiKey: string;
}

// --- Authentication Types ---
export interface User {
  username: string;
  role: 'admin' | 'employee';
}

export interface AuthContextType {
  isAuthenticated: boolean;
  user: User | null;
  login: (username: string, password:string) => Promise<void>;
  logout: () => void;
}

// --- App Navigation Types ---
export type Page =
  | '首页'
  | '商品管理'
  | '订单管理'
  | '活动管理'
  | '产品优化'
  | '员工管理';

export interface NavItem {
  name: Page;
  icon: React.ComponentType<{ className?: string }>;
}



// --- Employee Management Types ---
export type EmployeeStatus = '正常' | '已禁用';
export type EmployeeRole = '管理员' | '员工';

export interface Employee {
  id: string;
  username: string;
  password?: string;
  role: EmployeeRole;
  status: EmployeeStatus;
}

// --- Product Optimization Types ---
export interface ProductAttributeValue {
  value: string;
}

export interface ProductAttribute {
  id: number;
  values: ProductAttributeValue[];
}

export interface Product {
  id: number; // product_id
  name: string;
  offer_id: string; // 货号
  sku?: number; // 从 /v3/product/info/list 获取的真实SKU
  primary_image: string;
  description_category_id: number;
  type_id: number;
  attributes: ProductAttribute[];
  categoryName?: string; // This might not come from the API directly
  created_at?: string; // 商品创建时间
}

export interface ApiProduct {
  product_id: number; // 系统唯一识别号
  name: string;
  offer_id: string; // 货号
  sku?: number; // 此字段在 /v3/product/list 中可能不存在
  primary_image?: string;
  created_at?: string; // 商品创建时间
}

// /v3/product/info/list 响应的商品详细信息
export interface ApiProductDetail {
  id: number; // product_id
  name: string;
  offer_id: string; // 货号
  sku: number; // 真实的OZON SKU
  primary_image?: string;
  images?: string[];
  description_category_id?: number;
  type_id?: number;
  attributes?: ProductAttribute[];
  created_at?: string; // 商品创建时间
  // 其他详细信息字段...
}

// --- Commodity Management Types ---
export type CommodityStatus = '在售中' | '审核中' | '准备售卖' | '审核不通过' | '已下架' | '已归档' | '库存为0';

export interface Commodity {
  id: string;
  imageUrl: string;
  sku: string;
  offerId: string;
  name: string;
  price: number;
  originalPrice?: number;
  stock: number;
  ozonUrl: string;
  status: CommodityStatus;
  // new fields from screenshot
  creator: string;
  storeId?: string; // 添加店铺ID字段
  creationTime: string;
  lastUpdateTime: string;
  // 促销/活动标题（来自 v5/product/info/prices -> marketing_actions.actions[].title）
  promotionTitle?: string;
  // 佣金比例（来自 v5/product/info/prices -> commissions.sales_percent_fbs）
  commissionPercent?: number;
}

export interface SPU {
  offerId: string;
  imageUrl: string;
  name: string;
  skus: Commodity[];
  totalStock: number;
  statusSummary: Record<string, number>;
}

// --- Order Management Types ---
export type OrderStatus = 'awaiting_packaging' | 'awaiting packaging' | 'awaiting_deliver' | 'awaiting deliver' | 'delivering' | 'delivered' | 'cancelled' | 'returned';

export interface OrderProduct {
  sku: string;
  name: string;
  quantity: number;
  price: number;
  offerId: string;
}

export interface Order {
  posting_number: string;
  storeName: string; // Manually added for UI
  order_date: string;
  shipment_date: string;
  products: OrderProduct[];
  total_amount: number;
  customer_name: string; // Should be anonymized
  status: OrderStatus;
}

// --- OZON FBS Posting Types ---
export interface FbsPostingProduct {
  sku: number;
  name: string;
  quantity: number;
  price: string;
  offer_id: string;
  mandatory_mark?: string;
  images?: string[]; // 商品图片URL数组
  image_url?: string; // 单个图片URL
  main_image?: string; // 主图URL
  exemplars?: Array<{
    exemplar_id: string;
    is_mandatory_mark_needed: boolean;
  }>;
}

export interface FbsPostingFinancialData {
  posting_services: Array<{
    name: string;
    price: string;
  }>;
  products: Array<{
    price: string;
    commission: string;
    picking: string;
  }>;
}

export interface FbsPostingAnalyticsData {
  city: string;
  delivery_type: string;
  is_premium: boolean;
  payment_type_group_name: string;
}

export interface FbsPostingRequirements {
  products_requiring_change_country: Array<{
    product_id: number;
    country_name: string;
  }>;
  products_requiring_mandatory_mark: Array<{
    product_id: number;
    mandatory_mark: string;
  }>;
}

export interface FbsPosting {
  posting_number: string;
  order_id?: number;
  order_number?: string;
  status: OrderStatus;
  delivery_method: {
    id?: number;
    name: string;
    warehouse_id: number;
    warehouse?: string;
    tpl_provider_id?: number;
    tpl_provider?: string;
  };
  tracking_number?: string;
  tpl_integration_type?: string;
  
  // 可选字段 - 当 API 返回完整数据时可用
  products?: FbsPostingProduct[];
  financial_data?: FbsPostingFinancialData;
  analytics_data?: FbsPostingAnalyticsData;
  requirements?: FbsPostingRequirements;
  shipment_date?: string;
  created_at?: string;
  in_process_at?: string;
  customer?: {
    customer_id: number;
    name: string;
    customer_email: string;
    phone: string;
    address?: {
      address_tail: string;
      city: string;
      comment: string;
      country: string;
      district: string;
      region: string;
      zip_code: string;
      latitude: number;
      longitude: number;
      pvz_code: number;
      provider_pvz_code: string;
    };
  };
  addressee?: {
    name: string;
    phone: string;
  };
  delivery_address?: {
    address: string;
    city: string;
    postal_code: string;
  };
  available_actions?: string[];
  
  // 前端添加的字段 - 用于标识订单来源店铺
  storeId?: string;
  storeName?: string;
}

export interface FbsPostingListResponse {
  postings: FbsPosting[];
  total: number;
  page_count: number;
}

export interface FbsPostingFilter {
  since?: string;
  to?: string;
  status?: OrderStatus;
  delivery_method_id?: number[];
  warehouse_id?: number[];
  with?: {
    analytics_data?: boolean;
    financial_data?: boolean;
    product_exemplars?: boolean;
    product_info?: boolean; // 添加商品信息选项，包含图片
    related_postings?: boolean;
    barcodes?: boolean;
  };
}


// --- Ozon Seller API Types ---
export interface ApiStockInfo {
  product_id: number;
  present: number;
  reserved: number;
}

export interface ApiPriceInfo {
  product_id: number;
  offer_id: string;
  price: {
    price: string;
    old_price: string;
    premium_price: string;
    min_price: string;
  };
  marketing_price: {
    price: string;
  }
}

export interface ApiPromotion {
    id: number;
    title: string;
    description: string;
    date_start: string;
    date_end: string;
    participating_products_count: number;
    is_participating: boolean;
    banned_products_count: number;
    with_targeting: boolean;
    discount_type: string;
    discount_value: number;
    order_amount: number;
    action_type: string;
}

export interface ApiPromotionProduct extends ApiProduct {
    action_price?: string;
    max_action_order_count?: number;
    stock?: number;
    is_participating?: boolean;
}

export interface ApiPromotionProductActivation {
    product_id: number;
    action_price: string;
    stock?: number;
}

export interface ApiAnalyticsData {
    data: {
        dimensions: { id: string, name: string }[];
        metrics: number[];
    }[];
    totals: number[];
    timestamp: string;
}

// FIX: Add missing types for QA Management (Reviews and Questions)
// --- QA Management Types ---
export type ReviewStatus = 'All' | 'Answered' | 'Unanswered';

export interface CustomerReview {
  id: string;
  productImage: string;
  productName: string;
  rating: number;
  customerName: string;
  date: string;
  reviewText: string;
  reply: string | null;
}

export interface ApiReview {
    id: string;
    product_id: number;
    product_main_image_url: string;
    product_name: string;
    rating: number;
    author: string;
    date: string;
    text: string;
    answer: { text: string } | null;
}

export type QuestionStatus = 'All' | 'Answered' | 'Unanswered';

export interface CustomerQuestion {
  id: string;
  productImage: string;
  productName: string;
  customerName: string;
  date: string;
  questionText: string;
  answer: string | null;
}

export interface ApiQuestion {
    id: string;
    product: {
        id: number;
        main_image: string;
        name: string;
    };
    author: { name: string };
    created_at: string;
    text: string;
    answer: { text: string } | null;
}

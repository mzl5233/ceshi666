// Notification System Types and Interfaces

export type NotificationType = 'success' | 'warning' | 'error' | 'info';

export type NotificationChannel = 'in-app' | 'browser' | 'email';

export type AlertRuleCondition = 'stock_below' | 'stock_above' | 'price_change' | 'api_failure' | 'bulk_operation_complete';

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  timestamp: Date;
  read: boolean;
  persistent?: boolean;
  duration?: number; // in milliseconds, for toast notifications
  actionLabel?: string;
  onAction?: () => void;
  category?: string;
  storeId?: string;
  productId?: string;
  metadata?: Record<string, any>;
}

export interface ToastNotification extends Omit<Notification, 'persistent'> {
  duration: number;
  position?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
}

export interface NotificationPreferences {
  channels: NotificationChannel[];
  categories: {
    [category: string]: {
      enabled: boolean;
      channels: NotificationChannel[];
      priority: 'low' | 'medium' | 'high' | 'critical';
    };
  };
  doNotDisturb: {
    enabled: boolean;
    startTime: string; // HH:mm format
    endTime: string; // HH:mm format
  };
  maxToastNotifications: number;
  defaultToastDuration: number;
  soundEnabled: boolean;
  browserNotificationsEnabled: boolean;
}

export interface AlertRule {
  id: string;
  name: string;
  description: string;
  condition: AlertRuleCondition;
  enabled: boolean;
  parameters: {
    threshold?: number;
    storeIds?: string[];
    productIds?: string[];
    compareValue?: string;
  };
  channels: NotificationChannel[];
  createdAt: Date;
  updatedAt: Date;
}

export interface AlertConfiguration {
  stockThresholds: {
    low: number;
    critical: number;
  };
  priceChangeThreshold: number; // percentage
  monitoringInterval: number; // in minutes
  retryAttempts: number;
  customRules: AlertRule[];
}

export interface MonitoringData {
  storeId: string;
  timestamp: Date;
  metrics: {
    totalProducts: number;
    outOfStockCount: number;
    lowStockCount: number;
    priceChanges: number;
    apiFailures: number;
  };
}

export interface BulkOperationProgress {
  id: string;
  type: 'price_update' | 'stock_update' | 'archive' | 'promotion';
  totalItems: number;
  completedItems: number;
  failedItems: number;
  status: 'pending' | 'in_progress' | 'completed' | 'failed' | 'cancelled';
  startTime: Date;
  endTime?: Date;
  errors: string[];
  storeId: string;
}

export interface NotificationFilter {
  types: NotificationType[];
  categories: string[];
  storeIds: string[];
  dateRange: {
    start?: Date;
    end?: Date;
  };
  readStatus: 'all' | 'read' | 'unread';
}

export interface NotificationStats {
  total: number;
  unread: number;
  byType: Record<NotificationType, number>;
  byCategory: Record<string, number>;
  recentActivity: {
    last24h: number;
    lastWeek: number;
  };
}
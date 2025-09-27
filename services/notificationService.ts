import { 
  Notification, 
  ToastNotification, 
  NotificationType, 
  NotificationPreferences,
  AlertConfiguration,
  BulkOperationProgress,
  MonitoringData,
  NotificationFilter,
  NotificationStats
} from '../types/notifications';

class NotificationService {
  private static instance: NotificationService;
  private notifications: Notification[] = [];
  private toastQueue: ToastNotification[] = [];
  private listeners: ((notifications: Notification[]) => void)[] = [];
  private toastListeners: ((toasts: ToastNotification[]) => void)[] = [];
  private preferences: NotificationPreferences;
  private alertConfig: AlertConfiguration;
  private activeToasts: Set<string> = new Set();
  private maxToasts = 3;

  constructor() {
    this.preferences = this.loadPreferences();
    this.alertConfig = this.loadAlertConfiguration();
    this.maxToasts = this.preferences.maxToastNotifications;
  }

  public static getInstance(): NotificationService {
    if (!NotificationService.instance) {
      NotificationService.instance = new NotificationService();
    }
    return NotificationService.instance;
  }

  // Core notification methods
  public addNotification(notification: Omit<Notification, 'id' | 'timestamp' | 'read'>): string {
    const id = this.generateId();
    const fullNotification: Notification = {
      ...notification,
      id,
      timestamp: new Date(),
      read: false
    };

    this.notifications.unshift(fullNotification);
    
    // Keep only last 1000 notifications
    if (this.notifications.length > 1000) {
      this.notifications = this.notifications.slice(0, 1000);
    }

    this.saveNotifications();
    this.notifyListeners();

    // Create toast if not persistent and within do not disturb hours
    if (!notification.persistent && this.shouldShowToast()) {
      this.addToast({
        ...fullNotification,
        duration: notification.duration || this.preferences.defaultToastDuration,
        position: 'top-right'
      });
    }

    // Browser notification
    if (this.preferences.browserNotificationsEnabled && this.shouldShowBrowserNotification()) {
      this.showBrowserNotification(fullNotification);
    }

    return id;
  }

  public addToast(toast: Omit<ToastNotification, 'id' | 'timestamp' | 'read'>): void {
    if (this.activeToasts.size >= this.maxToasts) {
      return; // Queue is full
    }

    const id = this.generateId();
    const fullToast: ToastNotification = {
      ...toast,
      id,
      timestamp: new Date(),
      read: false
    };

    this.toastQueue.push(fullToast);
    this.activeToasts.add(id);
    this.notifyToastListeners();

    // Auto-remove after duration
    setTimeout(() => {
      this.removeToast(id);
    }, fullToast.duration);
  }

  public removeToast(id: string): void {
    this.toastQueue = this.toastQueue.filter(toast => toast.id !== id);
    this.activeToasts.delete(id);
    this.notifyToastListeners();
  }

  public markAsRead(id: string): void {
    const notification = this.notifications.find(n => n.id === id);
    if (notification) {
      notification.read = true;
      this.saveNotifications();
      this.notifyListeners();
    }
  }

  public markAllAsRead(): void {
    this.notifications.forEach(n => n.read = true);
    this.saveNotifications();
    this.notifyListeners();
  }

  public deleteNotification(id: string): void {
    this.notifications = this.notifications.filter(n => n.id !== id);
    this.saveNotifications();
    this.notifyListeners();
  }

  public clearAll(): void {
    this.notifications = [];
    this.saveNotifications();
    this.notifyListeners();
  }

  // Convenience methods for different notification types
  public success(title: string, message: string, options: Partial<Notification> = {}): string {
    return this.addNotification({
      type: 'success',
      title,
      message,
      duration: 3000,
      category: 'general',
      ...options
    });
  }

  public error(title: string, message: string, options: Partial<Notification> = {}): string {
    return this.addNotification({
      type: 'error',
      title,
      message,
      duration: 5000,
      persistent: true,
      category: 'error',
      ...options
    });
  }

  public warning(title: string, message: string, options: Partial<Notification> = {}): string {
    return this.addNotification({
      type: 'warning',
      title,
      message,
      duration: 4000,
      category: 'warning',
      ...options
    });
  }

  public info(title: string, message: string, options: Partial<Notification> = {}): string {
    return this.addNotification({
      type: 'info',
      title,
      message,
      duration: 3000,
      category: 'info',
      ...options
    });
  }

  // Stock monitoring notifications
  public stockAlert(productName: string, currentStock: number, threshold: number, storeId: string): string {
    const type: NotificationType = currentStock === 0 ? 'error' : 'warning';
    const title = currentStock === 0 ? '商品缺货' : '库存不足';
    const message = `${productName} 当前库存: ${currentStock} (阈值: ${threshold})`;

    return this.addNotification({
      type,
      title,
      message,
      persistent: true,
      category: 'stock',
      storeId,
      actionLabel: '查看详情',
      metadata: { currentStock, threshold }
    });
  }

  // Price change notifications
  public priceChangeAlert(productName: string, oldPrice: number, newPrice: number, storeId: string): string {
    const change = ((newPrice - oldPrice) / oldPrice * 100).toFixed(2);
    const type: NotificationType = Math.abs(parseFloat(change)) > this.alertConfig.priceChangeThreshold ? 'warning' : 'info';
    
    return this.addNotification({
      type,
      title: '价格变动',
      message: `${productName} 价格从 ¥${oldPrice.toFixed(2)} 变为 ¥${newPrice.toFixed(2)} (${change > '0' ? '+' : ''}${change}%)`,
      category: 'price',
      storeId,
      metadata: { oldPrice, newPrice, changePercent: change }
    });
  }

  // API failure notifications
  public apiFailureAlert(operation: string, error: string, storeId?: string): string {
    return this.addNotification({
      type: 'error',
      title: 'API操作失败',
      message: `${operation} 失败: ${error}`,
      persistent: true,
      category: 'api',
      storeId,
      actionLabel: '重试',
      metadata: { operation, error }
    });
  }

  // Bulk operation notifications
  public bulkOperationStart(operation: string, itemCount: number, storeId: string): string {
    return this.addNotification({
      type: 'info',
      title: '批量操作开始',
      message: `开始执行 ${operation}，共 ${itemCount} 个商品`,
      category: 'bulk',
      storeId,
      metadata: { operation, itemCount }
    });
  }

  public bulkOperationProgress(progress: BulkOperationProgress): void {
    const percentage = Math.round((progress.completedItems / progress.totalItems) * 100);
    const existingNotification = this.notifications.find(n => 
      n.category === 'bulk' && 
      n.metadata?.operationId === progress.id
    );

    if (existingNotification) {
      existingNotification.message = `${progress.type} 进度: ${percentage}% (${progress.completedItems}/${progress.totalItems})`;
      existingNotification.metadata = { ...existingNotification.metadata, progress };
      this.notifyListeners();
    }
  }

  public bulkOperationComplete(progress: BulkOperationProgress): string {
    const success = progress.status === 'completed';
    const type: NotificationType = success ? 'success' : 'error';
    const title = success ? '批量操作完成' : '批量操作失败';
    const message = success 
      ? `${progress.type} 完成，成功处理 ${progress.completedItems} 个商品`
      : `${progress.type} 失败，${progress.failedItems} 个商品处理失败`;

    return this.addNotification({
      type,
      title,
      message,
      category: 'bulk',
      storeId: progress.storeId,
      metadata: { progress }
    });
  }

  // Filtering and querying
  public getNotifications(filter?: NotificationFilter): Notification[] {
    let filtered = [...this.notifications];

    if (!filter) return filtered;

    if (filter.types.length > 0) {
      filtered = filtered.filter(n => filter.types.includes(n.type));
    }

    if (filter.categories.length > 0) {
      filtered = filtered.filter(n => n.category && filter.categories.includes(n.category));
    }

    if (filter.storeIds.length > 0) {
      filtered = filtered.filter(n => n.storeId && filter.storeIds.includes(n.storeId));
    }

    if (filter.dateRange.start) {
      filtered = filtered.filter(n => n.timestamp >= filter.dateRange.start!);
    }

    if (filter.dateRange.end) {
      filtered = filtered.filter(n => n.timestamp <= filter.dateRange.end!);
    }

    if (filter.readStatus !== 'all') {
      const isRead = filter.readStatus === 'read';
      filtered = filtered.filter(n => n.read === isRead);
    }

    return filtered;
  }

  public getStats(): NotificationStats {
    const total = this.notifications.length;
    const unread = this.notifications.filter(n => !n.read).length;
    
    const byType: Record<NotificationType, number> = {
      success: 0,
      warning: 0,
      error: 0,
      info: 0
    };

    const byCategory: Record<string, number> = {};
    
    const now = new Date();
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const lastWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    let recentActivity24h = 0;
    let recentActivityWeek = 0;

    this.notifications.forEach(n => {
      byType[n.type]++;
      
      if (n.category) {
        byCategory[n.category] = (byCategory[n.category] || 0) + 1;
      }

      if (n.timestamp >= last24h) {
        recentActivity24h++;
      }
      if (n.timestamp >= lastWeek) {
        recentActivityWeek++;
      }
    });

    return {
      total,
      unread,
      byType,
      byCategory,
      recentActivity: {
        last24h: recentActivity24h,
        lastWeek: recentActivityWeek
      }
    };
  }

  // Event listeners
  public subscribe(listener: (notifications: Notification[]) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  public subscribeToToasts(listener: (toasts: ToastNotification[]) => void): () => void {
    this.toastListeners.push(listener);
    return () => {
      this.toastListeners = this.toastListeners.filter(l => l !== listener);
    };
  }

  // Preferences and configuration
  public getPreferences(): NotificationPreferences {
    return { ...this.preferences };
  }

  public updatePreferences(preferences: Partial<NotificationPreferences>): void {
    this.preferences = { ...this.preferences, ...preferences };
    this.maxToasts = this.preferences.maxToastNotifications;
    this.savePreferences();
  }

  public getAlertConfiguration(): AlertConfiguration {
    return { ...this.alertConfig };
  }

  public updateAlertConfiguration(config: Partial<AlertConfiguration>): void {
    this.alertConfig = { ...this.alertConfig, ...config };
    this.saveAlertConfiguration();
  }

  // Private helper methods
  private generateId(): string {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }

  private notifyListeners(): void {
    this.listeners.forEach(listener => listener([...this.notifications]));
  }

  private notifyToastListeners(): void {
    this.toastListeners.forEach(listener => listener([...this.toastQueue]));
  }

  private shouldShowToast(): boolean {
    if (!this.preferences.doNotDisturb.enabled) {
      return true;
    }

    const now = new Date();
    const currentTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    const { startTime, endTime } = this.preferences.doNotDisturb;

    if (startTime <= endTime) {
      return currentTime < startTime || currentTime > endTime;
    } else {
      return currentTime > endTime && currentTime < startTime;
    }
  }

  private shouldShowBrowserNotification(): boolean {
    return 'Notification' in window && Notification.permission === 'granted';
  }

  private async showBrowserNotification(notification: Notification): Promise<void> {
    if (!this.shouldShowBrowserNotification()) {
      return;
    }

    try {
      const browserNotification = new Notification(notification.title, {
        body: notification.message,
        icon: '/favicon.ico',
        tag: notification.id
      });

      browserNotification.onclick = () => {
        window.focus();
        if (notification.onAction) {
          notification.onAction();
        }
        browserNotification.close();
      };

      setTimeout(() => {
        browserNotification.close();
      }, notification.duration || 5000);
    } catch (error) {
      console.error('Failed to show browser notification:', error);
    }
  }

  private loadPreferences(): NotificationPreferences {
    try {
      const saved = localStorage.getItem('notification-preferences');
      if (saved) {
        return { ...this.getDefaultPreferences(), ...JSON.parse(saved) };
      }
    } catch (error) {
      console.error('Failed to load notification preferences:', error);
    }
    return this.getDefaultPreferences();
  }

  private savePreferences(): void {
    try {
      localStorage.setItem('notification-preferences', JSON.stringify(this.preferences));
    } catch (error) {
      console.error('Failed to save notification preferences:', error);
    }
  }

  private loadAlertConfiguration(): AlertConfiguration {
    try {
      const saved = localStorage.getItem('alert-configuration');
      if (saved) {
        return { ...this.getDefaultAlertConfiguration(), ...JSON.parse(saved) };
      }
    } catch (error) {
      console.error('Failed to load alert configuration:', error);
    }
    return this.getDefaultAlertConfiguration();
  }

  private saveAlertConfiguration(): void {
    try {
      localStorage.setItem('alert-configuration', JSON.stringify(this.alertConfig));
    } catch (error) {
      console.error('Failed to save alert configuration:', error);
    }
  }

  private loadNotifications(): void {
    try {
      const saved = localStorage.getItem('notifications');
      if (saved) {
        const notifications = JSON.parse(saved);
        this.notifications = notifications.map((n: any) => ({
          ...n,
          timestamp: new Date(n.timestamp)
        }));
      }
    } catch (error) {
      console.error('Failed to load notifications:', error);
    }
  }

  private saveNotifications(): void {
    try {
      localStorage.setItem('notifications', JSON.stringify(this.notifications));
    } catch (error) {
      console.error('Failed to save notifications:', error);
    }
  }

  private getDefaultPreferences(): NotificationPreferences {
    return {
      channels: ['in-app', 'browser'],
      categories: {
        general: { enabled: true, channels: ['in-app'], priority: 'medium' },
        error: { enabled: true, channels: ['in-app', 'browser'], priority: 'high' },
        warning: { enabled: true, channels: ['in-app'], priority: 'medium' },
        info: { enabled: true, channels: ['in-app'], priority: 'low' },
        stock: { enabled: true, channels: ['in-app', 'browser'], priority: 'high' },
        price: { enabled: true, channels: ['in-app'], priority: 'medium' },
        api: { enabled: true, channels: ['in-app', 'browser'], priority: 'critical' },
        bulk: { enabled: true, channels: ['in-app'], priority: 'medium' }
      },
      doNotDisturb: {
        enabled: false,
        startTime: '22:00',
        endTime: '08:00'
      },
      maxToastNotifications: 3,
      defaultToastDuration: 4000,
      soundEnabled: false,
      browserNotificationsEnabled: true
    };
  }

  private getDefaultAlertConfiguration(): AlertConfiguration {
    return {
      stockThresholds: {
        low: 10,
        critical: 0
      },
      priceChangeThreshold: 10, // 10%
      monitoringInterval: 5, // 5 minutes
      retryAttempts: 3,
      customRules: []
    };
  }

  public async requestBrowserNotificationPermission(): Promise<NotificationPermission> {
    if (!('Notification' in window)) {
      throw new Error('This browser does not support notifications');
    }

    if (Notification.permission === 'granted') {
      return 'granted';
    }

    if (Notification.permission === 'denied') {
      return 'denied';
    }

    const permission = await Notification.requestPermission();
    this.updatePreferences({ browserNotificationsEnabled: permission === 'granted' });
    return permission;
  }

  // Initialize the service
  public init(): void {
    this.loadNotifications();
    
    // Request browser notification permission if enabled
    if (this.preferences.browserNotificationsEnabled && 'Notification' in window) {
      this.requestBrowserNotificationPermission().catch(console.error);
    }
  }
}

export const notificationService = NotificationService.getInstance();
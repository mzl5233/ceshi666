import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { 
  Notification, 
  ToastNotification, 
  NotificationPreferences,
  AlertConfiguration,
  NotificationStats,
  NotificationFilter
} from '../types/notifications';
import { notificationService } from '../services/notificationService';

interface NotificationContextValue {
  // State
  notifications: Notification[];
  toasts: ToastNotification[];
  preferences: NotificationPreferences;
  alertConfig: AlertConfiguration;
  stats: NotificationStats;
  isNotificationPanelOpen: boolean;
  isAlertConfigOpen: boolean;
  unreadCount: number;

  // Actions
  addNotification: (notification: Omit<Notification, 'id' | 'timestamp' | 'read'>) => string;
  removeToast: (id: string) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  deleteNotification: (id: string) => void;
  clearAllNotifications: () => void;
  
  // UI Actions  
  toggleNotificationPanel: () => void;
  toggleAlertConfig: () => void;
  
  // Preferences
  updatePreferences: (preferences: Partial<NotificationPreferences>) => void;
  updateAlertConfig: (config: Partial<AlertConfiguration>) => void;
  
  // Filtering
  getFilteredNotifications: (filter?: NotificationFilter) => Notification[];
  
  // Convenience methods
  success: (title: string, message: string, options?: any) => string;
  error: (title: string, message: string, options?: any) => string;
  warning: (title: string, message: string, options?: any) => string;
  info: (title: string, message: string, options?: any) => string;
  
  // Browser notifications
  requestBrowserPermission: () => Promise<NotificationPermission>;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

interface NotificationProviderProps {
  children: ReactNode;
}

export const NotificationProvider: React.FC<NotificationProviderProps> = ({ children }) => {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [toasts, setToasts] = useState<ToastNotification[]>([]);
  const [preferences, setPreferences] = useState<NotificationPreferences>(notificationService.getPreferences());
  const [alertConfig, setAlertConfig] = useState<AlertConfiguration>(notificationService.getAlertConfiguration());
  const [isNotificationPanelOpen, setIsNotificationPanelOpen] = useState(false);
  const [isAlertConfigOpen, setIsAlertConfigOpen] = useState(false);

  // Initialize notification service and set up listeners
  useEffect(() => {
    // Initialize the service
    notificationService.init();

    // Subscribe to notifications
    const unsubscribeNotifications = notificationService.subscribe((newNotifications) => {
      setNotifications(newNotifications);
    });

    // Subscribe to toasts
    const unsubscribeToasts = notificationService.subscribeToToasts((newToasts) => {
      setToasts(newToasts);
    });

    // Load initial notifications
    setNotifications(notificationService.getNotifications());

    return () => {
      unsubscribeNotifications();
      unsubscribeToasts();
    };
  }, []);

  // Calculate derived state
  const unreadCount = notifications.filter(n => !n.read).length;
  const stats = notificationService.getStats();

  // Actions
  const addNotification = (notification: Omit<Notification, 'id' | 'timestamp' | 'read'>): string => {
    return notificationService.addNotification(notification);
  };

  const removeToast = (id: string): void => {
    notificationService.removeToast(id);
  };

  const markAsRead = (id: string): void => {
    notificationService.markAsRead(id);
  };

  const markAllAsRead = (): void => {
    notificationService.markAllAsRead();
  };

  const deleteNotification = (id: string): void => {
    notificationService.deleteNotification(id);
  };

  const clearAllNotifications = (): void => {
    notificationService.clearAll();
  };

  // UI Actions
  const toggleNotificationPanel = (): void => {
    setIsNotificationPanelOpen(!isNotificationPanelOpen);
  };

  const toggleAlertConfig = (): void => {
    setIsAlertConfigOpen(!isAlertConfigOpen);
  };

  // Preferences
  const updatePreferences = (newPreferences: Partial<NotificationPreferences>): void => {
    notificationService.updatePreferences(newPreferences);
    setPreferences(notificationService.getPreferences());
  };

  const updateAlertConfig = (config: Partial<AlertConfiguration>): void => {
    notificationService.updateAlertConfiguration(config);
    setAlertConfig(notificationService.getAlertConfiguration());
  };

  // Filtering
  const getFilteredNotifications = (filter?: NotificationFilter): Notification[] => {
    return notificationService.getNotifications(filter);
  };

  // Convenience methods
  const success = (title: string, message: string, options: any = {}): string => {
    return notificationService.success(title, message, options);
  };

  const error = (title: string, message: string, options: any = {}): string => {
    return notificationService.error(title, message, options);
  };

  const warning = (title: string, message: string, options: any = {}): string => {
    return notificationService.warning(title, message, options);
  };

  const info = (title: string, message: string, options: any = {}): string => {
    return notificationService.info(title, message, options);
  };

  // Browser permissions
  const requestBrowserPermission = (): Promise<NotificationPermission> => {
    return notificationService.requestBrowserNotificationPermission();
  };

  const value: NotificationContextValue = {
    // State
    notifications,
    toasts,
    preferences,
    alertConfig,
    stats,
    isNotificationPanelOpen,
    isAlertConfigOpen,
    unreadCount,

    // Actions
    addNotification,
    removeToast,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearAllNotifications,
    
    // UI Actions
    toggleNotificationPanel,
    toggleAlertConfig,
    
    // Preferences
    updatePreferences,
    updateAlertConfig,
    
    // Filtering
    getFilteredNotifications,
    
    // Convenience methods
    success,
    error,
    warning,
    info,
    
    // Browser notifications
    requestBrowserPermission
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = (): NotificationContextValue => {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
};

// Custom hooks for specific notification types
export const useNotificationActions = () => {
  const { success, error, warning, info, addNotification } = useNotifications();
  return { success, error, warning, info, addNotification };
};

export const useNotificationStats = () => {
  const { stats, unreadCount } = useNotifications();
  return { stats, unreadCount };
};

export const useNotificationPreferences = () => {
  const { preferences, updatePreferences, alertConfig, updateAlertConfig, requestBrowserPermission } = useNotifications();
  return { preferences, updatePreferences, alertConfig, updateAlertConfig, requestBrowserPermission };
};
import React, { useState } from 'react';
import { useNotifications } from '../contexts/NotificationContext';
import { Notification, ToastNotification, NotificationType } from '../types/notifications';
import BellIcon from './icons/BellIcon';
import CheckCircleIcon from './icons/CheckCircleIcon';
import ExclamationCircleIcon from './icons/ExclamationCircleIcon';
import XCircleIcon from './icons/XCircleIcon';
import InfoIcon from './icons/InfoIcon';
import XIcon from './icons/XIcon';
import SettingsIcon from './icons/SettingsIcon';

const NotificationCenter: React.FC = () => {
  const {
    notifications,
    toasts,
    unreadCount,
    isNotificationPanelOpen,
    toggleNotificationPanel,
    toggleAlertConfig,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearAllNotifications,
    removeToast
  } = useNotifications();

  const [filter, setFilter] = useState<{
    type: 'all' | NotificationType;
    category: string;
    readStatus: 'all' | 'read' | 'unread';
  }>({
    type: 'all',
    category: 'all',
    readStatus: 'all'
  });

  const getNotificationIcon = (type: NotificationType) => {
    const iconProps = { className: "w-5 h-5 flex-shrink-0" };
    
    switch (type) {
      case 'success':
        return <CheckCircleIcon {...iconProps} />;
      case 'error':
        return <XCircleIcon {...iconProps} />;
      case 'warning':
        return <ExclamationCircleIcon {...iconProps} />;
      case 'info':
      default:
        return <InfoIcon {...iconProps} />;
    }
  };

  const getNotificationColors = (type: NotificationType) => {
    switch (type) {
      case 'success':
        return {
          bg: 'bg-green-50',
          border: 'border-green-200',
          text: 'text-green-800',
          icon: 'text-green-600'
        };
      case 'error':
        return {
          bg: 'bg-red-50',
          border: 'border-red-200',
          text: 'text-red-800',
          icon: 'text-red-600'
        };
      case 'warning':
        return {
          bg: 'bg-yellow-50',
          border: 'border-yellow-200',
          text: 'text-yellow-800',
          icon: 'text-yellow-600'
        };
      case 'info':
      default:
        return {
          bg: 'bg-blue-50',
          border: 'border-blue-200',
          text: 'text-blue-800',
          icon: 'text-blue-600'
        };
    }
  };

  const getToastColors = (type: NotificationType) => {
    switch (type) {
      case 'success':
        return 'bg-green-600 text-white';
      case 'error':
        return 'bg-red-600 text-white';
      case 'warning':
        return 'bg-yellow-600 text-white';
      case 'info':
      default:
        return 'bg-blue-600 text-white';
    }
  };

  const filteredNotifications = notifications.filter(notification => {
    if (filter.type !== 'all' && notification.type !== filter.type) {
      return false;
    }
    if (filter.category !== 'all' && notification.category !== filter.category) {
      return false;
    }
    if (filter.readStatus === 'read' && !notification.read) {
      return false;
    }
    if (filter.readStatus === 'unread' && notification.read) {
      return false;
    }
    return true;
  });

  const categories = Array.from(new Set(notifications.map(n => n.category).filter(Boolean)));

  const formatTimeAgo = (date: Date) => {
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMinutes = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMinutes < 1) return '刚刚';
    if (diffMinutes < 60) return `${diffMinutes}分钟前`;
    if (diffHours < 24) return `${diffHours}小时前`;
    if (diffDays < 7) return `${diffDays}天前`;
    return date.toLocaleDateString();
  };

  return (
    <>
      {/* Notification Bell Button */}
      <div className="relative">
        <button
          onClick={toggleNotificationPanel}
          className="relative p-2 text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
          title={`通知 (${unreadCount} 未读)`}
        >
          <BellIcon className="w-6 h-6" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </div>

      {/* Toast Notifications */}
      <div className="fixed top-4 right-4 z-50 space-y-2 max-w-sm">
        {toasts.map((toast) => {
          const colors = getNotificationColors(toast.type);
          const toastBg = getToastColors(toast.type);
          
          return (
            <div
              key={toast.id}
              className={`${toastBg} rounded-lg shadow-lg p-4 transform transition-all duration-300 animate-slide-in-right`}
            >
              <div className="flex items-start gap-3">
                <div className="text-white">
                  {getNotificationIcon(toast.type)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-white text-sm">
                    {toast.title}
                  </p>
                  <p className="text-white/90 text-xs mt-1">
                    {toast.message}
                  </p>
                </div>
                <button
                  onClick={() => removeToast(toast.id)}
                  className="text-white/80 hover:text-white"
                >
                  <XIcon className="w-4 h-4" />
                </button>
              </div>
              {toast.actionLabel && toast.onAction && (
                <button
                  onClick={() => {
                    toast.onAction?.();
                    removeToast(toast.id);
                  }}
                  className="mt-2 text-xs text-white/90 hover:text-white underline"
                >
                  {toast.actionLabel}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Notification Panel */}
      {isNotificationPanelOpen && (
        <div className="fixed inset-0 z-40">
          {/* Overlay */}
          <div 
            className="absolute inset-0 bg-black/20"
            onClick={toggleNotificationPanel}
          />
          
          {/* Panel */}
          <div className="absolute top-16 right-4 w-96 bg-white rounded-lg shadow-xl border">
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b">
              <div className="flex items-center gap-2">
                <BellIcon className="w-5 h-5 text-slate-600" />
                <h3 className="font-semibold text-slate-800">
                  通知中心 ({unreadCount} 未读)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={toggleAlertConfig}
                  className="p-1 text-slate-500 hover:text-slate-700 rounded"
                  title="通知设置"
                >
                  <SettingsIcon className="w-4 h-4" />
                </button>
                <button
                  onClick={toggleNotificationPanel}
                  className="p-1 text-slate-500 hover:text-slate-700 rounded"
                >
                  <XIcon className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Filters */}
            <div className="p-4 border-b bg-slate-50">
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={filter.type}
                  onChange={(e) => setFilter(prev => ({ ...prev, type: e.target.value as any }))}
                  className="text-xs border border-slate-300 rounded px-2 py-1"
                >
                  <option value="all">所有类型</option>
                  <option value="success">成功</option>
                  <option value="error">错误</option>
                  <option value="warning">警告</option>
                  <option value="info">信息</option>
                </select>
                
                <select
                  value={filter.readStatus}
                  onChange={(e) => setFilter(prev => ({ ...prev, readStatus: e.target.value as any }))}
                  className="text-xs border border-slate-300 rounded px-2 py-1"
                >
                  <option value="all">全部</option>
                  <option value="unread">未读</option>
                  <option value="read">已读</option>
                </select>
              </div>
              
              {categories.length > 0 && (
                <select
                  value={filter.category}
                  onChange={(e) => setFilter(prev => ({ ...prev, category: e.target.value }))}
                  className="text-xs border border-slate-300 rounded px-2 py-1 mt-2 w-full"
                >
                  <option value="all">所有分类</option>
                  {categories.map(category => (
                    <option key={category} value={category}>
                      {category === 'stock' ? '库存' : 
                       category === 'price' ? '价格' : 
                       category === 'api' ? 'API' : 
                       category === 'bulk' ? '批量操作' : 
                       category === 'error' ? '错误' :
                       category === 'warning' ? '警告' :
                       category === 'info' ? '信息' :
                       category}
                    </option>
                  ))}
                </select>
              )}
              
              {unreadCount > 0 && (
                <div className="flex gap-2 mt-3">
                  <button
                    onClick={markAllAsRead}
                    className="text-xs bg-blue-600 text-white px-3 py-1 rounded hover:bg-blue-700"
                  >
                    标记所有已读
                  </button>
                  <button
                    onClick={clearAllNotifications}
                    className="text-xs bg-slate-600 text-white px-3 py-1 rounded hover:bg-slate-700"
                  >
                    清空所有
                  </button>
                </div>
              )}
            </div>

            {/* Notification List */}
            <div className="max-h-96 overflow-y-auto">
              {filteredNotifications.length === 0 ? (
                <div className="p-8 text-center text-slate-500">
                  <BellIcon className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                  <p>暂无通知</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredNotifications.map((notification) => {
                    const colors = getNotificationColors(notification.type);
                    
                    return (
                      <div
                        key={notification.id}
                        className={`p-4 hover:bg-slate-50 transition-colors ${
                          !notification.read ? 'bg-blue-50/50' : ''
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div className={colors.icon}>
                            {getNotificationIcon(notification.type)}
                          </div>
                          
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between">
                              <h4 className={`text-sm font-medium ${colors.text}`}>
                                {notification.title}
                              </h4>
                              {!notification.read && (
                                <div className="w-2 h-2 bg-blue-500 rounded-full ml-2 mt-1 flex-shrink-0" />
                              )}
                            </div>
                            
                            <p className="text-xs text-slate-600 mt-1">
                              {notification.message}
                            </p>
                            
                            <div className="flex items-center justify-between mt-2">
                              <span className="text-xs text-slate-400">
                                {formatTimeAgo(notification.timestamp)}
                              </span>
                              
                              <div className="flex items-center gap-2">
                                {notification.actionLabel && notification.onAction && (
                                  <button
                                    onClick={() => {
                                      notification.onAction?.();
                                      if (!notification.read) {
                                        markAsRead(notification.id);
                                      }
                                    }}
                                    className="text-xs text-blue-600 hover:text-blue-800 underline"
                                  >
                                    {notification.actionLabel}
                                  </button>
                                )}
                                
                                {!notification.read && (
                                  <button
                                    onClick={() => markAsRead(notification.id)}
                                    className="text-xs text-slate-500 hover:text-slate-700"
                                  >
                                    标记已读
                                  </button>
                                )}
                                
                                <button
                                  onClick={() => deleteNotification(notification.id)}
                                  className="text-xs text-slate-500 hover:text-red-600"
                                >
                                  删除
                                </button>
                              </div>
                            </div>
                            
                            {notification.category && (
                              <span className={`inline-block px-2 py-1 text-xs rounded-full mt-2 ${colors.bg} ${colors.text}`}>
                                {notification.category === 'stock' ? '库存' : 
                                 notification.category === 'price' ? '价格' : 
                                 notification.category === 'api' ? 'API' : 
                                 notification.category === 'bulk' ? '批量操作' :
                                 notification.category === 'error' ? '错误' :
                                 notification.category === 'warning' ? '警告' :
                                 notification.category === 'info' ? '信息' :
                                 notification.category}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            {filteredNotifications.length > 0 && (
              <div className="p-4 border-t bg-slate-50 text-center">
                <span className="text-xs text-slate-500">
                  显示 {filteredNotifications.length} 个通知
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};

export default NotificationCenter;
import React, { useState } from 'react';
import { useNotificationPreferences } from '../contexts/NotificationContext';
import { AlertRule, AlertRuleCondition, NotificationChannel } from '../types/notifications';
import Modal from './Modal';
import XIcon from './icons/XIcon';
import CheckCircleIcon from './icons/CheckCircleIcon';
import ExclamationCircleIcon from './icons/ExclamationCircleIcon';
import SettingsIcon from './icons/SettingsIcon';
import { useStore } from '../contexts/StoreContext';

interface AlertConfigurationProps {
  isOpen: boolean;
  onClose: () => void;
}

const AlertConfiguration: React.FC<AlertConfigurationProps> = ({ isOpen, onClose }) => {
  const { stores } = useStore();
  const { 
    preferences, 
    updatePreferences, 
    alertConfig, 
    updateAlertConfig, 
    requestBrowserPermission 
  } = useNotificationPreferences();

  const [activeTab, setActiveTab] = useState<'general' | 'alerts' | 'channels' | 'rules'>('general');
  const [newRule, setNewRule] = useState<Partial<AlertRule>>({
    name: '',
    description: '',
    condition: 'stock_below',
    enabled: true,
    parameters: { threshold: 10 },
    channels: ['in-app']
  });
  const [isCreatingRule, setIsCreatingRule] = useState(false);

  const handleSavePreferences = (updates: any) => {
    updatePreferences(updates);
  };

  const handleSaveAlertConfig = (updates: any) => {
    updateAlertConfig(updates);
  };

  const handleCreateRule = () => {
    if (!newRule.name || !newRule.description) return;

    const rule: AlertRule = {
      id: Date.now().toString(),
      name: newRule.name!,
      description: newRule.description!,
      condition: newRule.condition!,
      enabled: newRule.enabled!,
      parameters: newRule.parameters!,
      channels: newRule.channels!,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const updatedRules = [...(alertConfig.customRules || []), rule];
    updateAlertConfig({ customRules: updatedRules });

    setNewRule({
      name: '',
      description: '',
      condition: 'stock_below',
      enabled: true,
      parameters: { threshold: 10 },
      channels: ['in-app']
    });
    setIsCreatingRule(false);
  };

  const handleDeleteRule = (ruleId: string) => {
    const updatedRules = (alertConfig.customRules || []).filter(rule => rule.id !== ruleId);
    updateAlertConfig({ customRules: updatedRules });
  };

  const handleToggleRule = (ruleId: string) => {
    const updatedRules = (alertConfig.customRules || []).map(rule =>
      rule.id === ruleId ? { ...rule, enabled: !rule.enabled, updatedAt: new Date() } : rule
    );
    updateAlertConfig({ customRules: updatedRules });
  };

  const conditionLabels: Record<AlertRuleCondition, string> = {
    stock_below: '库存低于',
    stock_above: '库存高于',
    price_change: '价格变动超过',
    api_failure: 'API调用失败',
    bulk_operation_complete: '批量操作完成'
  };

  const channelLabels: Record<NotificationChannel, string> = {
    'in-app': '应用内通知',
    'browser': '浏览器通知',
    'email': '邮件通知'
  };

  const categoryLabels: Record<string, string> = {
    general: '一般',
    error: '错误',
    warning: '警告',
    info: '信息',
    stock: '库存',
    price: '价格',
    api: 'API',
    bulk: '批量操作'
  };

  const priorities: Array<{ value: string; label: string }> = [
    { value: 'low', label: '低' },
    { value: 'medium', label: '中' },
    { value: 'high', label: '高' },
    { value: 'critical', label: '紧急' }
  ];

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="通知设置" size="large">
      <div className="flex h-96">
        {/* Tab Navigation */}
        <div className="w-48 border-r border-slate-200 bg-slate-50">
          <nav className="p-4 space-y-2">
            {[
              { id: 'general', label: '基本设置', icon: SettingsIcon },
              { id: 'alerts', label: '警报设置', icon: ExclamationCircleIcon },
              { id: 'channels', label: '通知渠道', icon: CheckCircleIcon },
              { id: 'rules', label: '自定义规则', icon: SettingsIcon }
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setActiveTab(id as any)}
                className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-lg text-left ${
                  activeTab === id
                    ? 'bg-blue-100 text-blue-700 border border-blue-200'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            ))}
          </nav>
        </div>

        {/* Tab Content */}
        <div className="flex-1 p-6 overflow-y-auto">
          {/* General Settings */}
          {activeTab === 'general' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-lg font-semibold text-slate-800 mb-4">基本设置</h3>
                
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      最大Toast通知数量
                    </label>
                    <select
                      value={preferences.maxToastNotifications}
                      onChange={(e) => handleSavePreferences({ maxToastNotifications: Number(e.target.value) })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                    >
                      <option value={1}>1</option>
                      <option value={3}>3</option>
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      默认Toast持续时间 (毫秒)
                    </label>
                    <select
                      value={preferences.defaultToastDuration}
                      onChange={(e) => handleSavePreferences({ defaultToastDuration: Number(e.target.value) })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                    >
                      <option value={2000}>2秒</option>
                      <option value={3000}>3秒</option>
                      <option value={4000}>4秒</option>
                      <option value={5000}>5秒</option>
                      <option value={8000}>8秒</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      id="soundEnabled"
                      checked={preferences.soundEnabled}
                      onChange={(e) => handleSavePreferences({ soundEnabled: e.target.checked })}
                      className="rounded"
                    />
                    <label htmlFor="soundEnabled" className="text-sm text-slate-700">
                      启用声音提示
                    </label>
                  </div>

                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      id="browserNotifications"
                      checked={preferences.browserNotificationsEnabled}
                      onChange={async (e) => {
                        if (e.target.checked) {
                          try {
                            const permission = await requestBrowserPermission();
                            handleSavePreferences({ browserNotificationsEnabled: permission === 'granted' });
                          } catch (error) {
                            console.error('Failed to request browser permission:', error);
                          }
                        } else {
                          handleSavePreferences({ browserNotificationsEnabled: false });
                        }
                      }}
                      className="rounded"
                    />
                    <label htmlFor="browserNotifications" className="text-sm text-slate-700">
                      启用浏览器通知
                    </label>
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-md font-semibold text-slate-800 mb-4">免打扰模式</h4>
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      id="dndEnabled"
                      checked={preferences.doNotDisturb.enabled}
                      onChange={(e) => handleSavePreferences({
                        doNotDisturb: { ...preferences.doNotDisturb, enabled: e.target.checked }
                      })}
                      className="rounded"
                    />
                    <label htmlFor="dndEnabled" className="text-sm text-slate-700">
                      启用免打扰模式
                    </label>
                  </div>

                  {preferences.doNotDisturb.enabled && (
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          开始时间
                        </label>
                        <input
                          type="time"
                          value={preferences.doNotDisturb.startTime}
                          onChange={(e) => handleSavePreferences({
                            doNotDisturb: { ...preferences.doNotDisturb, startTime: e.target.value }
                          })}
                          className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          结束时间
                        </label>
                        <input
                          type="time"
                          value={preferences.doNotDisturb.endTime}
                          onChange={(e) => handleSavePreferences({
                            doNotDisturb: { ...preferences.doNotDisturb, endTime: e.target.value }
                          })}
                          className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Alert Settings */}
          {activeTab === 'alerts' && (
            <div className="space-y-6">
              <h3 className="text-lg font-semibold text-slate-800">警报阈值设置</h3>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    低库存阈值
                  </label>
                  <input
                    type="number"
                    value={alertConfig.stockThresholds.low}
                    onChange={(e) => handleSaveAlertConfig({
                      stockThresholds: { 
                        ...alertConfig.stockThresholds, 
                        low: Number(e.target.value) 
                      }
                    })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                    min="0"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    缺货阈值
                  </label>
                  <input
                    type="number"
                    value={alertConfig.stockThresholds.critical}
                    onChange={(e) => handleSaveAlertConfig({
                      stockThresholds: { 
                        ...alertConfig.stockThresholds, 
                        critical: Number(e.target.value) 
                      }
                    })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                    min="0"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    价格变动阈值 (%)
                  </label>
                  <input
                    type="number"
                    value={alertConfig.priceChangeThreshold}
                    onChange={(e) => handleSaveAlertConfig({ priceChangeThreshold: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                    min="0"
                    step="0.1"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    监控间隔 (分钟)
                  </label>
                  <select
                    value={alertConfig.monitoringInterval}
                    onChange={(e) => handleSaveAlertConfig({ monitoringInterval: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                  >
                    <option value={1}>1分钟</option>
                    <option value={5}>5分钟</option>
                    <option value={10}>10分钟</option>
                    <option value={15}>15分钟</option>
                    <option value={30}>30分钟</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    API失败重试次数
                  </label>
                  <select
                    value={alertConfig.retryAttempts}
                    onChange={(e) => handleSaveAlertConfig({ retryAttempts: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                  >
                    <option value={1}>1次</option>
                    <option value={3}>3次</option>
                    <option value={5}>5次</option>
                    <option value={10}>10次</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Notification Channels */}
          {activeTab === 'channels' && (
            <div className="space-y-6">
              <h3 className="text-lg font-semibold text-slate-800">通知渠道设置</h3>
              
              <div className="space-y-4">
                {Object.entries(preferences.categories).map(([category, settings]) => (
                  <div key={category} className="border border-slate-200 rounded-lg p-4">
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="font-medium text-slate-800">
                        {categoryLabels[category] || category}
                      </h4>
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          id={`${category}-enabled`}
                          checked={settings.enabled}
                          onChange={(e) => handleSavePreferences({
                            categories: {
                              ...preferences.categories,
                              [category]: { ...settings, enabled: e.target.checked }
                            }
                          })}
                          className="rounded"
                        />
                        <label htmlFor={`${category}-enabled`} className="text-sm text-slate-700">
                          启用
                        </label>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-2">
                          优先级
                        </label>
                        <select
                          value={settings.priority}
                          onChange={(e) => handleSavePreferences({
                            categories: {
                              ...preferences.categories,
                              [category]: { ...settings, priority: e.target.value as any }
                            }
                          })}
                          className="w-full px-2 py-1 border border-slate-300 rounded text-sm"
                          disabled={!settings.enabled}
                        >
                          {priorities.map(p => (
                            <option key={p.value} value={p.value}>{p.label}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-2">
                          通知渠道
                        </label>
                        <div className="space-y-1">
                          {(['in-app', 'browser', 'email'] as NotificationChannel[]).map(channel => (
                            <label key={channel} className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={settings.channels.includes(channel)}
                                onChange={(e) => {
                                  const channels = e.target.checked
                                    ? [...settings.channels, channel]
                                    : settings.channels.filter(c => c !== channel);
                                  handleSavePreferences({
                                    categories: {
                                      ...preferences.categories,
                                      [category]: { ...settings, channels }
                                    }
                                  });
                                }}
                                className="rounded text-xs"
                                disabled={!settings.enabled}
                              />
                              <span className="text-xs text-slate-700">
                                {channelLabels[channel]}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Custom Rules */}
          {activeTab === 'rules' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-slate-800">自定义规则</h3>
                <button
                  onClick={() => setIsCreatingRule(true)}
                  className="px-3 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700"
                >
                  添加规则
                </button>
              </div>

              {/* Create New Rule */}
              {isCreatingRule && (
                <div className="border border-slate-200 rounded-lg p-4 bg-slate-50">
                  <h4 className="font-medium text-slate-800 mb-3">创建新规则</h4>
                  <div className="space-y-3">
                    <input
                      type="text"
                      placeholder="规则名称"
                      value={newRule.name}
                      onChange={(e) => setNewRule(prev => ({ ...prev, name: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded text-sm"
                    />
                    <textarea
                      placeholder="规则描述"
                      value={newRule.description}
                      onChange={(e) => setNewRule(prev => ({ ...prev, description: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded text-sm"
                      rows={2}
                    />
                    
                    <div className="grid grid-cols-2 gap-3">
                      <select
                        value={newRule.condition}
                        onChange={(e) => setNewRule(prev => ({ ...prev, condition: e.target.value as AlertRuleCondition }))}
                        className="px-3 py-2 border border-slate-300 rounded text-sm"
                      >
                        {Object.entries(conditionLabels).map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                      
                      {(newRule.condition === 'stock_below' || newRule.condition === 'stock_above' || newRule.condition === 'price_change') && (
                        <input
                          type="number"
                          placeholder="阈值"
                          value={newRule.parameters?.threshold || ''}
                          onChange={(e) => setNewRule(prev => ({ 
                            ...prev, 
                            parameters: { ...prev.parameters, threshold: Number(e.target.value) }
                          }))}
                          className="px-3 py-2 border border-slate-300 rounded text-sm"
                        />
                      )}
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={handleCreateRule}
                        className="px-3 py-1 bg-green-600 text-white text-sm rounded hover:bg-green-700"
                      >
                        保存
                      </button>
                      <button
                        onClick={() => setIsCreatingRule(false)}
                        className="px-3 py-1 bg-slate-600 text-white text-sm rounded hover:bg-slate-700"
                      >
                        取消
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Existing Rules */}
              <div className="space-y-3">
                {(alertConfig.customRules || []).map(rule => (
                  <div key={rule.id} className="border border-slate-200 rounded-lg p-4">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-3">
                        <h4 className="font-medium text-slate-800">{rule.name}</h4>
                        <span className={`px-2 py-1 text-xs rounded-full ${
                          rule.enabled ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {rule.enabled ? '启用' : '禁用'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleToggleRule(rule.id)}
                          className={`px-3 py-1 text-xs rounded ${
                            rule.enabled 
                              ? 'bg-yellow-600 text-white hover:bg-yellow-700' 
                              : 'bg-green-600 text-white hover:bg-green-700'
                          }`}
                        >
                          {rule.enabled ? '禁用' : '启用'}
                        </button>
                        <button
                          onClick={() => handleDeleteRule(rule.id)}
                          className="px-3 py-1 bg-red-600 text-white text-xs rounded hover:bg-red-700"
                        >
                          删除
                        </button>
                      </div>
                    </div>
                    <p className="text-sm text-slate-600 mb-2">{rule.description}</p>
                    <div className="text-xs text-slate-500">
                      条件: {conditionLabels[rule.condition]}
                      {rule.parameters?.threshold && ` ${rule.parameters.threshold}`}
                      {rule.parameters?.storeIds?.length && ` (${rule.parameters.storeIds.length} 店铺)`}
                    </div>
                  </div>
                ))}
                {(!alertConfig.customRules || alertConfig.customRules.length === 0) && !isCreatingRule && (
                  <div className="text-center py-8 text-slate-500">
                    暂无自定义规则
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default AlertConfiguration;
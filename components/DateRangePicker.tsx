import React, { useState, useRef, useEffect } from 'react';

export interface DateRange {
  startDate: Date | null;
  endDate: Date | null;
}

interface DateRangePickerProps {
  value: DateRange;
  onChange: (dateRange: DateRange) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  minDate?: Date;
  maxDate?: Date;
  presets?: DateRangePreset[];
  showTime?: boolean;
  clearable?: boolean;
}

export interface DateRangePreset {
  label: string;
  value: DateRange;
  description?: string;
}

const DateRangePicker: React.FC<DateRangePickerProps> = ({
  value,
  onChange,
  placeholder = '选择日期范围',
  className = '',
  disabled = false,
  minDate,
  maxDate,
  presets = [],
  showTime = false,
  clearable = true
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [currentMonth, setCurrentMonth] = useState(() => value.startDate || new Date());
  const [selectingStart, setSelectingStart] = useState(true);
  const [tempRange, setTempRange] = useState<DateRange>(value);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Default presets
  const defaultPresets: DateRangePreset[] = [
    {
      label: '今天',
      value: {
        startDate: new Date(),
        endDate: new Date()
      }
    },
    {
      label: '昨天',
      value: {
        startDate: (() => {
          const date = new Date();
          date.setDate(date.getDate() - 1);
          return date;
        })(),
        endDate: (() => {
          const date = new Date();
          date.setDate(date.getDate() - 1);
          return date;
        })()
      }
    },
    {
      label: '最近7天',
      value: {
        startDate: (() => {
          const date = new Date();
          date.setDate(date.getDate() - 6);
          return date;
        })(),
        endDate: new Date()
      }
    },
    {
      label: '最近30天',
      value: {
        startDate: (() => {
          const date = new Date();
          date.setDate(date.getDate() - 29);
          return date;
        })(),
        endDate: new Date()
      }
    },
    {
      label: '本月',
      value: {
        startDate: (() => {
          const date = new Date();
          date.setDate(1);
          return date;
        })(),
        endDate: new Date()
      }
    },
    {
      label: '上月',
      value: {
        startDate: (() => {
          const date = new Date();
          date.setMonth(date.getMonth() - 1, 1);
          return date;
        })(),
        endDate: (() => {
          const date = new Date();
          date.setDate(0);
          return date;
        })()
      }
    }
  ];

  const allPresets = [...defaultPresets, ...presets];

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setTempRange(value);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [value]);

  // Format date for display
  const formatDate = (date: Date | null, includeTime: boolean = false): string => {
    if (!date) return '';
    
    const options: Intl.DateTimeFormatOptions = {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    };

    if (includeTime) {
      options.hour = '2-digit';
      options.minute = '2-digit';
    }

    return date.toLocaleDateString('zh-CN', options);
  };

  // Get display text
  const getDisplayText = (): string => {
    if (!value.startDate && !value.endDate) return placeholder;
    if (value.startDate && !value.endDate) return formatDate(value.startDate, showTime);
    if (!value.startDate && value.endDate) return formatDate(value.endDate, showTime);
    if (value.startDate && value.endDate) {
      return `${formatDate(value.startDate, showTime)} - ${formatDate(value.endDate, showTime)}`;
    }
    return placeholder;
  };

  // Get calendar days for a month
  const getCalendarDays = (month: Date) => {
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    
    const firstDay = new Date(year, monthIndex, 1);
    const lastDay = new Date(year, monthIndex + 1, 0);
    const startDate = new Date(firstDay);
    startDate.setDate(startDate.getDate() - firstDay.getDay()); // Start from Sunday
    
    const days: Date[] = [];
    const endDate = new Date(lastDay);
    endDate.setDate(endDate.getDate() + (6 - lastDay.getDay())); // End on Saturday
    
    const current = new Date(startDate);
    while (current <= endDate) {
      days.push(new Date(current));
      current.setDate(current.getDate() + 1);
    }
    
    return days;
  };

  // Check if date is in range
  const isDateInRange = (date: Date): boolean => {
    const { startDate, endDate } = tempRange;
    if (!startDate || !endDate) return false;
    
    const dateTime = date.getTime();
    return dateTime >= startDate.getTime() && dateTime <= endDate.getTime();
  };

  // Check if date is selected
  const isDateSelected = (date: Date): boolean => {
    const { startDate, endDate } = tempRange;
    if (!startDate && !endDate) return false;
    
    const dateTime = date.getTime();
    return (startDate && dateTime === startDate.getTime()) || 
           (endDate && dateTime === endDate.getTime());
  };

  // Check if date is disabled
  const isDateDisabled = (date: Date): boolean => {
    if (minDate && date < minDate) return true;
    if (maxDate && date > maxDate) return true;
    return false;
  };

  // Handle date click
  const handleDateClick = (date: Date) => {
    if (isDateDisabled(date)) return;

    if (selectingStart) {
      setTempRange({ startDate: date, endDate: null });
      setSelectingStart(false);
    } else {
      const newRange: DateRange = {
        startDate: tempRange.startDate,
        endDate: date
      };

      // Ensure start date is before end date
      if (tempRange.startDate && date < tempRange.startDate) {
        newRange.startDate = date;
        newRange.endDate = tempRange.startDate;
      }

      setTempRange(newRange);
      setSelectingStart(true);
    }
  };

  // Handle preset click
  const handlePresetClick = (preset: DateRangePreset) => {
    setTempRange(preset.value);
    onChange(preset.value);
    setIsOpen(false);
    setSelectingStart(true);
  };

  // Handle apply
  const handleApply = () => {
    onChange(tempRange);
    setIsOpen(false);
    setSelectingStart(true);
  };

  // Handle clear
  const handleClear = () => {
    const clearedRange = { startDate: null, endDate: null };
    setTempRange(clearedRange);
    onChange(clearedRange);
    setIsOpen(false);
    setSelectingStart(true);
  };

  // Navigate calendar
  const navigateMonth = (direction: 'prev' | 'next') => {
    const newMonth = new Date(currentMonth);
    newMonth.setMonth(currentMonth.getMonth() + (direction === 'next' ? 1 : -1));
    setCurrentMonth(newMonth);
  };

  const calendarDays = getCalendarDays(currentMonth);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Input */}
      <div
        ref={inputRef}
        className={`flex items-center justify-between w-full px-3 py-2 text-sm border rounded-md cursor-pointer transition-colors ${
          disabled 
            ? 'bg-gray-100 border-gray-200 cursor-not-allowed text-gray-500' 
            : isOpen
            ? 'border-blue-500 ring-2 ring-blue-200'
            : 'border-gray-300 hover:border-gray-400'
        } ${(value.startDate || value.endDate) ? 'text-gray-900' : 'text-gray-500'}`}
        onClick={() => !disabled && setIsOpen(!isOpen)}
      >
        <span className="flex-1 truncate">{getDisplayText()}</span>
        <div className="flex items-center gap-1 ml-2">
          {clearable && (value.startDate || value.endDate) && !disabled && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleClear();
              }}
              className="text-gray-400 hover:text-gray-600 p-1 rounded"
            >
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
          <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        </div>
      </div>

      {/* Dropdown */}
      {isOpen && (
        <div className="absolute top-full left-0 mt-1 z-50 bg-white border border-gray-200 rounded-lg shadow-lg min-w-[320px]">
          <div className="flex">
            {/* Presets */}
            {allPresets.length > 0 && (
              <div className="border-r border-gray-200 p-3 w-40">
                <div className="text-xs font-medium text-gray-500 mb-2">快捷选择</div>
                <div className="space-y-1">
                  {allPresets.map((preset, index) => (
                    <button
                      key={index}
                      onClick={() => handlePresetClick(preset)}
                      className="w-full text-left px-2 py-1.5 text-xs rounded hover:bg-gray-100 transition-colors"
                      title={preset.description}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Calendar */}
            <div className="p-3 flex-1">
              {/* Calendar Header */}
              <div className="flex items-center justify-between mb-3">
                <button
                  onClick={() => navigateMonth('prev')}
                  className="p-1 hover:bg-gray-100 rounded transition-colors"
                >
                  <svg className="w-4 h-4 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                
                <div className="font-medium text-gray-800">
                  {currentMonth.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long' })}
                </div>
                
                <button
                  onClick={() => navigateMonth('next')}
                  className="p-1 hover:bg-gray-100 rounded transition-colors"
                >
                  <svg className="w-4 h-4 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>

              {/* Weekday Headers */}
              <div className="grid grid-cols-7 gap-1 mb-2">
                {['日', '一', '二', '三', '四', '五', '六'].map((day) => (
                  <div key={day} className="text-xs font-medium text-gray-500 text-center py-1">
                    {day}
                  </div>
                ))}
              </div>

              {/* Calendar Grid */}
              <div className="grid grid-cols-7 gap-1">
                {calendarDays.map((date, index) => {
                  const isCurrentMonth = date.getMonth() === currentMonth.getMonth();
                  const isSelected = isDateSelected(date);
                  const isInRange = isDateInRange(date);
                  const isDisabled = isDateDisabled(date);
                  const isToday = date.toDateString() === new Date().toDateString();

                  return (
                    <button
                      key={index}
                      onClick={() => handleDateClick(date)}
                      disabled={isDisabled}
                      className={`
                        w-8 h-8 text-xs rounded transition-all duration-150
                        ${isCurrentMonth ? 'text-gray-900' : 'text-gray-400'}
                        ${isSelected 
                          ? 'bg-blue-600 text-white font-medium' 
                          : isInRange 
                          ? 'bg-blue-100 text-blue-800' 
                          : isToday 
                          ? 'bg-gray-100 font-medium' 
                          : 'hover:bg-gray-100'
                        }
                        ${isDisabled ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'}
                      `}
                    >
                      {date.getDate()}
                    </button>
                  );
                })}
              </div>

              {/* Status */}
              <div className="mt-3 text-xs text-gray-600">
                {selectingStart ? '选择开始日期' : '选择结束日期'}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="border-t border-gray-200 p-3 flex items-center justify-between">
            <div className="text-xs text-gray-500">
              {tempRange.startDate && tempRange.endDate && (
                <>
                  已选择 {Math.ceil((tempRange.endDate.getTime() - tempRange.startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1} 天
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setIsOpen(false);
                  setTempRange(value);
                  setSelectingStart(true);
                }}
                className="px-3 py-1 text-xs text-gray-600 hover:text-gray-800"
              >
                取消
              </button>
              <button
                onClick={handleApply}
                disabled={!tempRange.startDate && !tempRange.endDate}
                className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                确定
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DateRangePicker;
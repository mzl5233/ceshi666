import React, { useState, useEffect, useRef, useCallback } from 'react';

export interface PriceRange {
  min: number;
  max: number;
}

interface PriceRangeSliderProps {
  min: number;
  max: number;
  value: PriceRange;
  onChange: (value: PriceRange) => void;
  step?: number;
  className?: string;
  formatValue?: (value: number) => string;
  disabled?: boolean;
  showHistogram?: boolean;
  histogramData?: number[];
}

const PriceRangeSlider: React.FC<PriceRangeSliderProps> = ({
  min,
  max,
  value,
  onChange,
  step = 1,
  className = '',
  formatValue = (val) => `¥${val.toFixed(2)}`,
  disabled = false,
  showHistogram = false,
  histogramData = []
}) => {
  const sliderRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState<'min' | 'max' | null>(null);
  const [localValue, setLocalValue] = useState(value);
  
  // Update local value when props change
  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  // Calculate percentage positions
  const getPercentage = useCallback((val: number) => {
    const range = max - min;
    return range > 0 ? Math.max(0, Math.min(100, ((val - min) / range) * 100)) : 0;
  }, [min, max]);

  // Calculate value from percentage
  const getValueFromPercentage = useCallback((percentage: number) => {
    const range = max - min;
    const rawValue = min + (range * percentage / 100);
    return Math.round(rawValue / step) * step;
  }, [min, max, step]);

  // Get position from mouse event
  const getPositionFromEvent = useCallback((e: MouseEvent | TouchEvent) => {
    if (!sliderRef.current) return 0;
    
    const rect = sliderRef.current.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const position = ((clientX - rect.left) / rect.width) * 100;
    return Math.max(0, Math.min(100, position));
  }, []);

  // Handle drag start
  const handleMouseDown = useCallback((type: 'min' | 'max') => (e: React.MouseEvent) => {
    if (disabled) return;
    
    e.preventDefault();
    setIsDragging(type);
    
    const handleMouseMove = (e: MouseEvent) => {
      const percentage = getPositionFromEvent(e);
      const newValue = getValueFromPercentage(percentage);
      
      setLocalValue(prev => {
        const updated = { ...prev };
        
        if (type === 'min') {
          updated.min = Math.min(newValue, updated.max - step);
        } else {
          updated.max = Math.max(newValue, updated.min + step);
        }
        
        // Ensure values are within bounds
        updated.min = Math.max(min, Math.min(updated.min, max));
        updated.max = Math.max(min, Math.min(updated.max, max));
        
        return updated;
      });
    };
    
    const handleMouseUp = () => {
      setIsDragging(null);
      onChange(localValue);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleMouseUp);
    };
    
    const handleTouchMove = (e: TouchEvent) => {
      handleMouseMove(e as any);
    };
    
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('touchmove', handleTouchMove);
    document.addEventListener('touchend', handleMouseUp);
  }, [disabled, getPositionFromEvent, getValueFromPercentage, step, min, max, onChange, localValue]);

  // Handle track click
  const handleTrackClick = useCallback((e: React.MouseEvent) => {
    if (disabled || isDragging) return;
    
    const percentage = getPositionFromEvent(e.nativeEvent);
    const newValue = getValueFromPercentage(percentage);
    
    // Determine which handle is closer
    const minDistance = Math.abs(newValue - localValue.min);
    const maxDistance = Math.abs(newValue - localValue.max);
    
    setLocalValue(prev => {
      const updated = { ...prev };
      
      if (minDistance < maxDistance) {
        updated.min = Math.min(newValue, updated.max - step);
      } else {
        updated.max = Math.max(newValue, updated.min + step);
      }
      
      // Ensure values are within bounds
      updated.min = Math.max(min, Math.min(updated.min, max));
      updated.max = Math.max(min, Math.min(updated.max, max));
      
      return updated;
    });
    
    setTimeout(() => onChange(localValue), 0);
  }, [disabled, isDragging, getPositionFromEvent, getValueFromPercentage, localValue, step, min, max, onChange]);

  // Handle input changes
  const handleInputChange = useCallback((type: 'min' | 'max', inputValue: string) => {
    const numValue = parseFloat(inputValue) || (type === 'min' ? min : max);
    
    setLocalValue(prev => {
      const updated = { ...prev };
      
      if (type === 'min') {
        updated.min = Math.max(min, Math.min(numValue, updated.max - step));
      } else {
        updated.max = Math.max(updated.min + step, Math.min(numValue, max));
      }
      
      return updated;
    });
  }, [min, max, step]);

  // Handle input blur
  const handleInputBlur = useCallback(() => {
    onChange(localValue);
  }, [localValue, onChange]);

  // Calculate positions for rendering
  const minPercentage = getPercentage(localValue.min);
  const maxPercentage = getPercentage(localValue.max);

  return (
    <div className={`space-y-3 ${className}`}>
      {/* Histogram */}
      {showHistogram && histogramData.length > 0 && (
        <div className="relative h-12 bg-gray-100 rounded">
          <div className="flex h-full items-end justify-between px-1">
            {histogramData.map((count, index) => {
              const maxCount = Math.max(...histogramData);
              const height = maxCount > 0 ? (count / maxCount) * 100 : 0;
              const bucketMin = min + (index * (max - min)) / histogramData.length;
              const bucketMax = min + ((index + 1) * (max - min)) / histogramData.length;
              const isInRange = bucketMax >= localValue.min && bucketMin <= localValue.max;
              
              return (
                <div
                  key={index}
                  className={`flex-1 mx-0.5 rounded-t transition-colors ${
                    isInRange ? 'bg-blue-500' : 'bg-gray-300'
                  }`}
                  style={{ height: `${height}%` }}
                  title={`${formatValue(bucketMin)} - ${formatValue(bucketMax)}: ${count} 个商品`}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Slider Track */}
      <div className="relative">
        <div
          ref={sliderRef}
          onClick={handleTrackClick}
          className={`relative h-2 bg-gray-200 rounded-full cursor-pointer ${
            disabled ? 'opacity-50 cursor-not-allowed' : ''
          }`}
        >
          {/* Active range */}
          <div
            className="absolute h-full bg-blue-500 rounded-full"
            style={{
              left: `${minPercentage}%`,
              width: `${maxPercentage - minPercentage}%`
            }}
          />
          
          {/* Min handle */}
          <div
            className={`absolute w-5 h-5 bg-white border-2 border-blue-500 rounded-full cursor-grab transform -translate-x-1/2 -translate-y-1/2 top-1/2 shadow-md transition-all ${
              isDragging === 'min' ? 'cursor-grabbing scale-110 shadow-lg' : 'hover:scale-105'
            } ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}
            style={{ left: `${minPercentage}%` }}
            onMouseDown={handleMouseDown('min')}
            onTouchStart={handleMouseDown('min')}
          >
            <div className="absolute -top-8 left-1/2 transform -translate-x-1/2 bg-gray-800 text-white px-2 py-1 rounded text-xs whitespace-nowrap opacity-0 hover:opacity-100 transition-opacity">
              {formatValue(localValue.min)}
            </div>
          </div>
          
          {/* Max handle */}
          <div
            className={`absolute w-5 h-5 bg-white border-2 border-blue-500 rounded-full cursor-grab transform -translate-x-1/2 -translate-y-1/2 top-1/2 shadow-md transition-all ${
              isDragging === 'max' ? 'cursor-grabbing scale-110 shadow-lg' : 'hover:scale-105'
            } ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}
            style={{ left: `${maxPercentage}%` }}
            onMouseDown={handleMouseDown('max')}
            onTouchStart={handleMouseDown('max')}
          >
            <div className="absolute -top-8 left-1/2 transform -translate-x-1/2 bg-gray-800 text-white px-2 py-1 rounded text-xs whitespace-nowrap opacity-0 hover:opacity-100 transition-opacity">
              {formatValue(localValue.max)}
            </div>
          </div>
        </div>
        
        {/* Range labels */}
        <div className="flex justify-between text-xs text-gray-500 mt-2">
          <span>{formatValue(min)}</span>
          <span>{formatValue(max)}</span>
        </div>
      </div>

      {/* Input fields */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            最低价格
          </label>
          <input
            type="number"
            min={min}
            max={localValue.max - step}
            step={step}
            value={localValue.min}
            onChange={(e) => handleInputChange('min', e.target.value)}
            onBlur={handleInputBlur}
            disabled={disabled}
            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            最高价格
          </label>
          <input
            type="number"
            min={localValue.min + step}
            max={max}
            step={step}
            value={localValue.max}
            onChange={(e) => handleInputChange('max', e.target.value)}
            onBlur={handleInputBlur}
            disabled={disabled}
            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
          />
        </div>
      </div>

      {/* Current range display */}
      <div className="bg-blue-50 rounded-lg p-3">
        <div className="text-sm text-blue-800">
          <span className="font-medium">选择范围:</span> {formatValue(localValue.min)} - {formatValue(localValue.max)}
        </div>
        {showHistogram && histogramData.length > 0 && (
          <div className="text-xs text-blue-600 mt-1">
            约 {histogramData.reduce((sum, count, index) => {
              const bucketMin = min + (index * (max - min)) / histogramData.length;
              const bucketMax = min + ((index + 1) * (max - min)) / histogramData.length;
              const isInRange = bucketMax >= localValue.min && bucketMin <= localValue.max;
              return sum + (isInRange ? count : 0);
            }, 0)} 个商品在此价格范围内
          </div>
        )}
      </div>
    </div>
  );
};

export default PriceRangeSlider;
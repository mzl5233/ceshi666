import React from 'react';

/**
 * InfoCard组件 - 用于显示基础信息和预算信息
 * 
 * 功能：
 * - 显示标题和键值对数据
 * - 支持网格布局显示多个信息项
 * - 统一的样式和间距
 */
interface InfoCardProps {
  title: string;
  data: Record<string, string | number>;
}

const InfoCard: React.FC<InfoCardProps> = ({ title, data }) => {
  return (
    <div className="bg-white p-6 rounded-lg shadow-sm">
      <h3 className="text-lg font-semibold text-gray-800 border-b pb-3 mb-4">{title}</h3>
      <div className="grid grid-cols-2 gap-x-8 gap-y-4">
        {Object.entries(data).map(([key, value]) => (
          <div key={key} className="text-sm">
            <span className="text-gray-500 w-28 inline-block">{key}:</span>
            <span className="text-gray-800 font-medium">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default InfoCard;

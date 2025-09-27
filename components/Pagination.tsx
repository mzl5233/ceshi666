import React from 'react';

/**
 * Pagination组件 - 用于分页显示
 * 
 * 功能：
 * - 显示当前页码和总页数
 * - 提供上一页/下一页按钮
 * - 支持直接跳转到指定页面
 * - 显示每页条数信息
 */

interface PaginationProps {
  currentPage: number;
  totalItems: number;
  itemsPerPage: number;
  onPageChange: (page: number) => void;
}

const Pagination: React.FC<PaginationProps> = ({ 
  currentPage, 
  totalItems, 
  itemsPerPage, 
  onPageChange 
}) => {
  const totalPages = Math.ceil(totalItems / itemsPerPage);
  const startItem = (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(currentPage * itemsPerPage, totalItems);

  /**
   * 生成页码按钮数组 - 支持大量页数的显示
   */
  const getPageNumbers = () => {
    const pages = [];
    const maxVisiblePages = 10; // 增加可见页数
    const sidePages = 2; // 当前页两侧显示的页数
    
    if (totalPages <= maxVisiblePages) {
      // 如果总页数少于等于最大显示页数，显示所有页码
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      // 复杂分页逻辑 - 优化为支持更多页数
      const startPage = Math.max(1, currentPage - sidePages);
      const endPage = Math.min(totalPages, currentPage + sidePages);
      
      // 始终显示第一页
      if (startPage > 1) {
        pages.push(1);
        if (startPage > 2) {
          pages.push('...');
        }
      }
      
      // 显示当前页周围的页码
      for (let i = startPage; i <= endPage; i++) {
        pages.push(i);
      }
      
      // 始终显示最后一页
      if (endPage < totalPages) {
        if (endPage < totalPages - 1) {
          pages.push('...');
        }
        pages.push(totalPages);
      }
    }
    
    return pages;
  };

  if (totalPages <= 1) {
    return null; // 只有一页时不显示分页
  }

  return (
    <div className="flex items-center justify-between mt-4">
      <div className="flex items-center space-x-2">
        <button
          onClick={() => onPageChange(1)}
          disabled={currentPage === 1}
          className="px-3 py-1 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          全选
        </button>
        <button
          onClick={() => onPageChange(currentPage)}
          className="px-3 py-1 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
        >
          反选
        </button>
        <span className="text-sm text-gray-700">
          {totalItems}条
        </span>
      </div>

      <div className="flex items-center space-x-1">
        <button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          className="px-3 py-1 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          &lt;
        </button>
        
        {getPageNumbers().map((page, index) => (
          <React.Fragment key={index}>
            {page === '...' ? (
              <span className="px-3 py-1 text-sm text-gray-500">...</span>
            ) : (
              <button
                onClick={() => onPageChange(page as number)}
                className={`px-3 py-1 text-sm font-medium rounded-md ${
                  currentPage === page
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-700 bg-white border border-gray-300 hover:bg-gray-50'
                }`}
              >
                {page}
              </button>
            )}
          </React.Fragment>
        ))}
        
        <button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          className="px-3 py-1 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          &gt;
        </button>
      </div>

      <div className="flex items-center space-x-2">
        <span className="text-sm text-gray-700">
          前往
        </span>
        <input
          type="number"
          min="1"
          max={totalPages}
          value={currentPage}
          onChange={(e) => {
            const page = parseInt(e.target.value);
            if (page >= 1 && page <= totalPages) {
              onPageChange(page);
            }
          }}
          className="w-12 px-2 py-1 text-sm border border-gray-300 rounded-md text-center"
        />
        <span className="text-sm text-gray-700">
          页
        </span>
        <span className="text-sm text-gray-700">
          {itemsPerPage}条/页
        </span>
      </div>
    </div>
  );
};

export default Pagination;

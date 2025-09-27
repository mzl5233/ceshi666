import React, { useState, useMemo, useCallback } from 'react';
import ChevronDownIcon from './icons/ChevronDownIcon';

export interface CategoryNode {
  id: string;
  name: string;
  parentId?: string;
  children?: CategoryNode[];
  productCount?: number;
  level: number;
}

interface CategoryFilterTreeProps {
  categories: CategoryNode[];
  selectedCategories: string[];
  onSelectionChange: (selectedIds: string[]) => void;
  searchTerm?: string;
  showProductCounts?: boolean;
  maxHeight?: number;
  className?: string;
  multiSelect?: boolean;
  expandAll?: boolean;
}

const CategoryFilterTree: React.FC<CategoryFilterTreeProps> = ({
  categories,
  selectedCategories,
  onSelectionChange,
  searchTerm = '',
  showProductCounts = true,
  maxHeight = 400,
  className = '',
  multiSelect = true,
  expandAll = false
}) => {
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const [localSearchTerm, setLocalSearchTerm] = useState('');

  // Build category tree from flat array
  const categoryTree = useMemo(() => {
    const nodeMap = new Map<string, CategoryNode>();
    const rootNodes: CategoryNode[] = [];

    // First pass: create all nodes
    categories.forEach(category => {
      nodeMap.set(category.id, { ...category, children: [] });
    });

    // Second pass: build tree structure
    categories.forEach(category => {
      const node = nodeMap.get(category.id)!;
      if (category.parentId && nodeMap.has(category.parentId)) {
        const parent = nodeMap.get(category.parentId)!;
        parent.children!.push(node);
      } else {
        rootNodes.push(node);
      }
    });

    return rootNodes;
  }, [categories]);

  // Filter categories based on search term
  const filteredTree = useMemo(() => {
    const searchFilter = searchTerm || localSearchTerm;
    if (!searchFilter.trim()) return categoryTree;

    const filterNodes = (nodes: CategoryNode[]): CategoryNode[] => {
      return nodes.reduce((filtered, node) => {
        const matchesSearch = node.name.toLowerCase().includes(searchFilter.toLowerCase());
        const filteredChildren = node.children ? filterNodes(node.children) : [];
        
        if (matchesSearch || filteredChildren.length > 0) {
          filtered.push({
            ...node,
            children: filteredChildren
          });
        }
        
        return filtered;
      }, [] as CategoryNode[]);
    };

    return filterNodes(categoryTree);
  }, [categoryTree, searchTerm, localSearchTerm]);

  // Initialize expanded nodes
  React.useEffect(() => {
    if (expandAll) {
      const allIds = new Set<string>();
      const collectIds = (nodes: CategoryNode[]) => {
        nodes.forEach(node => {
          allIds.add(node.id);
          if (node.children) {
            collectIds(node.children);
          }
        });
      };
      collectIds(categoryTree);
      setExpandedNodes(allIds);
    }
  }, [expandAll, categoryTree]);

  // Toggle node expansion
  const toggleExpansion = useCallback((nodeId: string) => {
    setExpandedNodes(prev => {
      const newSet = new Set(prev);
      if (newSet.has(nodeId)) {
        newSet.delete(nodeId);
      } else {
        newSet.add(nodeId);
      }
      return newSet;
    });
  }, []);

  // Handle selection
  const handleSelection = useCallback((nodeId: string, isSelected: boolean) => {
    if (!multiSelect) {
      onSelectionChange(isSelected ? [nodeId] : []);
      return;
    }

    const newSelection = new Set(selectedCategories);
    
    if (isSelected) {
      newSelection.add(nodeId);
      
      // Auto-select children
      const selectChildren = (nodes: CategoryNode[]) => {
        nodes.forEach(node => {
          if (node.id === nodeId && node.children) {
            const addChildrenRecursively = (children: CategoryNode[]) => {
              children.forEach(child => {
                newSelection.add(child.id);
                if (child.children) {
                  addChildrenRecursively(child.children);
                }
              });
            };
            addChildrenRecursively(node.children);
          } else if (node.children) {
            selectChildren(node.children);
          }
        });
      };
      selectChildren(categoryTree);
    } else {
      newSelection.delete(nodeId);
      
      // Auto-deselect children
      const deselectChildren = (nodes: CategoryNode[]) => {
        nodes.forEach(node => {
          if (node.id === nodeId && node.children) {
            const removeChildrenRecursively = (children: CategoryNode[]) => {
              children.forEach(child => {
                newSelection.delete(child.id);
                if (child.children) {
                  removeChildrenRecursively(child.children);
                }
              });
            };
            removeChildrenRecursively(node.children);
          } else if (node.children) {
            deselectChildren(node.children);
          }
        });
      };
      deselectChildren(categoryTree);
    }

    onSelectionChange(Array.from(newSelection));
  }, [multiSelect, selectedCategories, onSelectionChange, categoryTree]);

  // Check if node has selected children
  const hasSelectedChildren = useCallback((node: CategoryNode): boolean => {
    if (!node.children) return false;
    
    const hasSelected = (children: CategoryNode[]): boolean => {
      return children.some(child => 
        selectedCategories.includes(child.id) || 
        (child.children && hasSelected(child.children))
      );
    };
    
    return hasSelected(node.children);
  }, [selectedCategories]);

  // Get selection state for a node
  const getSelectionState = useCallback((node: CategoryNode): 'none' | 'partial' | 'full' => {
    const isSelected = selectedCategories.includes(node.id);
    const hasChildrenSelected = hasSelectedChildren(node);
    
    if (isSelected) return 'full';
    if (hasChildrenSelected) return 'partial';
    return 'none';
  }, [selectedCategories, hasSelectedChildren]);

  // Render a single category node
  const renderNode = useCallback((node: CategoryNode, depth: number = 0): React.ReactNode => {
    const isExpanded = expandedNodes.has(node.id);
    const hasChildren = node.children && node.children.length > 0;
    const selectionState = getSelectionState(node);
    const isSelected = selectionState === 'full';
    const isPartiallySelected = selectionState === 'partial';

    return (
      <div key={node.id} className="select-none">
        <div
          className={`flex items-center gap-2 py-1.5 px-2 rounded-md hover:bg-gray-100 cursor-pointer transition-colors ${
            isSelected ? 'bg-blue-50' : isPartiallySelected ? 'bg-blue-25' : ''
          }`}
          style={{ paddingLeft: `${depth * 20 + 8}px` }}
        >
          {/* Expand/Collapse Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (hasChildren) toggleExpansion(node.id);
            }}
            className={`w-4 h-4 flex items-center justify-center transition-transform ${
              hasChildren ? 'hover:bg-gray-200 rounded' : 'invisible'
            }`}
          >
            {hasChildren && (
              <ChevronDownIcon 
                className={`w-3 h-3 text-gray-500 transition-transform ${
                  isExpanded ? 'rotate-0' : '-rotate-90'
                }`}
              />
            )}
          </button>

          {/* Checkbox */}
          <div className="relative">
            <input
              type="checkbox"
              checked={isSelected}
              onChange={(e) => handleSelection(node.id, e.target.checked)}
              className={`rounded border-gray-300 text-blue-600 focus:ring-blue-500 ${
                isPartiallySelected ? 'bg-blue-100 border-blue-300' : ''
              }`}
            />
            {isPartiallySelected && !isSelected && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-2 h-2 bg-blue-600 rounded-sm"></div>
              </div>
            )}
          </div>

          {/* Node Label */}
          <div 
            className="flex-1 flex items-center justify-between"
            onClick={() => handleSelection(node.id, !isSelected)}
          >
            <span className={`text-sm ${
              isSelected ? 'font-medium text-blue-700' : 'text-gray-700'
            }`}>
              {node.name}
            </span>
            
            {showProductCounts && node.productCount !== undefined && (
              <span className={`text-xs px-2 py-0.5 rounded-full ${
                isSelected 
                  ? 'bg-blue-200 text-blue-800' 
                  : 'bg-gray-200 text-gray-600'
              }`}>
                {node.productCount}
              </span>
            )}
          </div>
        </div>

        {/* Children */}
        {hasChildren && isExpanded && (
          <div className="ml-2">
            {node.children!.map(child => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  }, [expandedNodes, toggleExpansion, handleSelection, getSelectionState, showProductCounts]);

  // Get selected categories info
  const selectedCategoriesInfo = useMemo(() => {
    const selectedNodes = categories.filter(cat => selectedCategories.includes(cat.id));
    const totalProducts = selectedNodes.reduce((sum, cat) => sum + (cat.productCount || 0), 0);
    return { count: selectedCategories.length, totalProducts };
  }, [selectedCategories, categories]);

  return (
    <div className={`bg-white border border-gray-200 rounded-lg ${className}`}>
      {/* Header */}
      <div className="p-4 border-b border-gray-200">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-medium text-gray-800">分类筛选</h3>
          <div className="flex items-center gap-2">
            {selectedCategoriesInfo.count > 0 && (
              <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded-full">
                {selectedCategoriesInfo.count} 个分类
                {showProductCounts && ` (${selectedCategoriesInfo.totalProducts} 商品)`}
              </span>
            )}
            <button
              onClick={() => onSelectionChange([])}
              className="text-xs text-gray-500 hover:text-gray-700"
              disabled={selectedCategories.length === 0}
            >
              清除选择
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <input
            type="text"
            placeholder="搜索分类..."
            value={localSearchTerm}
            onChange={(e) => setLocalSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
          <div className="absolute left-2.5 top-2.5">
            <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          {localSearchTerm && (
            <button
              onClick={() => setLocalSearchTerm('')}
              className="absolute right-2.5 top-2.5 text-gray-400 hover:text-gray-600"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>

        {/* Quick Actions */}
        <div className="flex items-center gap-3 mt-3 text-xs">
          <button
            onClick={() => {
              const allIds = categories.map(cat => cat.id);
              setExpandedNodes(new Set(allIds));
            }}
            className="text-blue-600 hover:text-blue-800"
          >
            全部展开
          </button>
          <button
            onClick={() => setExpandedNodes(new Set())}
            className="text-blue-600 hover:text-blue-800"
          >
            全部收起
          </button>
          {multiSelect && (
            <>
              <button
                onClick={() => onSelectionChange(categories.map(cat => cat.id))}
                className="text-blue-600 hover:text-blue-800"
              >
                全选
              </button>
              <button
                onClick={() => onSelectionChange([])}
                className="text-blue-600 hover:text-blue-800"
              >
                取消全选
              </button>
            </>
          )}
        </div>
      </div>

      {/* Tree */}
      <div 
        className="p-2 overflow-y-auto"
        style={{ maxHeight: `${maxHeight}px` }}
      >
        {filteredTree.length === 0 ? (
          <div className="py-8 text-center text-gray-500 text-sm">
            {(searchTerm || localSearchTerm) ? '未找到匹配的分类' : '暂无分类数据'}
          </div>
        ) : (
          <div className="space-y-0.5">
            {filteredTree.map(node => renderNode(node))}
          </div>
        )}
      </div>

      {/* Footer */}
      {selectedCategories.length > 0 && (
        <div className="p-3 border-t border-gray-200 bg-gray-50">
          <div className="flex items-center justify-between text-xs text-gray-600">
            <span>
              已选择 {selectedCategoriesInfo.count} 个分类
              {showProductCounts && ` (包含 ${selectedCategoriesInfo.totalProducts} 个商品)`}
            </span>
            <button
              onClick={() => onSelectionChange([])}
              className="text-red-600 hover:text-red-800 font-medium"
            >
              清除所有选择
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default CategoryFilterTree;
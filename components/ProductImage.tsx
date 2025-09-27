import React, { useState, useRef, useEffect, memo } from 'react';
import { useProductImage } from '../hooks/useProductImage';

export interface ProductImageProps {
  product?: {
    primary_image?: string;
    offer_id?: string;
    product_id?: number | string;
    name?: string;
  };
  storeId?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl' | 'custom';
  className?: string;
  alt?: string;
  fallbackSrc?: string;
  lazy?: boolean;
  rounded?: boolean;
  showLoader?: boolean;
  showRetry?: boolean;
  onImageLoad?: () => void;
  onImageError?: () => void;
  onClick?: () => void;
}

const sizeClasses = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8', 
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
  xl: 'w-24 h-24',
  xxl: 'w-32 h-32',
  custom: '' // 允许通过className自定义尺寸
};

const ProductImage: React.FC<ProductImageProps> = memo(({
  product,
  storeId,
  size = 'md',
  className = '',
  alt,
  fallbackSrc = '/placeholder-image.png',
  lazy = true,
  rounded = true,
  showLoader = true,
  showRetry = true,
  onImageLoad,
  onImageError,
  onClick
}) => {
  const [imageError, setImageError] = useState(false);
  const [isVisible, setIsVisible] = useState(!lazy);
  const [isImageLoaded, setIsImageLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  
  const {
    imageUrl,
    loading,
    error: hookError,
    loadImage
  } = useProductImage({
    product,
    storeId,
    enabled: isVisible
  });

  // 调试信息
  console.log('🖼️ ProductImage Debug:', {
    productId: product?.product_id,
    offerId: product?.offer_id,
    storeId,
    imageUrl,
    loading,
    error: hookError,
    isVisible,
    primaryImage: product?.primary_image
  });

  // Intersection Observer for lazy loading
  useEffect(() => {
    if (!lazy || isVisible) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1, rootMargin: '50px' }
    );

    if (containerRef.current) {
      observer.observe(containerRef.current);
    }

    return () => observer.disconnect();
  }, [lazy, isVisible]);

  // Handle image load
  const handleImageLoad = () => {
    setImageError(false);
    setIsImageLoaded(true);
    onImageLoad?.();
  };

  // Handle image error
  const handleImageError = () => {
    setImageError(true);
    setIsImageLoaded(false);
    onImageError?.();
  };

  // Retry loading
  const handleRetry = () => {
    setImageError(false);
    setIsImageLoaded(false);
    loadImage();
  };

  // Determine final image source
  const finalImageUrl = (imageError || hookError) ? fallbackSrc : imageUrl;
  const showPlaceholder = loading || (!imageUrl && !hookError && !imageError);
  const altText = alt || product?.name || '商品图片';
  const hasError = imageError || hookError;

  // Build classes
  const containerClasses = [
    sizeClasses[size],
    className,
    'relative overflow-hidden bg-slate-100 flex items-center justify-center',
    rounded ? 'rounded-md' : '',
    onClick ? 'cursor-pointer hover:shadow-md transition-shadow' : '',
    'border border-slate-200'
  ].filter(Boolean).join(' ');

  const imageClasses = [
    'w-full h-full object-cover transition-opacity duration-300',
    isImageLoaded ? 'opacity-100' : 'opacity-0'
  ].filter(Boolean).join(' ');

  return (
    <div 
      ref={containerRef}
      className={containerClasses}
      onClick={onClick}
      title={altText}
    >
      {/* Loading placeholder */}
      {showPlaceholder && showLoader && (
        <div className="absolute inset-0 bg-gradient-to-r from-slate-200 via-slate-300 to-slate-200 animate-pulse">
          <div className="flex items-center justify-center h-full">
            <div className="text-xs text-slate-400 text-center px-1">
              {loading ? (
                <div className="space-y-1">
                  <div className="animate-spin w-3 h-3 border border-slate-400 border-t-transparent rounded-full mx-auto"></div>
                  <div>加载中</div>
                </div>
              ) : (
                '暂无图片'
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main image */}
      {(isVisible && finalImageUrl) && (
        <>
          <img
            ref={imgRef}
            src={finalImageUrl}
            alt={altText}
            className={imageClasses}
            onLoad={handleImageLoad}
            onError={handleImageError}
            loading={lazy ? 'lazy' : 'eager'}
            draggable={false}
          />
          
          {/* Image overlay for loading state */}
          {loading && showLoader && (
            <div className="absolute inset-0 bg-white bg-opacity-75 flex items-center justify-center">
              <div className="animate-spin w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full"></div>
            </div>
          )}
        </>
      )}

      {/* Error state */}
      {hasError && showRetry && (
        <div className="absolute inset-0 bg-slate-50 flex items-center justify-center">
          <div className="text-center p-1">
            <div className="text-xs text-slate-400 mb-1">
              加载失败
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleRetry();
              }}
              className="text-xs text-blue-500 hover:text-blue-700 underline"
            >
              重试
            </button>
          </div>
        </div>
      )}

      {/* Simple error state without retry */}
      {hasError && !showRetry && (
        <div className="absolute inset-0 bg-slate-50 flex items-center justify-center">
          <div className="text-xs text-slate-400 text-center px-1">
            加载失败
          </div>
        </div>
      )}

      {/* Click indicator */}
      {onClick && (
        <div className="absolute inset-0 opacity-0 hover:opacity-100 transition-opacity bg-black bg-opacity-20 flex items-center justify-center">
          <div className="text-white text-xs font-medium">点击查看</div>
        </div>
      )}
    </div>
  );
});

ProductImage.displayName = 'ProductImage';

export default ProductImage;
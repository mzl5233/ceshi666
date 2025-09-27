import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { CustomerReview, ReviewStatus } from '../types';
import StarIcon from './icons/StarIcon';
import { useStore } from '../contexts/StoreContext';
import { getReviews, postReviewAnswer } from '../services/ozonApi';
import { mapApiReviewsToViewModel } from '../utils/mappers';
import usePersistentState from '../hooks/usePersistentState';

interface ReviewsListProps {
    forceRefresh: boolean;
}

const ReviewsList: React.FC<ReviewsListProps> = ({ forceRefresh }) => {
  const { selectedStore } = useStore();
  const [reviews, setReviews] = useState<CustomerReview[]>([]);
  const [activeFilter, setActiveFilter] = usePersistentState<ReviewStatus>('reviewsListActiveFilter', 'Unanswered');
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchReviews = useCallback(async (isForced: boolean) => {
      if (!selectedStore) {
          setReviews([]);
          setError("请选择一个店铺以查看评价。");
          return;
      }
      setIsLoading(true);
      setError(null);
      try {
          const statusMap: Record<ReviewStatus, 'ALL' | 'PROCESSED' | 'UNPROCESSED'> = {
              All: 'ALL',
              Answered: 'PROCESSED',
              Unanswered: 'UNPROCESSED'
          };
          const apiReviews = await getReviews(selectedStore, statusMap[activeFilter], isForced);
          const mappedReviews = mapApiReviewsToViewModel(apiReviews);
          setReviews(mappedReviews);
      } catch (err) {
          setError(err instanceof Error ? err.message : "获取评价列表失败。");
      } finally {
          setIsLoading(false);
      }
  }, [selectedStore, activeFilter]);

  useEffect(() => {
    fetchReviews(forceRefresh || !reviews.length);
  }, [fetchReviews, forceRefresh, selectedStore?.id, activeFilter]); // 使用selectedStore?.id确保店铺切换时触发刷新


  const filterLabels: Record<ReviewStatus, string> = {
    All: '全部',
    Answered: '已回复',
    Unanswered: '未回复',
  };

  const filteredReviews = useMemo(() => {
    if (activeFilter === 'All') return reviews;
    if (activeFilter === 'Answered') return reviews.filter(r => !!r.reply);
    return reviews.filter(r => !r.reply);
  }, [reviews, activeFilter]);
  
  const handleReplyChange = (id: string, text: string) => {
    setReplyTexts(prev => ({...prev, [id]: text}));
  };
  
  const handleReplySubmit = async (reviewId: string) => {
    if (!replyTexts[reviewId]?.trim() || !selectedStore) return;
    try {
        await postReviewAnswer(selectedStore, reviewId, replyTexts[reviewId]);
        // Optimistically update UI
        setReviews(reviews.map(r => r.id === reviewId ? {...r, reply: replyTexts[reviewId]} : r));
        setReplyTexts(prev => {
            const newReplies = {...prev};
            delete newReplies[reviewId];
            return newReplies;
        });
    } catch (err) {
        alert(`回复失败: ${err instanceof Error ? err.message : '未知错误'}`);
    }
  };

  const renderContent = () => {
    if (isLoading) {
      return <div className="text-center py-8 text-slate-500">正在加载评价...</div>;
    }
    if (error) {
      return <div className="text-center py-8 text-red-500">{error}</div>;
    }
    if (filteredReviews.length === 0) {
      return <p className="text-center text-slate-500 py-8">此筛选条件下没有找到评价。</p>;
    }
    return filteredReviews.map(review => (
        <div key={review.id} className="p-4 border border-slate-200 rounded-lg bg-slate-50">
            <div className="flex items-start gap-4">
                <img src={review.productImage} alt={review.productName} className="w-20 h-20 object-cover rounded-md" />
                <div className="flex-1">
                    <div className="flex justify-between items-start">
                        <div>
                            <p className="font-semibold text-slate-800">{review.productName}</p>
                            <div className="flex items-center mt-1">
                                {[...Array(5)].map((_, i) => (
                                    <StarIcon key={i} className={`w-4 h-4 ${i < review.rating ? 'text-yellow-400' : 'text-slate-300'}`} />
                                ))}
                                 <p className="ml-2 text-sm text-slate-600 font-medium">{review.customerName}</p>
                            </div>
                        </div>
                        <p className="text-xs text-slate-500">{review.date}</p>
                    </div>
                    <p className="mt-2 text-sm text-slate-700">{review.reviewText}</p>
                </div>
            </div>
            <div className="mt-3 pl-24">
                {review.reply ? (
                     <div className="bg-blue-50 p-3 rounded-md border border-blue-200">
                        <p className="text-sm font-semibold text-blue-800">您的回复:</p>
                        <p className="text-sm text-blue-700 mt-1">{review.reply}</p>
                    </div>
                ) : (
                     <div className="flex items-start gap-2">
                        <textarea 
                            value={replyTexts[review.id] || ''}
                            onChange={(e) => handleReplyChange(review.id, e.target.value)}
                            placeholder={`回复 ${review.customerName}...`}
                            className="w-full p-2 text-sm border-slate-300 rounded-md focus:ring-blue-500 focus:border-blue-500 transition"
                            rows={2}
                        />
                        <button
                            onClick={() => handleReplySubmit(review.id)}
                            className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 h-full"
                        >
                            回复
                        </button>
                    </div>
                )}
            </div>
        </div>
    ));
  };

  return (
    <div>
        <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-slate-800">客户评价</h3>
            <div className="flex items-center gap-2 rounded-lg bg-slate-100 p-1">
                {(['All', 'Answered', 'Unanswered'] as ReviewStatus[]).map(status => (
                    <button 
                        key={status}
                        onClick={() => setActiveFilter(status)}
                        className={`px-3 py-1 text-sm font-medium rounded-md transition-colors ${
                            activeFilter === status ? 'bg-white text-blue-600 shadow' : 'text-slate-600 hover:bg-slate-200'
                        }`}
                    >
                        {filterLabels[status]}
                    </button>
                ))}
            </div>
        </div>

        <div className="space-y-6">
            {renderContent()}
        </div>
    </div>
  );
};

export default ReviewsList;
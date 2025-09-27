import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { CustomerQuestion, QuestionStatus } from '../types';
import { useStore } from '../contexts/StoreContext';
import { getQuestions, postQuestionAnswer } from '../services/ozonApi';
import { mapApiQuestionsToViewModel } from '../utils/mappers';
import usePersistentState from '../hooks/usePersistentState';

interface QuestionsListProps {
    forceRefresh: boolean;
}

const QuestionsList: React.FC<QuestionsListProps> = ({ forceRefresh }) => {
  const { selectedStore } = useStore();
  const [questions, setQuestions] = useState<CustomerQuestion[]>([]);
  const [activeFilter, setActiveFilter] = usePersistentState<QuestionStatus>('questionsListActiveFilter', 'Unanswered');
  const [answerTexts, setAnswerTexts] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const fetchQuestions = useCallback(async (isForced: boolean) => {
    if (!selectedStore) {
        setQuestions([]);
        setError("请选择一个店铺以查看问题。");
        return;
    }
    setIsLoading(true);
    setError(null);
    try {
        const apiQuestions = await getQuestions(selectedStore, isForced);
        const mappedQuestions = mapApiQuestionsToViewModel(apiQuestions);
        setQuestions(mappedQuestions);
    } catch (err) {
        setError(err instanceof Error ? err.message : "获取问题列表失败。");
    } finally {
        setIsLoading(false);
    }
  }, [selectedStore]);

  useEffect(() => {
      fetchQuestions(forceRefresh || !questions.length);
  }, [fetchQuestions, forceRefresh, selectedStore?.id, activeFilter]); // 使用selectedStore?.id确保店铺切换时触发刷新


  const filterLabels: Record<QuestionStatus, string> = {
    All: '全部',
    Answered: '已回答',
    Unanswered: '未回答',
  };

  const filteredQuestions = useMemo(() => {
    if (activeFilter === 'All') return questions;
    if (activeFilter === 'Answered') return questions.filter(q => !!q.answer);
    return questions.filter(q => !q.answer);
  }, [questions, activeFilter]);

  const handleAnswerChange = (id: string, text: string) => {
    setAnswerTexts(prev => ({ ...prev, [id]: text }));
  };

  const handleAnswerSubmit = async (questionId: string) => {
    if (!answerTexts[questionId]?.trim() || !selectedStore) return;
    try {
        await postQuestionAnswer(selectedStore, questionId, answerTexts[questionId]);
        setQuestions(questions.map(q => q.id === questionId ? { ...q, answer: answerTexts[questionId] } : q));
        setAnswerTexts(prev => {
            const newAnswers = { ...prev };
            delete newAnswers[questionId];
            return newAnswers;
        });
    } catch (err) {
        alert(`回答失败: ${err instanceof Error ? err.message : '未知错误'}`);
    }
  };
  
  const renderContent = () => {
    if (isLoading) {
        return <div className="text-center py-8 text-slate-500">正在加载问题...</div>;
    }
    if (error) {
        return <div className="text-center py-8 text-red-500">{error}</div>;
    }
    if (filteredQuestions.length === 0) {
        return <p className="text-center text-slate-500 py-8">此筛选条件下没有找到问题。</p>;
    }
    return filteredQuestions.map(question => (
        <div key={question.id} className="p-4 border border-slate-200 rounded-lg bg-slate-50">
        <div className="flex items-start gap-4">
          <img src={question.productImage} alt={question.productName} className="w-20 h-20 object-cover rounded-md" />
          <div className="flex-1">
            <div className="flex justify-between items-start">
              <div>
                <p className="font-semibold text-slate-800">{question.productName}</p>
                <p className="mt-1 text-sm text-slate-600 font-medium">{question.customerName}</p>
              </div>
              <p className="text-xs text-slate-500">{question.date}</p>
            </div>
            <p className="mt-2 text-sm text-slate-700 bg-white p-2 rounded border border-slate-200">
              <span className="font-bold">问:</span> {question.questionText}
            </p>
          </div>
        </div>
        <div className="mt-3 pl-24">
          {question.answer ? (
            <div className="bg-green-50 p-3 rounded-md border border-green-200">
              <p className="text-sm font-semibold text-green-800">您的回答:</p>
              <p className="text-sm text-green-700 mt-1">{question.answer}</p>
            </div>
          ) : (
            <div className="flex items-start gap-2">
              <textarea
                value={answerTexts[question.id] || ''}
                onChange={(e) => handleAnswerChange(question.id, e.target.value)}
                placeholder={`回答 ${question.customerName} 的问题...`}
                className="w-full p-2 text-sm border-slate-300 rounded-md focus:ring-blue-500 focus:border-blue-500 transition"
                rows={2}
              />
              <button
                onClick={() => handleAnswerSubmit(question.id)}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 h-full"
              >
                回答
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
        <h3 className="text-lg font-semibold text-slate-800">客户问题</h3>
        <div className="flex items-center gap-2 rounded-lg bg-slate-100 p-1">
          {(['All', 'Answered', 'Unanswered'] as QuestionStatus[]).map(status => (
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

export default QuestionsList;
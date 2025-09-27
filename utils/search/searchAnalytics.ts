/**
 * Search Analytics Utilities
 * Track search performance, user behavior, and provide optimization insights
 */

export interface SearchAnalyticsEvent {
  id: string;
  timestamp: number;
  type: 'search' | 'filter' | 'sort' | 'export' | 'view_detail' | 'bulk_action';
  query?: string;
  filters?: Record<string, any>;
  resultCount: number;
  responseTime: number;
  userId?: string;
  sessionId: string;
  metadata?: Record<string, any>;
}

export interface SearchMetrics {
  totalSearches: number;
  averageResponseTime: number;
  popularQueries: Array<{ query: string; count: number; avgResultCount: number }>;
  popularFilters: Array<{ filter: string; value: any; count: number }>;
  noResultQueries: Array<{ query: string; count: number; timestamp: number }>;
  searchTrends: Array<{ date: string; searchCount: number; avgResponseTime: number }>;
  filterEffectiveness: Array<{ 
    filter: string; 
    usage: number; 
    avgResultReduction: number;
    userSatisfaction: number;
  }>;
}

export interface UserSearchBehavior {
  sessionId: string;
  searchCount: number;
  avgQueryLength: number;
  refinementRate: number; // How often users refine their searches
  successRate: number; // Searches that led to actions
  preferredFilters: string[];
  sessionDuration: number;
}

export class SearchAnalytics {
  private events: SearchAnalyticsEvent[] = [];
  private storageKey = 'ozon_erp_search_analytics';
  private maxEvents = 10000;
  
  constructor() {
    this.loadFromStorage();
  }

  /**
   * Record a search analytics event
   */
  recordEvent(event: Omit<SearchAnalyticsEvent, 'id' | 'timestamp' | 'sessionId'>) {
    const fullEvent: SearchAnalyticsEvent = {
      ...event,
      id: this.generateId(),
      timestamp: Date.now(),
      sessionId: this.getSessionId()
    };

    this.events.push(fullEvent);
    
    // Keep only the most recent events
    if (this.events.length > this.maxEvents) {
      this.events = this.events.slice(-this.maxEvents);
    }
    
    this.saveToStorage();
  }

  /**
   * Record search query execution
   */
  recordSearch(query: string, resultCount: number, responseTime: number, metadata?: Record<string, any>) {
    this.recordEvent({
      type: 'search',
      query: query.trim(),
      resultCount,
      responseTime,
      metadata
    });
  }

  /**
   * Record filter usage
   */
  recordFilter(filters: Record<string, any>, resultCount: number, responseTime: number) {
    this.recordEvent({
      type: 'filter',
      filters,
      resultCount,
      responseTime
    });
  }

  /**
   * Record sorting action
   */
  recordSort(sortField: string, sortDirection: string, resultCount: number) {
    this.recordEvent({
      type: 'sort',
      resultCount,
      responseTime: 0,
      metadata: { sortField, sortDirection }
    });
  }

  /**
   * Record data export action
   */
  recordExport(format: string, recordCount: number, filters?: Record<string, any>) {
    this.recordEvent({
      type: 'export',
      filters,
      resultCount: recordCount,
      responseTime: 0,
      metadata: { format }
    });
  }

  /**
   * Get comprehensive search metrics
   */
  getSearchMetrics(timeRange?: { start: number; end: number }): SearchMetrics {
    const filteredEvents = this.filterEventsByTime(this.events, timeRange);
    const searchEvents = filteredEvents.filter(e => e.type === 'search');
    const filterEvents = filteredEvents.filter(e => e.type === 'filter');

    return {
      totalSearches: searchEvents.length,
      averageResponseTime: this.calculateAverageResponseTime(searchEvents),
      popularQueries: this.getPopularQueries(searchEvents),
      popularFilters: this.getPopularFilters(filterEvents),
      noResultQueries: this.getNoResultQueries(searchEvents),
      searchTrends: this.getSearchTrends(searchEvents),
      filterEffectiveness: this.getFilterEffectiveness(filterEvents)
    };
  }

  /**
   * Get user search behavior analysis
   */
  getUserBehavior(sessionId?: string, timeRange?: { start: number; end: number }): UserSearchBehavior[] {
    const filteredEvents = this.filterEventsByTime(this.events, timeRange);
    const sessionEvents = sessionId 
      ? filteredEvents.filter(e => e.sessionId === sessionId)
      : this.groupEventsBySession(filteredEvents);

    if (sessionId) {
      return [this.analyzeSingleSession(sessionId, sessionEvents)];
    } else {
      return Object.entries(sessionEvents).map(([sessId, events]) => 
        this.analyzeSingleSession(sessId, events)
      );
    }
  }

  /**
   * Get search suggestions based on analytics
   */
  getSearchSuggestions(partialQuery: string, maxSuggestions = 5): string[] {
    const searchEvents = this.events.filter(e => e.type === 'search' && e.query);
    const queryFreq: Record<string, number> = {};
    
    // Build frequency map
    searchEvents.forEach(event => {
      if (event.query) {
        queryFreq[event.query] = (queryFreq[event.query] || 0) + 1;
      }
    });

    // Find matching queries
    const matches = Object.entries(queryFreq)
      .filter(([query]) => 
        query.toLowerCase().includes(partialQuery.toLowerCase()) ||
        partialQuery.toLowerCase().includes(query.toLowerCase())
      )
      .sort(([, a], [, b]) => b - a)
      .slice(0, maxSuggestions)
      .map(([query]) => query);

    return matches;
  }

  /**
   * Get optimization recommendations
   */
  getOptimizationRecommendations(): Array<{ type: string; message: string; priority: number }> {
    const metrics = this.getSearchMetrics();
    const recommendations: Array<{ type: string; message: string; priority: number }> = [];

    // High response time recommendation
    if (metrics.averageResponseTime > 2000) {
      recommendations.push({
        type: 'performance',
        message: `Average search response time is ${metrics.averageResponseTime}ms. Consider implementing search result caching or database optimization.`,
        priority: 9
      });
    }

    // No results queries
    if (metrics.noResultQueries.length > metrics.totalSearches * 0.15) {
      recommendations.push({
        type: 'search_quality',
        message: `${Math.round((metrics.noResultQueries.length / metrics.totalSearches) * 100)}% of searches return no results. Consider improving fuzzy search tolerance or adding more searchable fields.`,
        priority: 8
      });
    }

    // Popular but ineffective filters
    const ineffectiveFilters = metrics.filterEffectiveness.filter(f => f.usage > 10 && f.avgResultReduction < 0.2);
    if (ineffectiveFilters.length > 0) {
      recommendations.push({
        type: 'filter_optimization',
        message: `Some popular filters (${ineffectiveFilters.map(f => f.filter).join(', ')}) are not effectively narrowing results. Consider refining filter logic.`,
        priority: 6
      });
    }

    // Search trends
    if (metrics.searchTrends.length > 7) {
      const recentTrend = metrics.searchTrends.slice(-7);
      const avgRecentSearches = recentTrend.reduce((sum, t) => sum + t.searchCount, 0) / recentTrend.length;
      const avgEarlierSearches = metrics.searchTrends.slice(0, -7).reduce((sum, t) => sum + t.searchCount, 0) / Math.max(1, metrics.searchTrends.length - 7);
      
      if (avgRecentSearches > avgEarlierSearches * 1.5) {
        recommendations.push({
          type: 'usage_trend',
          message: 'Search usage has increased significantly recently. Monitor performance and consider scaling search infrastructure.',
          priority: 7
        });
      }
    }

    return recommendations.sort((a, b) => b.priority - a.priority);
  }

  /**
   * Clear analytics data
   */
  clearData() {
    this.events = [];
    localStorage.removeItem(this.storageKey);
  }

  /**
   * Export analytics data
   */
  exportData(): string {
    return JSON.stringify({
      events: this.events,
      metrics: this.getSearchMetrics(),
      exportedAt: new Date().toISOString()
    }, null, 2);
  }

  // Private helper methods
  private generateId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  private getSessionId(): string {
    let sessionId = sessionStorage.getItem('ozon_search_session_id');
    if (!sessionId) {
      sessionId = this.generateId();
      sessionStorage.setItem('ozon_search_session_id', sessionId);
    }
    return sessionId;
  }

  private loadFromStorage() {
    try {
      const stored = localStorage.getItem(this.storageKey);
      if (stored) {
        this.events = JSON.parse(stored);
      }
    } catch (error) {
      console.warn('Failed to load search analytics from storage:', error);
    }
  }

  private saveToStorage() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.events));
    } catch (error) {
      console.warn('Failed to save search analytics to storage:', error);
    }
  }

  private filterEventsByTime(events: SearchAnalyticsEvent[], timeRange?: { start: number; end: number }): SearchAnalyticsEvent[] {
    if (!timeRange) return events;
    return events.filter(e => e.timestamp >= timeRange.start && e.timestamp <= timeRange.end);
  }

  private calculateAverageResponseTime(events: SearchAnalyticsEvent[]): number {
    if (events.length === 0) return 0;
    return events.reduce((sum, e) => sum + e.responseTime, 0) / events.length;
  }

  private getPopularQueries(searchEvents: SearchAnalyticsEvent[]): Array<{ query: string; count: number; avgResultCount: number }> {
    const queryStats: Record<string, { count: number; totalResults: number }> = {};
    
    searchEvents.forEach(event => {
      if (event.query) {
        const query = event.query;
        if (!queryStats[query]) {
          queryStats[query] = { count: 0, totalResults: 0 };
        }
        queryStats[query].count++;
        queryStats[query].totalResults += event.resultCount;
      }
    });

    return Object.entries(queryStats)
      .map(([query, stats]) => ({
        query,
        count: stats.count,
        avgResultCount: Math.round(stats.totalResults / stats.count)
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20);
  }

  private getPopularFilters(filterEvents: SearchAnalyticsEvent[]): Array<{ filter: string; value: any; count: number }> {
    const filterStats: Record<string, Record<string, number>> = {};
    
    filterEvents.forEach(event => {
      if (event.filters) {
        Object.entries(event.filters).forEach(([key, value]) => {
          if (!filterStats[key]) filterStats[key] = {};
          const valueStr = JSON.stringify(value);
          filterStats[key][valueStr] = (filterStats[key][valueStr] || 0) + 1;
        });
      }
    });

    const result: Array<{ filter: string; value: any; count: number }> = [];
    Object.entries(filterStats).forEach(([filter, values]) => {
      Object.entries(values).forEach(([value, count]) => {
        result.push({ filter, value: JSON.parse(value), count });
      });
    });

    return result.sort((a, b) => b.count - a.count).slice(0, 20);
  }

  private getNoResultQueries(searchEvents: SearchAnalyticsEvent[]): Array<{ query: string; count: number; timestamp: number }> {
    const noResultQueries: Record<string, { count: number; lastTimestamp: number }> = {};
    
    searchEvents
      .filter(event => event.resultCount === 0 && event.query)
      .forEach(event => {
        const query = event.query!;
        if (!noResultQueries[query]) {
          noResultQueries[query] = { count: 0, lastTimestamp: 0 };
        }
        noResultQueries[query].count++;
        noResultQueries[query].lastTimestamp = Math.max(noResultQueries[query].lastTimestamp, event.timestamp);
      });

    return Object.entries(noResultQueries)
      .map(([query, data]) => ({
        query,
        count: data.count,
        timestamp: data.lastTimestamp
      }))
      .sort((a, b) => b.count - a.count);
  }

  private getSearchTrends(searchEvents: SearchAnalyticsEvent[]): Array<{ date: string; searchCount: number; avgResponseTime: number }> {
    const daily: Record<string, { count: number; totalResponseTime: number }> = {};
    
    searchEvents.forEach(event => {
      const date = new Date(event.timestamp).toISOString().split('T')[0];
      if (!daily[date]) {
        daily[date] = { count: 0, totalResponseTime: 0 };
      }
      daily[date].count++;
      daily[date].totalResponseTime += event.responseTime;
    });

    return Object.entries(daily)
      .map(([date, data]) => ({
        date,
        searchCount: data.count,
        avgResponseTime: Math.round(data.totalResponseTime / data.count)
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  private getFilterEffectiveness(filterEvents: SearchAnalyticsEvent[]): Array<{ 
    filter: string; 
    usage: number; 
    avgResultReduction: number;
    userSatisfaction: number;
  }> {
    // This would need baseline data to calculate effectiveness properly
    // For now, return simplified metrics
    const filterStats: Record<string, { usage: number; totalResults: number }> = {};
    
    filterEvents.forEach(event => {
      if (event.filters) {
        Object.keys(event.filters).forEach(filterName => {
          if (!filterStats[filterName]) {
            filterStats[filterName] = { usage: 0, totalResults: 0 };
          }
          filterStats[filterName].usage++;
          filterStats[filterName].totalResults += event.resultCount;
        });
      }
    });

    return Object.entries(filterStats).map(([filter, stats]) => ({
      filter,
      usage: stats.usage,
      avgResultReduction: 0.5, // Placeholder - would need baseline comparison
      userSatisfaction: 0.7 // Placeholder - would need user feedback data
    }));
  }

  private groupEventsBySession(events: SearchAnalyticsEvent[]): Record<string, SearchAnalyticsEvent[]> {
    const sessions: Record<string, SearchAnalyticsEvent[]> = {};
    events.forEach(event => {
      if (!sessions[event.sessionId]) {
        sessions[event.sessionId] = [];
      }
      sessions[event.sessionId].push(event);
    });
    return sessions;
  }

  private analyzeSingleSession(sessionId: string, events: SearchAnalyticsEvent[]): UserSearchBehavior {
    const searchEvents = events.filter(e => e.type === 'search');
    const sessionStart = Math.min(...events.map(e => e.timestamp));
    const sessionEnd = Math.max(...events.map(e => e.timestamp));
    
    return {
      sessionId,
      searchCount: searchEvents.length,
      avgQueryLength: searchEvents.reduce((sum, e) => sum + (e.query?.length || 0), 0) / Math.max(1, searchEvents.length),
      refinementRate: this.calculateRefinementRate(searchEvents),
      successRate: this.calculateSuccessRate(events),
      preferredFilters: this.getPreferredFilters(events),
      sessionDuration: sessionEnd - sessionStart
    };
  }

  private calculateRefinementRate(searchEvents: SearchAnalyticsEvent[]): number {
    if (searchEvents.length < 2) return 0;
    let refinements = 0;
    
    for (let i = 1; i < searchEvents.length; i++) {
      const current = searchEvents[i];
      const previous = searchEvents[i - 1];
      
      if (current.query && previous.query && 
          current.query !== previous.query && 
          current.timestamp - previous.timestamp < 300000) { // 5 minutes
        refinements++;
      }
    }
    
    return refinements / (searchEvents.length - 1);
  }

  private calculateSuccessRate(events: SearchAnalyticsEvent[]): number {
    const searchEvents = events.filter(e => e.type === 'search');
    const actionEvents = events.filter(e => ['view_detail', 'export', 'bulk_action'].includes(e.type));
    
    return searchEvents.length > 0 ? actionEvents.length / searchEvents.length : 0;
  }

  private getPreferredFilters(events: SearchAnalyticsEvent[]): string[] {
    const filterUsage: Record<string, number> = {};
    
    events.filter(e => e.filters).forEach(event => {
      Object.keys(event.filters!).forEach(filter => {
        filterUsage[filter] = (filterUsage[filter] || 0) + 1;
      });
    });

    return Object.entries(filterUsage)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5)
      .map(([filter]) => filter);
  }
}

// Singleton instance
export const searchAnalytics = new SearchAnalytics();
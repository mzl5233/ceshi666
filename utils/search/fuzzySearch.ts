/**
 * Fuzzy Search Utilities for OZON ERP Product Search
 * Provides approximate string matching with typo tolerance
 */

export interface FuzzySearchOptions {
  threshold?: number; // Minimum similarity score (0-1)
  maxDistance?: number; // Maximum edit distance
  caseSensitive?: boolean;
  ignoreSpaces?: boolean;
  wordBonus?: number; // Bonus for matching whole words
}

export interface SearchScore {
  score: number;
  matches: Array<{
    start: number;
    end: number;
    text: string;
  }>;
}

/**
 * Calculate Levenshtein distance between two strings
 */
export function levenshteinDistance(str1: string, str2: string): number {
  const matrix = Array(str2.length + 1).fill(null).map(() => Array(str1.length + 1).fill(null));

  for (let i = 0; i <= str1.length; i++) {
    matrix[0][i] = i;
  }

  for (let j = 0; j <= str2.length; j++) {
    matrix[j][0] = j;
  }

  for (let j = 1; j <= str2.length; j++) {
    for (let i = 1; i <= str1.length; i++) {
      const indicator = str1[i - 1] === str2[j - 1] ? 0 : 1;
      matrix[j][i] = Math.min(
        matrix[j][i - 1] + 1, // insertion
        matrix[j - 1][i] + 1, // deletion
        matrix[j - 1][i - 1] + indicator // substitution
      );
    }
  }

  return matrix[str2.length][str1.length];
}

/**
 * Calculate Jaro-Winkler similarity between two strings
 */
export function jaroWinklerSimilarity(str1: string, str2: string): number {
  if (str1 === str2) return 1;
  if (str1.length === 0 || str2.length === 0) return 0;

  const matchDistance = Math.floor(Math.max(str1.length, str2.length) / 2) - 1;
  const str1Matches = new Array(str1.length).fill(false);
  const str2Matches = new Array(str2.length).fill(false);

  let matches = 0;
  let transpositions = 0;

  // Identify matches
  for (let i = 0; i < str1.length; i++) {
    const start = Math.max(0, i - matchDistance);
    const end = Math.min(i + matchDistance + 1, str2.length);

    for (let j = start; j < end; j++) {
      if (str2Matches[j] || str1[i] !== str2[j]) continue;
      str1Matches[i] = true;
      str2Matches[j] = true;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0;

  // Count transpositions
  let k = 0;
  for (let i = 0; i < str1.length; i++) {
    if (!str1Matches[i]) continue;
    while (!str2Matches[k]) k++;
    if (str1[i] !== str2[k]) transpositions++;
    k++;
  }

  const jaro = (matches / str1.length + matches / str2.length + (matches - transpositions / 2) / matches) / 3;

  // Jaro-Winkler prefix bonus
  let prefix = 0;
  for (let i = 0; i < Math.min(str1.length, str2.length, 4); i++) {
    if (str1[i] === str2[i]) prefix++;
    else break;
  }

  return jaro + (0.1 * prefix * (1 - jaro));
}

/**
 * Normalize string for comparison
 */
function normalizeString(str: string, options: FuzzySearchOptions): string {
  let normalized = options.caseSensitive ? str : str.toLowerCase();
  if (options.ignoreSpaces) {
    normalized = normalized.replace(/\s+/g, '');
  }
  return normalized.trim();
}

/**
 * Calculate fuzzy search score between query and target string
 */
export function calculateFuzzyScore(query: string, target: string, options: FuzzySearchOptions = {}): SearchScore {
  const defaultOptions: FuzzySearchOptions = {
    threshold: 0.3,
    maxDistance: 3,
    caseSensitive: false,
    ignoreSpaces: true,
    wordBonus: 0.2
  };

  const opts = { ...defaultOptions, ...options };
  const normalizedQuery = normalizeString(query, opts);
  const normalizedTarget = normalizeString(target, opts);

  if (normalizedQuery === normalizedTarget) {
    return {
      score: 1,
      matches: [{ start: 0, end: target.length, text: target }]
    };
  }

  // Exact substring match
  const exactMatchIndex = normalizedTarget.indexOf(normalizedQuery);
  if (exactMatchIndex !== -1) {
    return {
      score: 0.9,
      matches: [{ 
        start: exactMatchIndex, 
        end: exactMatchIndex + normalizedQuery.length, 
        text: target.substring(exactMatchIndex, exactMatchIndex + normalizedQuery.length)
      }]
    };
  }

  // Word boundary matches
  const words = normalizedTarget.split(/\s+/);
  const queryWords = normalizedQuery.split(/\s+/);
  let wordMatches = 0;
  let totalWords = Math.max(words.length, queryWords.length);

  for (const queryWord of queryWords) {
    for (const word of words) {
      if (word.includes(queryWord) || queryWord.includes(word)) {
        wordMatches++;
        break;
      }
    }
  }

  if (wordMatches > 0) {
    const wordScore = (wordMatches / totalWords) + opts.wordBonus!;
    if (wordScore >= opts.threshold!) {
      return {
        score: Math.min(wordScore, 0.85),
        matches: [] // Would need more complex logic to find exact positions
      };
    }
  }

  // Jaro-Winkler similarity
  const jaroScore = jaroWinklerSimilarity(normalizedQuery, normalizedTarget);
  if (jaroScore >= opts.threshold!) {
    return {
      score: jaroScore * 0.7, // Penalize non-exact matches
      matches: []
    };
  }

  // Levenshtein distance
  const distance = levenshteinDistance(normalizedQuery, normalizedTarget);
  if (distance <= opts.maxDistance!) {
    const maxLen = Math.max(normalizedQuery.length, normalizedTarget.length);
    const similarity = 1 - (distance / maxLen);
    if (similarity >= opts.threshold!) {
      return {
        score: similarity * 0.6, // Further penalize edit distance matches
        matches: []
      };
    }
  }

  return { score: 0, matches: [] };
}

/**
 * Search through multiple fields with fuzzy matching
 */
export function fuzzySearchFields<T>(
  items: T[],
  query: string,
  fieldSelectors: Array<(item: T) => string>,
  options: FuzzySearchOptions = {}
): Array<T & { _searchScore: number; _searchMatches: SearchScore['matches'] }> {
  if (!query.trim()) {
    return items.map(item => ({
      ...item,
      _searchScore: 1,
      _searchMatches: []
    }));
  }

  const results = items.map(item => {
    let bestScore = 0;
    let bestMatches: SearchScore['matches'] = [];

    for (const getField of fieldSelectors) {
      const fieldValue = getField(item);
      if (typeof fieldValue === 'string') {
        const result = calculateFuzzyScore(query, fieldValue, options);
        if (result.score > bestScore) {
          bestScore = result.score;
          bestMatches = result.matches;
        }
      }
    }

    return {
      ...item,
      _searchScore: bestScore,
      _searchMatches: bestMatches
    };
  });

  return results
    .filter(item => item._searchScore >= (options.threshold || 0.3))
    .sort((a, b) => b._searchScore - a._searchScore);
}

/**
 * Highlight matches in text
 */
export function highlightMatches(text: string, matches: SearchScore['matches']): string {
  if (matches.length === 0) return text;

  let highlighted = text;
  let offset = 0;

  // Sort matches by start position
  const sortedMatches = [...matches].sort((a, b) => a.start - b.start);

  for (const match of sortedMatches) {
    const start = match.start + offset;
    const end = match.end + offset;
    const before = highlighted.substring(0, start);
    const matchText = highlighted.substring(start, end);
    const after = highlighted.substring(end);

    highlighted = `${before}<mark class="bg-yellow-200 px-1 rounded">${matchText}</mark>${after}`;
    offset += '<mark class="bg-yellow-200 px-1 rounded">'.length + '</mark>'.length;
  }

  return highlighted;
}

/**
 * Generate search suggestions based on common patterns
 */
export function generateSearchSuggestions(query: string, items: any[], maxSuggestions = 5): string[] {
  const suggestions = new Set<string>();
  
  if (query.length < 2) return [];

  // Extract common terms from all items
  const allTerms = new Set<string>();
  
  items.forEach(item => {
    [item.name, item.offer_id, item.sku?.toString()].forEach(field => {
      if (typeof field === 'string') {
        field.toLowerCase().split(/\s+/).forEach(term => {
          if (term.length >= 2) allTerms.add(term);
        });
      }
    });
  });

  // Find similar terms
  const queryLower = query.toLowerCase();
  for (const term of allTerms) {
    if (term.includes(queryLower) || queryLower.includes(term)) {
      const score = jaroWinklerSimilarity(queryLower, term);
      if (score > 0.6) {
        suggestions.add(term);
      }
    }
    
    if (suggestions.size >= maxSuggestions) break;
  }

  return Array.from(suggestions);
}
/**
 * Boolean Query Parser for Advanced Search
 * Supports AND, OR, NOT operators and field-specific searches
 */

export interface QueryToken {
  type: 'TERM' | 'AND' | 'OR' | 'NOT' | 'FIELD' | 'LPAREN' | 'RPAREN' | 'QUOTE';
  value: string;
  field?: string;
}

export interface ParsedQuery {
  type: 'AND' | 'OR' | 'NOT' | 'TERM' | 'FIELD';
  value?: string;
  field?: string;
  children?: ParsedQuery[];
}

export interface FieldMapping {
  [key: string]: (item: any) => string | string[];
}

/**
 * Tokenize search query string
 */
export function tokenizeQuery(query: string): QueryToken[] {
  const tokens: QueryToken[] = [];
  let current = '';
  let inQuotes = false;
  let currentField = '';
  
  for (let i = 0; i < query.length; i++) {
    const char = query[i];
    const nextChar = query[i + 1];
    
    if (char === '"') {
      if (inQuotes && current) {
        tokens.push({ type: 'TERM', value: current, field: currentField || undefined });
        current = '';
        currentField = '';
      }
      inQuotes = !inQuotes;
      continue;
    }
    
    if (inQuotes) {
      current += char;
      continue;
    }
    
    if (char === ' ' || char === '\t' || char === '\n') {
      if (current) {
        processCurrentToken(tokens, current, currentField);
        current = '';
        currentField = '';
      }
      continue;
    }
    
    if (char === '(') {
      if (current) {
        processCurrentToken(tokens, current, currentField);
        current = '';
        currentField = '';
      }
      tokens.push({ type: 'LPAREN', value: '(' });
      continue;
    }
    
    if (char === ')') {
      if (current) {
        processCurrentToken(tokens, current, currentField);
        current = '';
        currentField = '';
      }
      tokens.push({ type: 'RPAREN', value: ')' });
      continue;
    }
    
    if (char === ':' && current && !currentField) {
      currentField = current;
      current = '';
      continue;
    }
    
    current += char;
  }
  
  if (current) {
    processCurrentToken(tokens, current, currentField);
  }
  
  return tokens;
}

function processCurrentToken(tokens: QueryToken[], current: string, field: string) {
  const upperCurrent = current.toUpperCase();
  
  if (upperCurrent === 'AND') {
    tokens.push({ type: 'AND', value: 'AND' });
  } else if (upperCurrent === 'OR') {
    tokens.push({ type: 'OR', value: 'OR' });
  } else if (upperCurrent === 'NOT') {
    tokens.push({ type: 'NOT', value: 'NOT' });
  } else {
    tokens.push({ 
      type: field ? 'FIELD' : 'TERM', 
      value: current,
      field: field || undefined
    });
  }
}

/**
 * Parse tokens into query tree
 */
export function parseQuery(tokens: QueryToken[]): ParsedQuery | null {
  if (tokens.length === 0) return null;
  
  let index = 0;
  
  function parseExpression(): ParsedQuery | null {
    return parseOrExpression();
  }
  
  function parseOrExpression(): ParsedQuery | null {
    let left = parseAndExpression();
    if (!left) return null;
    
    while (index < tokens.length && tokens[index].type === 'OR') {
      index++; // consume OR
      const right = parseAndExpression();
      if (!right) break;
      
      left = {
        type: 'OR',
        children: [left, right]
      };
    }
    
    return left;
  }
  
  function parseAndExpression(): ParsedQuery | null {
    let left = parseNotExpression();
    if (!left) return null;
    
    while (index < tokens.length && 
           (tokens[index].type === 'AND' || 
            (tokens[index].type !== 'OR' && tokens[index].type !== 'RPAREN'))) {
      
      if (tokens[index].type === 'AND') {
        index++; // consume AND
      }
      
      const right = parseNotExpression();
      if (!right) break;
      
      left = {
        type: 'AND',
        children: [left, right]
      };
    }
    
    return left;
  }
  
  function parseNotExpression(): ParsedQuery | null {
    if (index < tokens.length && tokens[index].type === 'NOT') {
      index++; // consume NOT
      const operand = parsePrimaryExpression();
      if (!operand) return null;
      
      return {
        type: 'NOT',
        children: [operand]
      };
    }
    
    return parsePrimaryExpression();
  }
  
  function parsePrimaryExpression(): ParsedQuery | null {
    if (index >= tokens.length) return null;
    
    const token = tokens[index];
    
    if (token.type === 'LPAREN') {
      index++; // consume (
      const expr = parseExpression();
      if (index < tokens.length && tokens[index].type === 'RPAREN') {
        index++; // consume )
      }
      return expr;
    }
    
    if (token.type === 'TERM' || token.type === 'FIELD') {
      index++;
      return {
        type: token.field ? 'FIELD' : 'TERM',
        value: token.value,
        field: token.field
      };
    }
    
    return null;
  }
  
  return parseExpression();
}

/**
 * Evaluate parsed query against an item
 */
export function evaluateQuery<T>(
  query: ParsedQuery | null, 
  item: T, 
  fieldMappings: FieldMapping,
  fuzzyOptions?: { threshold?: number }
): boolean {
  if (!query) return true;
  
  switch (query.type) {
    case 'AND':
      return query.children?.every(child => evaluateQuery(child, item, fieldMappings, fuzzyOptions)) ?? false;
      
    case 'OR':
      return query.children?.some(child => evaluateQuery(child, item, fieldMappings, fuzzyOptions)) ?? false;
      
    case 'NOT':
      return !evaluateQuery(query.children?.[0] ?? null, item, fieldMappings, fuzzyOptions);
      
    case 'FIELD':
      if (!query.field || !query.value) return false;
      const fieldGetter = fieldMappings[query.field.toLowerCase()];
      if (!fieldGetter) return false;
      
      const fieldValue = fieldGetter(item);
      if (Array.isArray(fieldValue)) {
        return fieldValue.some(val => matchesValue(val, query.value!, fuzzyOptions));
      }
      return matchesValue(fieldValue, query.value!, fuzzyOptions);
      
    case 'TERM':
      if (!query.value) return false;
      
      // Search across all mapped fields
      return Object.values(fieldMappings).some(getter => {
        const value = getter(item);
        if (Array.isArray(value)) {
          return value.some(val => matchesValue(val, query.value!, fuzzyOptions));
        }
        return matchesValue(value, query.value!, fuzzyOptions);
      });
      
    default:
      return false;
  }
}

function matchesValue(fieldValue: string, searchValue: string, fuzzyOptions?: { threshold?: number }): boolean {
  if (typeof fieldValue !== 'string') return false;
  
  const threshold = fuzzyOptions?.threshold ?? 0.3;
  const normalizedField = fieldValue.toLowerCase();
  const normalizedSearch = searchValue.toLowerCase();
  
  // Exact match
  if (normalizedField.includes(normalizedSearch)) {
    return true;
  }
  
  // Fuzzy match if enabled
  if (threshold > 0) {
    // Simple fuzzy matching using includes with some tolerance
    const words = normalizedField.split(/\s+/);
    const searchWords = normalizedSearch.split(/\s+/);
    
    return searchWords.some(searchWord =>
      words.some(word => 
        word.includes(searchWord) || 
        searchWord.includes(word) ||
        levenshteinDistance(word, searchWord) <= Math.max(1, Math.floor(searchWord.length * 0.3))
      )
    );
  }
  
  return false;
}

// Simple Levenshtein distance for fuzzy matching
function levenshteinDistance(str1: string, str2: string): number {
  const matrix = [];
  
  for (let i = 0; i <= str2.length; i++) {
    matrix[i] = [i];
  }
  
  for (let j = 0; j <= str1.length; j++) {
    matrix[0][j] = j;
  }
  
  for (let i = 1; i <= str2.length; i++) {
    for (let j = 1; j <= str1.length; j++) {
      if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  
  return matrix[str2.length][str1.length];
}

/**
 * Create field mappings for product search
 */
export function createProductFieldMappings(): FieldMapping {
  return {
    'name': (item: any) => item.name || '',
    'title': (item: any) => item.name || '',
    'sku': (item: any) => item.sku?.toString() || '',
    'offer': (item: any) => item.offer_id || '',
    'offerid': (item: any) => item.offer_id || '',
    'id': (item: any) => item.product_id?.toString() || '',
    'productid': (item: any) => item.product_id?.toString() || '',
    'store': (item: any) => item.storeName || '',
    'status': (item: any) => {
      if (item.stock === 0) return 'out of stock';
      if (item.stock > 0 && item.stock < 10) return 'low stock';
      if (item.promoEligible) return 'promo eligible';
      return 'in stock';
    },
    'price': (item: any) => item.price?.toString() || '',
    'stock': (item: any) => item.stock?.toString() || ''
  };
}

/**
 * Validate and provide suggestions for query syntax
 */
export interface QueryValidation {
  isValid: boolean;
  errors: string[];
  suggestions: string[];
}

export function validateQuery(query: string, fieldMappings: FieldMapping): QueryValidation {
  const tokens = tokenizeQuery(query);
  const errors: string[] = [];
  const suggestions: string[] = [];
  
  // Check for balanced parentheses
  let parenCount = 0;
  for (const token of tokens) {
    if (token.type === 'LPAREN') parenCount++;
    if (token.type === 'RPAREN') parenCount--;
  }
  
  if (parenCount !== 0) {
    errors.push('Unbalanced parentheses in query');
  }
  
  // Check for valid field names
  const validFields = Object.keys(fieldMappings);
  for (const token of tokens) {
    if (token.type === 'FIELD' && token.field) {
      if (!validFields.includes(token.field.toLowerCase())) {
        errors.push(`Unknown field: ${token.field}`);
        suggestions.push(`Available fields: ${validFields.join(', ')}`);
      }
    }
  }
  
  // Check for orphaned operators
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const prevToken = tokens[i - 1];
    const nextToken = tokens[i + 1];
    
    if ((token.type === 'AND' || token.type === 'OR') && 
        (!prevToken || !nextToken || 
         prevToken.type === 'AND' || prevToken.type === 'OR' ||
         nextToken.type === 'AND' || nextToken.type === 'OR')) {
      errors.push(`Operator ${token.value} needs terms on both sides`);
    }
  }
  
  if (errors.length === 0 && tokens.length > 0) {
    suggestions.push('Query syntax is valid');
    suggestions.push('Use quotes for exact phrases: "exact phrase"');
    suggestions.push('Use field:value for specific field searches');
    suggestions.push('Combine with AND, OR, NOT operators');
  }
  
  return {
    isValid: errors.length === 0,
    errors,
    suggestions
  };
}
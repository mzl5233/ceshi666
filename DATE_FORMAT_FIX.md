# OZON API 日期格式问题修复

## 问题描述

在订单管理页面中，当尝试获取订单列表时，出现以下错误：

```
POST http://localhost:3001/proxy 400 (Bad Request)
{"code":3,"message":"proto: (line 1:20): invalid google.protobuf.Timestamp value \"2025-08-26\"","details":[]}
```

## 问题原因

**根本原因**：OZON API 期望的日期格式与前端发送的格式不匹配。

- **前端发送格式**：`"2025-08-26"` (简单日期字符串)
- **OZON API 期望格式**：`"2025-08-26T00:00:00.000Z"` (ISO 8601 格式，包含时间和 UTC 时区)

根据 OZON API 文档，`since` 和 `to` 字段的格式要求：
- **UTC模式**: `ГГГГ-ММ-ДДTЧЧ:ММ:ССZ`
- **例子**: `2019-08-24T14:15:22Z`

## 修复方案

### 1. 创建日期格式转换工具函数

在 `utils/mappers.ts` 中添加了 `formatDateForOzonApi` 函数：

```typescript
/**
 * 将简单日期字符串转换为 OZON API 期望的 ISO 8601 格式
 * OZON API 期望格式: "YYYY-MM-DDTHH:MM:SSZ"
 * 
 * @param dateString 日期字符串，支持 "YYYY-MM-DD" 或已经是 ISO 格式的字符串
 * @returns 格式化的 ISO 8601 日期字符串
 */
export const formatDateForOzonApi = (dateString: string): string => {
    if (!dateString) return '';
    
    // 如果已经是 ISO 格式，直接返回
    if (dateString.includes('T') && dateString.includes('Z')) {
        return dateString;
    }
    
    // 将 "YYYY-MM-DD" 格式转换为 "YYYY-MM-DDTHH:MM:SSZ" 格式
    // 设置时间为当天的开始 (00:00:00 UTC)
    const date = new Date(dateString + 'T00:00:00Z');
    return date.toISOString();
};
```

### 2. 更新 API 调用逻辑

在 `services/ozonApi.ts` 的 `getFbsPostingList` 函数中应用日期转换：

```typescript
const body = {
    filter: {
        since: filter.since ? formatDateForOzonApi(filter.since) : new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
        to: filter.to ? formatDateForOzonApi(filter.to) : new Date().toISOString(),
        // ... 其他字段
    },
    // ... 其他配置
};
```

### 3. 添加日期显示格式化函数

同时添加了 `formatDateForDisplay` 函数，用于将 API 返回的 ISO 日期转换为用户友好的显示格式。

## 修复效果

修复后，前端发送的日期格式将从：
- **修复前**: `"2025-08-26"`
- **修复后**: `"2025-08-26T00:00:00.000Z"`

这样就能满足 OZON API 的 `google.protobuf.Timestamp` 格式要求。

## 测试验证

创建了 `utils/dateUtils.test.ts` 测试文件，包含以下测试用例：

1. 简单日期字符串转换 (`"2025-08-26"` → `"2025-08-26T00:00:00.000Z"`)
2. 已经是 ISO 格式的日期保持不变
3. 空字符串处理
4. 日期显示格式转换

## 注意事项

1. **时区处理**：所有日期都转换为 UTC 时区 (`Z` 后缀)
2. **时间设置**：简单日期字符串的时间部分设置为当天的开始 (`00:00:00`)
3. **向后兼容**：如果传入的已经是 ISO 格式，函数会直接返回，不会重复转换
4. **错误处理**：空字符串会返回空字符串，避免无效的 Date 对象创建

## 相关文件

- `services/ozonApi.ts` - 主要的 API 调用逻辑
- `utils/mappers.ts` - 日期格式转换工具函数
- `utils/dateUtils.test.ts` - 测试文件
- `types.ts` - 类型定义

## 总结

这个修复解决了 OZON API 调用中的日期格式不匹配问题，确保前端发送的日期数据符合 API 的 `google.protobuf.Timestamp` 格式要求。修复后的代码更加健壮，能够正确处理各种日期格式输入，并提供了可复用的工具函数。

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

**Frontend Development:**
- `npm run dev` - Start Vite development server (port 3000)
- `npm run build` - Build for production (runs TypeScript compilation + Vite build)
- `npm run preview` - Preview production build
- `npm start` - Start Vite with host binding

**Backend Development:**
- `npm run server` - Start Express proxy server (port 3001)
- `npm run server:dev` - Start server with auto-reload using node --watch

**Full Stack Development:**
Run both commands in separate terminals for complete development environment.

## Project Architecture

This is a React + TypeScript SPA with an Express.js backend proxy for OZON API integration.

### Core Structure

**Frontend (React SPA):**
- Entry: `index.html` → `index.tsx` → `App.tsx`
- Navigation: Page-based routing using state (`currentPage`) with persistent sidebar navigation
- State Management: React Context API (`contexts/`) + custom hooks (`hooks/usePersistentState`)
- UI: Tailwind CSS with responsive design, sidebar-based layout

**Backend (Express Proxy):**
- `server.js` - Main proxy server handling OZON API authentication and request forwarding
- Supports both Seller API and Performance API with separate authentication flows
- Store configuration loaded from `config/stores.js` and `.env.local`

### Key Integration Points

**API Layer (`services/ozonApi.ts`):**
- Centralized API client with caching (5-minute TTL)
- Handles both Seller API and Performance API requests through backend proxy
- Queue-based request management for Performance API (1 concurrent request limit per store)
- Uses IndexedDB caching for order data (`utils/orderCacheManager`)

**Store Management:**
- Multi-store support with dynamic configuration
- Environment variables: `OZON_STORE_X_ID`, `OZON_STORE_X_CLIENT_ID`, `OZON_STORE_X_API_KEY`
- Performance API: `OZON_STORE_X_ADS_CLIENT_ID`, `OZON_STORE_X_ADS_API_KEY`
- Frontend-backend synchronization via `/api/stores` endpoints

**Data Transformation (`utils/mappers.ts`):**
- Transforms raw OZON API responses into clean View Models
- Handles date formatting, localization, and data normalization

### Page Architecture

Each page in `pages/` represents a complete feature module:
- `HomePage.tsx` - Dashboard with metrics and charts
- `CommodityManagementPage.tsx` - Product catalog management
- `OrderManagementPage.tsx` - Order processing and fulfillment
- `AdvertisingManagementPage.tsx` - Campaign management with Performance API
- `ActivityManagementPage.tsx` - Promotion and activity management
- `StoreManagementPage.tsx` - Multi-store configuration
- `ProductOptimizationPage.tsx` - AI-powered content optimization using Gemini API

### AI Integration

**Google Gemini API Integration:**
- Environment variable: `VITE_GEMINI_API_KEY` or `GEMINI_API_KEY`
- Used in ProductOptimizationPage for:
  - Product title enhancement
  - Description generation
  - Keyword optimization
  - Russian text translation

### Configuration Requirements

**Essential Environment Variables (.env.local):**
```
# Gemini API
VITE_GEMINI_API_KEY=your_gemini_key

# Store Configuration (example for store 1)
OZON_STORE_1_ID=store_unique_id
OZON_STORE_1_NAME=Store Name
OZON_STORE_1_CLIENT_ID=seller_api_client_id
OZON_STORE_1_API_KEY=seller_api_key
OZON_STORE_1_ADS_CLIENT_ID=performance_api_client_id
OZON_STORE_1_ADS_API_KEY=performance_api_secret
```

### Key Technical Considerations

- **API Rate Limiting:** Performance API has strict concurrency limits (1 active request per client)
- **Authentication:** Seller API uses Client-Id/Api-Key headers, Performance API uses OAuth2 Bearer tokens
- **Caching Strategy:** Memory cache (5min TTL) + IndexedDB for orders + localStorage for UI state
- **Error Handling:** Comprehensive error boundaries with user-friendly messages
- **Responsive Design:** Mobile-first approach with collapsible sidebar navigation

### Development Notes

- The application supports up to 10 stores (configurable via environment variables)
- Store credentials are never exposed to frontend (backend proxy handles all API calls)
- UI state persistence ensures user experience continuity across sessions
- Performance API token management is handled automatically with refresh logic
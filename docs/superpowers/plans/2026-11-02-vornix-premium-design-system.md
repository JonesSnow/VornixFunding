# VORNIX Premium Design System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a complete premium VORNIX design system with Midnight brand palette, professional typography, component library, and redesign public/customer/admin interfaces

**Architecture:** Upgrade existing Next.js 15 app with Tailwind CSS design tokens, shadcn/ui components, consistent design system, and responsive layouts. Establish CSS variables for brand colors and typography scale.

**Tech Stack:** Next.js 15, Tailwind CSS 3.4, React 19, TypeScript, shadcn/ui, Inter font

**Spec:** D:\VORNIX\docs\checkpoints\VORNIX_AUDIT_CHECKPOINT_2026-11-01.md and master directive

## Global Constraints

- Brand colors: Midnight #0B1117, Secondary #101820, Surface #151E28, Elevated surface #1C2733, Emerald #19C792, Teal #46D9C2, Silver #C5D0DC, Amber #F2B85B, Red #FF6B72
- Avoid generic AI templates, gratuitous gradients or glass effects
- Use deliberate hierarchy, spacing, composition, responsive layouts
- Animations should be subtle, purposeful and performant
- Never reset or delete production data
- Do not expose secrets

## Review Focus

- Mobile navigation breaks on small screens
- Color contrast fails WCAG AA
- Dark mode toggle doesn't persist
- Form validation errors not visible
- Empty states show nothing
- Loading states block UI

---

### Task 1: Design Tokens and CSS Variables

**Files:**
- Create: `src/styles/design-tokens.css`
- Modify: `tailwind.config.ts`
- Modify: `src/app/globals.css`
- Test: `docs/superpowers/test-design-tokens.md`

**Interfaces:**
- Produces: CSS custom properties for brand colors, spacing scale, typography scale, border radius, shadows

- [ ] **Step 1: Document existing token gaps**
  Compare tailwind.config.ts colors to spec palette. List missing tokens.

- [ ] **Step 2: Create design tokens CSS file**
  ```css
  :root {
    --vornix-midnight: #0B1117;
    --vornix-secondary: #101820;
    --vornix-surface: #151E28;
    --vornix-elevated: #1C2733;
    --vornix-emerald: #19C792;
    --vornix-teal: #46D9C2;
    --vornix-silver: #C5D0DC;
    --vornix-amber: #F2B85B;
    --vornix-red: #FF6B72;
  }
  ```

- [ ] **Step 3: Update globals.css with brand variables**
  Replace generic HSL values with VORNIX brand colors using CSS variables

- [ ] **Step 4: Verify tokens load**
  Run `pnpm dev` and check `?style=tokens` page renders brand colors

- [ ] **Step 5: Commit**
  ```bash
  git add src/styles/design-tokens.css src/app/globals.css tailwind.config.ts
  git commit -m "feat: implement VORNIX design tokens and CSS variables"
  ```

---

### Task 2: Typography System

**Files:**
- Create: `src/styles/typography.css`
- Modify: `src/app/layout.tsx`
- Modify: `tailwind.config.ts:36-39`
- Test: `tests/ui/typography.test.ts`

**Interfaces:**
- Produces: Typography scale with h1-h6, body, small, mono variants

- [ ] **Step 1: Update font loading**
  Load Inter with weights 400, 500, 600, 700 from next/font/google

- [ ] **Step 2: Define typography scale**
  Create CSS classes for:
  - Display: 48px/1.1, Semibold
  - H1: 36px/1.2, Semibold
  - H2: 28px/1.3, Medium
  - Body: 16px/1.5, Regular
  - Small: 14px/1.4, Regular

- [ ] **Step 3: Update tailwind fontFamily config**
  Set sans: ['var(--font-inter)', 'system-ui', 'sans-serif']

- [ ] **Step 4: Verify typography renders**
  Create test page `/test/typography` displaying all scale levels

- [ ] **Step 5: Commit**

---

### Task 3: Spacing and Layout System

**Files:**
- Create: `src/components/layout/Container.tsx`
- Create: `src/components/layout/Grid.tsx`
- Create: `src/components/layout/Section.tsx`
- Test: `tests/ui/layout.test.tsx`

**Interfaces:**
- Produces: Container with max-width breakpoints, Grid with responsive cols, Section with padding

- [ ] **Step 1: Create Container component**
  ```tsx
  export function Container({ children, className }: Props) {
    return <div className={cn("mx-auto px-4 md:px-6 lg:px-8 max-w-7xl", className)}>{children}</div>
  }
  ```

- [ ] **Step 2: Create Grid component**
  Responsive grid with cols 1-4, gap 6

- [ ] **Step 3: Create Section component**
  Standard section padding: py-16 md:py-24

- [ ] **Step 4: Test responsive behavior**
  Verify Container max-width at 1280px, Grid collapses at breakpoints

- [ ] **Step 5: Commit**

---

### Task 4: Premium Product Cards

**Files:**
- Create: `src/components/ui/ProductCard.tsx`
- Modify: `src/app/page.tsx:84-110`
- Test: `tests/ui/product-card.test.tsx`

**Interfaces:**
- Consumes: Container, Grid components
- Produces: ProductCard with account size, price, category badge, CTA

- [ ] **Step 1: Create ProductCard component**
  Props: category, accountSize, price, profitTarget, dailyLoss, overallLoss, rewardShare
  Display card with elevated surface, emerald accent for price

- [ ] **Step 2: Replace homepage dropdown**
  Remove select element, render ProductCard grid

- [ ] **Step 3: Add category badges**
  Beginner: silver, Pro: emerald, Expert: teal, Direct Funded: amber

- [ ] **Step 4: Test card renders correctly**
  Verify pricing displays, cards responsive on mobile

- [ ] **Step 5: Commit**

---

### Task 5: Navigation Component

**Files:**
- Create: `src/components/layout/Navbar.tsx`
- Modify: `src/app/page.tsx:44-57`
- Test: `tests/ui/navbar.test.tsx`

**Interfaces:**
- Produces: Sticky navbar with mobile menu, active page highlighting

- [ ] **Step 1: Create Navbar component**
  Desktop: horizontal links, mobile: hamburger menu
  Use Button for CTA, skip emojis

- [ ] **Step 2: Add active state logic**
  Highlight current page with emerald underline

- [ ] **Step 3: Replace homepage nav**
  Remove inline nav markup, use Navbar component

- [ ] **Step 4: Test mobile menu**
  Verify hamburger toggles, links navigate correctly

- [ ] **Step 5: Commit**

---

### Task 6: Button Variants Update

**Files:**
- Modify: `src/components/ui/button.tsx:12-35`
- Test: `tests/ui/button.test.tsx`

**Interfaces:**
- Produces: Premium button variants with VORNIX colors

- [ ] **Step 1: Update buttonVariants**
  default: bg-midnight text-silver hover:bg-secondary
  secondary: bg-surface text-silver
  outline: border-silver/20
  destructive: bg-red text-white

- [ ] **Step 2: Test variants render**
  Verify colors match brand palette, hover states work

- [ ] **Step 3: Commit**

---

### Task 7: Card Component with Premium Styling

**Files:**
- Modify: `src/components/ui/card.tsx`
- Create: `src/components/ui/StatCard.tsx`
- Test: `tests/ui/card.test.tsx`

**Interfaces:**
- Produces: Card with elevated surface, subtle border, StatCard for metrics

- [ ] **Step 1: Update Card styles**
  Use vornix-surface bg, border with silver/10, rounded-lg

- [ ] **Step 2: Create StatCard**
  Display metric with large number, label, change indicator
  Use emerald for positive, red for negative

- [ ] **Step 3: Test card renders**
  Verify shadow, border, typography

- [ ] **Step 4: Commit**

---

### Task 8: Customer Dashboard Redesign

**Files:**
- Modify: `src/app/customer/dashboard/page.tsx`
- Create: `src/components/customer/DashboardOverview.tsx`
- Test: `tests/customer/dashboard.test.tsx`

**Interfaces:**
- Consumes: StatCard, Container, Grid
- Produces: Professional dashboard layout

- [ ] **Step 1: Redesign dashboard layout**
  Header with greeting, metrics grid 2x2 on mobile, 4x1 on desktop

- [ ] **Step 2: Add evaluation cards**
  Show active evaluations with progress bars, profit target

- [ ] **Step 3: Replace mock data UI**
  Use StatCard for Balance, Equity, P/L, Drawdown

- [ ] **Step 4: Test responsive layout**
  Verify dashboard usable on 375px width

- [ ] **Step 5: Commit**

---

### Task 9: Admin Dashboard Redesign

**Files:**
- Modify: `src/app/admin/dashboard/page.tsx`
- Create: `src/components/admin/AdminOverview.tsx`
- Test: `tests/admin/dashboard.test.tsx`

**Interfaces:**
- Produces: Admin overview with KPI cards, recent activity

- [ ] **Step 1: Redesign admin header**
  Clean header with stats summary

- [ ] **Step 2: Create KPI grid**
  Total users, active evaluations, total volume, risk violations

- [ ] **Step 3: Add recent activity feed**
  Table with user actions, timestamps

- [ ] **Step 4: Test layout**
  Verify admin dashboard professional appearance

- [ ] **Step 5: Commit**

---

### Task 10: Public Website Pages Redesign

**Files:**
- Modify: `src/app/public/products/page.tsx`
- Modify: `src/app/public/pricing/page.tsx`
- Modify: `src/app/how-it-works/page.tsx`
- Test: `tests/public/pages.test.tsx`

**Interfaces:**
- Produces: Professional public pages with consistent design

- [ ] **Step 1: Redesign products page**
  Product cards grid with filters for category, account size

- [ ] **Step 2: Redesign pricing page**
  Comparison table with features, checkmarks, pricing

- [ ] **Step 3: Redesign how-it-works**
  4-step process with numbered cards, illustrations

- [ ] **Step 4: Test pages render**
  Verify all public pages use design system

- [ ] **Step 5: Commit**

---

### Task 11: Mobile Responsive Fixes

**Files:**
- Modify: All page components
- Create: `src/styles/responsive.css`
- Test: `tests/ui/responsive.test.ts`

**Interfaces:**
- Produces: Mobile-first responsive layouts

- [ ] **Step 1: Audit current mobile views**
  Check homepage, dashboard, admin at 375px

- [ ] **Step 2: Fix navigation mobile**
  Hamburger menu works, overlay prevents scroll

- [ ] **Step 3: Fix tables for mobile**
  Horizontal scroll or card stack

- [ ] **Step 4: Test responsive breakpoints**
  320px, 768px, 1024px, 1280px

- [ ] **Step 5: Commit**

---

### Task 12: Loading and Empty States

**Files:**
- Create: `src/components/ui/LoadingState.tsx`
- Create: `src/components/ui/EmptyState.tsx`
- Create: `src/components/ui/ErrorState.tsx`
- Test: `tests/ui/states.test.tsx`

**Interfaces:**
- Produces: Consistent loading, empty, error components

- [ ] **Step 1: Create LoadingState**
  Skeleton loaders matching card layout, pulse animation

- [ ] **Step 2: Create EmptyState**
  Icon, title, description, CTA button
  Use for empty evaluations, no rewards yet

- [ ] **Step 3: Create ErrorState**
  Error icon, message, retry button
  Use for API failures

- [ ] **Step 4: Integrate states**  
  Update dashboard pages to show states

- [ ] **Step 5: Commit**

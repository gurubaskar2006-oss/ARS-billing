# TradeFlow — 6th Civilians Liquid Glass Design System

## 1. Philosophy

Inspired by Apple's iOS Liquid Glass and macOS frosted surfaces—without copying proprietary Apple assets. Built to be extracted and reused across future 6th Civilians Corporation software products.

- **Clarity First:** Financial figures, currency amounts, and form inputs use high-contrast typography (`tabular-nums`) and crisp surfaces.
- **Controlled Depth:** Frosted glass (`backdrop-filter: blur(16px) saturate(160%)`) with subtle specular top highlights and translucent borders, paired with `@supports not (backdrop-filter: blur(1px))` solid surface fallbacks for low-end Android browsers.
- **Accessible Motion:** 150–280ms spring/cubic-bezier transitions, honoring `prefers-reduced-motion: reduce`.
- **Touch Ergonomics:** Minimum `44px` (`min-h-11`) touch targets for mobile controls.

---

## 2. Color Tokens (CSS Variables)

### Light Mode (Sage & Emerald Neutral)
- `--bg-canvas`: `#F4F7F5`
- `--bg-elevated`: `#FFFFFF`
- `--glass-surface`: `rgba(255, 255, 255, 0.72)`
- `--glass-border`: `rgba(20, 35, 29, 0.08)`
- `--accent-primary`: `#176B50`
- `--accent-secondary`: `#68B99A`
- `--text-primary`: `#14231D`
- `--text-secondary`: `#65736D`
- `--status-success`: `#16A34A`
- `--status-warning`: `#D97706`
- `--status-error`: `#DC2626`

### Dark Mode (Deep Charcoal & Muted Mint)
- `--bg-canvas`: `#0B100F`
- `--bg-elevated`: `#141C19`
- `--glass-surface`: `rgba(20, 28, 25, 0.74)`
- `--glass-border`: `rgba(241, 245, 243, 0.10)`
- `--accent-primary`: `#65D6A6`
- `--accent-secondary`: `#3D9E78`
- `--text-primary`: `#F1F5F3`
- `--text-secondary`: `#A1AEA8`

---

## 3. Core Component Primitives (`src/components/glass/`)

- `GlassCard`, `GlassPanel`, `GlassButton`, `GlassInput`, `GlassSelect`, `GlassDialog`, `GlassSidebar`, `FloatingNavigation`, `GlassDropdown`
- `StatCard`, `CurrencyDisplay`, `PaymentStatus`, `CustomerAvatar`, `ProductCard`, `EmptyState`, `SkeletonLoader`, `ConfirmationDialog`, `ToastNotification`, `DataTable`, `SearchCommandMenu`

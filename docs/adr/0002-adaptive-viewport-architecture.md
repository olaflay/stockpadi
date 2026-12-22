# ADR 0002: Unified adaptive viewport shell and canonical multi-pane layouts

- Status: proposed
- Date: 2026-12-22
- Scope: application shell, navigation placement and registry, responsive tokens, safe areas, multi-pane layouts (Dashboard, Sell, Sales, Products, Contacts), secondary fixed chrome, and cross-device verification
- Builds on: `docs/adr/0001-canonical-application-flow.md`, `.agents/rules/design-system.md`, `docs/PRD.md` (Android 8+, 2GB RAM minimum, offline-first)

## Summary (plain language)

Instead of maintaining two separate page frames and three different navigation lists, OjàPadi will use **one adaptive shell** driven by CSS size rules, **one navigation list** filtered by user permissions, and **screen layouts matched to available space**:

- **Phones upright:** Bottom navigation bar (5 buttons max), one column.
- **Phones turned sideways (short height):** Slim icon side bar instead of a bottom bar so navigation does not eat vertical space.
- **Tablets:** Compact icon side bar with an expand button that reveals labels. Sits on the **left by default**, with a Settings toggle to move it to the **right** for one-handed right-thumb use.
- **Bigger laptops & desktops (`1200px+`):** Expanded side navigation on the left, main content/metrics in the middle, and a supporting right-hand pane for high-frequency actions and alerts on the Home screen.
- **Side-by-side work views (`840px+`):** Sell (products + live cart), Sales (list + receipt), Products (list + details), and Contacts (list + customer balance ledger).

No application code changes are part of this ADR. Implementation begins in phases after owner approval.

---

## Context & current codebase gaps

An audit of `frontend/src/` surfaced five structural problems that block clean adaptivity today:

1. **Two competing app shells:**
   - `frontend/src/app/(app)/layout.tsx` always mounts `BottomNav` at every viewport width (including wide desktop monitors) and caps `<main>` at `max-w-xl md:max-w-2xl`.
   - `frontend/src/features/shells/ExperienceShell.tsx` (`/business/*`, `/work/*`) mounts `AdaptiveNavigation` (a floating left `84px` rail from `md:` / `768px` upward), which overlaps the top-left hamburger button area of `TopStoreHeader`.
2. **Three diverging navigation registries:** `BottomNav.tsx`, `AdaptiveNavigation.tsx`, and `SideDrawer.tsx` define separate route lists, labels, casing, and icons (for example, `AdaptiveNavigation` omits `Expenses` and uses lowercase labels).
3. **Hardcoded bottom-bar couplings:** Fixed and sticky chrome across the app assumes a bottom nav bar is always present:
   - `ExpandableActionMenu.tsx`, `FAB.tsx`, `InstallBanner.tsx`, `MoreSheetModal.tsx`, `Toast.tsx`
   - Bulk-archive bar in `frontend/src/app/(app)/products/page.tsx`
   - Sticky footers in `expenses/new`, `purchases/new`, `sales/[id]`, `sales/[id]/share`, `settings/business`, `welcome`, `EditProductForm`, `NewProductForm`
   - `max-w-xl md:max-w-2xl` repeated in `TopStoreHeader.tsx`, `AuthProvider.tsx`, and multiple form pages.
4. **Incomplete landscape safe areas:** `frontend/src/app/layout.tsx` sets `viewportFit: "cover"` and `interactiveWidget: "resizes-content"`, yet layouts only pad `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` — omitting `left` and `right`, which lets UI collide with notches, Dynamic Islands, and gesture bars in landscape.
5. **No height, input, or posture axes:** Layout currently checks only horizontal Tailwind breakpoints (`sm:`, `md:`, `xl:`). Short landscape phones (`~390px` tall), split-screen tablets, foldables, and mouse/keyboard laptops are not modeled.

---

## Decision

### 1. One shell & one navigation registry

- Retire the structural split between `frontend/src/app/(app)/layout.tsx` and `frontend/src/features/shells/ExperienceShell.tsx` into a single **AppShell** scaffold (keeping `/business/*` and `/work/*` route aliases working seamlessly).
- Extract a single capability-filtered navigation registry (primary destinations + secondary operations + icon + label + active matcher + route prefix) consumed by:
  - Mobile bottom bar (capped at 5 destinations, with `More` sheet for secondary routes)
  - Tablet collapsible icon rail + expanded label panel
  - Laptop/desktop sidebar
  - Top-header menu drawer (only where needed on compact viewports; hidden once persistent side navigation shows all primary and secondary destinations).
- **Single mounted DOM tree:** Never mount two separate navbars toggled with `hidden md:block` (protects the 2GB RAM Android budget and keeps screen readers/focus order clean).

### 2. Four design axes (not device-name guessing)

| Axis | Signals | Purpose |
|---|---|---|
| **Width class** (M3 5-tier scale) | `<600px` Compact · `600–839px` Medium · `840–1199px` Expanded · `1200–1599px` Large · `≥1600px` Extra-Large | Controls nav shape, pane count, and grid density |
| **Height class** | `<480px` Short (landscape phones, short split windows) vs. Regular | Prevents bottom bars + headers from eating vertical space |
| **Input modality** | `(pointer: coarse)` vs. `(pointer: fine)` + `(hover: hover)` | Touch targets stay `≥44–48px` on touch; keyboard shortcuts & hover states activate for mouse/keyboard |
| **Posture & multi-window** | Dynamic resize, `env(safe-area-inset-*)` on all 4 edges, optional `horizontal-viewport-segments` | Protects notches/hinges/Android taskbar and preserves state on resize |

### 3. Viewport matrix & navigation behavior

| Viewport profile | Width / height | Navigation | Content panes | Notes |
|---|---|---|---|---|
| **Small & standard phones (portrait)** (iPhone SE, 360–430px Android, iPhone Pro) | `<600px`, height `≥480px` | Bottom bar (5 items max), `env(safe-area-inset-bottom)` | 1 pane | One UI thumb reach; `More` sheet for secondary items; existing sticky filter bars |
| **Phones (landscape)** | `height < 480px` & `pointer: coarse` | Slim edge icon rail (`56–64px`), padded with `safe-area-inset-left/right` | 1 pane (compact header) | Stops the `68px` bottom bar + header from consuming ~40% of screen height |
| **Tablet upright / Z Fold inner / narrow split-screen** | `600–839px` | Collapsible icon rail (`76px`), expand toggle opens labels (`228px` overlay so content never jumps) | 1 pane (fluid grids) | Left by default; switchable to **right** via Settings handedness toggle |
| **Tablet landscape / small laptop / 2-up desktop split** | `840–1199px` | Collapsible icon rail (`76px`), expand toggle reveals labels (`228px`; inline push at `≥1024px`, overlay below `1024px`) | **2 panes** on Sell, Sales, Products, Contacts; 1 roomy column on Dashboard | Keeps Dashboard free of cramped 3-column squeeze below `1200px` |
| **Laptop (3-column Dashboard)** | `1200–1599px` | Expanded left sidebar (`228px`, collapsible to `76px` icons) | **3 panes** on Dashboard; **2 panes** on Sell, Sales, Products, Contacts | Metrics centered (`minmax(0,1fr)`, `max-w-3xl`), actions/alerts right (`320px`) |
| **Desktop & widescreen** | `≥1600px` | Expanded left sidebar (`240px`, collapsible) | Centered `max-w-[1600px]` 3-pane Dashboard; generous gutters | Caps line lengths so numbers and text stay scannable |
| **Zoomed 200–400% / narrow split (`≤320px`)** | Reflows naturally to `<600px` | Bottom bar | 1 pane | WCAG 2.2 `1.4.10 Reflow` — zero horizontal page scrolling |

#### Tablet rail side preference (left default + right toggle)

- Store preference as `navRailSide: "start" | "end"` (default `"start"` / left in LTR).
- Apply `data-nav-side="start|end"` in the pre-hydration theme/init script in `frontend/src/app/layout.tsx` (same pattern as `data-theme`) so there is **zero layout flash** on refresh.
- Apply the toggle in **Settings → Appearance / Display** with plain copy: *"Side menu position (tablets): Left (default) / Right"*.
- On **`≥1200px` laptop/desktop**, navigation stays anchored on the **left** (matching the owner's laptop layout and desktop muscle memory), with the Dashboard action pane on the right.

### 4. Laptop Dashboard right-hand column (research-based recommendation)

Benchmarking retail POS and M3's **Supporting Pane** layout shows the highest-value right pane holds **immediate actions and exceptions**, while **status figures** stay centered:

- **Center pane (monitor & act on best sellers):**
  1. `Today's sales` hero card (with date selector + primary CTA)
  2. `2×2` KPI grid (`Net cash`, `Inventory`, `Owed to you`, `Low stock`)
  3. `Quick sell` top-moving items (compact 1-tap `+ Sell` rows directly below the figures)
- **Right supporting pane (`320px` at `1200–1599px`, `360px` at `≥1600px`, sticky below header):**
  1. **Quick actions** (`Sell`, `New item`, `Restock`, `Expense` / `Audit`) arranged in a compact `2×2` flat tonal grid — no horizontal scroll, predictable thumb/mouse target.
  2. **Attention alerts** (expiring items / low-stock summary — shown only when active so urgent issues stay visible without burying metrics).
  3. **Close today's register** card (when user has `SUBMIT_RECONCILIATION`) — sits naturally at the bottom of the action column, mirroring the daily shop workflow.
- **Role-aware fallback:** For worker accounts with few or no right-pane actions, hide the empty right pane and expand the center column cleanly (`max-w-3xl`) instead of rendering blank space.

### 5. Canonical side-by-side layouts (`≥840px` Expanded and above)

| Screen | Ratio & sizing | Left pane | Right pane | Ergonomic basis |
|---|---|---|---|---|
| **Sell (`/pos`)** | `~60 / 40` (cart `min 320px`, `max 420px`) | Search + sticky category strip + product grid | Persistent live cart, totals, customer attach, payment trigger pinned bottom-right | Matches Square POS, Toast POS, and Shopify POS split-screen checkout ergonomics |
| **Sales (`/sales`)** | `38 / 62` (list `min 320px`, `max 420px`) | Search + compact sticky filters + sales list | Receipt detail view (void/refund/share inline without losing scroll position) | M3 List–Detail; Samsung One UI `38/62` |
| **Products (`/products`)** | `38 / 62` (list `min 320px`, `max 420px`) | Search + compact sticky filters + product list | Product details, stock ledger summary, quick edit action | M3 List–Detail |
| **Contacts (`/contacts`)** | `38 / 62` (list `min 320px`, `max 420px`) | Search + filter chips + contact list | Customer credit ledger & record-payment panel | M3 List–Detail |
| **Forms & wizards** (`/products/new`, `/purchases/new`, `/expenses/new`, `/close-day`) | Single focused column (`max-w-2xl`) | Centered inside the available content pane | Sticky save bar scoped to content pane width (not full viewport edge-to-edge) | Prevents awkwardly wide input lines |

**State continuity on resize:** Selecting a sale, product, or contact uses route/query state (not trapped local component state) so resizing from phone → tablet → laptop keeps the selected item, cart items, filter query, and scroll position intact.

### 6. Shell inset tokens & secondary chrome decoupling

Replace hardcoded `bottom-[calc(var(--nav-dock-height)+...)]` and `max-w-xl md:max-w-2xl` offsets with shell-owned CSS custom properties updated by breakpoint and `data-nav-side`:

- `--shell-nav-start` (sidebar/rail width on left, `0px` otherwise)
- `--shell-nav-end` (rail width on right, `0px` otherwise)
- `--shell-nav-bottom` (`var(--nav-dock-height)` on mobile portrait, `0px` when nav is on the side)
- `--shell-safe-top`, `--shell-safe-bottom`, `--shell-safe-left`, `--shell-safe-right` (`env(safe-area-inset-*, 0px)`)

Every floating/sticky overlay (`FAB`, `ExpandableActionMenu`, `Toast`, `InstallBanner`, `ServiceWorkerRegister` update prompt, bulk-archive bar, sticky form footers) positions relative to those shell tokens — never directly to `var(--nav-dock-height)`.

### 7. Browser compatibility, keyboard, & 2GB Android guardrails

- **SSR & hydration safety:** Switch shell geometry strictly with CSS media/container queries (`@media`, `@container`) and pre-hydration `data-nav-side` / `data-nav-expanded` attributes — zero `window.innerWidth` branching during React render.
- **Virtual keyboard:** Keep `interactiveWidget: "resizes-content"` and `100dvh` (`100svh` fallback) for Chrome/Android and modern Safari, plus retain the `visualViewport` listener inside `KeyboardScrollHandler` for older iOS Safari versions that do not shrink the layout viewport.
- **Foldables / dual-screen:** Progressively enhance with `@media (horizontal-viewport-segments: 2)` and `env(viewport-segment-width 0 0)` so future dual-screen/foldable panes avoid placing text across a physical hinge.
- **Keyboard & pointer polish (`(pointer: fine)`):** `/` or `Ctrl/Cmd+K` focuses header search, `Esc` closes expanded rail / sheets / trays, visible `:focus-visible` rings on every rail item and pane card, and `aria-expanded` + `aria-controls` on the tablet rail expand toggle.
- **Low-end Android (`data-experience="lean"` / `"reduced"`):** Keep `AdaptiveExperience.tsx` budgets intact — avoid `backdrop-filter` blur on side rails/panes in lean mode, use transform/opacity-only transitions, and keep motion at `0ms` when reduced motion is active.
- **Desktop PWA chrome:** Reserve header compatibility with `display-mode: window-controls-overlay` (`env(titlebar-area-*)`) as optional polish later without blocking Phase 1–3.

---

## Phased implementation plan (awaiting approval)

1. **Phase 1 — Unified shell, single nav registry & inset tokens:** Merge `(app)/layout.tsx` and `ExperienceShell.tsx`, create one capability-filtered nav model, wire all 4 `safe-area-inset-*` edges, migrate secondary fixed/sticky chrome to `--shell-*` tokens, and keep phone behavior visually identical.
2. **Phase 2 — Phone landscape + tablet collapsible icon rail + handedness setting:** Add short-height landscape rail (`<480px` tall touch), Medium/Expanded icon rail (`600–1199px`) with expand/collapse label toggle, `data-nav-side` pre-hydration support, and the Settings toggle (Left default / Right).
3. **Phase 3 — Laptop 3-column Dashboard (`≥1200px`):** Move Dashboard Quick actions, active alerts, and Close today's register into the sticky right supporting pane with center metrics + Quick sell and graceful worker fallback; add desktop keyboard shortcuts.
4. **Phase 4 — Canonical side-by-side screens (`≥840px`):** Add persistent split views for **Sell** (catalog + cart), **Sales** (list + receipt), **Products** (list + detail), and **Contacts** (list + credit ledger), using URL/query selection so resize never loses state.
5. **Phase 5 — Cross-viewport verification & real-device sign-off:** Run automated matrix, WebKit checks, WCAG 2.2 checks, and owner checks on real phone, tablet, and laptop.

---

## Verification & acceptance gates (what proves it is right)

- **Automated Playwright matrix** across 10 profiles (`320×568`, `390×844`, `844×390` landscape phone, `600×960`, `768×1024`, `1024×768`, `1280×720`, `1440×900`, `1920×1080`, plus WebKit when `PLAYWRIGHT_INCLUDE_WEBKIT=1`):
  - Zero horizontal overflow (`scrollWidth <= innerWidth`)
  - Zero occluded interactive elements (nav, FAB, toast, sticky footers, header search)
  - Zero clipping under simulated safe-area insets (top/bottom/left/right)
  - Zero lost state (cart items, search query, selected item) when resizing smoothly across `390 → 768 → 1280 → 390`
  - Tablet rail expand/collapse and Left/Right setting persist across reload with zero flash
  - `CLS = 0` during initial load and resize
- **Accessibility & performance checks:** Single mounted nav landmark, WCAG 2.2 AA contrast in light and dark modes, `≥44–48px` targets on `(pointer: coarse)`, valid keyboard navigation & focus traps on `(pointer: fine)`, 400% zoom / `320px` Reflow compliance, clean `lint` / `typecheck` / `build` / full unit & integration suites.
- **Real-device verification (owner has phone, tablet, laptop):** Complete three timed tasks on each device *(ring a 3-item sale, filter products and inspect stock, review today's sales + alerts)* with zero missed taps, clipped controls, or lost context.

---

## Rejected alternatives

1. **Always put the tablet rail on the right without a left default or setting.** Rejected because jumping navigation `bottom → right (tablet) → left (laptop)` breaks spatial memory during resize/rotation and conflicts with M3, Apple HIG, One UI defaults, and left-handed users. Providing left default + a right-side toggle satisfies right-thumb preference cleanly.
2. **Enable the 3-column laptop dashboard at `1024px`.** Rejected because `1024px` minus a `228px` nav rail and `320px` right pane leaves `<480px` for metrics — tighter than a large phone in landscape. Starting at `1200px` keeps all three panes comfortable.
3. **Mount separate mobile/tablet/desktop navbars and hide with CSS.** Rejected because duplicate DOM trees hurt 2GB-RAM Android performance, complicate focus/screen-reader accessibility, and drift out of sync (as already happened between `BottomNav` and `AdaptiveNavigation`).
4. **Drive breakpoints via JS `window.innerWidth`.** Rejected because SSR renders one shape and client hydration flashes another, causing CLS and flicker.

---

## Evidence

- Current shells: `frontend/src/app/(app)/layout.tsx`, `frontend/src/features/shells/ExperienceShell.tsx`
- Current navigation registries: `frontend/src/components/ui/BottomNav.tsx`, `frontend/src/components/ui/AdaptiveNavigation.tsx`, `frontend/src/components/ui/SideDrawer.tsx`
- Header, viewport metadata, and tokens: `frontend/src/components/ui/TopStoreHeader.tsx`, `frontend/src/app/layout.tsx`, `frontend/src/styles/tokens.css`, `frontend/src/components/ui/AdaptiveExperience.tsx`
- Device support baseline: `docs/PRD.md` line 97 (Android 8+, 2GB RAM minimum; iOS Safari supported)
- Primary external references:
  - Material Design 3 Adaptive Layouts & Window Size Classes (`https://m3.material.io/foundations/layout/applying-layout/window-size-classes`)
  - Apple HIG Layout & Adaptivity (`https://developer.apple.com/design/human-interface-guidelines/layout`)
  - Samsung One UI Large Screen & Foldable Layout (`https://developer.samsung.com/one-ui/large-screen/layout.html`)
  - W3C CSS Viewport Segments API (`https://www.w3.org/TR/css-viewport-segments-1/`)
  - MDN CSS Container Queries (`https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries`)

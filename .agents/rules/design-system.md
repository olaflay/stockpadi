# Design System — StockPadi

This file names the specific choices for this product. The reasoning behind every rule here lives in `.agents/rules/zero-ai-slop-design.md`, read that first if anything here seems arbitrary, it isn't, it's derived from that skill's product-shape table.

## Ergonomics: Samsung One UI; visual language: Material 3 Expressive

This product is a mobile-first PWA for a cost- and data-sensitive market, used mostly one-handed by a cashier who is also holding a phone or handling stock in the other hand. That is exactly the shape One UI is built for. Concretely, this means:

- Every primary screen splits into a top viewing area and a bottom interaction area. Product search, checkout confirmation, and any primary action live in the bottom third of the screen, reachable by thumb without adjusting grip.
- Focus blocks (card containers with a deliberately large corner radius) are used to pull the eye to the one thing that matters on a given screen, the current sale total during checkout, the low-stock count on the dashboard, not applied uniformly to every card as decoration.
- Layout and feature availability adapt to device and screen size, not just CSS breakpoints. A cheap Android phone and a larger tablet used at the owner's desk should each feel like the right tool for that device, not a squeezed or stretched version of the other.

## Borrowed: Meta's data-lite discipline

This product borrows Meta's engineering discipline around accessibility and reach at scale, specifically:

- WCAG AA contrast is a hard requirement on every screen, checked, not eyeballed.
- Every screen must stay usable on a limited data plan and a low-end device. No layout that only works after a fast first paint, no blocking on a heavy asset before the interface becomes usable.
- Tokens for color, type, and spacing are the actual source of truth the code builds from. If a design value only exists in someone's head or a screenshot, it is not implemented yet.

## What this rules out (see the full ban list in zero-ai-slop-design.md)

No purple-to-blue gradient hero. No glassmorphism as decoration. No emoji standing in for real icons, especially for status or action icons in the POS flow where clarity under time pressure matters. No hardcoded hex or pixel values in components, everything comes from a named token.

## The screen-state checklist (non-negotiable per screen)

Every primary screen (Dashboard, Products, POS, Reports) must explicitly handle: empty, loading (skeleton, not a spinner, for anything over 300ms), offline (a persistent, non-blocking banner, never a modal), sync-in-progress, error (plain language plus a retry action, never a raw error code), success (a brief dismissible toast, never a modal that blocks the next action on a high-frequency screen like POS), permission-denied (states which role is required), and no-data-matching-filter as distinct from no-data-exists.

### Zero Dead Ends & Standardized State Cards (Strict Rule)
- **Never trap a user in an empty, error, offline, or zero-inventory state**: Every non-ideal state MUST provide an immediate, unambiguous go-to CTA button (e.g. "Add a product", "Adjust to available stock", "Restock", "Go to Dashboard", or "Resume Selling").
- **State Card Standardization**: All state views (`EmptyState`, `NoResultsState`, `ErrorState`, `PermissionDenied`, and offline pages) share a consistent layout: `max-w-sm` container, shared, contextual illustrations for empty/no-results states (56px tonal icon circles for errors and permission states), `title-lg` bold heading, `body` muted description, and standardized primary/secondary action buttons. No ad-hoc disjointed card styles across screens.
- **Cart & Inventory Dead-End Prevention**: If a product has zero stock or requested quantity exceeds available inventory, the POS cart must never crash or throw an unhandled error at checkout. The system must proactively clamp steppers, highlight affected rows, provide 1-tap "Adjust to available" / "Remove" CTAs, and disable checkout with an explanatory alert until resolved.

## Selection states: two intentional idioms, not drift

Two different visual treatments for "this one is selected" both exist on purpose:

- **Chips/segmented controls** use secondary tonal selection (`bg-secondary-container` and `text-on-secondary-container`); compact option trays use solid secondary for the selected item. Primary brand fill is reserved for the main committing action. Legacy pickers awaiting migration may still use a solid `bg-brand-accent` fill — these are single-choice pickers where the selected option needs to read instantly at a glance.
- **BottomNav's active tab** uses a secondary-container pill behind the icon (M3's Navigation Bar "active indicator") — persistent chrome you look at constantly shouldn't shout as loud as a one-off choice.

Icon color: see `src/components/ui/icon-tone.ts`. Every icon outside BottomNav carries a tone (brand/success/warning/danger/neutral) tied to real meaning, never assigned for variety. Currently wired into SettingsRow and Reports; extend new icon-bearing rows through the same file rather than hardcoding a color.

Tap feedback: `src/components/ui/Ripple.tsx` (`RippleButton`/`RippleLink`) is the default for a tappable card or list row — Settings, Dashboard, Products, Sales, Staff, and POS's product rows use it. A plain `<button>`/`<Link>` for a card is a gap to close, not a second accepted style.

## Connected & Segmented Component Groups (M3 Shape Morphing Standard)

When grouping controls together horizontally into a unified visual cluster (e.g. SearchBar paired with barcode camera scanner and multi-action menu buttons, or segmented mode switches):

1. **Hairline Spacing (`--space-connected-gap: 2px`)**: Sibling items in a connected cluster must never overlap with negative margins (`-space-x-px`) or use arbitrary pixel values. They sit separated by the tokenized hairline spacing `--space-connected-gap: 2px` (or `gap-[var(--space-connected-gap)]`).
2. **Context-Aware Curvature**:
   - **Exterior sides** (outer ends of the cluster with no adjacent sibling) preserve the standard control corner radius: `--radius-control` (12px / 0.75rem).
   - **Interior sides** (sides facing an adjacent sibling) are flat (`border-radius: 0`).
   - **Conditional Sibling Awareness**: If a trailing or leading sibling is conditionally unmounted (e.g. a cashier role without product-edit privileges omitting the 3-dots menu), the newly outermost element must dynamically switch to an exterior radius (`rounded-segmented-end`), never leaving a flat edge facing empty space.
3. **Responsive Active & Focus Shape Morphing**:
   - When any connected item in the cluster is pressed (`:active`) or receives focus (`:focus-visible`, `:focus-within`), its flat corners dynamically morph into the full `--radius-control` (12px / 0.75rem) and it elevates (`z-index: 10` or `20`).
   - This provides immediate physical clarity and tactile feedback, popping the active control out of the cluster so its focus rings and touch feedback are never clipped by sibling borders.
   - Morphing transitions strictly follow the tokenized motion curve: `transition: border-radius var(--motion-duration-short) var(--easing-standard)`. On release or blur, the item smoothly morphs back to its flat connected edge.
4. **Zero-Hardcoding Law**:
   - Use `.rounded-segmented-start`, `.rounded-segmented-middle`, and `.rounded-segmented-end` helper classes or the token variables `--radius-segmented-start`, `--radius-segmented-middle`, `--radius-segmented-end`, and `--space-connected-gap`. Never hardcode pixel values in components.

## UX writing standard (locked)

All user-facing copy follows **UN Plain Language Guidelines** and **Microsoft Style Guide** principles. This ensures clarity for Nigerian retail users and international audiences alike.

- **Casing**: sentence case for all headings and labels ("Save changes", not "Save Changes")
- **Voice**: direct, respectful, present tense. Address the user as "you"
- **Error messages**: explain what happened and what to do next. Never expose error codes, stack traces, or backend details
- **Empty states**: say what's missing and how to fix it
- **Success messages**: confirm completion briefly. No database or technical language

## Before shipping any screen

Run the twelve-point checklist in Section 6 of `zero-ai-slop-design.md`. Name the lead system in the PR description or a code comment. Three or more hits against that skill's ban list means stop and redesign, not polish further.

## Material 3 Expressive visual roles (owner approved)

Retain One UI reach and data-lite constraints. Use Material 3 Expressive for visual hierarchy, tonal containment, rounded standalone search, meaningful shape variation, and state-driven motion.

- Primary brand: main committing action. Never recolor business branding to imitate a reference.
- Secondary/on-secondary and secondary-container/on-secondary-container: selected navigation, filters, tonal buttons and floating action menus. Default palette is a soft periwinkle with dark blue ink, matching the supplied Drive references.
- Tertiary/on-tertiary and tertiary-container/on-tertiary-container: warm supporting emphasis, used sparingly. Never substitute these for stock, payment, success, warning or error roles.
- Surfaces: cool tonal levels separate content without decorative outlines. Search uses surface-container-high against surface; at least two tonal levels separate them.
- Header: surface background and on-surface icons. Search is 56px high with a full radius. On widths below 36rem, search gets its own full-width row; navigation, save state and alerts retain their touch targets above it. At wider widths these share one grid row. Product lookup placeholder is exactly “Search for products”.
- Text and icons always use their paired on-color role. New pairs require measured contrast, including explicit dark mode and system dark mode.
- Shape: fully rounded standalone search and selectable chips; rounded rectangle action buttons; larger focus blocks. Do not make every surface the same radius.
- Motion communicates opening, selection and progress. Respect reduced-motion and lean-device modes; avoid decorative continuous motion.

Sources: https://m3.material.io/components/search/guidelines , https://m3.material.io/styles/color/the-color-system/ , https://design.google/library/expressive-material-design-google-research .

Verification serves TRUST promise 9: shared control behavior tests, header lookup tests, TypeScript checking and measured color-pair contrast. Rendered device measurements remain unverified when the development preview cannot run.

Header surface is explicitly neutral: `--color-app-header` / `--color-on-app-header` follow the light/dark surface pair. Brand accent must never be used as the shared app-header background. This applies to Dashboard, Products, Sell and secondary pages.

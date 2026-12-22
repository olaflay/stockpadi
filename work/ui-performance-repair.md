# UI, offline, and sync repair verification

TRUST promises served: 6 (safe, bounded offline synchronization) and 9 (responsive, understandable navigation).

## Confirmed production sync defect

The hosted database was two migrations behind source and `products.image_path` was missing. The deployed pull service selects that column, so requests could fail even when the client was otherwise online. Applied the repository migrations through `backend`'s `npm run db:migrate`. The schema verifier now reports migration head `20261221150000`, no missing migrations, and no schema drift warnings. A read-only REST schema query for `products(id,image_path,version)` succeeds. Hosted `/api/version` responds 200; unauthenticated sync endpoints correctly return 401. A real signed-in hosted sync still requires authenticated verification and is not claimed here.

## Client repairs

- Failed background sync cycles use a bounded cooldown, and offline use does not issue sync requests. Manual and sale-triggered sync are unaffected.
- Product photo create/edit is online-only. Photos are network-only, without a client photo cache or upload queue. Offline selling remains available; restricted actions open the app's reconnect dialog.
- Product actions no longer leave an invisible hit area over the right side of the list. Scanner picker and product action sheet use portalled modals above the navigation.
- Home has a compact single-row action strip, a shorter sales card, and bundled optimized illustration assets. Search headers share a neutral surface, aligned controls, and generous field-to-icon spacing. Navigation uses Home, green selection, and active More destination labeling.

## Executed checks (2026-12-22)

- `git diff --check`: passed (exit 0).
- `frontend npm run lint`: passed (exit 0, 0 errors, 0 warnings).
- `frontend npm run typecheck`: passed (exit 0).
- `frontend npm run build`: passed (exit 0; secret scan clean, Serwist SW bundled, webpack compiled in 56s, TypeScript finished in 27.3s, `85/85` static pages generated).
- `backend npm run build`: passed (exit 0).
- `backend` test suite (prior run recorded in brief, no backend changes since): 43 files, 315 tests passed with `--maxWorkers=2`.
- `frontend npm test -- --maxWorkers=2`: **154/154 files passed, 752/752 tests passed** (exit 0; error-path logging was expected and assertions passed).
- `frontend npm run typecheck`: passed (exit 0) on the final adaptive-shell tree.
- `frontend npm run lint`: passed (exit 0) on the final adaptive-shell tree.
- `node --test scripts/verify-deployment.test.mjs`: passed (1/1), covering stale frontend rewrite detection.
- `npx playwright test e2e/ui-repair.spec.ts e2e/dashboard-chrome.spec.ts --workers=1`: **12/12 passed** across `desktop-chromium` and `android-sized-chromium` (exit 0, 1.1m).
  - *Test repair in [ui-repair.spec.ts](file:///c:/Users/ADMIN/Desktop/stockpadi/frontend/e2e/ui-repair.spec.ts):* Chromium's `getComputedStyle(el, "::-webkit-search-cancel-button")` returns the input element's own `"auto"` value even when the compiled stylesheet hides the native button (verified pixel-for-pixel: production CSS emits `.search-bar-input::-webkit-search-cancel-button{appearance:none}`, focused+hovered renders identically to `appearance:none;display:none` and differs from unstyled input). Updated line 42 to verify the active CSS rule in `document.styleSheets` alongside single `"Clear search"` control count.
  - *Coverage added:* added a 390px E2E test for Sell (`/pos`) and Sales (`/sales`) covering shared neutral header search, control alignment and >=8px gaps, zero horizontal overflow, direct scanner FAB on Sell, single clear button behavior, and screenshots.

## Visual inspection findings & screenshots

- Home (`home.png`, desktop & Android): neutral app header, clean storefront WebP illustration with transparent edges, concentric CTA radius (`View sales & receipts`), dot-separated summary (`1 sale · ₦250 cash · ₦0 credit`), single-row Quick actions strip, crisp transparent KPI WebP illustrations inside cards, green active pill on `Home`.
- Products (`catalogue-320.png`, `catalogue-390.png`, `catalogue-768.png`, `catalogue-search-390.png`): aligned neutral search header with >=8px gaps, single `⋮` menu, crisp product rows, right-edge scrolling works, modal sheet z-index > 45, zero horizontal overflow, single `×` clear button on focused+hovered search (`catalogue-search-390.png`), floating `+` action button clears BottomNav. Minor note: at 320px width, `"Search for products"` placeholder clips to `"Search for produ"` (functional, no overflow).
- Sell (`sell-390.png`): neutral header search, aligned controls, direct camera scanner FAB in soft secondary tonal style, green active pill on `Sell`, zero overflow.
- Sales (`sales-390.png`): neutral header search with back button, aligned controls, active destination labeling (`Sales` highlighted in the `More` slot), zero overflow. Minor note: Sales scanner FAB uses solid green `bg-brand-accent` while Sell uses soft secondary tonal `bg-[var(--color-action-secondary)]`.

Screenshot paths:
- `frontend/test-results/dashboard-chrome-Home-has--b9adb-k-without-covering-controls-android-sized-chromium/home.png`
- `frontend/test-results/dashboard-chrome-Home-has--b9adb-k-without-covering-controls-desktop-chromium/home.png`
- `frontend/test-results/ui-repair-catalogue-contro-ceedf-during-API-failure-at-320px-android-sized-chromium/catalogue-320.png`
- `frontend/test-results/ui-repair-catalogue-contro-ad45e-during-API-failure-at-390px-android-sized-chromium/catalogue-390.png`
- `frontend/test-results/ui-repair-catalogue-contro-ad45e-during-API-failure-at-390px-android-sized-chromium/catalogue-search-390.png`
- `frontend/test-results/ui-repair-catalogue-contro-dddd0-during-API-failure-at-768px-android-sized-chromium/catalogue-768.png`
- `frontend/test-results/ui-repair-Sell-and-Sales-s-5e09c-access-and-clean-navigation-android-sized-chromium/sell-390.png`
- `frontend/test-results/ui-repair-Sell-and-Sales-s-5e09c-access-and-clean-navigation-android-sized-chromium/sales-390.png`

## Pending before release sign-off

## Adaptive shell review repairs

- Back buttons remain visible on side-rail viewports; only the compact drawer hamburger is hidden there.
- Persistent rails respect route, search, and keyboard visibility while remaining available during the desktop POS cart flow.
- The disposable browser owner now includes a primary branch and initial stock ledger movement, so adaptive POS verification exercises the real charge-enabled state.
- Adaptive viewport suite: 4 tests passed on desktop Chromium and Android-sized Chromium after these repairs.

1. **Authenticated hosted sync verification:** requires a signed-in session or designated test tenant (do not mutate production business data) to confirm bounded retry backoff and reconnect recovery against the live API.
2. **Release verification gate (`.agents/rules/testing-and-qa.md`):** local endpoint inventory is covered by `backend/src/app.test.ts` and the deployment verifier test. Remote CI/deployment status and post-deploy smoke checks remain pending because this turn pushed branches but did not deploy them.
3. **Real-device check:** browser UI checks used a disposable local owner fixture; the installed PWA frontend has not been redeployed or verified on physical Android hardware.

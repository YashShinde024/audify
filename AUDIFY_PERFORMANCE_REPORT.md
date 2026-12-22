# Audify Performance & Static-First Architecture Report

**Project:** Audify by Nyxen × Xpert Melody (`https://audify.nyxen.in`)  
**Repository:** `https://github.com/yashshinde024/audify`  
**Framework:** Next.js 16.4.2 (App Router, Turbopack), React 19.3.0  
**Date:** December 21, 2026

---

## 1. Confirmed Causes of Unnecessary Vercel Fluid Active CPU Usage

Baseline audit of the repository identified **one root cause** forcing every page route in the application into dynamic server-side rendering (`ƒ`):

- **`src/app/layout.tsx` called `await cookies()` from `next/headers`** (lines 81 & 159) solely to read the `audify-theme` cookie for the initial `<html>` `dark` class.
- In Next.js App Router, calling `cookies()` in the root layout opts **all descendant routes** out of static generation and forces Vercel serverless execution on every page view, even though Audify already had a pre-hydration `<script>` and a client-side `ThemeProvider`.
- A full scan of `src/` for `next/headers`, `force-dynamic`, `revalidate`, `noStore`, `cookies(`, `headers(`, and `searchParams` confirmed **no other server-side dynamic rendering APIs** exist anywhere in the codebase.

Secondary client-side performance and bundle findings:
- **`lamejs` MP3 encoder eager-loading:** `src/lib/audio/encoders.ts` statically imported `lamejs`, `MPEGMode`, `Lame`, and `BitStream`. Because `StudioShell` mounts `<FloatingAudioController />` (which imports `useEditorStore` → `@/lib/audio-engine` → `./encoders`), `lamejs` was pulled into the initial bundle across pages even when users never exported MP3 audio.
- **Duplicate decode buffer allocation:** `src/lib/audio/decoding.ts` called `audioCtx.decodeAudioData(arrayBuffer.slice(0))`, duplicating the raw audio file in browser memory before decoding even though `arrayBuffer` was never reused.
- **Repeated impulse response synthesis:** `src/lib/audio/renderer.ts` recomputed deterministic stereo reverb impulse responses on every render even with identical sample rate, decay, and damping parameters.
- **Unrevoked tool blob URLs:** `src/components/tools/tool-workspace.tsx` did not revoke generated `blob:` URLs on result replacement, reset, or component unmount.
- **Eager Studio workstation imports:** `src/components/editor/editor-shell.tsx` statically imported `AudioPlayer`, `SoundSelector`, `ProcessAndOutput`, and `MusicEditFacts` even in the empty pre-upload state.

---

## 2. Before-and-After Route Rendering Classification

Baseline (`npm run build` before changes) vs. post-optimization (`npm run build` after changes):

| Route | Before | After | Notes |
| --- | :---: | :---: | --- |
| `/` | `ƒ` Dynamic | `○` Static | Prerendered static HTML |
| `/_not-found` | `ƒ` Dynamic | `○` Static | Prerendered static 404 |
| `/about` | `ƒ` Dynamic | `○` Static | Prerendered static HTML |
| `/aeo` | `ƒ` Dynamic | `○` Static | Prerendered static HTML |
| `/api/contact` | `ƒ` Dynamic | `ƒ` Dynamic | **Retained** — legitimate server endpoint |
| `/blog` | `ƒ` Dynamic | `○` Static | Prerendered static HTML |
| `/blog/what-is-audify-browser-audio-workstation` | `ƒ` Dynamic | `○` Static | Prerendered static HTML |
| `/contact` | `ƒ` Dynamic | `○` Static | Static UI; submits to `/api/contact` |
| `/effects` | `ƒ` Dynamic | `○` Static | Static shell + client `<Suspense>` workspace |
| `/faq` | `ƒ` Dynamic | `○` Static | Prerendered static HTML |
| `/geo` | `ƒ` Dynamic | `○` Static | Prerendered static HTML |
| `/help/performance` | `ƒ` Dynamic | `○` Static | Prerendered static HTML |
| `/how-it-works` | `ƒ` Dynamic | `○` Static | Prerendered static HTML |
| `/opengraph-image.png` | `○` Static | `○` Static | Metadata asset |
| `/presets` | `ƒ` Dynamic | `○` Static | Prerendered static HTML |
| `/privacy` | `ƒ` Dynamic | `○` Static | Prerendered static HTML |
| `/robots.txt` | `○` Static | `○` Static | Metadata asset |
| `/seo` | `ƒ` Dynamic | `○` Static | Prerendered static HTML |
| `/sitemap.xml` | `○` Static | `○` Static | Metadata asset |
| `/studio` | `ƒ` Dynamic | `○` Static | Static shell + client `<Suspense>` Studio |
| `/terms` | `ƒ` Dynamic | `○` Static | Prerendered static HTML |
| `/tools` | `ƒ` Dynamic | `○` Static | Prerendered static HTML |
| `/tools/[slug]` (15 routes) | `ƒ` Dynamic | `●` SSG | All 15 finite slugs prerendered; `dynamicParams = false` |
| `/twitter-image.png` | `○` Static | `○` Static | Metadata asset |

**Summary:**
- **Before:** 4 static, **36+ dynamic** (every page route + 15 tool routes + `/_not-found` + `/api/contact`).
- **After:** **39 static / SSG** (`○` / `●`), **1 dynamic** (`/api/contact`).
- Full `output: "export"` was **not** forced because the app requires `/api/contact` plus configured redirects (`/audio-guide`, `/guide` → `/how-it-works`) and security headers in `next.config.ts`.

---

## 3. Theme Architecture Changes

- Removed `import { cookies } from "next/headers"` and `await cookies()` from `src/app/layout.tsx`; converted `RootLayout` from `async` to synchronous.
- Kept the default `<html className="... dark">` attribute for Audify's DAW-native default and deterministic SSR HTML.
- Hardened the synchronous pre-hydration `<script>` in `src/app/layout.tsx`:
  - Validates values against `"dark" | "light"` across `audify-theme`, `audiomorph-theme`, and `svaraya-theme` before falling back to `prefers-color-scheme`.
  - Updates both `document.documentElement.classList` and `document.documentElement.style.colorScheme` before first paint to prevent FOUC.
  - Removed the unnecessary `document.cookie` write.
- Refactored `src/components/layout/theme-provider.tsx`:
  - Exports `DEFAULT_THEME`, `readStoredTheme()`, `resolveInitialTheme()`, and `applyThemeClass()`.
  - Uses `useSyncExternalStore` with deterministic SSR snapshot (`initialTheme` = `"dark"`) and live client snapshot (`resolveInitialTheme`) for zero hydration mismatches and zero cascading `setState` effects.
  - Subscribes to OS `prefers-color-scheme` changes (when no explicit key is stored) and cross-tab `storage` events; handles unavailable `localStorage` gracefully and cleans up transition timers on rapid toggles.
  - Preserves smooth `theme-transitioning` CSS and `startViewTransition` animations.
- Added unit tests in `src/components/layout/__tests__/theme-provider.test.ts` (5 tests covering SSR default, canonical key priority, legacy key fallback, invalid value fallback, and unavailable storage).

---

## 4. Files Modified / Added

| File | Change |
| --- | --- |
| `src/app/layout.tsx` | Removed `cookies()` dependency; made `RootLayout` synchronous; hardened pre-hydration theme script. |
| `src/components/layout/theme-provider.tsx` | Hydration-safe deterministic init, `readStoredTheme()`, legacy key & unavailable-storage handling, timer cleanup, memoized context value. |
| `src/components/layout/__tests__/theme-provider.test.ts` | New unit test suite (5 tests) for static-compatible theme resolution. |
| `src/app/tools/[slug]/page.tsx` | Added `export const dynamicParams = false;` so unknown slugs return static 404 without invoking SSR. |
| `src/lib/audio/decoding.ts` | Removed redundant `arrayBuffer.slice(0)` copy to halve peak decode memory. |
| `src/lib/audio/wav-aiff-encoders.ts` | New dependency-free module for `encodeWav`, `encodeAiff`, and `estimateExportFileSize`. |
| `src/lib/audio/encoders.ts` | Re-exports WAV/AIFF/size helpers from `./wav-aiff-encoders` while preserving `encodeMp3` export for compatibility. |
| `src/lib/audio/renderer.ts` | Added bounded deterministic IR cache (`MAX_CACHED_IRS = 8`); switched WAV/AIFF imports to `./wav-aiff-encoders`; lazy-loads `encodeMp3` via dynamic `import("./encoders")` only for MP3 exports. |
| `src/lib/audio/tools-engine.ts` | Switched WAV/AIFF imports to `./wav-aiff-encoders`; made `encodeBufferToBlob` async and lazy-loads `encodeMp3` only for MP3 exports. |
| `src/components/editor/export-panel.tsx` | Imports `estimateExportFileSize` directly from `@/lib/audio/wav-aiff-encoders`. |
| `src/stores/editor-store.ts` | Imports `decodeAudioFile`, `renderProcessedAudio`, and `interpretSoundPrompt` directly from submodules so `lamejs` is excluded from initial bundles. |
| `src/components/editor/editor-shell.tsx` | Dynamically loads `AudioPlayer`, `SoundSelector`, `ProcessAndOutput`, and `MusicEditFacts` via `next/dynamic` (`ssr: false`). |
| `src/components/tools/tool-workspace.tsx` | Added `revokeToolResultUrls()` helper and revokes generated `blob:` URLs on result replacement, reset, and unmount. |

---

## 5. Audio Engine & Bundle Optimizations

- **MP3 encoder code splitting:** `lamejs` is no longer pulled into initial page bundles via `editor-store.ts`, `renderer.ts`, `tools-engine.ts`, or `export-panel.tsx`. It loads on demand only when a user exports MP3.
- **Peak decode memory:** Removing `arrayBuffer.slice(0)` in `decodeAudioFile` eliminates a full duplicate copy of the raw input file during decoding.
- **Deterministic IR caching:** `createImpulseResponse` caches up to 8 `[Float32Array, Float32Array]` pairs keyed by `(sampleRate, length, damping)` with FIFO eviction, avoiding repeated PRNG/decay computation for identical reverb settings while copying into fresh `AudioBuffer` instances per `BaseAudioContext`.
- **Blob URL lifecycle:** Both `editor-store.ts` (already revoking on replace/clear/cancel) and `tool-workspace.tsx` (newly added on replace/reset/unmount) release object URLs promptly.
- **Studio lazy loading:** The `/studio` empty state no longer eagerly mounts/bundles the full waveform player, preset rack, mastering panel, and metadata widgets until an audio file is loaded.
- **Zero DSP fidelity loss:** No encoder settings, sample rates, limiter ceilings (`-0.3 dBFS`), normalization logic, or effect math were altered.

---

## 6. Contact API, Advertising, Capacitor & SEO Verification

- **Contact API (`src/app/api/contact/route.ts`):** Retained as the sole dynamic serverless route. Already enforces `application/json` content type, 64 KB body limit, IP extraction with safe `X-Forwarded-For` handling, Zod validation, honeypot spam field, masked IP logging (no PII), and 5s provider timeouts. Note: its in-memory sliding-window rate limiter (5 requests / 10 minutes per IP) is per-serverless-instance on Vercel; if abuse occurs across scaled instances, consider a shared store such as Upstash Redis.
- **Advertising (`src/components/advertising/ad-banner.tsx` & `adsterra-slot.tsx`):** Already serializes `atOptions` script loads to avoid race conditions, prevents duplicate injection, gates desktop/mobile slots in JS via `matchMedia` (never CSS-hidden), reserves fixed `728×90` / `320×50` layout space to prevent CLS, and transmits no audio or file metadata.
- **Privacy:** All audio decoding, DSP, previewing, and encoding execute strictly in browser memory. No audio processing files import `fetch` or upload user media.
- **Capacitor (`capacitor.config.ts`):** Targets `https://audify.nyxen.in` inside WebView; keeping the hybrid static-pages + `/api/contact` architecture preserves native compatibility without requiring `output: "export"`.
- **SEO / AEO / GEO:** Static HTML preserves canonical URLs, Open Graph/Twitter metadata, `sitemap.xml`, `robots.txt`, `WebSite`, `Organization`, `SoftwareApplication`, and per-tool `WebApplication` JSON-LD schemas.

---

## 7. Verification Results

| Check | Result |
| --- | --- |
| TypeScript (`npx tsc --noEmit`) | **Passed** (0 errors) |
| Vitest (`npm test`) | **Passed** — **24 test files / 306 tests** (includes 5 new theme-provider tests, DSP quality audits, encoder tests, contact API tests, SEO consistency tests) |
| Production Build (`npm run build`) | **Passed** — 40/40 static pages generated; 39 static/SSG routes, 1 dynamic route (`/api/contact`) |

> **Security Advisory Notice from `next build`:** Next.js 16.4.2 reported a known security advisory during build. Consider upgrading Next.js via `next upgrade --agent=security` in a separate step after reviewing release notes.

---

## 8. Remaining Server Functions & Justification

| Function | Classification | Justification |
| --- | :---: | --- |
| `/api/contact` | `ƒ` Dynamic | Legitimate server-side endpoint for Resend email / webhook dispatch, Zod validation, and rate limiting. Keeps credentials private. |

No other routes require server-side execution.

---

## 9. Deployment, Validation & Rollback Instructions

### Deploy & Validate Vercel Fluid Active CPU Reduction
1. Commit and push the verified changes to GitHub / deploy to Vercel.
2. In the Vercel Dashboard → **Observability / Usage → Fluid Active CPU**, record the 7-day rolling baseline prior to deployment (reported baseline: **44m 30s / month**).
3. After deployment, inspect Vercel Function Invocations by path:
   - Confirm page routes (`/`, `/studio`, `/tools/*`, `/blog/*`, `/about`, `/faq`, etc.) are served from CDN cache (`x-vercel-cache: HIT` / `PRERENDER`) rather than invoking serverless functions.
   - Confirm only `/api/contact` triggers serverless invocations.
4. Track actual Fluid Active CPU over 7–30 days to measure real percentage reduction (avoid estimating before production telemetry is collected).

### Manual Smoke Checks
- Visit `/` and `/studio` in both light and dark modes; refresh hard (`Ctrl+Shift+R`) and verify zero flash of incorrect theme and zero console hydration warnings.
- Toggle theme rapidly and verify smooth transition animation and persistence across navigation and refresh.
- Upload an audio file in `/studio`, render both **WAV** and **MP3** (confirm `lamejs` chunk loads only for MP3), preview A/B dry/wet, download, and confirm zero audio uploads in browser DevTools → Network tab.
- Test `/tools/audio-converter`, `/tools/audio-merger`, and `/contact` submission.

### Rollback
If any issue appears after deployment, revert the commit via `git revert <commit-sha>` and redeploy, or promote the previous stable deployment in the Vercel Dashboard.

---

*Note: No fabricated CPU savings percentages or unmeasured runtime benchmarks are claimed in this report. Actual Vercel Active CPU reduction should be measured from production telemetry after deployment.*

## Security upgrade verification (work in progress, 2026-12-21)

- Upgrade worktree: `chore/nextjs-security-upgrade`, based on `a9adfb3`. The dependency and lockfile changes remain uncommitted; no merge or deployment has been performed.
- Installed versions: Next.js 16.5.3, eslint-config-next 16.5.3, React 19.3.0, React DOM 19.3.0. `npm ci --no-audit --no-fund` completed successfully.
- Next.js identifies 16.5.2 as the December security release; 16.5.3 is a subsequent stable release. See https://nextjs.org/blog/december-2026-security-release and https://github.com/vercel/next.js/releases/tag/v16.5.3.
- `npm audit --omit=dev` reported zero vulnerable entries. Full audit reported 18 dependency entries: 13 moderate, one high, and four critical. Individual advisory reachability and mitigations remain under investigation; development tools run in local environments and CI and must not be dismissed.
- Vitest: 24 files and 306 tests passed (`npm test -- --maxWorkers=2`). TypeScript: `tsc --noEmit --incremental false` passed. Full ESLint: zero errors and 92 warnings. Production build passed.
- The production prerender manifest contains 39 routes. The build classifies `/api/contact` as the sole dynamic route; all other displayed application routes are static or SSG.
- Playwright Chromium smoke checks loaded `/`, `/studio`, `/tools`, and `/contact` without captured page or console errors. Theme switching persisted across reload and synchronized to another tab. Loading the Studio synthesized sample opened the editor and export controls. A tool-link selector timed out, so tool navigation remains unverified.
- Still required: individual audit applicability and remediation review; complete browser import/playback/export and contact verification; audio lifecycle, cache, blob URL and large-file regression checks; first-load/system-theme testing; and any performance comparisons. Do not treat this partial verification as merge or deployment approval.
- Rollback: the original optimized baseline remains at commit `a9adfb3` on `main`; the security upgrade is isolated in its existing worktree. Restore or check out that commit in an appropriate separate working context rather than discarding uncommitted work without review.

### Audit inventory (applicability review pending)

- **@capacitor/cli**: moderate; direct; node_modules/@capacitor/cli@8.5.3 [dev]; inherited via xcode; npm fix: true. Applicability: not yet assessed.
- **@typescript-eslint/eslint-plugin**: moderate; transitive; node_modules/@typescript-eslint/eslint-plugin@8.71.2 [dev]; inherited via @typescript-eslint/type-utils; inherited via @typescript-eslint/utils; npm fix: true. Applicability: not yet assessed.
- **@typescript-eslint/parser**: moderate; transitive; node_modules/@typescript-eslint/parser@8.71.2 [dev]; inherited via @typescript-eslint/typescript-estree; npm fix: true. Applicability: not yet assessed.
- **@typescript-eslint/type-utils**: moderate; transitive; node_modules/@typescript-eslint/type-utils@8.71.2 [dev]; inherited via @typescript-eslint/typescript-estree; inherited via @typescript-eslint/utils; npm fix: true. Applicability: not yet assessed.
- **@typescript-eslint/typescript-estree**: moderate; transitive; node_modules/@typescript-eslint/typescript-estree@8.71.2 [dev]; inherited via minimatch; npm fix: true. Applicability: not yet assessed.
- **@typescript-eslint/utils**: moderate; transitive; node_modules/@typescript-eslint/utils@8.71.2 [dev]; inherited via @typescript-eslint/typescript-estree; npm fix: true. Applicability: not yet assessed.
- **@vitest/mocker**: moderate; transitive; node_modules/@vitest/mocker@3.2.7 [dev]; https://github.com/advisories/GHSA-82fw-gwwq-j7x9 (moderate); https://github.com/advisories/GHSA-qxg6-89mg-rqv8 (moderate); npm fix: {"name":"vitest","version":"5.1.2","isSemVerMajor":true}. Applicability: not yet assessed.
- **cross-spawn**: critical; transitive; node_modules/cross-spawn@7.0.6 [dev]; https://github.com/advisories/GHSA-ghv9-86vm-4v8m (critical); https://github.com/advisories/GHSA-m6qr-m48x-3xhh (high); https://github.com/advisories/GHSA-w3gc-668g-rf8f (high); npm fix: true. Applicability: not yet assessed.
- **glob**: moderate; transitive; node_modules/glob@13.0.6 [dev]; https://github.com/advisories/GHSA-3g3m-2fjr-6pw4 (moderate); https://github.com/advisories/GHSA-qxr8-q827-836c (moderate); https://github.com/advisories/GHSA-c6wh-w8c3-cv3g (moderate); inherited via minimatch; npm fix: true. Applicability: not yet assessed.
- **minimatch**: moderate; transitive; node_modules/@typescript-eslint/typescript-estree/node_modules/minimatch@10.2.6 [dev]; node_modules/glob/node_modules/minimatch@10.2.6 [dev]; node_modules/minimatch@3.1.5 [dev]; https://github.com/advisories/GHSA-g3hv-75wg-m249 (moderate); https://github.com/advisories/GHSA-c859-jr93-m5j4 (moderate); npm fix: true. Applicability: not yet assessed.
- **semver**: moderate; transitive; node_modules/@capacitor/cli/node_modules/semver@7.8.5 [dev]; node_modules/@typescript-eslint/typescript-estree/node_modules/semver@7.8.5 [dev]; node_modules/is-bun-module/node_modules/semver@7.8.5 [dev]; node_modules/semver@6.3.1 [dev]; node_modules/sharp/node_modules/semver@7.8.6 [non-dev]; https://github.com/advisories/GHSA-rfgr-cjwv-66j6 (moderate); https://github.com/advisories/GHSA-rfgr-cjwv-66j6 (moderate); npm fix: true. Applicability: not yet assessed.
- **tar**: high; transitive; node_modules/tar@7.5.22 [dev]; https://github.com/advisories/GHSA-25mm-r35j-6hgm (high); https://github.com/advisories/GHSA-mhqm-9wj8-w7r4 (high); https://github.com/advisories/GHSA-jmj2-9c5q-vw73 (high); https://github.com/advisories/GHSA-hqgx-p3r3-2cfg (high); https://github.com/advisories/GHSA-gvrf-jx37-rjv5 (high); https://github.com/advisories/GHSA-6wwr-g865-f46r (high); https://github.com/advisories/GHSA-4pf9-5fpx-xmr6 (high); https://github.com/advisories/GHSA-3wwj-8j6r-q339 (high); https://github.com/advisories/GHSA-98v3-7xjr-fg83 (high); https://github.com/advisories/GHSA-wpwg-r92p-fjjh (high); https://github.com/advisories/GHSA-rgjp-p5j7-w36x (high); https://github.com/advisories/GHSA-qv2w-fc3h-pm27 (high); https://github.com/advisories/GHSA-p96f-8xj2-g85p (moderate); https://github.com/advisories/GHSA-mpg7-vg3p-wc3m (high); https://github.com/advisories/GHSA-ffhw-4r4q-5cwv (high); https://github.com/advisories/GHSA-7c32-79xj-j3jp (high); https://github.com/advisories/GHSA-72fp-85cc-g945 (high); https://github.com/advisories/GHSA-ph3c-p786-j4rp (high); https://github.com/advisories/GHSA-xm6h-2993-3ch9 (high); https://github.com/advisories/GHSA-9hmx-4f52-v64x (high); https://github.com/advisories/GHSA-5qxq-cgm8-6j7r (high); https://github.com/advisories/GHSA-343g-5v7x-x325 (high); https://github.com/advisories/GHSA-9239-v992-p74f (high); npm fix: true. Applicability: not yet assessed.
- **tinypool**: critical; transitive; node_modules/tinypool@1.1.1 [dev]; https://github.com/advisories/GHSA-5gmw-xhrv-c9v3 (critical); https://github.com/advisories/GHSA-85c8-ppgw-ccpr (critical); npm fix: {"name":"vitest","version":"5.1.2","isSemVerMajor":true}. Applicability: not yet assessed.
- **typescript-eslint**: moderate; transitive; node_modules/typescript-eslint@8.71.2 [dev]; inherited via @typescript-eslint/eslint-plugin; inherited via @typescript-eslint/parser; inherited via @typescript-eslint/typescript-estree; inherited via @typescript-eslint/utils; npm fix: true. Applicability: not yet assessed.
- **uuid**: moderate; transitive; node_modules/uuid@7.0.3 [dev]; https://github.com/advisories/GHSA-w5hq-g745-h8pq (moderate); npm fix: true. Applicability: not yet assessed.
- **vite**: critical; transitive; node_modules/vite@7.3.7 [dev]; https://github.com/advisories/GHSA-p4f5-76q4-ffq7 (critical); npm fix: true. Applicability: not yet assessed.
- **vitest**: critical; direct; node_modules/vitest@3.2.7 [dev]; inherited via @vitest/mocker; https://github.com/advisories/GHSA-82fw-gwwq-j7x9 (moderate); inherited via tinypool; npm fix: {"name":"vitest","version":"5.1.2","isSemVerMajor":true}. Applicability: not yet assessed.
- **xcode**: moderate; transitive; node_modules/xcode@3.0.1 [dev]; inherited via uuid; npm fix: true. Applicability: not yet assessed.
`n- Follow-up Chromium check: the Audio Merger link navigated successfully to `/tools/audio-merger` after waiting for client-side navigation.

## Follow-up security remediation (2026-12-21)

This section supersedes the earlier audit counts above. A non-forced compatible dependency update followed by a targeted update of rimraf and Vitest reduced the full `npm audit` result from 18 findings to **zero vulnerabilities**, including development dependencies. No `--force` was used. Key resolved versions include cross-spawn 7.1.2, rimraf 6.1.6, glob 15.0.9, and Vitest 4.1.12. Vitest 4 replaces the vulnerable Tinypool dependency; four AudioContext test doubles were changed to constructible functions for Vitest 4. The obsolete ignored esbuild JSX option was removed from the Vitest configuration. Capacitor CLI 8.7.1 requires Node 22; the prior 8.5.3 release also required Node 22, so CI was updated from Node 20 to Node 22.

After remediation: 306 tests passed; TypeScript passed; ESLint passed with 92 existing warnings; production build passed with 39 prerendered routes and `/api/contact` as its only dynamic route. The CI DSP verification script passed. The local verification used Node 24; the updated Node 22 CI configuration has not yet been exercised in a hosted CI run.

Additional Chromium checks: synthesized sample playback and processing worked; downloads completed for WAV, MP3, and AIFF; and a contact form submission with an intercepted response reached the request path and displayed success. These checks do not establish exported file integrity, repeated MP3 behavior, local file import, large-file behavior, or cross-browser compatibility. The outstanding regression and performance checks above remain required before declaring production readiness.

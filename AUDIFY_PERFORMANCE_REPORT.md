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

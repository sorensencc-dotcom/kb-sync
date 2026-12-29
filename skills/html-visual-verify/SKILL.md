---
name: html-visual-verify
description: Verify rendered HTML diagrams and dashboards with Playwright headless Chromium and pixel/console-error metrics.
---

# HTML Visual Verify

Use `render-quality.ts` to render an HTML file in headless Chromium and detect blank pages, low non-background pixel density, or console/page errors.

## CLI Usage

```bash
npx tsx skills/html-visual-verify/src/render-quality.ts <html-file> [screenshot-path]
```

Exits `0` when `blank === false` (non-background pixel fraction >= threshold and zero console/page errors); exits `1` otherwise.

## Programmatic API

- `verifyRender(filePath, options?: { screenshotPath?: string; minNonBackgroundFraction?: number })` -> `Promise<RenderMetrics>`
- `measurePixels(buffer, backgroundTolerance = 8)` -> pixel coverage and color variance metrics
- Default `minNonBackgroundFraction` is `0.01`; `blank` is `true` if `nonBackgroundFraction < threshold` or `consoleErrors.length > 0`.

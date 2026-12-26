import { test, expect } from '@playwright/test';

async function readCanvasMetrics(canvas) {
  return canvas.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      cssWidth: rect.width,
      cssHeight: rect.height,
      backingWidth: element.width,
      backingHeight: element.height,
      devicePixelRatio: window.devicePixelRatio,
    };
  });
}

function backingStoreMatches(metrics) {
  const { cssWidth, cssHeight, backingWidth, backingHeight, devicePixelRatio } = metrics;
  if (cssWidth <= 0 || cssHeight <= 0) return false;
  const ratio = Math.min(devicePixelRatio, 2);
  return (
    Math.abs(backingWidth - Math.round(cssWidth * ratio)) <= 1 &&
    Math.abs(backingHeight - Math.round(cssHeight * ratio)) <= 1
  );
}

async function expectCanvasPainted(canvas) {
  await expect
    .poll(async () =>
      canvas.evaluate((element) => {
        if (element.width < 2 || element.height < 2) return false;
        const context = element.getContext('2d');
        if (!context) return false;
        const upper = context.getImageData(Math.floor(element.width / 2), 4, 1, 1).data;
        const lower = context.getImageData(
          Math.floor(element.width / 2),
          element.height - 4,
          1,
          1,
        ).data;
        const opaque = upper[3] === 255 && lower[3] === 255;
        const differs = upper[0] !== lower[0] || upper[1] !== lower[1] || upper[2] !== lower[2];
        return opaque && differs;
      }),
    )
    .toBe(true);
}

test('title flow starts a run, pauses, quits to title and restarts via keyboard', async ({ page }) => {
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const requestedUrls = [];

  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('requestfailed', (request) => {
    failedRequests.push(`${request.method()} ${request.url()} (${request.failure()?.errorText ?? 'failed'})`);
  });
  page.on('request', (request) => requestedUrls.push(request.url()));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');

  // Wait for the app to finish booting (model load + screen transition).
  // The app starts in SCREENS.LOADING and the data-screen attribute transitions
  // from "loading" to "title" when the local MLP model finishes loading and the
  // screen state changes to TITLE. This is the explicit model-ready signal.
  await page.waitForFunction(
    () => document.getElementById('app')?.getAttribute('data-screen') === 'title',
    { timeout: 30000 }
  );

  // At this point the screen should be TITLE.
  await expect(page).toHaveTitle('AVENGERS RUSH');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'title');
  await expect(page.locator('#boot-screen')).toBeHidden();
  await expect(page.getByRole('button', { name: /start game/i })).toBeVisible();

  const canvas = page.locator('#game-canvas');
  await expectCanvasPainted(canvas);

  // Title -> character select -> game.
  const startButton = page.getByRole('button', { name: /start game/i });
  await startButton.click();
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'select');
  await expect(page.locator('#title-screen')).toBeHidden();
  await expect(page.locator('#select-screen')).toBeVisible();
  await expect(page.locator('#hero-grid [data-hero]')).toHaveCount(4);
  await expect(page.locator('#hero-grid [data-hero][aria-checked="true"]')).toBeFocused();

  await page.locator('#begin-run').click();
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'game');
  await expect(page.locator('#select-screen')).toBeHidden();
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#pause-screen')).toBeHidden();

  // In-game pause overlay -> quit back to the title.
  await page.locator('#hud-pause').click();
  await expect(page.locator('#pause-screen')).toBeVisible();
  await expect(page.locator('#resume-game')).toBeFocused();
  await page.getByRole('button', { name: /quit to title/i }).click();
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'title');
  await expect(page.locator('#title-screen')).toBeVisible();
  await expect(page.locator('#pause-screen')).toBeHidden();
  await expect(startButton).toBeFocused();

  // Keyboard activation (Enter on the focused Start Game button) opens hero select.
  await page.keyboard.press('Enter');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'select');
  await expect(page.locator('#select-screen')).toBeVisible();

  // Escape on the select screen returns to the title and restores focus.
  await page.keyboard.press('Escape');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'title');
  await expect(page.locator('#title-screen')).toBeVisible();
  await expect(startButton).toBeFocused();

  const origin = new URL(page.url()).origin;
  const externalHttpRequests = requestedUrls.filter(
    (url) => /^https?:/i.test(url) && new URL(url).origin !== origin,
  );

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
  expect(externalHttpRequests).toEqual([]);
});

test('canvas scales cleanly across desktop and narrow viewports', async ({ page }) => {
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const canvas = page.locator('#game-canvas');
  const stage = page.locator('.stage');

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');

  // Wait for the app to finish booting (model load + screen transition).
  // The data-screen attribute transitions from "loading" to "title" when the local
  // MLP model finishes loading and the screen state changes to TITLE.
  await page.waitForFunction(
    () => document.getElementById('app')?.getAttribute('data-screen') === 'title',
    { timeout: 30000 }
  );

  await expect.poll(async () => backingStoreMatches(await readCanvasMetrics(canvas))).toBe(true);

  const desktopMetrics = await readCanvasMetrics(canvas);
  const desktopStage = await stage.boundingBox();
  expect(desktopStage.x).toBeGreaterThanOrEqual(0);
  expect(desktopStage.y).toBeGreaterThanOrEqual(0);
  expect(desktopStage.x + desktopStage.width).toBeLessThanOrEqual(1280.5);
  expect(desktopStage.y + desktopStage.height).toBeLessThanOrEqual(800.5);
  expect(desktopMetrics.cssWidth).toBeGreaterThan(900);
  expect(Math.abs(desktopMetrics.cssWidth / desktopMetrics.cssHeight - 16 / 9)).toBeLessThan(0.02);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => {
      const metrics = await readCanvasMetrics(canvas);
      return metrics.cssWidth <= 390 && metrics.cssHeight > desktopMetrics.cssHeight;
    })
    .toBe(true);

  const mobileMetrics = await readCanvasMetrics(canvas);
  const mobileStage = await stage.boundingBox();
  // In portrait the stage fills the screen and the canvas letterboxes its fixed
  // 16:9 logical resolution via object-fit: contain, keeping the backing store sharp.
  expect(mobileMetrics.cssWidth).toBeLessThanOrEqual(390);
  expect(mobileMetrics.cssHeight).toBeLessThanOrEqual(844);
  expect(mobileMetrics.backingWidth).toBe(1280);
  expect(mobileMetrics.backingHeight).toBe(720);
  expect(Math.abs(mobileMetrics.backingWidth / mobileMetrics.backingHeight - 16 / 9)).toBeLessThan(0.001);
  await expect(canvas).toHaveCSS('object-fit', 'contain');
  expect(mobileStage.x).toBeGreaterThanOrEqual(0);
  expect(mobileStage.y).toBeGreaterThanOrEqual(0);
  expect(mobileStage.x + mobileStage.width).toBeLessThanOrEqual(390.5);
  expect(mobileStage.y + mobileStage.height).toBeLessThanOrEqual(844.5);

  const startButton = page.getByRole('button', { name: /start game/i });
  await expect(startButton).toBeVisible();
  const mobileStart = await startButton.boundingBox();
  expect(mobileStart.x).toBeGreaterThanOrEqual(mobileStage.x);
  expect(mobileStart.x + mobileStart.width).toBeLessThanOrEqual(mobileStage.x + mobileStage.width + 0.5);
  expect(mobileStart.y).toBeGreaterThanOrEqual(mobileStage.y);
  expect(mobileStart.y + mobileStart.height).toBeLessThanOrEqual(mobileStage.y + mobileStage.height + 0.5);

  await expectCanvasPainted(canvas);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('canvas backing store stays sharp on high-density displays', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));

  try {
    await page.goto('/');

    // Wait for the app to finish booting (model load + screen transition).
    // The data-screen attribute transitions from "loading" to "title" when the
    // local MLP model finishes loading and the screen state changes to TITLE.
    await page.waitForFunction(
      () => document.getElementById('app')?.getAttribute('data-screen') === 'title',
      { timeout: 30000 }
    );

    const canvas = page.locator('#game-canvas');

    await expect
      .poll(async () => {
        const metrics = await readCanvasMetrics(canvas);
        return (
          metrics.devicePixelRatio === 2 &&
          Math.abs(metrics.backingWidth - Math.round(metrics.cssWidth * 2)) <= 1 &&
          Math.abs(metrics.backingHeight - Math.round(metrics.cssHeight * 2)) <= 1
        );
      })
      .toBe(true);

    await expectCanvasPainted(canvas);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  } finally {
    await context.close();
  }
});
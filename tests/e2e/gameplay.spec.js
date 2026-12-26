import { test, expect } from '@playwright/test';

function trackPageIssues(page) {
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

  return { consoleErrors, pageErrors, failedRequests, requestedUrls };
}

async function waitForTitle(page) {
  await page.waitForFunction(
    () => document.getElementById('app')?.getAttribute('data-screen') === 'title',
    { timeout: 30000 },
  );
  await expect(page.locator('#boot-screen')).toBeHidden();
}

async function getState(page) {
  return page.evaluate(() => window.__AVENGERS_RUSH__?.getState() ?? null);
}

async function beginRun(page, hero = 'iron-man') {
  await page.getByRole('button', { name: /start game/i }).click();
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'select');
  const card = page.locator(`#hero-grid [data-hero="${hero}"]`);
  await card.click();
  await expect(card).toHaveAttribute('aria-checked', 'true');
  await page.locator('#begin-run').click();
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'game');
  await expect(page.locator('#hud')).toBeVisible();
}

test('browser run plays, reaches Doom with local MLP companion, and restarts cleanly', async ({ page }) => {
  const issues = trackPageIssues(page);
  const externalRequests = [];

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?debug=1');
  await waitForTitle(page);
  await beginRun(page, 'thor');

  let state = await getState(page);
  expect(state.screen).toBe('game');
  expect(state.gameState).toBe('playing');
  expect(state.characterId).toBe('thor');
  expect(state.stage).toMatchObject({ index: 0, id: 'loki', isDoom: false, transitioning: false });
  expect(state.stage.cleared).toEqual([]);
  expect(state.player.hp).toBe(state.player.maxHp);
  expect(state.player.maxHp).toBe(170);
  expect(state.timer).toBeGreaterThan(295);
  expect(state.enemies).toHaveLength(1);
  expect(state.enemies[0]).toMatchObject({ kind: 'loki', alive: true, hp: 260, maxHp: 260 });
  // Solo rule during the first encounter.
  expect(state.ai).toBeNull();
  expect(state.companion).toBeNull();

  // Keyboard movement works through the browser input path.
  const startX = state.player.x;
  await page.keyboard.down('KeyD');
  await expect
    .poll(async () => (await getState(page)).player.x, { timeout: 5000 })
    .toBeGreaterThan(startX + 40);
  await page.keyboard.up('KeyD');

  // A real attack lands on Loki and lowers his health.
  await page.evaluate(() => window.__AVENGERS_RUSH__.setPlayerX(1000));
  await page.keyboard.press('KeyJ');
  await expect
    .poll(async () => (await getState(page)).enemies[0]?.hp ?? 0, { timeout: 5000 })
    .toBeLessThan(260);
  state = await getState(page);
  expect(state.enemies[0].alive).toBe(true);

  // Advance through the encounter manager to Doom using debug navigation, then
  // let the real browser loop and local MLP companion play out the entry.
  const doomState = await page.evaluate(() => {
    const api = window.__AVENGERS_RUSH__;
    for (let i = 0; i < 4; i += 1) {
      api.forceClearEncounter();
      api.step(2.1);
    }
    api.step(1.0);
    return api.getState();
  });

  expect(doomState.stage).toMatchObject({ index: 4, id: 'doom', isDoom: true });
  expect(doomState.stage.cleared).toEqual(['loki', 'ultron', 'ebony-maw', 'thanos']);
  expect(doomState.enemies).toHaveLength(1);
  expect(doomState.enemies[0]).toMatchObject({ kind: 'doctor-doom', alive: true });
  expect(doomState.companion).not.toBeNull();
  expect(doomState.ai).not.toBeNull();
  expect(doomState.ai.stats.decisions).toBeGreaterThan(0);
  expect(doomState.ai.stats.interruptCount).toBeGreaterThanOrEqual(1);
  expect(doomState.ai.lastDecision.features).toHaveLength(12);
  expect(doomState.ai.lastDecision.probabilities).toHaveLength(5);
  // The model-driven interrupt opened the vulnerability window; the companion
  // never defeats Doom without the player's hits.
  expect(doomState.enemies[0].shieldActive).toBe(false);
  expect(doomState.enemies[0].vulnerabilityTimer).toBeGreaterThan(0);
  expect(doomState.enemies[0].hp).toBeGreaterThan(0);
  expect(doomState.result).toBeNull();

  // Restart from pause during the Doom fight through the real UI.
  await page.locator('#hud-pause').click();
  await expect(page.locator('#pause-screen')).toBeVisible();
  await page.locator('#restart-run').click();
  await expect(page.locator('#pause-screen')).toBeHidden();
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'game');

  const fresh = await getState(page);
  expect(fresh.gameState).toBe('playing');
  expect(fresh.stage).toMatchObject({ index: 0, id: 'loki', isDoom: false, transitioning: false });
  expect(fresh.stage.cleared).toEqual([]);
  expect(fresh.player.hp).toBe(fresh.player.maxHp);
  expect(fresh.timer).toBeGreaterThan(295);
  expect(fresh.enemies.map((enemy) => enemy.kind)).toEqual(['loki']);
  expect(fresh.ai).toBeNull();
  expect(fresh.companion).toBeNull();
  expect(fresh.result).toBeNull();

  // Clear the first encounter, advance to Ultron, then restart again.
  await page.evaluate(() => {
    const api = window.__AVENGERS_RUSH__;
    api.forceClearEncounter();
    api.step(2.1);
  });
  const afterEncounter = await getState(page);
  expect(afterEncounter.stage).toMatchObject({ index: 1, id: 'ultron' });
  expect(afterEncounter.stage.cleared).toEqual(['loki']);
  expect(afterEncounter.enemies.length).toBeGreaterThan(1);

  await page.locator('#hud-pause').click();
  await expect(page.locator('#pause-screen')).toBeVisible();
  await page.locator('#restart-run').click();
  await expect(page.locator('#pause-screen')).toBeHidden();

  const restarted = await getState(page);
  expect(restarted.stage).toMatchObject({ index: 0, id: 'loki', transitioning: false });
  expect(restarted.stage.cleared).toEqual([]);
  expect(restarted.player.hp).toBe(restarted.player.maxHp);
  expect(restarted.ai).toBeNull();
  expect(restarted.companion).toBeNull();
  expect(restarted.enemies.map((enemy) => enemy.kind)).toEqual(['loki']);

  // A browser refresh boots a completely fresh app/model session.
  await page.reload();
  await waitForTitle(page);
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'title');
  const modelInfo = await page.evaluate(() => window.__AVENGERS_RUSH__.getModelInfo());
  expect(modelInfo.loaded).toBe(true);
  expect(modelInfo.architecture).toEqual([12, 24, 12, 5]);
  expect(modelInfo.format).toBe('avengers-rush-mlp');
  expect(issues.consoleErrors).toEqual([]);
  expect(issues.pageErrors).toEqual([]);
  expect(issues.failedRequests).toEqual([]);

  const origin = new URL(page.url()).origin;
  for (const url of issues.requestedUrls) {
    if (/^https?:/i.test(url) && new URL(url).origin !== origin) externalRequests.push(url);
  }
  expect(externalRequests).toEqual([]);
});

test('render fault is contained by the loop and the next new game starts fresh', async ({ page }) => {
  const issues = trackPageIssues(page);

  await page.goto('/?debug=1');
  await waitForTitle(page);
  await beginRun(page, 'iron-man');

  // Inject a one-shot Canvas render fault, mirroring a runtime rendering bug.
  await page.evaluate(() => {
    const prototype = CanvasRenderingContext2D.prototype;
    const original = prototype.fillRect;
    let armed = true;
    prototype.fillRect = function fillRectWithFault(...args) {
      if (armed) {
        armed = false;
        prototype.fillRect = original;
        throw new Error('injected render fault');
      }
      return original.apply(this, args);
    };
  });

  await expect
    .poll(() => issues.consoleErrors.some((text) => text.includes('injected render fault')), {
      timeout: 5000,
    })
    .toBe(true);

  // The loop must keep ticking and simulating after the thrown render frame.
  const first = await getState(page);
  await expect
    .poll(async () => (await getState(page)).elapsed, { timeout: 5000 })
    .toBeGreaterThan(first.elapsed + 0.05);
  const second = await getState(page);
  expect(second.gameState).toBe('playing');
  expect(second.timer).toBeLessThan(first.timer);

  // Starting a new game from the paused state must reset everything cleanly.
  await page.locator('#hud-pause').click();
  await expect(page.locator('#pause-screen')).toBeVisible();
  await page.locator('#restart-run').click();
  await expect(page.locator('#pause-screen')).toBeHidden();

  const fresh = await getState(page);
  expect(fresh.gameState).toBe('playing');
  expect(fresh.stage).toMatchObject({ index: 0, id: 'loki', transitioning: false });
  expect(fresh.stage.cleared).toEqual([]);
  expect(fresh.player.hp).toBe(fresh.player.maxHp);
  expect(fresh.ai).toBeNull();
  expect(fresh.companion).toBeNull();
  expect(fresh.result).toBeNull();

  // The restarted frame loop is still alive.
  const freshElapsed = fresh.elapsed;
  await expect
    .poll(async () => (await getState(page)).elapsed, { timeout: 5000 })
    .toBeGreaterThan(freshElapsed + 0.05);

  expect(issues.pageErrors).toEqual([]);
  expect(issues.failedRequests).toEqual([]);
  expect(issues.consoleErrors.filter((text) => !text.includes('injected render fault'))).toEqual([]);
});

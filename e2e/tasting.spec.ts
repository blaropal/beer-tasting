import { devices, expect, test, type Browser, type Page } from '@playwright/test';

/** Optional: a folder to save screenshots of each screen for visual review. */
const SHOTS = process.env.E2E_SCREENSHOTS;
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

async function englishPage(browser: Browser, options: Parameters<Browser['newContext']>[0]) {
  const context = await browser.newContext(options);
  await context.addInitScript(() => localStorage.setItem('beer-tasting:locale', 'en'));
  return context.newPage();
}

async function createRoom(page: Page): Promise<string> {
  await page.goto('/create');
  await page.getByLabel('Name of the tasting').fill('Christmas beers');
  await page.getByLabel('Password').fill('skal26');
  await page.getByRole('button', { name: 'Beers' }).click();
  for (const [name, brewery] of [
    ['Lava', 'Ölvisholt'],
    ['Úlfur IPA', 'Borg'],
  ] as const) {
    const openManual = page.getByRole('button', { name: '+ Add a beer by hand' });
    if (await openManual.isVisible()) await openManual.click();
    await page.getByLabel('Name *', { exact: true }).fill(name);
    await page.getByLabel('Brewery').fill(brewery);
    await page.getByRole('button', { name: '+ Add beer' }).click();
  }
  await page.getByRole('button', { name: 'Scoring' }).click();
  await page.getByRole('button', { name: 'Order' }).click();
  await page.getByRole('button', { name: 'Create tasting' }).click();
  await page.waitForURL(/\/room\/[A-Z0-9]{6}\/host$/);
  return /room\/([A-Z0-9]{6})/.exec(page.url())![1]!;
}

async function join(browser: Browser, code: string, name: string): Promise<Page> {
  const page = await englishPage(browser, { ...devices['Pixel 7'] });
  await page.goto(`/join/${code}`);
  await page.getByLabel('Password').fill('skal26');
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByRole('heading', { name: "You're in" })).toBeVisible();
  return page;
}

async function setScores(page: Page, value: number) {
  const sliders = page.getByRole('slider');
  const count = await sliders.count();
  for (let i = 0; i < count; i++) await sliders.nth(i).fill(String(value));
}

async function submit(page: Page) {
  await page.getByRole('button', { name: /^Submit/ }).click();
  await expect(page.getByRole('heading', { name: 'Submitted' })).toBeVisible();
}

test('a full tasting: create, join, score, reveal, reconnect and final results', async ({
  browser,
}) => {
  const host = await englishPage(browser, { viewport: { width: 1920, height: 1080 } });
  const code = await createRoom(host);
  await expect(host.getByText(code, { exact: true })).toBeVisible();

  const jon = await join(browser, code, 'Jón');
  const sigga = await join(browser, code, 'Sigga');
  await expect(host.getByText('2 joined')).toBeVisible();
  await shot(host, '1-dashboard-lobby');
  await shot(jon, '1-phone-waiting');

  // Beer 1: everyone in, then reveal.
  await host.getByRole('button', { name: /Start tasting/ }).click();
  await expect(host.getByRole('heading', { name: 'Lava' })).toBeVisible();
  await expect(jon.getByRole('heading', { name: 'Lava' })).toBeVisible();
  await setScores(jon, 8);
  await jon.getByLabel(/^Comment/).fill('Smoky, like a campfire');
  await shot(jon, '2-phone-scoring');
  await submit(jon);
  await setScores(sigga, 7);
  await submit(sigga);
  await shot(host, '2-dashboard-round-open');

  await host.getByRole('button', { name: /All in — Reveal!/ }).click();
  await expect(host.getByText('Average of 2 scores.')).toBeVisible();
  await expect(host.getByText('7.50').first()).toBeVisible();
  await expect(jon.getByText('Group, 2 scores')).toBeVisible();
  await expect(jon.getByText('Smoky, like a campfire')).toBeVisible();
  // Comments are shared on the big screen after the reveal.
  await expect(host.getByText('“Smoky, like a campfire”')).toBeVisible();
  await shot(host, '3-dashboard-revealed');
  await shot(jon, '3-phone-result');

  // Beer 2: a phone reloads mid-round and keeps its unsent scores.
  await host.getByRole('button', { name: /Next beer/ }).click();
  await expect(sigga.getByRole('heading', { name: 'Úlfur IPA' })).toBeVisible();
  await sigga.getByRole('slider').first().fill('6.5');
  await sigga.reload();
  await expect(sigga.getByRole('slider').first()).toHaveAttribute('aria-valuetext', '6.5');
  await setScores(sigga, 7);
  await submit(sigga);
  await setScores(jon, 9);
  await submit(jon);
  await host.getByRole('button', { name: /All in — Reveal!/ }).click();
  await expect(host.getByText('8.00').first()).toBeVisible();

  // Final results: Úlfur (8.00) beats Lava (7.50).
  await host.getByRole('button', { name: /Reveal final results/ }).click();
  await expect(host.getByRole('heading', { name: 'Final standings' })).toBeVisible();
  await expect(host.getByRole('list', { name: 'Podium' })).toBeVisible();
  const rows = host.getByRole('table').getByRole('row');
  await expect(rows.nth(1)).toContainText('Úlfur IPA');
  await expect(rows.nth(2)).toContainText('Lava');
  await expect(jon.getByText('Your favourite, Úlfur IPA, also won the group vote.')).toBeVisible();
  await host.waitForTimeout(3500); // let the podium animation finish for the screenshot
  await shot(host, '4-dashboard-final');
  await shot(jon, '4-phone-final');

  // Anyone with code + password can open the results afterwards.
  const visitor = await englishPage(browser, {});
  await visitor.goto(`/room/${code}/results`);
  await visitor.getByLabel('Password').fill('skal26');
  await visitor.getByRole('button', { name: /Show results/ }).click();
  await expect(visitor.getByRole('heading', { name: 'Scores by beer' })).toBeVisible();
});

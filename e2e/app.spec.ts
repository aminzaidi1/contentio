import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Views' }).filter({ visible: true }).getByRole('link', { name }).click();
const problems: string[] = [];
test.beforeEach(({ page }) => {
  problems.length = 0;
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('request', (r) => { if (!/^(http:\/\/localhost:4173\/|data:|blob:)/.test(r.url())) problems.push('Asked another site for ' + r.url()); });
});
test.afterEach(() => expect(problems).toEqual([]));

async function find(page: Page, title: string) {
  await page.getByRole('button', { name: 'Find a post' }).click();
  await page.getByRole('searchbox', { name: 'Find a post' }).fill(title);
  await page.locator('.found').getByRole('button', { name: title }).click();
}

test('finds a post in the graph, and lets go of it and takes it again with a tap', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Threads' }).click();
  await find(page, 'Data scientist map');
  const peek = page.locator('.peek'), stage = (await page.locator('canvas').boundingBox())!, list = (await page.locator('.log').boundingBox())!;
  // The graph has the space that the list leaves free: above it on a phone, left of it on a computer.
  const wide = list.width < stage.width, middle = [stage.x + (wide ? list.x - stage.x : stage.width) / 2, stage.y + (wide ? stage.height : list.y - stage.y) / 2] as const;
  await expect(peek).toContainText('Data scientist map');
  await page.waitForTimeout(1200); // The view glides to the post.
  const tap = () => page.mouse.click(...middle);
  await tap(); await expect(peek).toBeHidden();
  await tap(); await expect(peek).toContainText('Data scientist map');
  await peek.click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Data scientist map' })).toBeVisible();
});

test('draws the first post added to an empty graph', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Canvas' })).toBeVisible();
  await expect(page.getByText('Loading your posts')).toBeHidden();
  await page.evaluate(() => new Promise<void>((ok, no) => {
    const r = indexedDB.open('contentio');
    r.onsuccess = () => { const t = r.result.transaction('posts', 'readwrite'); t.objectStore('posts').clear(); t.oncomplete = () => { r.result.close(); ok(); }; };
    r.onerror = () => no(r.error);
  }));
  await page.reload();
  await expect(page.getByText('Nothing here yet')).toBeVisible();
  // Solid pixels, so the faint dust in the background doesn't count.
  const solid = () => page.locator('canvas').evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width * 0.6, c.height * 0.55).data.filter((v, i) => i % 4 === 3 && v > 200).length);
  expect(await solid()).toBe(0);
  await page.getByRole('button', { name: 'Add a post' }).first().click();
  await page.locator('[name=title]').fill('First of all');
  await page.locator('[name=page]').fill('@Some.Page');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Added');
  await expect.poll(solid).toBeGreaterThan(100);
});

test('shows every post on the canvas, brings one close with a tap and opens it with another', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Canvas' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.log')).toHaveCount(0); // Nothing needs opening first.
  await page.getByRole('button', { name: 'Add a post' }).click();
  await page.locator('[name=title]').fill('A big one');
  await page.locator('[name=page]').fill('@Some.Page');
  await page.locator('[name=views]').fill('250K');
  await page.locator('[name=design]').fill('Editorial');
  await page.locator('dialog input[type=file]').setInputFiles('docs/graph.png');
  await expect(page.locator('dialog img')).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Added');
  await page.getByLabel('Group by').selectOption('design');
  await find(page, 'A big one');
  const peek = page.locator('.peek');
  await expect(peek).toContainText('250K');
  await page.waitForTimeout(1200); // The view glides to the post.
  const stage = (await page.locator('canvas').boundingBox())!, list = (await page.locator('.log').boundingBox())!, wide = list.width < stage.width;
  const middle = [stage.x + (wide ? list.x - stage.x : stage.width) / 2, stage.y + (wide ? stage.height : list.y - stage.y) / 2] as const;
  await page.mouse.click(...middle);
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'A big one' })).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('Editorial');
  await page.getByRole('button', { name: 'Close' }).click();
  await tab(page, 'What works');
  await page.getByLabel('Measure').selectOption('views');
  await expect(page.locator('.bars', { hasText: 'Editorial' }).locator('.looks img')).toBeVisible();
});

test('adds a post, changes it, and still has it after a reload', async ({ page }) => {
  await page.goto('/#inspiration');
  await page.getByRole('button', { name: 'Add a post' }).click();
  await page.locator('[name=title]').fill('Soup for a week');
  await page.locator('[name=page]').fill('@Some.Page');
  await page.locator('[name=likes]').fill('12K');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Added');
  await page.getByRole('searchbox').fill('Soup');
  await page.getByRole('button', { name: /Soup for a week/ }).click();
  await page.getByRole('button', { name: 'Edit or update numbers' }).click();
  await page.locator('[name=likes]').fill('13K');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('[name=likes]')).toHaveCount(0);
  await page.reload();
  await page.getByRole('searchbox').fill('Soup');
  await expect(page.getByRole('button', { name: /Soup for a week/ })).toContainText('13K');
});

test('imports a CSV, and does not add the same posts twice', async ({ page }) => {
  const csv = 'Profile,URL,Date,Views,Likes,Comments,Outlier,Caption\n@a.page,https://www.instagram.com/p/AAA/,2026-12-02,120000,3000,40,5.4x,"Plan a ""week"", fast"\n@a.page,https://www.instagram.com/p/BBB/,2026-12-03,,900,12,1.1x,Second one\n';
  await page.goto('/#inspiration');
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Import from a file' }).click();
    await page.locator('dialog input[type=file]').setInputFiles({ name: 'export.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await page.getByRole('button', { name: 'Save 2 posts' }).click();
    await expect(page.locator('.toast')).toContainText('2 posts saved');
  }
  await page.getByRole('searchbox').fill('a.page');
  await expect(page.getByRole('button', { name: /Plan a "week", fast/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /Second one/ })).toHaveCount(1);
});

test('spreads ready posts over the calendar, and takes it back', async ({ page }) => {
  // The planned days are in the past later on, so stand still on a day before them.
  await page.clock.setFixedTime(new Date('2026-12-30T12:00:00'));
  await page.goto('/#ours');
  await page.getByRole('button', { name: 'Calendar' }).click();
  await page.getByRole('button', { name: 'Dec 31, 2026, 5 posts' }).click();
  for (const title of ['Study methods tier list', 'Student freebies']) {
    await page.getByLabel(`Day for ${title}`).fill('');
    await expect(page.getByLabel(`Day for ${title}`)).toHaveCount(0);
  }
  await page.getByRole('button', { name: 'Plan 2 posts' }).click();
  await expect(page.locator('.toast')).toContainText('2 posts planned');
  await expect(page.getByText('without a day')).toBeHidden();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('heading', { name: '2 ready posts without a day' })).toBeVisible();
});

test('restores a backup in an empty browser, with its cover', async ({ page, browser }) => {
  await page.goto('/#inspiration');
  await page.getByRole('button', { name: 'Add a post' }).click();
  await page.locator('[name=title]').fill('Has a cover');
  await page.locator('[name=page]').fill('@Some.Page');
  await page.locator('dialog input[type=file]').setInputFiles('docs/graph.png');
  await expect(page.locator('dialog img')).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Added');
  await tab(page, 'Our posts');
  await page.getByRole('button', { name: 'Back up or restore' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save a full backup' }).click()]);
  const text = await readFile(await file.path(), 'utf8'), saved = JSON.parse(text);
  expect(saved.posts.some((p: { title: string }) => p.title === 'Has a cover')).toBe(true);
  expect(Object.keys(saved.images)).toHaveLength(1);

  const other = await (await browser.newContext()).newPage();
  await other.goto('/#ours');
  const pick = async () => {
    await other.getByRole('button', { name: 'Back up or restore' }).click();
    await other.locator('dialog input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...saved, posts: saved.posts.filter((p: { id: string }) => p.id !== 'tb-21') })) });
  };
  await pick();
  await expect(other.getByRole('status')).toContainText('2 added');
  await other.getByRole('button', { name: 'Replace all' }).click();
  await expect(other.getByRole('status')).toContainText('1 deleted');
  await other.getByRole('button', { name: 'Restore', exact: true }).click();
  await other.getByRole('button', { name: 'Tap again to delete 1' }).click();
  await expect(other.locator('.toast')).toContainText('Backup restored');
  await other.getByRole('searchbox').fill('One bad');
  await expect(other.getByRole('button', { name: /One bad exam/ })).toHaveCount(0);
  await other.getByRole('button', { name: 'Undo' }).click();
  await expect(other.getByRole('button', { name: /One bad exam/ })).toHaveCount(1);
  await expect(other.locator('.toast')).toBeHidden();
  await pick();
  await other.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(other.locator('.toast')).toContainText('Backup restored');
  await tab(other, 'Inspiration');
  await other.getByRole('searchbox').fill('Has a cover');
  await expect(other.getByRole('button', { name: /Has a cover/ }).locator('img')).toBeVisible();
  await other.context().close();
});

test('moves a browser with demo posts to the real ones, and keeps what was added by hand', async ({ page }) => {
  await page.route('**/blank', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto('/blank');
  await page.evaluate(() => new Promise<void>((ok, no) => {
    const r = indexedDB.open('contentio', 1);
    r.onupgradeneeded = () => {
      for (const n of ['posts', 'pages', 'images']) r.result.createObjectStore(n);
      r.transaction!.objectStore('posts').put({ kind: 'ours', title: 'Added by hand', status: 'Idea', page: 'mine' }, 'u-1');
      r.transaction!.objectStore('posts').put({ kind: 'ours', title: 'Old demo post', status: 'Idea', page: 'mykitchen', source: 'Demo data' }, 'm1');
      r.transaction!.objectStore('pages').put({ kind: 'ours', name: 'Mine' }, 'mine');
    };
    r.onsuccess = () => { r.result.close(); ok(); };
    r.onerror = () => no(r.error);
  }));
  await page.goto('/#ours');
  await expect(page.getByRole('button', { name: /Added by hand/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Old demo post/ })).toHaveCount(0);
  await expect(page.locator('.flow').getByRole('button', { name: /25\s*Ready to post/ })).toBeVisible();
});

test('draws with its own font inside a sandboxed frame', async ({ page }) => {
  await page.route('**/frame', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><iframe sandbox="allow-scripts" src="/" style="width:100%;height:600px"></iframe>' }));
  await page.goto('/frame');
  const app = page.frameLocator('iframe');
  await expect(app.getByRole('heading', { name: 'Content graph' })).toBeVisible();
  expect(await app.locator('body').evaluate(async () => { await document.fonts.ready; return [...document.fonts].map((f) => `${f.family} ${f.status}`.replace(/"/g, '')); })).toEqual(['JetBrains Mono loaded']);
});

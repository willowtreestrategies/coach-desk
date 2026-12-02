import { test as base, expect } from '@playwright/test';
import { API_ORIGIN, FIXTURE_TIME, LONG_WORKOUT, PROJECT_PATH } from './mock-intervals.mjs';

const test = base.extend({
  expectedHttpErrors: [{}, { option: true }],
  verifyConsole: [async ({ page, expectedHttpErrors }, use) => {
    const errors = [], failedResponses = [];
    page.on('response', response => {
      if (response.status() >= 400) failedResponses.push({ url: response.url(), status: response.status() });
    });
    page.on('console', message => {
      if (message.type() === 'error') errors.push({ url: message.location().url, text: message.text() });
    });
    page.on('pageerror', error => errors.push({ text: error.stack || error.message }));
    page.on('dialog', async dialog => {
      errors.push({ text: 'Unexpected dialog: ' + dialog.message() });
      await dialog.dismiss();
    });
    await use();
    // Chromium reports expected HTTP failures as resource errors independently of app code.
    const isExpected = ({ url, status }) => url.startsWith(API_ORIGIN + '/api/v1/') &&
      expectedHttpErrors[new URL(url).pathname.slice('/api/v1'.length)] === status;
    for (const [route, code] of Object.entries(expectedHttpErrors)){
      expect(failedResponses.some(({ url, status }) => status === code && url.startsWith(API_ORIGIN + '/api/v1/') &&
        new URL(url).pathname === '/api/v1' + route), 'Expected HTTP ' + code + ' at ' + route).toBe(true);
    }
    expect(failedResponses.filter(response => !isExpected(response)), 'Unexpected HTTP errors').toEqual([]);
    expect(errors.filter(({ url, text }) => !/^Failed to load resource: the server responded with a status of \d+/.test(text) ||
      !failedResponses.some(response => response.url === url && text.includes('status of ' + response.status) && isExpected(response))),
    'Browser console errors and uncaught exceptions').toEqual([]);
  }, { auto: true }]
});

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(FIXTURE_TIME));
  await page.goto('./');
  await expect(page.getByText('Demo data', { exact: true })).toBeVisible();
});

function tab(page, name){
  return page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: new RegExp('^' + name + '\\b') });
}
function runner(page, name){
  return page.getByRole('button', { name: 'Open ' + name, exact: true });
}
async function createSession(request, mode = 'standard'){
  const result = await request.post(API_ORIGIN + '/__test__/sessions', { data: { mode } });
  expect(result.status()).toBe(201);
  return (await result.json()).key;
}
async function snapshot(request, key){
  const result = await request.get(API_ORIGIN + '/__test__/sessions/' + key);
  expect(result.ok()).toBe(true);
  return result.json();
}
async function enterKey(page, key){
  await tab(page, 'Settings').click();
  await page.getByText('Advanced', { exact: true }).click();
  await page.getByLabel('API address').fill(API_ORIGIN);
  await page.getByLabel('Your Intervals.icu API key').fill(key);
  await page.getByRole('button', { name: 'Connect & load' }).click();
}
async function connect(page, request, mode){
  const key = await createSession(request, mode);
  await enterKey(page, key);
  await expect(runner(page, 'Nora Vale')).toBeVisible();
  return key;
}
async function selectRunners(page, ...names){
  await tab(page, 'Plan').click();
  const group = page.getByRole('group', { name: 'Runners', exact: true });
  for (const name of names) await group.getByRole('button', { name, exact: true }).click();
}
async function checkWidth(page){
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
}

async function auditScreen(page, screen){
  const findings = await page.evaluate(viewportWidth => {
    const scope = document.querySelector('dialog[open]') || document.body;
    const issues = new Set();
    const visible = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const label = el => (el.getAttribute('aria-label') || el.id || el.textContent.trim() || el.localName).slice(0, 64);
    if (document.documentElement.scrollWidth > viewportWidth) issues.add('Horizontal page overflow');
    const panels = [...scope.querySelectorAll('.card,.tile,.run,.week,.day,.list-row,.athhead,.step,.setrow,.banner')];
    if (scope.matches('dialog')) panels.push(scope);
    for (const el of panels.filter(visible)){
      const { left, right } = el.getBoundingClientRect();
      if (el.scrollWidth > el.clientWidth + 1 || left < -1 || right > viewportWidth + 1) issues.add(`Overflow in ${el.className} (${label(el)})`);
    }
    const controls = [...scope.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,summary,.chart')]
      .filter(el => visible(el) && !el.matches(':disabled'));
    for (const el of controls){
      const target = el.type === 'checkbox' ? el.labels[0] || el : el;
      const { width, height } = target.getBoundingClientRect();
      if (width < 43.9 || height < 43.9) issues.add(`Small target ${label(el)} (${Math.round(width)}×${Math.round(height)})`);
    }

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const colors = new Map(), backgrounds = new Map();
    function rgba(css){
      if (!colors.has(css)){
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = css;
        context.fillRect(0, 0, 1, 1);
        colors.set(css, Array.from(context.getImageData(0, 0, 1, 1).data, channel => channel / 255));
      }
      return colors.get(css);
    }
    const composite = (color, background) => background.map((channel, i) => color[i] * color[3] + channel * (1 - color[3]));
    function background(el){
      if (!el) return [1, 1, 1];
      if (!backgrounds.has(el)){
        const color = rgba(getComputedStyle(el).backgroundColor);
        backgrounds.set(el, color[3] === 1 ? color.slice(0, 3) : composite(color, background(el.parentElement)));
      }
      return backgrounds.get(el);
    }
    function luminance(channels){
      const [r, g, b] = channels.map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    function checkContrast(color, underneath, adjacent, min, description){
      const a = luminance(composite(rgba(color), underneath)), b = luminance(adjacent);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < min) issues.add(`Low contrast ${description} (${ratio.toFixed(2)})`);
    }
    const textNodes = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    while (textNodes.nextNode()){
      const node = textNodes.currentNode, el = node.parentElement;
      const snippet = node.textContent.trim().slice(0, 40);
      if (!snippet || el.closest('script,style,textarea,.sr,:disabled') || !visible(el)) continue;
      const style = getComputedStyle(el), size = parseFloat(style.fontSize);
      const min = size >= 24 || (size >= 18.67 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
      checkContrast(el.localName === 'text' ? style.fill : style.color, background(el), background(el), min, snippet);
    }
    for (const el of controls.filter(el => el.matches('input:not([type=checkbox]),select,textarea'))){
      const style = getComputedStyle(el);
      checkContrast(style.borderTopColor, background(el), background(el.parentElement), 3, `${label(el)} border`);
      if (el.matches(':placeholder-shown')) checkContrast(getComputedStyle(el, '::placeholder').color, background(el), background(el), 4.5, `${label(el)} placeholder`);
    }
    for (const el of [...scope.querySelectorAll('.chart path,.chart circle,.ico-c svg,.chip svg,.banner svg')].filter(visible)){
      const style = getComputedStyle(el);
      const color = el.closest('.chart') ? (style.fill === 'none' ? style.stroke : style.fill) : style.color;
      checkContrast(color, background(el), background(el), 3, el.closest('.chart')?.getAttribute('aria-label') || `${el.parentElement.className} icon`);
    }
    return [...issues];
  }, page.viewportSize().width);
  expect.soft(findings, screen).toEqual([]);
}

test('demo loads five runners, flags, week navigation, chart tables and setup', async ({ page, colorScheme, viewport }) => {
  await expect(page.locator('.acard')).toHaveCount(5);
  const flagged = page.locator('.tile').filter({ hasText: 'Runners flagged' });
  await expect(flagged.locator('.v')).toHaveText('3 / 5');
  await expect(runner(page, 'Sam Okafor')).toContainText(/Deep fatigue.*Resting HR.*HRV down/s);
  await expect(runner(page, 'Maya Chen')).toContainText('Mileage up');
  await expect(runner(page, 'Jordan Ellis')).toContainText(/soreness.*Missed 2/s);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(colorScheme);
  expect(await page.locator('nav').evaluate(el => getComputedStyle(el).position)).toBe(viewport.width < 760 ? 'fixed' : 'static');
  await checkWidth(page);
  await runner(page, 'Maya Chen').click();
  await expect(page.getByRole('heading', { name: 'Maya Chen' })).toBeVisible();
  await expect(page.locator('.day').first()).toContainText('Mon');
  const week = await page.getByRole('heading', { name: /Week of/ }).textContent();
  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(page.getByRole('heading', { name: /Week of/ })).not.toHaveText(week);
  await page.getByRole('button', { name: 'Next week', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Week of/ })).toHaveText(week);
  expect(await page.getByRole('img', { name: /last 12 weeks/ }).count()).toBe(1);
  expect(await page.getByRole('img', { name: /last 8 weeks/ }).count()).toBe(1);
  const chartHit = page.locator('.chart [data-tip]').first();
  if (viewport.width < 760) await chartHit.tap({ force: true });
  else await chartHit.hover({ force: true });
  await expect(page.getByRole('tooltip')).toBeVisible();
  for (const disclosure of await page.getByText('Show as table', { exact: true }).all()) await disclosure.click();
  await expect(page.getByRole('table').first().getByRole('row')).toHaveCount(13);
  await expect(page.getByRole('table').last().getByRole('row')).toHaveCount(57);
  await checkWidth(page);
  await tab(page, 'Settings').click();
  await page.getByLabel('Your coaching group link (optional)').fill('https://intervals.icu/g/sample-runners');
  await expect(page.getByLabel('Runner setup message')).toHaveValue(
    /Upload planned workouts[\s\S]*Add a coach[^\n]*sample-runners[^\n]*\n4\. In Intervals\.icu Settings, open the Apps tab and set Who can access your data using apps to Your coaches\./
  );
  await checkWidth(page);
});

for (const appPath of ['/', PROJECT_PATH]) test(`opens demo and mock live at ${appPath} with local home-screen assets`, async ({ page, request }) => {
  await page.goto(appPath);
  await expect(runner(page, 'Maya Chen')).toBeVisible();
  const manifestURL = await page.locator('link[rel="manifest"]').evaluate(link => link.href);
  const response = await page.request.get(manifestURL);
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest).toMatchObject({ name: 'Coach Desk', display: 'standalone' });
  // With no explicit id, the processed start_url is also the installed app's id.
  expect(manifest).not.toHaveProperty('id');
  expect(new URL(manifest.start_url, manifestURL).href).toBe(page.url());
  expect(new URL(manifest.scope, manifestURL).href).toBe(page.url());
  const appleURL = await page.locator('link[rel="apple-touch-icon"]').evaluate(link => link.href);
  const faviconURL = await page.locator('link[rel="icon"]').evaluate(link => link.href);
  const images = [...manifest.icons.map(icon => [new URL(icon.src, manifestURL).href, icon.sizes]),
    [appleURL, '180x180'], [faviconURL, '192x192']];
  expect(images.map(([, size]) => size)).toEqual(['192x192', '512x512', '180x180', '192x192']);
  for (const [src, size] of images) {
    expect(src).toMatch(page.url() + 'icons/');
    const dimensions = await page.evaluate(async url => {
      const icon = new Image();
      icon.src = url;
      await icon.decode();
      return { width: icon.naturalWidth, height: icon.naturalHeight };
    }, src);
    expect(dimensions.width + 'x' + dimensions.height).toBe(size);
  }
  await connect(page, request);
  await page.reload();
  await expect(runner(page, 'Nora Vale')).toBeVisible();
});

test('demo saves a comment on this device and keeps its reviewed ID', async ({ page }) => {
  await tab(page, 'Review').click();
  const run = page.locator('.run').first();
  const id = await run.getAttribute('id');
  await run.getByRole('button', { name: 'Great work!', exact: true }).click();
  await run.getByRole('button', { name: 'Send comment' }).click();
  await expect(page.locator('#toast')).toContainText('Demo comment saved');
  await expect(page.locator('#' + id)).toHaveCount(0);
  await page.reload();
  await tab(page, 'Review').click();
  await expect(page.locator('#' + id)).toHaveCount(0);
});

test('demo builds, edits, sends and deletes one calendar workout', async ({ page }) => {
  await selectRunners(page, 'Jordan Ellis', 'Maya Chen');
  await page.getByRole('button', { name: 'Intervals 6×800m' }).click();
  await expect(page.getByLabel('What gets sent')).toHaveValue(/Main Set 6x\n- 800mtr Z5 Pace/);
  await page.getByRole('button', { name: 'Heart-rate zones' }).click();
  await expect(page.getByLabel('What gets sent')).toHaveValue(/800mtr Z5 HR/);
  await page.getByRole('button', { name: 'Pace zones' }).click();
  await page.getByLabel('Target', { exact: true }).nth(1).selectOption('custom');
  await page.getByLabel('Pace from').fill('7:10');
  await page.getByLabel('Pace to (optional)').fill('7:25');
  await expect(page.getByLabel('What gets sent')).toHaveValue(/800mtr 7:10-7:25\/mi Pace/);
  await page.getByLabel('What gets sent').fill('Warmup\n- 20m Z2 Pace\n\nMain Set 2x\n- 1mi Z3 Pace');
  await expect(page.locator('#plan-sum')).toContainText(/Estimated \d+ min · \d+\.\d mi/);
  await expect(page.getByRole('button', { name: 'Reset to builder' })).toBeVisible();
  await page.getByLabel('Workout name').fill('Demo track session');
  await page.getByRole('button', { name: 'Send to 2 runners' }).click();
  await expect(page.getByText('Demo workout added for Jordan Ellis, Maya Chen.')).toBeVisible();
  await expect(page.getByText('Demo track session', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'Delete Demo track session for Jordan' }).click();
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(page.getByText('Demo track session', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'Delete Demo track session for Jordan' }).click();
  await page.getByRole('button', { name: 'Yes, delete' }).click();
  await expect(page.getByText('Demo track session', { exact: true })).toHaveCount(1);
  await checkWidth(page);
});

test('demo edits date, name and steps from the week strip and reopens from Coming up', async ({ page }) => {
  await runner(page, 'Maya Chen').click();
  const week = page.locator('.week');
  await week.locator('.day').filter({ hasText: 'Thu 19' }).getByRole('button', { name: 'Edit Easy run', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit workout' });
  await expect(editor.getByLabel('Workout steps')).toHaveValue(/Z2 Pace/);
  await editor.getByLabel('Date').fill('2026-11-20');
  await editor.getByLabel('Workout name').fill('Friday hills');
  const steps = 'Hills 4x\n- Uphill 1m Z4 Pace\n- Jog 2m Z1 Pace';
  await editor.getByLabel('Workout steps').fill(steps);
  await editor.getByRole('button', { name: 'Save changes' }).click();
  await expect(editor).toBeHidden();
  await expect(week.locator('.day').filter({ hasText: 'Fri 20' })).toContainText('Friday hills');
  await expect(week.locator('.day').filter({ hasText: 'Thu 19' })).not.toContainText('Easy run');
  await tab(page, 'Plan').click();
  const entry = page.getByRole('button', { name: 'Edit Friday hills for Maya' });
  await entry.click();
  await expect(editor.getByLabel('Date')).toHaveValue('2026-11-20');
  await expect(editor.getByLabel('Workout steps')).toHaveValue(steps);
  await editor.getByLabel('Workout name').fill('Discard this');
  await editor.getByRole('button', { name: 'Cancel' }).click();
  await expect(entry).toBeVisible();
});

test.describe('live workout editing', () => {
  test.use({ expectedHttpErrors: { '/athlete/i41001/events/6107': 503 } });
  test('updates the same event from Coming up and the week strip, preserving the draft on failure', async ({ page, request }) => {
    const key = await connect(page, request, 'edit-error');
    await tab(page, 'Plan').click();
    const entry = page.getByRole('button', { name: 'Edit Weekend long run for Nora' });
    const editor = page.getByRole('dialog', { name: 'Edit workout' });
    await entry.click();
    await expect(editor.getByLabel('Date')).toHaveValue('2026-11-22');
    await editor.getByLabel('Workout name').fill('Discard this');
    await editor.getByRole('button', { name: 'Cancel' }).click();
    expect((await snapshot(request, key)).log.filter(item => item.method === 'PUT')).toEqual([]);
    await entry.click();
    await editor.getByLabel('Workout name').fill('Monday long run');
    await editor.getByLabel('Date').fill('2026-11-23');
    const save = editor.getByRole('button', { name: 'Save changes' });
    await save.click();
    await expect(editor.getByRole('alert')).toContainText('503');
    await expect(editor.getByLabel('Workout name')).toHaveValue('Monday long run');
    await save.click();
    await expect(editor).toBeHidden();
    await tab(page, 'Today').click();
    await runner(page, 'Nora Vale').click();
    await page.getByRole('button', { name: 'Next week', exact: true }).click();
    await page.locator('.week').getByRole('button', { name: 'Edit Monday long run' }).click();
    await expect(editor.getByLabel('Workout steps')).toHaveValue('- 4mi Z2 Pace');
    await editor.getByLabel('Workout steps').fill('- 6mi Z2 Pace');
    await save.click();
    await expect(editor).toBeHidden();
    const state = await snapshot(request, key);
    const firstEdit = { name: 'Monday long run', start_date_local: '2026-11-23T08:30:00', end_date_local: '2026-11-24T00:00:00' };
    const writes = state.log.filter(item => item.method === 'PUT' || item.method === 'POST');
    expect(writes.map(({ method, path }) => [method, path])).toEqual(Array(3).fill(['PUT', '/api/v1/athlete/i41001/events/6107']));
    expect(writes.map(({ body }) => body)).toEqual([firstEdit, firstEdit, { description: '- 6mi Z2 Pace' }]);
    expect(state.events.i41001.find(event => event.id === 6107)).toMatchObject({
      ...firstEdit, type: 'Run', category: 'WORKOUT', uid: 'fixture-long-run', description: '- 6mi Z2 Pace'
    });
    await page.reload();
    await expect(runner(page, 'Nora Vale')).toBeVisible();
    await tab(page, 'Plan').click();
    await page.getByRole('button', { name: 'Edit Monday long run for Nora' }).click();
    await expect(editor.getByLabel('Workout steps')).toHaveValue('- 6mi Z2 Pace');
  });
});

test('demo previews and copies the current week and one workout to selected runners', async ({ page }) => {
  await runner(page, 'Maya Chen').click();
  const copyWeek = page.getByRole('button', { name: 'Copy this week to next week' });
  const nextWeek = page.getByRole('button', { name: 'Next week', exact: true });
  const previousWeek = page.getByRole('button', { name: 'Previous week' });
  const week = page.locator('.week');
  const weekEvents = week.getByRole('button', { name: /^Edit / });
  await copyWeek.click();
  const preview = page.getByRole('dialog', { name: 'Copy this week to next week' });
  await expect(preview.getByRole('listitem')).toHaveCount(5);
  await expect(preview).toContainText('Long run · Maya Chen · Sun, Nov 29');
  await preview.getByRole('button', { name: 'Cancel' }).click();
  await nextWeek.click();
  await expect(weekEvents).toHaveCount(5);
  await previousWeek.click();
  await copyWeek.click();
  await preview.getByRole('button', { name: 'Confirm copy' }).click();
  await expect(page.locator('#toast')).toHaveText('5 workouts copied in demo mode.');
  await nextWeek.click();
  await expect(weekEvents).toHaveCount(10);

  await previousWeek.click();
  await week.locator('.day').filter({ hasText: 'Thu 19' }).getByRole('button', { name: 'Edit Easy run' }).click();
  await page.getByRole('button', { name: 'Copy to other runners' }).click();
  const picker = page.getByRole('dialog', { name: 'Copy workout to other runners' });
  await expect(picker.getByRole('checkbox', { name: 'Maya Chen' })).toHaveCount(0);
  await picker.getByRole('checkbox', { name: 'Jordan Ellis' }).check();
  await picker.getByRole('checkbox', { name: 'Priya Raman' }).check();
  await picker.getByRole('button', { name: 'Preview copy' }).click();
  const single = page.getByRole('dialog', { name: 'Preview workout copy' });
  await expect(single.getByRole('listitem')).toHaveText(['Easy run · Jordan Ellis · Tomorrow', 'Easy run · Priya Raman · Tomorrow']);
  await single.getByRole('button', { name: 'Confirm copy' }).click();
  await expect(page.locator('#toast')).toHaveText('2 workouts copied in demo mode.');
  await tab(page, 'Plan').click();
  await expect(page.getByRole('button', { name: 'Edit Easy run for Priya', exact: true }).filter({ hasText: 'Tomorrow' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit Easy run for Jordan', exact: true }).filter({ hasText: 'Tomorrow' })).toHaveCount(2);
});

test.describe('live weekly copying', () => {
  test.use({ expectedHttpErrors: { '/athlete/i41001/events': 503 } });
  test('confirms a seven-day shift and retries just the failed copy with the same UID', async ({ page, request }) => {
    const key = await connect(page, request, 'copy-error');
    await runner(page, 'Nora Vale').click();
    const copyWeek = page.getByRole('button', { name: 'Copy this week to next week' });
    const initial = await snapshot(request, key);
    await copyWeek.click();
    const preview = page.getByRole('dialog', { name: 'Copy this week to next week' });
    await expect(preview.getByRole('listitem')).toHaveCount(6);
    await expect(preview).toContainText('Weekend long run · Nora Vale · Sun, Nov 29 · 8:30 AM');
    await expect(preview).not.toContainText('Travel day');
    await preview.getByRole('button', { name: 'Cancel' }).click();
    await copyWeek.click();
    expect((await snapshot(request, key)).log.filter(item => item.method === 'POST')).toEqual([]);
    await preview.getByRole('button', { name: 'Confirm copy' }).click();
    await expect(preview.getByRole('alert')).toContainText('5 of 6 copied. Nora Vale · Tuesday easy');
    await preview.getByRole('button', { name: 'Retry copy' }).click();
    await expect(page.locator('#toast')).toHaveText('6 workouts copied.');
    const state = await snapshot(request, key);
    const posts = state.log.filter(item => item.method === 'POST');
    expect(posts).toHaveLength(7);
    const firstTry = posts.find(item => item.body.name === 'Tuesday easy');
    expect(posts.at(-1)).toEqual(firstTry);
    expect(new Set(posts.map(item => item.body.uid)).size).toBe(6);
    const original = initial.events.i41001;
    expect(state.events.i41001.filter(event => event.id < 7100)).toEqual(original);
    expect(state.events.i41001.filter(event => event.id >= 7100).map(event => [event.name, event.start_date_local]).sort())
      .toEqual([
        ['Easy four', '2026-11-25T00:00:00'], ['Monday easy', '2026-11-23T00:00:00'], ['Monday threshold', '2026-11-23T00:00:00'],
        ['Pool session', '2026-11-24T00:00:00'], ['Tuesday easy', '2026-11-24T00:00:00'], ['Weekend long run', '2026-11-29T08:30:00']
      ]);
    expect(posts.find(item => item.body.name === 'Weekend long run').body).toMatchObject({ category: 'WORKOUT', end_date_local: '2026-11-30T00:00:00', description: '- 4mi Z2 Pace' });
    expect(posts.find(item => item.body.name === 'Pool session').body.type).toBe('Swim');
    expect(state.events.i41002).toEqual(initial.events.i41002);
  });
});

test('live copies a workout with parsed steps only to another runner on the same date', async ({ page, request }) => {
  const key = await connect(page, request, 'file-workout');
  await runner(page, 'Nora Vale').click();
  await page.locator('.week').getByRole('button', { name: 'Edit Imported workout' }).click();
  await page.getByRole('button', { name: 'Copy to other runners' }).click();
  const picker = page.getByRole('dialog', { name: 'Copy workout to other runners' });
  await picker.getByRole('checkbox', { name: 'Tess Reed' }).check();
  await picker.getByRole('button', { name: 'Preview copy' }).click();
  const preview = page.getByRole('dialog', { name: 'Preview workout copy' });
  await expect(preview.getByRole('listitem')).toHaveText('Imported workout · Tess Reed · Sat, Nov 21');
  expect((await snapshot(request, key)).log.some(item => item.method === 'POST' || item.path.endsWith('/download.fit'))).toBe(false);
  await preview.getByRole('button', { name: 'Confirm copy' }).click();
  await expect(page.locator('#toast')).toHaveText('1 workout copied.');
  const { log, events } = await snapshot(request, key);
  expect(log.filter(item => item.method === 'POST' || item.path.endsWith('/download.fit'))).toMatchObject([
    { method: 'GET', path: '/api/v1/athlete/i41001/events/6110/download.fit' },
    { method: 'POST', path: '/api/v1/athlete/i41002/events', body: { name: 'Imported workout', start_date_local: '2026-11-21T00:00:00', filename: 'workout.fit', file_contents_base64: expect.any(String) } }
  ]);
  expect(events.i41002.find(event => event.name === 'Imported workout')).toMatchObject({ id: 7100, workout_doc: { steps: [{ duration: 600 }] } });
  expect(events.i41001.filter(event => event.name === 'Imported workout').map(event => event.id)).toEqual([6110]);
});

test('demo shows the upcoming race and adds a closer race from the runner page', async ({ page }) => {
  const maya = runner(page, 'Maya Chen');
  await expect(maya).toContainText('Riverfront Half · Dec 30 · 6 weeks to go');
  await maya.click();
  const upcoming = page.getByRole('region', { name: 'Upcoming race' });
  await expect(upcoming).toContainText('Riverfront Half · Dec 30 · 6 weeks to go');
  await upcoming.getByRole('button', { name: 'Add race' }).click();
  const editor = page.getByRole('dialog', { name: 'Add race' });
  await editor.getByLabel('Race name').fill('Turkey Trot');
  await editor.getByLabel('Date').fill('2026-11-25');
  await editor.getByLabel('Race priority').selectOption('RACE_B');
  await editor.getByRole('button', { name: 'Add race' }).click();
  await expect(upcoming).toContainText('Turkey Trot · Nov 25 · 1 week to go');
  await tab(page, 'Today').click();
  await expect(maya).toContainText('Turkey Trot · Nov 25 · 1 week to go');
  await tab(page, 'Plan').click();
  await expect(page.getByText('Turkey Trot')).toHaveCount(0);
});

test.describe('live races', () => {
  test.use({ expectedHttpErrors: { '/athlete/i41001/events': 503 } });
  test('shows the nearest race, adds a race to the selected calendar and reloads it', async ({ page, request }) => {
    const key = await connect(page, request, 'race-error');
    const nora = runner(page, 'Nora Vale');
    await expect(nora).toContainText('Cedar Half · Jan 6, 2027 · 7 weeks to go');
    await expect(nora).not.toContainText(/Spring marathon|Autumn 10K|Winter 10K/);
    await expect(runner(page, 'Tess Reed')).toContainText('Creek 5K · Nov 18 · 0 weeks to go');
    await nora.click();
    const upcoming = page.getByRole('region', { name: 'Upcoming race' });
    await expect(upcoming.locator('time')).toHaveAttribute('datetime', '2027-01-06');
    await upcoming.getByRole('button', { name: 'Add race' }).click();
    const editor = page.getByRole('dialog', { name: 'Add race' });
    await editor.getByLabel('Race name').fill('Snowshoe 5K');
    await editor.getByLabel('Date').fill('2026-11-26');
    await editor.getByLabel('Race priority').selectOption('RACE_B');
    await editor.getByRole('button', { name: 'Add race' }).click();
    await expect(editor.getByRole('alert')).toContainText('503');
    await expect(editor.getByLabel('Race name')).toHaveValue('Snowshoe 5K');
    await editor.getByRole('button', { name: 'Add race' }).click();
    await expect(upcoming).toContainText('Snowshoe 5K · Nov 26 · 2 weeks to go');
    const { log, events } = await snapshot(request, key);
    expect(log).toContainEqual({ method: 'GET', path: '/api/v1/athlete/i41001/events', query: { oldest: '2026-11-18', newest: '9999-12-31', category: 'RACE_A,RACE_B,RACE_C' } });
    const posts = log.filter(item => item.method === 'POST');
    expect(posts).toHaveLength(2);
    expect(posts[0]).toEqual(posts[1]);
    expect(posts[0]).toMatchObject({ path: '/api/v1/athlete/i41001/events', query: { upsertOnUid: 'true' },
      body: { category: 'RACE_B', type: 'Run', name: 'Snowshoe 5K', start_date_local: '2026-11-26T00:00:00', uid: expect.any(String) } });
    expect(events.i41001.filter(event => event.name === 'Snowshoe 5K')).toHaveLength(1);
    expect(events.i41002.some(event => event.name === 'Snowshoe 5K')).toBe(false);
    await page.reload();
    await expect(nora).toContainText('Snowshoe 5K · Nov 26 · 2 weeks to go');
  });
});

test('live discovers coached athletes and matches today, explicit pairs and same-sport fallback', async ({ page, request }) => {
  const key = await connect(page, request);
  await expect(page.locator('.acard')).toHaveCount(2);
  await expect(runner(page, 'Nora Vale')).toContainText(/COROS PACE 3.*Easy four · Done · 4.0 mi/s);
  await expect(runner(page, 'Riley Moss')).toHaveCount(0);
  await runner(page, 'Nora Vale').click();
  await expect(page.getByRole('heading', { name: 'Nora Vale' })).toBeVisible();
  await expect(page.locator('.week')).toContainText('Pool session · Missed');
  await expect(page.locator('.week')).toContainText('Tuesday easy · Missed');
  await page.getByRole('button', { name: /Done Moved threshold/ }).click();
  const expanded = page.locator('.run');
  await expect(expanded).toContainText('Matched Monday threshold');
  await expect(expanded).toContainText('longer than planned');
  await expanded.getByText('Workout steps').click();
  await expect(expanded.getByText('- 4mi Z2 Pace', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Done Park loop/ }).click();
  await expect(expanded).toContainText('Matched Monday easy');
  await expect(expanded).toContainText('On target');
  await tab(page, 'Review').click();
  await expect(page.getByText('Nora — Commute ride')).toHaveCount(0);
  await expect(page.locator('.run').first()).toContainText('Morning loop');
  const { log } = await snapshot(request, key);
  expect(log.find(item => item.path === '/api/v1/athlete/i41001/activities').query.newest).toBe('2026-11-19T00:00:00');
  expect(log.some(item => item.path === '/api/v1/athletes')).toBe(true);
  expect(log.some(item => item.path.includes('i41003'))).toBe(false);
});

test('live adds a runner by athlete ID and remembers show and hide', async ({ page, request }) => {
  await connect(page, request);
  await tab(page, 'Settings').click();
  await page.getByLabel('Add a runner by Intervals.icu athlete ID').fill('41004');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const row = page.locator('.setrow').filter({ hasText: 'Zoe Hart' });
  await expect(row).toContainText('41004');
  await row.getByRole('button', { name: 'Shown' }).click();
  await tab(page, 'Today').click();
  await expect(runner(page, 'Zoe Hart')).toHaveCount(0);
  await tab(page, 'Settings').click();
  await row.getByRole('button', { name: 'Hidden' }).click();
  await tab(page, 'Today').click();
  await expect(runner(page, 'Zoe Hart')).toBeVisible();
});

test('live reads athlete notes, posts a comment and marks reviewed across reloads', async ({ page, request }) => {
  const key = await connect(page, request);
  await tab(page, 'Review').click();
  const run = page.locator('#run-i44001');
  await expect(run).toContainText('Kept it easy and felt good.');
  await run.getByRole('button', { name: 'Great work!' }).click();
  const comment = 'Great work! Keep it easy tomorrow.';
  await run.getByLabel('Comment for Nora').fill(comment);
  await run.getByRole('button', { name: 'Send comment' }).click();
  await expect(run).toHaveCount(0);
  await expect(page.locator('#toast')).toContainText('Comment sent to Nora');
  const state = await snapshot(request, key);
  expect(state.log.filter(item => item.method === 'POST')).toMatchObject([{
    path: '/api/v1/activity/i44001/messages', body: { content: comment }
  }]);
  expect(state.messages.i44001.at(-1).content).toBe(comment);
  await page.reload();
  await expect(runner(page, 'Nora Vale')).toBeVisible();
  await tab(page, 'Review').click();
  await expect(run).toHaveCount(0);
  const other = page.locator('#run-i44002');
  await other.getByRole('button', { name: 'Mark reviewed' }).click();
  await expect(other).toHaveCount(0);
  await tab(page, 'Today').click();
  await runner(page, 'Nora Vale').click();
  await page.getByRole('button', { name: /Morning loop.*reviewed/ }).click();
  await expect(page.locator('.msg.mine')).toContainText(comment);
});

test('live sends two workouts and deletes only the confirmed calendar event', async ({ page, request }) => {
  const key = await connect(page, request);
  await selectRunners(page, 'Nora Vale', 'Tess Reed');
  await page.getByLabel('Workout name').fill('Shared tempo day');
  await page.getByLabel('What gets sent').fill('Warmup\n- 8m Z2 Pace\n\nMain Set 3x\n- 800mtr 7:10-7:25/mi Pace\n- 2m Z1 Pace');
  const description = await page.getByLabel('What gets sent').inputValue();
  await page.getByRole('button', { name: 'Send to 2 runners' }).click();
  await expect(page.getByText('Workout sent to Nora Vale, Tess Reed.')).toBeVisible();
  const firstState = await snapshot(request, key);
  for (const id of ['i41001', 'i41002']){
    expect(firstState.events[id].find(e => e.name === 'Shared tempo day')).toMatchObject({
      category: 'WORKOUT', type: 'Run', start_date_local: '2026-11-19T00:00:00', description
    });
  }
  await page.getByRole('button', { name: 'Delete Shared tempo day for Nora' }).click();
  await expect(page.getByRole('button', { name: 'Yes, delete' })).toBeVisible();
  await page.getByRole('button', { name: 'Yes, delete' }).click();
  await expect(page.getByText('Shared tempo day', { exact: true })).toHaveCount(1);
  const state = await snapshot(request, key);
  const nora = firstState.events.i41001.find(e => e.name === 'Shared tempo day');
  expect(state.log.filter(item => item.method === 'DELETE')).toMatchObject([{
    path: '/api/v1/athlete/i41001/events/' + nora.id
  }]);
  expect(state.events.i41001.some(e => e.name === 'Shared tempo day')).toBe(false);
  expect(state.events.i41002.some(e => e.name === 'Shared tempo day')).toBe(true);
});

test.describe('live errors and retry', () => {
  test.describe('bad key', () => {
    test.use({ expectedHttpErrors: { '/athlete/0': 401 } });
    test('shows a helpful 401 and can connect with the corrected key', async ({ page, request }) => {
      await enterKey(page, 'invalid-test-key');
      await expect(page.getByRole('alert')).toContainText('API key rejected');
      await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
      await page.getByLabel('Your Intervals.icu API key').fill(await createSession(request));
      await page.getByRole('button', { name: 'Connect & load' }).click();
      await expect(runner(page, 'Tess Reed')).toBeVisible();
    });
  });

  test.describe('one athlete is forbidden', () => {
    test.use({ expectedHttpErrors: {
      '/athlete/i41002/activities': 403,
      '/athlete/i41002/events': 403,
      '/athlete/i41002/wellness': 403
    } });
    test('keeps other runners working and reports the failed reads in diagnostics', async ({ page, request }) => {
      await connect(page, request, 'runner-403');
      await expect(runner(page, 'Tess Reed')).toContainText('Intervals.icu denied access to this runner');
      await expect(runner(page, 'Nora Vale')).toContainText('Easy four · Done');
      await runner(page, 'Tess Reed').click();
      await expect(page.getByRole('heading', { name: 'Tess Reed' })).toBeVisible();
      await expect(page.getByText(/accepted coach request/)).toBeVisible();
      await tab(page, 'Settings').click();
      await page.getByRole('button', { name: 'Check connection' }).click();
      await expect(page.getByText('Pass · Activities', { exact: true })).toBeVisible();
      await expect(page.getByText(/Fail · Activities · Intervals.icu denied access/)).toBeVisible();
      await expect(page.getByText('Skipped · Comments · Activities are unavailable.', { exact: true })).toBeVisible();
    });
  });

  test.describe('ambiguous calendar write', () => {
    test.use({ expectedHttpErrors: { '/athlete/i41002/events': 503 } });
    test('retries only the failed runner and upserts the existing event', async ({ page, request }) => {
      const key = await connect(page, request, 'partial-workout');
      await selectRunners(page, 'Nora Vale', 'Tess Reed');
      await page.getByLabel('Workout name').fill('Retry sample');
      await page.getByRole('button', { name: 'Send to 2 runners' }).click();
      await expect(page.getByText(/Workout sent to Nora Vale.*Tess Reed.*503/)).toBeVisible();
      await page.getByRole('button', { name: 'Send to 1 runner' }).click();
      await expect(page.getByText('Workout sent to Tess Reed.')).toBeVisible();
      await expect(page.getByText('Retry sample', { exact: true })).toHaveCount(2);
      const { log, events } = await snapshot(request, key);
      const posts = log.filter(item => item.method === 'POST');
      expect(posts.map(item => item.path)).toEqual([
        '/api/v1/athlete/i41001/events', '/api/v1/athlete/i41002/events', '/api/v1/athlete/i41002/events'
      ]);
      expect(posts[1].body.uid).toBe(posts[2].body.uid);
      expect(events.i41002.filter(e => e.name === 'Retry sample')).toHaveLength(1);
    });
  });
});

test('demo exposes the available Garmin fields and keeps the planned match', async ({ page }) => {
  await tab(page, 'Review').click();
  const stub = page.locator('#run-demo-i90004-2026-11-17');
  await expect(stub).toContainText('Garmin · Run · Garmin Fenix 8');
  await expect(stub).toContainText('Matched 3 × 8 min threshold');
  await expect(stub.locator('.stat .k')).toHaveText(['Distance', 'Time', 'Pace']);
  await expect(stub.getByRole('link', { name: 'Open in Intervals.icu' })).toHaveAttribute('href', 'https://intervals.icu/activities/demo-i90004-2026-11-17');
  await tab(page, 'Today').click();
  await runner(page, 'Sam Okafor').click();
  await expect(page.locator('.week')).toContainText('3 × 8 min threshold · Done');
});

test('live shows limited Strava and Garmin data and matches by pair, sport and date', async ({ page, request }) => {
  const key = await connect(page, request, 'limited-activities');
  const tess = runner(page, 'Tess Reed');
  await expect(tess).toContainText('Runs arriving via Strava');
  await expect(tess).toContainText('Day of smooth strides · Done');
  await expect(tess).not.toContainText('Day of smooth strides · Done · —');
  await expect(runner(page, 'Nora Vale')).toContainText('Garmin details unavailable');
  await tab(page, 'Review').click();
  const stub = page.locator('#run-990004201');
  await expect(stub).toContainText('Strava activity');
  await expect(stub).toContainText('Today · 10:21 AM');
  await expect(stub).toContainText('connect the watch directly');
  await expect(stub).toContainText('Matched Day of smooth strides');
  await expect(stub.locator('.stat')).toHaveCount(0);
  await expect(stub.getByRole('link', { name: 'Open in Intervals.icu' })).toHaveAttribute('href', 'https://intervals.icu/activities/990004201');
  await expect(stub.getByRole('button', { name: 'Send comment' })).toHaveCount(0);
  const garmin = page.locator('#run-i44006');
  await expect(garmin).toContainText('Moved Garmin tempo');
  await expect(garmin).toContainText('Settled into tempo after a slow start.');
  await expect(garmin).toContainText('Garmin · Run · Garmin Forerunner 265');
  await expect(garmin).toContainText('Matched Tuesday easy');
  await expect(garmin.locator('.stat .v')).toHaveText(['2.00 mi', '20:00', '10:00 /mi', '151 bpm', '18']);
  await expect(garmin.getByRole('link', { name: 'Open in Intervals.icu' })).toHaveAttribute('href', 'https://intervals.icu/activities/i44006');
  const bySport = page.locator('#run-i44008');
  await expect(bySport).toContainText('Matched Trail hills');
  await expect(bySport.locator('.stat .v')).toHaveText(['32:00']);
  await stub.getByRole('button', { name: 'Mark reviewed' }).click();
  await expect(stub).toHaveCount(0);
  await tab(page, 'Today').click();
  await tess.click();
  const week = page.locator('.week');
  await expect(week).toContainText('Day of smooth strides · Done');
  await expect(week).toContainText('Trail hills · Done');
  await page.getByRole('button', { name: /Done Strava activity.*reviewed/ }).click();
  const activityLink = stub.getByRole('link', { name: 'Open in Intervals.icu' });
  await expect(activityLink).toBeVisible();
  expect((await activityLink.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await tab(page, 'Today').click();
  await runner(page, 'Nora Vale').click();
  await expect(week).toContainText('Tuesday easy · Done');
  await expect(week).toContainText('Monday easy · Done');
  await expect(week).toContainText('Unclear easy · Status unavailable');
  await expect(week).toContainText('Unclear tempo · Status unavailable');
  const { log } = await snapshot(request, key);
  expect(log.some(item => /\/activity\/(990004201|990004202|i44006|i44008)\/messages/.test(item.path))).toBe(false);
});

for (const mode of ['demo', 'mock live']) test(`${mode} screens fit the viewport and have readable, full-size controls`, async ({ page, request, viewport }) => {
  const live = mode === 'mock live';
  if (live) await connect(page, request, 'mobile-layout');
  await auditScreen(page, 'Today');
  if (live){
    await page.getByRole('button', { name: /^Open Tess/ }).click();
    await auditScreen(page, 'Runner with a long name and race');
    await tab(page, 'Today').click();
  }
  await runner(page, live ? 'Nora Vale' : 'Maya Chen').click();
  await auditScreen(page, 'Runner');
  const dialog = page.getByRole('dialog');
  const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });
  await page.getByRole('button', { name: 'Add race', exact: true }).click();
  await auditScreen(page, 'Add race');
  await cancel.click();
  await page.getByRole('button', { name: 'Copy this week to next week' }).click();
  await auditScreen(page, 'Copy week preview');
  await cancel.click();
  await page.locator('.week').getByRole('button', { name: /^Edit / }).first().click();
  await auditScreen(page, 'Edit workout from the week strip');
  await dialog.getByRole('button', { name: 'Copy to other runners' }).click();
  await auditScreen(page, 'Copy workout runner selection');
  await dialog.getByRole('checkbox').first().check();
  await dialog.getByRole('button', { name: 'Preview copy' }).click();
  await auditScreen(page, 'Copy workout preview');
  await cancel.click();

  if (viewport.width === 390){
    for (const chart of await page.locator('.chart').all()){
      await chart.tap({ position: { x: 10, y: 40 } });
      await expect.soft(page.getByRole('tooltip'), 'Tapping inside the chart shows the nearest point').toBeVisible({ timeout: 1000 });
    }
  }
  for (const disclosure of await page.getByText('Show as table', { exact: true }).all()) await disclosure.click();
  const activityId = live ? 'i44001' : 'demo-i90001-2026-11-18';
  await page.locator(`button[data-act="toggle-run"][data-aid="${activityId}"]`).click();
  await page.locator('.run').getByText('Workout steps', { exact: true }).click();
  await auditScreen(page, 'Runner with chart tables, activity and steps expanded');

  await tab(page, 'Review').click();
  await auditScreen(page, 'Review with complete and limited activities');
  await tab(page, 'Plan').click();
  await auditScreen(page, 'Plan builder and Coming up');
  await page.getByLabel('Target', { exact: true }).selectOption('custom');
  await auditScreen(page, 'Plan with exact pace fields');
  await page.getByRole('button', { name: live ? `Delete ${LONG_WORKOUT} for Nora` : /^Delete / }).first().click();
  await auditScreen(page, 'Plan delete confirmation');
  await page.getByRole('button', { name: 'Keep', exact: true }).click();

  await tab(page, 'Settings').click();
  await page.getByText('Advanced', { exact: true }).click();
  if (live){
    await page.getByRole('button', { name: 'Check connection' }).click();
    await expect(page.getByText('Pass · 2 runners found', { exact: true })).toBeVisible();
  }
  await auditScreen(page, 'Settings with advanced fields' + (live ? ' and diagnostics' : ''));
});

test('diagnostics read the roster and each resource, then separately parse and delete a test workout', async ({ page, request }) => {
  const key = await connect(page, request);
  await tab(page, 'Settings').click();
  await page.getByRole('button', { name: 'Check connection' }).click();
  await expect(page.getByText(/Pass · Key accepted/)).toBeVisible();
  await expect(page.getByText('Pass · 2 runners found', { exact: true })).toBeVisible();
  for (const resource of ['Activities', 'Calendar workouts', 'Upcoming races', 'Wellness', 'Comments']){
    await expect(page.getByText('Pass · ' + resource, { exact: true })).toHaveCount(2);
  }
  expect((await snapshot(request, key)).log.every(item => item.method === 'GET')).toBe(true);
  await page.getByRole('button', { name: 'Send a test workout to me' }).click();
  await expect(page.getByText(/Pass · Test workout · Workout parsed into steps and removed/)).toBeVisible();
  const { log, events } = await snapshot(request, key);
  expect(log.filter(item => item.method !== 'GET')).toMatchObject([
    { method: 'POST', path: '/api/v1/athlete/0/events', body: { description: '- 1m 7:10-7:25/mi Pace' } },
    { method: 'DELETE', path: '/api/v1/athlete/0/events/7100' }
  ]);
  expect(log.some(item => item.method === 'GET' && item.path === '/api/v1/athlete/0/events/7100')).toBe(true);
  expect(events.i41000).toEqual([]);
});

test('diagnostics report missing parsed steps but still remove the test event', async ({ page, request }) => {
  const key = await connect(page, request, 'no-test-steps');
  await tab(page, 'Settings').click();
  await page.getByRole('button', { name: 'Send a test workout to me' }).click();
  await expect(page.getByText(/Fail · Test workout.*no parsed steps.*removed/)).toBeVisible();
  expect((await snapshot(request, key)).events.i41000).toEqual([]);
});

test.describe('diagnostic cleanup is rate-limited', () => {
  test.use({ expectedHttpErrors: { '/athlete/0/events/7100': 429 } });
  test('reports the rate limit and can remove the same test workout on retry', async ({ page, request }) => {
    const key = await connect(page, request, 'cleanup-429');
    await tab(page, 'Settings').click();
    await page.getByRole('button', { name: 'Send a test workout to me' }).click();
    await expect(page.getByText(/Fail · Test workout.*Intervals.icu is limiting requests/)).toBeVisible();
    expect((await snapshot(request, key)).events.i41000).toHaveLength(1);
    await page.getByRole('button', { name: 'Retry test workout cleanup' }).click();
    await expect(page.getByText(/Pass · Test workout/)).toBeVisible();
    const { events, log } = await snapshot(request, key);
    expect(events.i41000).toEqual([]);
    expect(log.filter(item => item.method === 'POST')).toHaveLength(1);
  });
});

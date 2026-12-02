import { defineConfig } from '@playwright/test';
import { APP_ORIGIN, PROJECT_PATH } from './tests/mock-intervals.mjs';

const app = APP_ORIGIN + PROJECT_PATH;
const sizes = [
  { name: 'phone', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  { name: 'desktop', viewport: { width: 1280, height: 900 } }
];

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  workers: 4,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    baseURL: app,
    browserName: 'chromium',
    locale: 'en-US',
    timezoneId: 'UTC',
    trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH }
  },
  projects: sizes.flatMap(({ name, ...device }) => ['light', 'dark'].map(colorScheme => ({
    name: name + '-' + colorScheme,
    use: { ...device, colorScheme }
  }))),
  webServer: {
    command: 'node tests/mock-intervals.mjs',
    url: app,
    timeout: 15000
  }
});

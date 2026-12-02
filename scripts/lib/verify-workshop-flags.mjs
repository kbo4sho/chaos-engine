import { FLAGS_STORAGE_KEY } from '../../flags.js';

export async function enableWorkshopFlags(page, ...flags) {
  await page.waitForSelector('main');
  const address = new URL(page.url());
  address.searchParams.set('flags', flags.join(','));
  await page.goto(address.href, { waitUntil: 'load' });
}

// Set only the documented opt-in preference in the isolated browser profile.
// The journey still creates and verifies its own saves, repairs, and caches.
export async function configureWorkshopFlags(page, ...flags) {
  await page.evaluate((key, value) => localStorage.setItem(key, value), FLAGS_STORAGE_KEY, flags.join(','));
}

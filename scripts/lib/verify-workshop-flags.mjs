export async function enableWorkshopFlags(page, ...flags) {
  await page.waitForSelector('main');
  const address = new URL(page.url());
  address.searchParams.set('flags', flags.join(','));
  await page.goto(address.href, { waitUntil: 'load' });
}

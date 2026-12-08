const assert = require('node:assert/strict');

module.exports = async function checkHouseSetup(page, { opened, screenshot } = {}) {
  const mobile = await page.locator('body').evaluate(body => body.classList.contains('is-mobile'));
  const reminder = page.locator(mobile ? '#mobile-dialog #house-reminder' : '.statusbar #house-reminder');
  const dialog = page.locator('#dialog');
  const button = name => dialog.getByRole('button', { name, exact: true });
  const heading = name => dialog.getByRole('heading', { name, exact: true });
  const check = dialog.getByRole('checkbox', { name: 'Mark step complete' });

  async function open() {
    if (mobile) await page.getByRole('button', { name: 'Open menu' }).tap();
    assert.equal(await reminder.textContent(), mobile ? 'YHWH needs a house' : '/home');
    if (mobile) await reminder.tap();
    else await reminder.press('Enter');
    await heading('YHWH needs a house').waitFor();
  }

  async function next(title, copy) {
    await button('Next').click();
    await heading(title).waitFor();
    assert.match(await dialog.innerText(), copy);
  }

  await page.evaluate(() => localStorage.setItem('yhwh:house-setup:v1', JSON.stringify({ step: 'hosting', completed: ['godaddy', 'hosting'] })));
  await open();
  await heading('Create a Play Console account').waitFor();
  assert.equal(await button('Back').isDisabled(), true);
  assert.match(await dialog.innerText(), /notarealdeveloper@gmail\.com/);
  const signup = dialog.getByRole('link', { name: 'Open Play Console signup' });
  const signupUrl = 'https://play.google.com/apps/publish/signup';
  assert.equal(await signup.getAttribute('href'), signupUrl);
  if (opened) {
    const before = (await opened()).length;
    if (mobile) await signup.tap();
    else await signup.click();
    assert.deepEqual((await opened()).slice(before), [signupUrl]);
  }

  await check.check();
  await next('Pay the US$25 registration fee', /one-time US\$25/);
  await button('Back').click();
  assert.equal(await check.isChecked(), true);
  await next('Pay the US$25 registration fee', /Google’s checkout/);
  assert.equal(await check.isChecked(), false);
  await next('Verify your identity and contact details', /government-issued ID/);
  await next('Verify an Android device', /physical, non-rooted Android device running Android 10 or later/);
  await button('Close dialog').click();

  await open();
  await heading('Verify an Android device').waitFor();
  await next('Create the app and its store listing', /Data safety/);
  await next('Build and upload a signed app bundle', /upload the \.aab/);
  await next('Complete closed testing and request production access', /12 testers.*continuously for 14 days/);
  await next('Release the app on Google Play', /Publishing overview/);
  await check.check();
  if (screenshot) await page.screenshot({ path: screenshot });
  await button('Done').click();
  await open();
  await heading('Release the app on Google Play').waitFor();
  assert.equal(await check.isChecked(), true);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('yhwh:play-console-guide:v1'))), {
    step: 'publish', completed: ['account', 'publish'],
  });
  await button('Done').click();
};

async page => {
  await page.emulateMedia({reducedMotion:'reduce'});await page.reload();await page.waitForFunction(()=>window.vfxPreview?.ready);
  const result=await page.evaluate(()=>({systemPreference:matchMedia('(prefers-reduced-motion: reduce)').matches,controlChecked:document.getElementById('reduced').checked,stats:window.vfxPreview.sample(7)}));
  if(!result.systemPreference||!result.controlChecked||!result.stats.reducedMotion||result.stats.errors.length)throw new Error('Reduced motion preference was not applied');
  await page.emulateMedia({reducedMotion:'no-preference'});return result;
}

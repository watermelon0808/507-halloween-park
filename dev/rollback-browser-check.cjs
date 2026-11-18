async page => {
  const errors = [], checks = [], samples = [];
  page.on('pageerror', e => errors.push(String(e)));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await page.bringToFront();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('http://127.0.0.1:8806/public/world-v1.html?room=ROLLBACK_T3_BROWSER&v=20261118T3&review=1');
  await page.waitForFunction(() => window.worldV1Review?.stats().ready, null, { timeout: 180000 });
  await page.getByRole('textbox', { name: '你的名字', exact: true }).fill('骷髅功能验收');
  await page.getByRole('button', { name: '进入乐园', exact: true }).click();
  await page.waitForFunction(() => worldV1Review.stats().playing);
  const read = () => page.evaluate(() => {
    const r = worldV1Review, s = r.stats(), a = r.stage.scene.children.find(n => n.userData.playerId === s.self?.id);
    let skinned = 0; a?.traverse(n => { if (n.isSkinnedMesh) skinned++; });
    return { ...r.motionSample(), mode: s.self?.mode, fps: s.fps, playing: s.playing,
      bodyName: a?.name, skeletonFlightRig: !!a?.getObjectByName('skeleton-flight-rig'), skinned,
      controls: s.controls, build: document.querySelector('#hud small').textContent };
  });
  const check = (id, passed, evidence) => checks.push({ id, passed: !!passed, evidence });
  const initial = await read();
  check('T3-and-skeleton-loaded', initial.build.includes('20261118T3') && initial.skeletonFlightRig, initial);
  await page.keyboard.down('w'); await page.waitForTimeout(800); await page.keyboard.up('w');
  const walked = await read();
  check('native-W-moves', Math.hypot(walked.position.x - initial.position.x, walked.position.z - initial.position.z) > 1, { initial: initial.position, walked: walked.position });
  await page.keyboard.down('Shift'); await page.keyboard.down('w');
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Space');
    for (let j = 0; j < 6; j++) { await page.waitForTimeout(150); samples.push(await read()); }
  }
  await page.keyboard.up('w'); await page.keyboard.up('Shift');
  await page.waitForTimeout(1500);
  const stopped = await read(); await page.waitForTimeout(600); const rested = await read();
  check('running-jumps-leave-ground', samples.some(s => !s.grounded && s.action?.kind === 'jump'), { airborne: samples.filter(s => !s.grounded).length, last: stopped });
  check('movement-stops-without-slide', Math.hypot(stopped.position.x - rested.position.x, stopped.position.z - rested.position.z) < .1, { stopped: stopped.position, rested: rested.position });
  await page.keyboard.press('f');
  await page.waitForFunction(() => { const p = worldV1Review.stats().self; return p.mode === 'fly' && !p.action; }, null, { timeout: 12000 });
  const hover = await read(); await page.keyboard.down('w'); await page.keyboard.down('Space'); await page.keyboard.down('Shift');
  await page.waitForTimeout(1300); const ascent = await read();
  await page.keyboard.up('Space'); await page.keyboard.up('w'); await page.keyboard.up('Shift');
  check('flight-ascent-keeps-horizontal-movement', ascent.mode === 'fly' && ascent.position.y > hover.position.y + 2 && Math.hypot(ascent.position.x - hover.position.x, ascent.position.z - hover.position.z) > 4, { hover: hover.position, ascent: ascent.position });
  await page.keyboard.down('ControlLeft'); await page.waitForTimeout(700); await page.keyboard.up('ControlLeft');
  const descent = await read(); check('native-Ctrl-descends', descent.position.y < ascent.position.y - 1, { ascent: ascent.position, descent: descent.position });
  await page.keyboard.press('v'); await page.waitForTimeout(300); await page.keyboard.press('n'); await page.waitForTimeout(300);
  await page.keyboard.down('w'); await page.keyboard.press('z'); await page.waitForTimeout(2000); await page.keyboard.up('w');
  const spell = await read(); check('first-person-flight-cast-remains-responsive', spell.playing && spell.controls.firstPerson && spell.mode === 'fly', spell);
  await page.screenshot({ path: 'output/tonight-20261118/rollback-T3-first-person-flight.png' });
  await page.keyboard.press('v'); await page.keyboard.press('f');
  await page.waitForFunction(() => { const p = worldV1Review.stats().self; return p.mode === 'walk' && !p.action; }, null, { timeout: 20000 });
  const landed = await read(); check('broom-landing-completes', landed.grounded && landed.mode === 'walk', landed);
  await page.screenshot({ path: 'output/tonight-20261118/rollback-T3-skeleton-landed.png' });
  check('no-uncaught-page-errors', errors.length === 0, errors);
  return { testedAt: new Date().toISOString(), scope: 'One real headed Chrome; native keys only, isolated local room, no forced positions or game-state injection.', checks, errors, passed: checks.every(c => c.passed), samples };
}

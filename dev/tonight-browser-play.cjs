async page => {
  const errors = [], samples = [];
  page.on('pageerror', error => errors.push(String(error)));
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await page.bringToFront();
  const read = () => page.evaluate(() => {
    const r = worldV1Review, s = r.stats(), a = r.stage.scene.children.find(n => n.userData.playerId === s.self?.id);
    return { ...r.motionSample(), fps: s.fps, mode: s.self?.mode, grounded: s.self?.grounded,
      character: a?.userData.characterType, direction: s.controls.yaw,
      actualEyeHeight: a?.userData.eyeHeight, calls: s.calls, triangles: s.triangles };
  });
  const initial = await read();
  const timer = setInterval(async () => { try { samples.push(await read()); } catch {} }, 120);
  try {
    await page.locator('#game').focus();
    await page.keyboard.down('Shift');
    await page.keyboard.down('w');
    for (let i = 0; i < 7; i++) {
      await page.keyboard.press('Space');
      await page.waitForTimeout(750);
    }
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(600);
    await page.keyboard.up('ArrowRight');
    await page.waitForTimeout(1600);
    await page.keyboard.up('w');
    await page.keyboard.up('Shift');
    await page.waitForTimeout(1000);
    const stopped = await read();
    await page.waitForTimeout(1000);
    const rested = await read();
    await page.screenshot({ path: 'output/tonight-20261118/running-third-person.png' });
    await page.keyboard.press('v');
    await page.waitForTimeout(300);
    await page.keyboard.press('Space');
    await page.waitForTimeout(350);
    await page.screenshot({ path: 'output/tonight-20261118/jumping-first-person.png' });
    const final = await read();
    const h = Math.hypot(rested.position.x - stopped.position.x, rested.position.z - stopped.position.z);
    const fps = samples.map(s => s.fps).filter(Number.isFinite).sort((a, b) => a - b);
    const warnings = [];
    for (let i = 1; i < samples.length; i++) {
      const p = samples[i - 1], s = samples[i], dt = (s.sampleAt - p.sampleAt) / 1000;
      const distance = Math.hypot(s.position.x - p.position.x, s.position.z - p.position.z);
      if (dt > 0 && dt < .5 && distance > 12 * dt + .5) warnings.push({ i, distance, dt });
    }
    return { errors, samples, initial, stopped, rested, final, stopDriftMetres: h,
      horizontalJumpWarnings: warnings, fps: { min: fps[0], median: fps[Math.floor(fps.length / 2)] } };
  } finally {
    clearInterval(timer);
    for (const key of ['w', 'Shift', 'Space', 'ArrowRight']) await page.keyboard.up(key);
  }
}

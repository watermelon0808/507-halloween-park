async page => {
  const download=page.waitForEvent('download',{timeout:20000});
  await page.getByRole('button',{name:'录制12秒WebM',exact:true}).click();
  const file=await download;await file.saveAs('output/playwright/world-v1-vfx/firework-cycle.webm');
  return {file:'output/playwright/world-v1-vfx/firework-cycle.webm',method:'Browser-native canvas captureStream 30fps / MediaRecorder, 12-second real-time WebGL recording, no external encoder'};
}

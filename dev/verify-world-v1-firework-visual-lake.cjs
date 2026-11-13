async page=>{
 return await page.evaluate(()=>{
  const qa=window.fireworksVisualQA;qa.frames=[];qa.ages=[23.30,58.20,64.60];qa.variant=qa.variant.replace('-lake','')+'-lake';
  window.worldV1Review.setCamera([0,16,-25],[0,105,-190]);
  return {variant:qa.variant,reviewCamera:[0,16,-25],target:[0,105,-190]};
 });
}

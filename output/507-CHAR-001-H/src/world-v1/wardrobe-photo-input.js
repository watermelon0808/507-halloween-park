export function createWardrobePhotoInput(panel, onSuggest) {
  const file = panel.querySelector('[data-photo-file]');
  const choose = panel.querySelector('[data-choose-photo]');
  const open = panel.querySelector('[data-camera]');
  const capture = panel.querySelector('[data-capture]');
  const cameraPanel = panel.querySelector('[data-camera-panel]');
  const video = panel.querySelector('[data-camera-preview]');
  const status = panel.querySelector('[data-photo-status]');
  let stream, generation = 0;

  function stopCamera() {
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
    video.srcObject = null;
    cameraPanel.hidden = true;
    capture.disabled = true;
  }

  function setBusy(busy) {
    choose.disabled = open.disabled = busy;
  }

  function close() {
    generation++;
    stopCamera();
    setBusy(false);
    file.value = '';
    status.textContent = '';
  }

  async function suggest(blob) {
    const request = ++generation;
    stopCamera();
    setBusy(true);
    status.textContent = '正在本机分析照片…';
    try {
      const {suggestVisitorFace} = await import('./visitor-photo.js');
      if (generation !== request) return;
      const shape = await suggestVisitorFace(blob);
      if (generation !== request) return;
      onSuggest(shape);
    } catch (error) {
      if (generation === request) status.textContent = error?.message || '这张照片没有生成造型，请换一张。';
    } finally {
      if (generation === request) setBusy(false);
    }
  }

  choose.onclick = () => file.click();
  file.onchange = () => {
    const image = file.files[0];
    file.value = '';
    if (image) void suggest(image);
  };

  open.onclick = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = '这个页面无法使用相机，可以选择已有照片。';
      return;
    }
    const request = ++generation;
    stopCamera();
    setBusy(true);
    status.textContent = '等待相机权限…';
    try {
      const media = await navigator.mediaDevices.getUserMedia({audio:false,video:{
        facingMode:'user',width:{ideal:960},height:{ideal:960},
      }});
      if (generation !== request) {
        for (const track of media.getTracks()) track.stop();
        return;
      }
      stream = media;
      video.srcObject = stream;
      cameraPanel.hidden = false;
      await video.play();
      if (generation !== request) return;
      status.textContent = '请正对相机，让整张脸进入画面。';
      capture.disabled = false;
      capture.focus();
    } catch (error) {
      if (generation !== request) return;
      stopCamera();
      status.textContent = error?.name === 'NotAllowedError'
        ? '相机权限未开启，可以选择已有照片。' : '相机暂时不可用，可以选择已有照片。';
    } finally {
      if (generation === request) setBusy(false);
    }
  };

  capture.onclick = () => {
    if (!stream || !video.videoWidth || !video.videoHeight) return;
    const request = ++generation;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1,1080/Math.max(video.videoWidth,video.videoHeight));
    canvas.width = Math.max(1,Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1,Math.round(video.videoHeight * scale));
    canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
    stopCamera();
    setBusy(true);
    canvas.toBlob(blob => {
      if (generation !== request) return;
      if (blob) void suggest(blob);
      else {
        status.textContent = '没有取得照片，请重新拍摄。';
        setBusy(false);
      }
    },'image/jpeg',.9);
  };
  panel.querySelector('[data-camera-close]').onclick = close;
  return {close};
}

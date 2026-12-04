export function createExhibitDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'entrance-exhibit-dialog';
  dialog.setAttribute('aria-labelledby', 'entrance-exhibit-title');
  const close = document.createElement('button');
  close.className = 'close';
  close.setAttribute('aria-label', '关闭展品');
  close.textContent = '×';
  const title = document.createElement('h2');
  title.id = 'entrance-exhibit-title';
  const options = document.createElement('div');
  dialog.append(close, title, options);
  document.body.append(dialog);

  function render(stand, choose) {
    title.textContent = stand.def.name;
    options.replaceChildren();
    function group(label, type, entries) {
      if (!entries?.length) return;
      const heading = document.createElement('p');
      heading.textContent = label;
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px';
      for (const [index,name] of entries) {
        const button = document.createElement('button');
        button.dataset[type] = String(index);
        button.textContent = name;
        button.setAttribute('aria-pressed', String(stand[type] === index));
        if (stand[type] === index) button.style.borderColor = '#d6a45e';
        button.onclick = () => {dialog.close();choose(type, index, name);};
        row.append(button);
      }
      options.append(heading, row);
    }
    group('角色造型','variant',stand.def.variants.map((v,i)=>[i, v.name || stand.def.name]));
    if (stand.def.accessories?.length) {
      group('独立配饰展览','accessory',[[-1,'收起配饰'],...stand.def.accessories.map((v,i)=>[i,v.name])]);
    }
  }
  return { dialog, render };
}

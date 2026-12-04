import catalog from '../02-角色/发型/catalog.json' with {type:'json'};

const styles=catalog.styles;
const byId=new Map(styles.map(entry=>[entry.id,entry]));
export const hairChoices=base=>styles.filter(entry=>entry.base===base||entry.bases?.includes(base));
export const hairStyleById=id=>byId.get(id);
export const defaultHairStyle=base=>catalog.defaults[base]??null;
export function validHairStyle(base,id){
  const entry=byId.get(id);
  return entry&&(entry.base===base||entry.bases?.includes(base)) ? entry.id : defaultHairStyle(base);
}

export const hairAssetUrl=relative=>new URL('../02-角色/发型/'+relative,import.meta.url).href;

export const FESTIVAL_AVATARS = Object.freeze({
  'festival-pumpkin': {label:'皇冠南瓜小人', file:'pumpkin_imp.glb', height:2.79924, target:1.82},
  'festival-keykeeper': {label:'骷髅守钥人', file:'skeleton.glb', height:1.79894, target:1.80},
  'festival-scarecrow': {label:'南瓜稻草人', file:'scarecrow.glb', height:1.89719, target:1.80},
});

export const FESTIVAL_WARDROBE_ENTRIES = Object.fromEntries(
  Object.entries(FESTIVAL_AVATARS).map(([id,model])=>[id,model.label]),
);

export const isFestivalAvatar = character => Object.hasOwn(FESTIVAL_AVATARS, character);

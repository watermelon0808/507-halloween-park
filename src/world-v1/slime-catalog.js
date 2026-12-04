export const SLIME_WARDROBE_ENTRIES = Object.freeze({
  'slime-alchemist': '紫月炼金史莱姆',
  'slime-fire': '炽焰史莱姆',
  'slime-water': '潮汐史莱姆',
  'slime-bolt': '雷鸣史莱姆',
  'slime-ice': '霜晶史莱姆',
  'slime-shadow': '暗影史莱姆',
});

export const isSlimeAvatar = character => Object.hasOwn(SLIME_WARDROBE_ENTRIES, character);

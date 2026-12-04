import { MathUtils } from 'three';

export const PARK_NIGHT_LOOK = Object.freeze({
 lantern: '#ffb46a',
 window: '#ffd2a0',
 ferris: '#ffe3c0',
 sky: '#4d6994',
 fog: '#2e405f',
 exposure: .9,
 streetFog: .0015,
 lakeFog: .0022,
 bloom: Object.freeze({ threshold: 1, strength: .55, radius: .45 }),
 paving: Object.freeze({ wetRoughness: .35, dryRoughness: .8, wetReflection: .35, dryReflection: .05 }),
});

export function parkLakeFogBlend(position, lake) {
 const radius = Math.hypot((position.x - lake.center.x) / lake.radii.x,
                           (position.z - lake.center.z) / lake.radii.z);
 return 1 - MathUtils.smoothstep(radius, 1.55, 1.9);
}

export function parkPracticalColor(marker) {
 const role = `${marker.id ?? ''} ${marker.sourceObject ?? ''}`;
 if (/interior light_socket|window|lake-cafe|stage.+warm|theat(?:er|re).+light/i.test(role)) return PARK_NIGHT_LOOK.window;
 if (marker.ordinaryLamp || /lantern|sconce|street-common-warm|arrival-(?:portal|arrival-court|atelier)|ground-light-spill/i.test(role)) return PARK_NIGHT_LOOK.lantern;
 const color = marker.color;
 const rgb = Array.isArray(color) ? color : typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)
  ? [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)] : null;
 return rgb && rgb[0] > rgb[1] && rgb[1] > rgb[2] ? PARK_NIGHT_LOOK.lantern : color;
}

export function parkPracticalMaterialColor(name, ordinary) {
 if (/window_glow|^LAKE_G_warm$|^(?:theatre|stage).*glow/i.test(name)) return PARK_NIGHT_LOOK.window;
 if (ordinary || /^(?:Shielded amber lens|W1_R4_real_downlight_diffuser|FESTIVAL_pumpkin_wick_glow)$/.test(name)) return PARK_NIGHT_LOOK.lantern;
 return null;
}

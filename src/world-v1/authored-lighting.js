// The artist's Cycles powers remain in the source. This optional, explicit
// runtime contract calibrates only the named fixture materials and markers.
export function calibratedAuthoredMarker(marker,profile){
 if(!profile)return marker;
 const scale=Number.isFinite(profile.candelaScale)?Math.max(0,profile.candelaScale):1;
 const dayScale=Number.isFinite(profile.dayCandelaScale)?Math.max(0,profile.dayCandelaScale):scale;
 return{...marker,candela:marker.candela*scale,dayCandela:(marker.dayCandela??0)*dayScale};
}

export function calibrateAuthoredDiffuser(material,profile){
 const base=profile?.diffusers?.[material?.name];
 if(!Number.isFinite(base)||base<0||!material?.emissive||(!material.isMeshStandardMaterial&&!material.isMeshPhysicalMaterial))return null;
 const peak=Math.max(material.emissive.r,material.emissive.g,material.emissive.b);if(!(peak>0))return null;
 if(Math.abs(peak-1)>1e-12)material.emissive.multiplyScalar(1/peak);material.emissiveIntensity=base;
 return{baseEmission:base,ordinaryLamp:true};
}

// Surface details sit on the exported Blender shells. Avoid scene-colour
// refraction: a single water projectile must not trigger a second world render.
export const projectileFragment = `
 uniform float uTime,uDetail; varying vec3 vLocal,vNormal,vView;
 #include <fog_pars_fragment>
 void main(){
   vec3 n=normalize(vNormal),eye=normalize(vView);
   float fresnel=pow(1.-abs(dot(n,eye)),2.);
   vec3 color; float alpha;
   #ifdef WATER
     float wave=sin(vLocal.z*37.-uTime*9.+sin(vLocal.x*22.+uTime*3.));
     vec3 rippled=normalize(n+.13*vec3(wave,cos(vLocal.y*31.+uTime*4.),0.));
     float glint=pow(max(0.,dot(reflect(-eye,rippled),normalize(vec3(-.35,.75,.58)))),19.);
     color=mix(vec3(.012,.15,.31),vec3(.10,.68,.85),.25+.68*fresnel)
       +vec3(.68,1.05,1.22)*(glint+uDetail*(.28+.35*wave*wave));
     alpha=.50+.32*fresnel+.15*uDetail;
   #elif defined(ICE)
     vec3 facet=normalize(cross(dFdx(vView),dFdy(vView)));
     float planes=.45+.55*abs(dot(facet,normalize(vec3(-.45,.6,.65))));
     float seam=pow(.5+.5*cos(vLocal.z*57.+vLocal.x*21.),16.);
     color=mix(vec3(.045,.26,.46),vec3(.59,.94,1.20),planes*planes)
       +vec3(.34,.66,.80)*(fresnel+.28*seam+uDetail*.6);
     alpha=.73+.17*fresnel;
   #else
     float spiral=.5+.5*cos(atan(vLocal.y,vLocal.x+.00001)*3.+vLocal.z*28.-uTime*3.);
     float edge=pow(fresnel,.72);
     color=mix(vec3(.013,.004,.035),vec3(.34,.065,.60),edge)+
       vec3(.59,.14,.85)*(uDetail*(.22+.62*spiral)+.22*edge*spiral);
     alpha=mix(.92,.70,uDetail);
   #endif
   alpha*=smoothstep(.32,1.12,vView.z);
   if(alpha<.012)discard;
   gl_FragColor=vec4(color,alpha);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
   #include <fog_fragment>
 }`;

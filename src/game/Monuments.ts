import * as T from "three";
import { noise } from "./ElementNoise";
import { forests } from "./Forest";

// Shared by every monument: the clock, and how far the scene has been darkened for the last fight.
export const vistaTime = { value: 0 };
export const vistaDim = { value: 1 };
// The last fight's fire, from 0 to 1, and the dawn that puts it out: how far it has spread from the World Tree's heart.
export const vistaSwell = { value: 0 };
export const dawnFront = { value: 0 };
export const dawnAt = { value: new T.Vector3() };

export interface Look {
  zone: number;
  haze: number; // 0 stands beside the trail, 1 is lost in the mist.
  base: [number, number]; // Local heights where the foot fades out of the mist.
  shine?: number; // The colour of its light, if not the forest's own.
  light?: number;
  fire?: number;
  sway?: number;
  lit?: number;
  stone?: number; // Dressed stone and bare rock, where the forest's own bark would be wrong.
}

const vertexShader = `
  attribute vec3 color;
  uniform float time, sway;
  uniform vec3 dawnAt;
  varying float away;
  varying vec3 mask, spot, facing, eye;
  void main(){
    mask=color;
    vec3 p=position;
    // Long, slow swells travel through hanging blossom and thin roots.
    float wave=sin(time*.8+p.x*.31+p.y*.16)+.5*sin(time*1.37+p.z*.6+p.x*.9);
    p.xz+=uv.x*sway*vec2(wave*.62,wave*.3);
    spot=p;
    facing=normalize(normalMatrix*normal);
    away=distance((modelMatrix*vec4(p,1.)).xyz,dawnAt);
    vec4 view=modelViewMatrix*vec4(p,1.);
    eye=normalize(-view.xyz);
    gl_Position=projectionMatrix*view;
  }`;
const fragmentShader = `
  varying float away;
  varying vec3 mask, spot, facing, eye;
  uniform float time, dim, haze, light, fire, lit, swell, dawnFront;
  uniform vec2 base;
  uniform vec3 deep, bark, leafDark, leafLight, mist, shine, rim;
  ${noise}
  void main(){
    float foot=smoothstep(base.x,base.y,spot.y+1.6*sin(spot.x*.23+time*.07));
    if(foot<.004) discard;
    vec3 n=normalize(facing)*(gl_FrontFacing?1.:-1.);
    // One broad moonlit side and a cool bounce, softened the way paint would be.
    float sun=smoothstep(-.35,.95,dot(n,normalize(vec3(.45,.8,.36))));
    float shade=mask.r*mask.r;
    shade=mix(shade,mask.r*.8,mask.b);
    float grain=vnoise(vec3(spot.x*1.1,spot.y*.28,spot.z*1.1))*.6+vnoise(spot*2.3)*.4;
    vec3 wood=mix(deep,bark,(.12+.88*sun)*shade*(.55+.75*grain));
    vec3 leaf=mix(leafDark,leafLight,clamp(sun*.6*mask.r+.45*(mask.r-.45)+.16*(grain-.5),0.,1.));
    float dawn=0.,edgeOfDawn=0.;
    if(fire>0.&&dawnFront>0.){
      // Pale bark and blossom follow a bright seam outwards from the heart.
      float past=dawnFront-away+9.*(grain-.5);
      dawn=smoothstep(0.,5.,past);
      edgeOfDawn=exp(-past*past*.12);
      wood=mix(wood,mix(vec3(.05,.018,.04),vec3(.8,.46,.34),(.08+.92*sun)*shade*(.55+.75*grain)),dawn);
      leaf=mix(leaf,mix(vec3(.52,.07,.2),vec3(1.,.66,.62),clamp(sun*.6+.5*(mask.r-.4)+.5*(grain-.5),0.,1.)),dawn);
    }
    vec3 c=mix(wood,leaf,smoothstep(.25,.75,mask.b))*lit;
    float edge=pow(1.-abs(dot(n,normalize(eye))),3.2);
    c+=rim*edge*(.2+.8*smoothstep(-.2,.7,n.y))*shade*.62*lit;
    // Aerial perspective: contrast goes first, then the foot dissolves.
    c=mix(c,mix(mist,vec3(.5,.3,.32),dawn),haze*(1.-.6*dawn)*(1.-.45*smoothstep(base.y,base.y+22.,spot.y)));
    float pulse=.78+.22*sin(time*.9+spot.x*.2+spot.y*.13);
    vec3 heart=shine*pulse*mix(.5,1.12,mask.r)*(.72+.4*sun);
    if(fire>0.){
      // Tall tongues climbing over broad slow billows.
      vec3 rise=vec3(spot.x*.55+.35*sin(spot.y*.5+time*.7),spot.y*.2-time*.7,spot.z*.4+time*.16);
      float heat=vnoise(rise)*.55+vnoise(rise*vec3(2.3,2.1,2.)+3.)*.3+vnoise(rise*vec3(5.1,4.4,4.)+7.)*.15;
      heart=mix(heart,fireRamp(clamp(heat*1.15-.1+.12*mask.g*(1.-mask.b),0.,1.))*mix(.8,.68,mask.b),fire);
    }
    float ember=mask.g;
    // Fire eats along the furrows in cells, so the bark between them stays charred.
    if(fire>0.) ember*=mix(smoothstep(.34,.72,vnoise(vec3(spot.x*.9,spot.y*.55-time*.12,spot.z*.9))+.42*smoothstep(.8,1.,mask.g)),1.,mask.b);
    float spared=0.;
    if(fire>0.){
      // As the fight wears on, the fire climbs out along the boughs and takes the crown patch by patch.
      float patches=vnoise(spot*vec3(.17,.14,.17)+2.);
      float caught=smoothstep(0.,.2,swell*1.06-patches)*smoothstep(8.,17.,spot.y)*(1.-dawn);
      float lick=vnoise(vec3(spot.x*.7,spot.y*.5-time*1.3,spot.z*.7));
      ember=max(ember,caught*mix(.85*smoothstep(.46,.72,vnoise(vec3(spot.x*2.1,spot.y*.5-time*.8,spot.z*2.1))*.65+lick*.35),.42+.62*lick,mask.b));
      ember*=1.-dawn*mix(.35,1.,mask.b);
      heart=mix(heart,mix(vec3(1.,.5,.2),vec3(1.,.86,.56),clamp(heart.g*1.4,0.,1.)),dawn);
      spared=max(caught*mask.b,dawn);
    }
    c=mix(c,heart,clamp(ember*light,0.,1.)*(1.-haze*.35));
    c+=vec3(1.,.55,.26)*edgeOfDawn*.8;
    // The crown keeps its light when the wood below goes dark for the fight.
    gl_FragColor=vec4(c*mix(dim,1.,spared),foot);
    #include <colorspace_fragment>
  }`;

// The hollow's distance leans to moonlit blue, so the violet trail stands clear of it.
export const moonHaze = new T.Color(0x7391dc);

// Tint one of the carved forms with the forest it belongs to.
export function monument(geometry: T.BufferGeometry, look: Look) {
  const [deep, bark, leafDark, moss, leafLight, mist, , shine, rim] = forests[look.zone];
  const mix = (a: T.Color, b: T.Color, k: number) => a.clone().lerp(b, k);
  const material = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    side: T.DoubleSide,
    uniforms: {
      time: vistaTime,
      dim: vistaDim,
      swell: vistaSwell,
      dawnFront,
      dawnAt,
      haze: { value: look.haze },
      base: { value: new T.Vector2(...look.base) },
      light: { value: look.light ?? 0 },
      fire: { value: look.fire ?? 0 },
      sway: { value: look.sway ?? 1 },
      lit: { value: look.lit ?? 1 },
      deep: { value: mix(deep, mist, 0.1) },
      bark: { value: look.stone === undefined ? mix(bark, mist, 0.2).multiplyScalar(0.95) : new T.Color(look.stone) },
      leafDark: { value: mix(leafDark, deep, 0.3) },
      leafLight: { value: mix(moss, leafLight, 0.25).multiplyScalar(0.62) },
      mist: { value: mix(look.zone === 2 ? moonHaze : mist, deep, 0.42).multiplyScalar(look.zone === 2 ? 0.52 : 0.4) },
      shine: { value: look.shine === undefined ? shine.clone() : new T.Color(look.shine) },
      rim: { value: rim.clone() },
    },
  });
  return new T.Mesh(geometry, material);
}

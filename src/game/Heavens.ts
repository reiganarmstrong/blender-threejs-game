import * as T from "three";
import { noise } from "./ElementNoise";

const fragmentShader = `
  varying vec2 screen;
  uniform float time, night, blaze, aurora, aspect, dim, swell, dawn;
  uniform vec3 moon, halo; // Screen position and radius, in screen heights.
  uniform vec2 drift;
  uniform vec4 mist; // A breath of haze that quiets the painting behind the monuments.
  ${noise}
  // Turn each octave, or the noise lattice shows through as steps.
  float cloud(vec2 p){
    mat2 turn=mat2(1.7,1.4,-1.4,1.7);
    float n=vnoise(vec3(p,time*.03))*.52;
    p=turn*p+3.1; n+=vnoise(vec3(p,time*.05))*.26;
    p=turn*p+1.7; n+=vnoise(vec3(p,4.))*.14;
    return n+vnoise(vec3(turn*p,8.))*.08;
  }
  vec2 hash2(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }
  float stars(vec2 p,float scale,float density){
    p*=scale;
    vec2 cell=floor(p),h=hash2(cell);
    if(h.x>density) return 0.;
    vec2 d=fract(p)-.2-.6*hash2(cell+7.);
    float size=.05+.09*h.y*h.y;
    float spark=1.-smoothstep(0.,size,length(d));
    return spark*(.62+.38*sin(time*(1.+2.*h.y)+h.y*40.))*(.35+h.y);
  }
  void main(){
    vec2 p=(screen-.5)*vec2(aspect,1.);
    vec3 c=vec3(0.);
    float a=0.;
    if(mist.a>0.){
      c=mist.rgb*(.72+.5*vnoise(vec3(p*2.4+drift*2.,time*.04)));
      a=mist.a*(1.-.35*smoothstep(0.,.5,p.y));
    }
    #ifdef NIGHT
    {
      vec2 q=p+drift;
      // The canopy opens like parting cloud, and stays closed along the horizon.
      float brink=p.y-.34*(1.-night);
      float open=smoothstep(-.4,.02,brink);
      if(brink>-.55&&brink<.17) open=smoothstep(-.4,.02,brink+.3*(cloud(q*2.6)-.5));
      if(open>0.){
      vec3 sky=mix(vec3(.07,.036,.19),vec3(.006,.008,.05),smoothstep(-.3,.34,p.y));
      sky+=vec3(.12,.04,.17)*exp(-7.*abs(p.y+.24))*.7;
      // A river of stars runs behind everything else.
      vec2 r=mat2(.9,.42,-.42,.9)*q;
      float band=exp(-pow((r.y-.2+.1*sin(r.x*2.1))/.13,2.));
      if(band>.02){
        float dust=cloud(r*vec2(4.,9.)+3.);
        sky+=band*(vec3(.1,.075,.21)*smoothstep(.2,.8,dust)+vec3(.12,.05,.12)*smoothstep(.55,.9,dust));
      }
      sky+=vec3(1.,.9,.82)*(1.3*stars(q,17.,.3)+stars(q+3.,38.,.12+.45*band)*(.4+band));
      if(aurora>0.) for(int i=0;i<3;i++){
        float k=float(i);
        float x=q.x*1.5+k*1.7;
        float hem=.02+.115*k+.1*sin(x*1.6+time*.11+k)+.05*sin(x*3.7-time*.17);
        float up=p.y-hem;
        if(up<-.035) continue;
        float pleat=vnoise(vec3(x*6.+1.2*sin(time*.13+x*2.),k*9.,time*.16))*.65+vnoise(vec3(x*21.,k*5.,time*.34))*.35;
        float sheet=smoothstep(-.035,.02,up)*exp(-up*(5.2-k))*smoothstep(.25,.8,pleat);
        sky+=aurora*sheet*mix(vec3(.06,.42,.36),vec3(.4,.12,.5),clamp(up*3.4+k*.12,0.,1.))*(.6-.12*k);
      }
      // One falling star at a time, somewhere new each time.
      float beat=time/5.7,at=fract(beat)*5.7;
      if(at<1.1){
        vec2 h=hash2(vec2(floor(beat),3.));
        vec2 way=normalize(vec2(-1.,-.34-.3*h.y));
        vec2 head=vec2((h.x-.2)*aspect*.8,.3+.2*h.y)+way*at*.72;
        vec2 d=p-head;
        float along=dot(d,-way),off=length(d+way*clamp(along,0.,.26));
        sky+=vec3(1.,.92,.8)*sin(at/1.1*3.14)*smoothstep(.0045,0.,off)*(1.-clamp(along/.26,0.,1.));
      }
      vec2 m=(p-moon.xy)/moon.z;
      float far=length(m);
      sky+=vec3(.34,.27,.52)*(.42*exp(-1.7*max(0.,far-1.))+.13*exp(-.5*max(0.,far-1.)));
      float disc=smoothstep(1.,.985,far);
      if(disc>0.){
        float seas=cloud(m*1.7+vec2(5.,2.))+.25*vnoise(vec3(m*8.,2.));
        float rim=sqrt(max(0.,1.-far*far));
        vec3 face=mix(vec3(.72,.62,.7),vec3(.36,.29,.5),smoothstep(.42,.72,seas));
        face*=.62+.38*rim;
        sky=mix(sky,face,disc);
      }
      // Thin cloud drifts over the moon and hides the join with the wood below.
      if(p.y<.32){
        float wisp=smoothstep(.5,.85,cloud(vec2(q.x*1.4+time*.012,p.y*7.+1.)))*smoothstep(.32,-.12,p.y);
        sky=mix(sky,vec3(.12,.07,.25),wisp*.5);
      }
      float cover=open*smoothstep(0.,.25,night)*.97;
      c=mix(c,sky,a>0.?cover:1.);
      a=mix(a,1.,cover);
      }
    }
    #endif
    #ifdef BLAZE
    {
      vec2 q=(p-halo.xy)/halo.z;
      float far=length(q),turn=atan(q.y,q.x);
      float smoke=cloud(vec2(p.x*2.4+drift.x,p.y*3.4-time*.05));
      vec3 sky=mix(vec3(.115,.016,.03),vec3(.014,.004,.026),smoothstep(-.22,.5,p.y+.34*(smoke-.5)));
      sky+=vec3(.52,.11,.03)*exp(-1.5*far)*(.3+1.1*smoke);
      // The fight's fire lights the smoke from below, higher and higher.
      sky+=vec3(.34,.07,.015)*swell*smoothstep(.4,.8,smoke)*smoothstep(.55*swell+.05,-.3,p.y-.1);
      // A burning crown of light: a turning wreath with long, uneven rays.
      vec3 round=vec3(cos(turn),sin(turn),0.);
      float lick=vnoise(vec3(round.xy*3.4,far*2.6-time*.8))*.6+vnoise(vec3(round.xy*8.,far*5.-time*1.7))*.4;
      float ring=exp(-pow((far-1.-.16*(lick-.5))/.05,2.));
      float mane=smoothstep(.94,1.,far)*exp(-5.5*max(0.,far-1.))*smoothstep(.3,.85,lick);
      float ray=pow(vnoise(vec3(round.xy*5.5,time*.13)),3.)*smoothstep(.95,1.2,far)*exp(-1.1*(far-1.));
      sky+=fireRamp(.45+.4*lick)*(ring*.8+mane*.62)*(1.+.5*swell)+vec3(.75,.22,.05)*ray*(.62+1.1*swell);
      sky+=vec3(.42,.1,.03)*exp(-7.*abs(far-.93))*.55;
      if(dawn>0.){
        // Morning opens from the crown: rose along the ground, clear blue overhead.
        vec3 day=mix(vec3(.93,.5,.34),vec3(.62,.34,.46),smoothstep(-.36,.06,p.y));
        day=mix(day,vec3(.16,.23,.44),smoothstep(0.,.5,p.y));
        day=mix(day,vec3(1.,.66,.5),.6*smoothstep(.42,.8,smoke)*(1.-.5*smoothstep(.1,.5,p.y)));
        float beam=vnoise(vec3(round.xy*4.2,time*.06));
        day+=vec3(1.,.66,.34)*(.5*exp(-1.3*far)+.3*beam*beam*exp(-.55*far));
        float seam=dawn*4.4-far+1.1*(smoke-.5);
        sky=mix(sky,day,smoothstep(0.,.9,seam))+vec3(1.,.6,.3)*exp(-seam*seam*7.)*.5*(1.-dawn);
      }
      float near=blaze*smoothstep(-.52,-.1,p.y+.2*(smoke-.5));
      c=mix(c,sky,a>0.?blaze:1.);
      a=mix(a,.95,near);
    }
    #endif
    if(a<.004) discard;
    gl_FragColor=vec4(c*mix(dim,1.,dawn),a);
    #include <colorspace_fragment>
  }`;

// The sky that opens above the painted wood: moon and aurora first, then a burning crown.
export class Heavens extends T.Mesh<T.PlaneGeometry, T.ShaderMaterial> {
  readonly moonAt = new T.Vector3();
  readonly haloAt = new T.Vector3();
  readonly uniforms: Record<string, T.IUniform>;
  private skies: T.ShaderMaterial[];
  moonSize = 10;
  haloSize = 20;
  constructor(time: { value: number }, dim: { value: number }, swell: { value: number }) {
    const uniforms = {
      time, dim, swell,
      dawn: { value: 0 },
      night: { value: 0 },
      blaze: { value: 0 },
      aurora: { value: 0 },
      aspect: { value: 1 },
      moon: { value: new T.Vector3() },
      halo: { value: new T.Vector3() },
      mist: { value: new T.Vector4() },
      drift: { value: new T.Vector2() },
    };
    // One small program for each stretch of sky, so plain mist never pays for the moon.
    const sky = (defines: Record<string, string>) => {
      const material = new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        defines,
        vertexShader: "varying vec2 screen; void main(){ screen=uv; gl_Position=vec4(position.xy,1.,1.); }",
        fragmentShader,
      });
      material.uniforms = uniforms;
      return material;
    };
    const veil = sky({});
    super(new T.PlaneGeometry(2, 2), veil);
    this.uniforms = uniforms;
    this.skies = [veil, sky({ NIGHT: "" }), sky({ BLAZE: "" }), sky({ NIGHT: "", BLAZE: "" })];
    this.frustumCulled = false;
    this.renderOrder = -90;
    // Anchor both lights to points in the world, so they sit exactly in the antlers and the crown.
    this.onBeforeRender = (_r, _s, camera) => {
      const cam = camera as T.PerspectiveCamera, u = this.uniforms;
      u.aspect.value = cam.aspect;
      const place = (at: T.Vector3, size: number, out: T.Vector3) => {
        const depth = cam.position.z - at.z;
        out.copy(at).project(cam);
        out.set((out.x * cam.aspect) / 2, out.y / 2, size / (2 * depth * Math.tan(T.MathUtils.degToRad(cam.fov / 2))));
      };
      place(this.moonAt, this.moonSize, u.moon.value);
      place(this.haloAt, this.haloSize, u.halo.value);
    };
  }
  spares() {
    return this.skies.map((sky) => new T.Mesh(this.geometry, sky));
  }
  // Call once the uniforms are set for this frame.
  choose() {
    const { night, blaze, mist } = this.uniforms;
    this.material = this.skies[+(night.value > 0) + 2 * +(blaze.value > 0)];
    this.visible = night.value + blaze.value + mist.value.w > 0;
  }
}

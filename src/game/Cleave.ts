import * as T from "three";
import { palette, waveTime, waveFade, type Simulation } from "./Simulation";

// Draw the edge in the same local coordinates as the moving hit area.
// Each filament curves back from the leading edge and tapers at the horns.
export class Cleave extends T.Mesh<T.PlaneGeometry, T.ShaderMaterial> {
  constructor() {
    super(
      new T.PlaneGeometry(6, 5.6).translate(-2, 0, 0),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { infusion: { value: new T.Color(0) }, travel: { value: 0 }, dissolve: { value: 0 } },
        vertexShader: `
        varying vec2 p;
        void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
      `,
        fragmentShader: `
        varying vec2 p;
        uniform float travel,dissolve;
        uniform vec3 infusion;
        void main(){
          float y=p.y/2.3;
          float taper=max(0.,1.-y*y);
          float edge=-p.x-1.44*y*y;
          float crest=1.-smoothstep(.94,1.,abs(y));
          float w=.035+.42*taper;
          float d=edge/w;
          float core=exp(-14.*abs(d-.14));
          float slash=1.-smoothstep(.46,.56,abs(d-.43));
          float rim=exp(-9.*abs(d-.9));
          float bloom=exp(-3.5*abs(edge))*taper;
          float plume=exp(-max(edge,0.)*.78)*smoothstep(0.,.23,edge);
          float weave=sin(18.*y+3.*edge-12.*travel);
          float filaments=pow(abs(sin(y*15.+weave+.76*edge)),14.);
          float echo=exp(-24.*abs(edge-(.78+.32*travel)*taper-.05*weave));
          float wisps=(.37+.46*filaments)*plume*taper+echo*.85;
          float fire=max(slash, wisps)+bloom*.57;
          vec3 col=mix(vec3(.16,.012,.84),vec3(.65,.09,1.),clamp(plume+.51*y+.14,0.,1.));
          if(length(infusion)>.1) {
            col=infusion*(.43+slash+wisps)+vec3(.95)*pow(slash,3.)*.35;
          } else col+=vec3(.36,.22,.6)*(slash+echo*.7);
          col+=vec3(.84,1.,1.)*(core*1.8+.65*rim);
          float opacity=clamp(fire*crest,0.,1.)*(1.-dissolve);
          opacity*=1.-smoothstep(1.1+4.1*travel,1.72+4.1*travel,-p.x);
          gl_FragColor=vec4(col,opacity);
          #include <colorspace_fragment>
        }
      `,
      }),
    );
  }
  // `dawn` turns it from violet to first light.
  update(wave: Simulation["wave"], dawn = 0) {
    this.visible = !!wave;
    if (!wave) return;
    this.material.uniforms.infusion.value.setHex(wave.element ? palette[wave.element] : dawn > 0.5 ? 0xff7a48 : 0);
    const { age, distance, face, x, y } = wave;
    const fade = T.MathUtils.smoothstep(age, waveTime, waveTime + waveFade);
    this.material.uniforms.travel.value = age / waveTime;
    this.material.uniforms.dissolve.value = fade;
    const open = T.MathUtils.smoothstep(age, 0, 0.105);
    this.scale.set(face * (0.46 + 0.54 * open), 0.24 + 0.76 * open + 0.15 * fade, 1);
    this.position.set(x + face * distance, y + 0.16 * (1 - open), 0.64);
  }
}

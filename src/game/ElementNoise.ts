// Shared by every shader that has to look like fire, ice or current.
export const noise = /* glsl */ `
  float hash1(vec3 p) {
    p = fract(p * .3183099 + vec3(.1, .2, .3));
    p *= 17.;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float vnoise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3. - 2. * f);
    // hash1 at all eight corners at once. Written out corner by corner it was most of every shader's bulk.
    vec2 a = fract((i.x + vec2(0, 1)) * .3183099 + .1) * 17., b = fract((i.y + vec2(0, 1)) * .3183099 + .2) * 17., c = fract((i.z + vec2(0, 1)) * .3183099 + .3) * 17.;
    vec4 area = a.xyxy * b.xxyy, sum = a.xyxy + b.xxyy;
    vec4 k = mix(fract(area * c.x * (sum + c.x)), fract(area * c.y * (sum + c.y)), f.z);
    k.xy = mix(k.xy, k.zw, f.y);
    return mix(k.x, k.y, f.x);
  }
  // Red smoke, orange body, white-hot heart.
  vec3 fireRamp(float heat) {
    vec3 c = mix(vec3(.42, .015, .01), vec3(1.05, .2, .012), smoothstep(0., .4, heat));
    c = mix(c, vec3(1.15, .56, .05), smoothstep(.35, .7, heat));
    return mix(c, vec3(1.25, 1.05, .5), smoothstep(.7, 1., heat));
  }
`;

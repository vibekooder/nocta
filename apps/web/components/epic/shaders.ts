/** Skies, caves and seas behind the showpiece slots, painted by the graphics chip. `mood` goes to 1 in free spins. */
const HEAD = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform vec2 res; uniform float t, mood, flash; uniform vec2 focus;
float h(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
float down(float a, float b, float x){ return 1. - smoothstep(b, a, x); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .5; } return s; }
`;

export const BACKDROPS = {
  storm: `${HEAD}
void main(){
  vec2 p = (uv - .5) * vec2(res.x / res.y, 1.); float y = uv.y;
  vec3 sky = mix(mix(vec3(.93, .36, .62), vec3(.16, .13, .62), smoothstep(.12, .62, y)), vec3(.03, .03, .2), smoothstep(.5, 1.05, y));
  sky = mix(sky, mix(mix(vec3(1., .45, .16), vec3(.45, .05, .42), smoothstep(.1, .55, y)), vec3(.08, .0, .16), smoothstep(.5, 1., y)), mood);
  vec2 sun = p - vec2(.18, .02); sky += mix(vec3(.5, .55, 1.), vec3(1., .5, .2), mood) * .055 / (dot(sun, sun) + .05);
  float rays = pow(n(vec2(atan(sun.y, sun.x) * 5., t * .15)), 2.); sky += rays * .22 * down(1.1, .0, length(sun)) * mix(vec3(.6, .6, 1.), vec3(1., .6, .3), mood);
  for (int i = 0; i < 3; i++) {
    float f = float(i); vec2 q = p * (1.5 + f * .85) + vec2(t * (.018 + f * .02), f * 7.3); q += .35 * vec2(fbm(q * 1.4 + t * .04), fbm(q * 1.3 - t * .03));
    float band = mix(.62, .2, f / 2.); float c = fbm(q * vec2(1., 1.7)); float m = smoothstep(min(.72, .42 + .55 * abs(y - band)), .78, c + .22 * (1. - y));
    float lit = smoothstep(.0, .42, c - fbm(q * vec2(1., 1.7) + vec2(.12, .2)) + .17);
    vec3 dark = mix(vec3(.13, .1, .42), vec3(.2, .03, .2), mood), light = mix(vec3(.72, .66, 1.), vec3(1., .55, .42), mood);
    vec3 col = mix(dark, light, lit * (.45 + .3 * f)); vec2 d = p - (focus - .5) * vec2(res.x / res.y, 1.); col += flash * vec3(.75, .85, 1.4) * exp(-dot(d, d) * 5.) * (.5 + lit);
    sky = mix(sky, col, m * (.62 + .16 * f));
  }
  sky += flash * vec3(.1, .12, .26); o = vec4(sky, 1.);
}`,
  ember: `${HEAD}
void main(){
  float asp = res.x / res.y; vec2 p = (uv - .5) * vec2(asp, 1.); float y = uv.y;
  vec3 col = mix(vec3(.5, .1, .03), vec3(.07, .015, .05), smoothstep(.05, .8, y)); col = mix(col, col * vec3(1.9, 1.2, .9), mood);
  float smoke = fbm(p * 2.4 + vec2(t * .03, -t * .09)); col += vec3(.75, .2, .04) * smoke * smoke * (1.1 - y) * (.7 + .8 * mood);
  for (int i = 0; i < 3; i++) { // Rock walls and hanging stone, nearer ones darker and quicker to the light.
    float f = float(i); float x = p.x * (1. + f * .45) + f * 3.7; float wall = abs(p.x) / asp * 2.; float e = fbm(vec2(y * (2.4 + f) + f * 9., f * 4.)) * .52 + .56 - f * .02 + .16 * f * .5;
    float top = 1. - (.1 + .24 * pow(fbm(vec2(x * 3.2, f * 5.)), 1.5) * (1.4 - .3 * f)); float r = max(smoothstep(e - .02, e + .02, wall), smoothstep(top - .012, top + .012, y));
    float tx = fbm(vec2(x, y) * (7. + f * 3.)); vec3 rock = mix(vec3(.2, .06, .07), vec3(.05, .015, .035), f / 2.) * (.5 + tx) + vec3(.95, .26, .04) * pow(max(0., 1. - y), 3.) * tx * .9; rock += vec3(1., .4, .08) * flash * tx * .35;
    col = mix(col, rock, r);
  }
  float sea = .2 + .012 * sin(p.x * 9. + t * .8) + .01 * sin(p.x * 17. - t * 1.1);
  if (y < sea) { float d = (sea - y) / sea; vec2 q = vec2(p.x / (.3 + d), 1. / (.16 + d)) * 1.5; q += .8 * vec2(fbm(q + t * .1), fbm(q - t * .12)); float v = fbm(q * 1.3 + vec2(t * .08, t * .16)); float crust = down(.62, .4, v);
    col = mix(vec3(.13, .02, .03), mix(vec3(1., .24, .02), vec3(1.4, .95, .3), down(.36, .2, v)), crust) * (.85 + .5 * mood); }
  col += vec3(1., .33, .05) * .035 / (abs(y - sea) + .06) * (.7 + .5 * mood); col += flash * vec3(.38, .14, .03); o = vec4(col, 1.);
}`,
  abyss: `${HEAD}
float caustic(vec2 p){ float c = 0.; vec2 i = p; for (int k = 0; k < 4; k++) { float q = t * .35 * (1. - 3.5 / float(k + 4)); i = p + vec2(cos(q - i.x) + sin(q + i.y), sin(q - i.y) + cos(q + i.x)); c += 1. / length(vec2(p.x / (sin(i.x + q) / .005), p.y / (cos(i.y + q) / .005))); } c = 1.17 - pow(c / 4., 1.4); return pow(abs(c), 8.); }
void main(){
  float asp = res.x / res.y; vec2 p = (uv - .5) * vec2(asp, 1.); float y = uv.y;
  vec3 col = mix(vec3(.0, .05, .2), vec3(.02, .33, .56), pow(y, 1.5)); col = mix(col, mix(vec3(.07, .0, .22), vec3(.34, .08, .6), pow(y, 1.4)), mood);
  vec2 s = p - vec2(-.15, .85); float a = atan(s.x, -s.y); float rays = n(vec2(a * 9. + t * .12, t * .1)) * n(vec2(a * 21. - t * .16, 4.)); col += rays * .6 * down(1.5, .1, length(s)) * mix(vec3(.45, .95, 1.), vec3(.95, .5, 1.), mood);
  col += min(1., caustic(p * 7. - 250.)) * .3 * smoothstep(.35, 1., y) * vec3(.6, 1., 1.);
  for (int i = 0; i < 3; i++) { float f = float(i); float x = p.x * (1.7 + f * .6) + f * 5.; float ridge = .11 + .36 * pow(fbm(vec2(x, f * 3.)), 1.6) * (1.35 - f * .38) + .24 * pow(abs(p.x) / asp * 2., 3.); float m = down(ridge + .012, ridge - .012, y);
    float tx = fbm(vec2(x, y) * 8.); vec3 rock = mix(vec3(.03, .26, .42), vec3(.01, .05, .15), f / 2.) * (.6 + tx); rock = mix(rock, rock.zxy * vec3(1., .5, 1.3), mood * .7); float g = smoothstep(.83, .9, n(vec2(x * 9., y * 26. + f * 9.))); rock += g * mix(vec3(.1, 1., .8), vec3(1., .3, .9), n(vec2(x * 3., f))) * (.35 + .35 * sin(t * 1.3 + x * 7.)); col = mix(col, rock, m); }
  col += flash * vec3(.1, .3, .4); o = vec4(col, 1.);
}`,
} as const;
export type Backdrop = keyof typeof BACKDROPS;

export const QUAD = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0, 1); }`;
export const SPRITE_VS = `#version 300 es
in vec2 p; in vec2 q; in vec4 c; in float a; uniform vec2 view; out vec2 uv; out vec4 col; out float add; void main(){ uv = q; col = c; add = a; gl_Position = vec4(p.x / view.x * 2. - 1., 1. - p.y / view.y * 2., 0, 1); }`;
/** Textures are premultiplied. \`add\` 1 leaves alpha at 0, so the same blend mode both covers and lights up. */
export const SPRITE_FS = `#version 300 es
precision mediump float; in vec2 uv; in vec4 col; in float add; uniform sampler2D tex; out vec4 o;
void main(){ vec4 s = texture(tex, uv); vec3 rgb = s.rgb * min(col.rgb, vec3(1.)) + s.a * max(col.rgb - 1., 0.); o = vec4(rgb * col.a, s.a * col.a * (1. - add)); }`;
export const BRIGHT = `#version 300 es
precision mediump float; in vec2 uv; uniform sampler2D tex; out vec4 o; void main(){ vec3 c = texture(tex, uv).rgb; float l = max(c.r, max(c.g, c.b)); o = vec4(c * smoothstep(.72, 1.05, l), 1.); }`;
export const BLUR = `#version 300 es
precision mediump float; in vec2 uv; uniform sampler2D tex; uniform vec2 dir; out vec4 o;
void main(){ vec3 c = texture(tex, uv).rgb * .227; c += (texture(tex, uv + dir * 1.385).rgb + texture(tex, uv - dir * 1.385).rgb) * .316; c += (texture(tex, uv + dir * 3.23).rgb + texture(tex, uv - dir * 3.23).rgb) * .0703; o = vec4(c, 1.); }`;
/** Last pass: shock waves bend the picture, bloom and flash go on top, corners darken. */
export const FINAL = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D tex, bloom; uniform vec2 res; uniform vec4 waves[4]; uniform vec3 flash; uniform float glow, haze, t; out vec4 o;
void main(){
  vec2 u = uv; float split = 0.;
  for (int i = 0; i < 4; i++) { vec4 w = waves[i]; if (w.w <= 0.) continue; vec2 d = (uv - w.xy) * vec2(res.x / res.y, 1.); float l = length(d), k = (l - w.z) / .07; float f = exp(-k * k) * w.w; u -= normalize(d + 1e-5) / vec2(res.x / res.y, 1.) * f * .05; split += f; }
  u.x += haze * .0016 * sin(uv.y * 60. + t * 5.) * (1. - smoothstep(.1, .75, uv.y));
  vec3 c = vec3(texture(tex, u + vec2(split * .006, 0)).r, texture(tex, u).g, texture(tex, u - vec2(split * .006, 0)).b);
  c += texture(bloom, u).rgb * glow; c += flash; vec2 v = uv - .5; c *= 1. - .5 * smoothstep(.35, .95, length(v * vec2(1., 1.1))); o = vec4(c, 1.);
}`;

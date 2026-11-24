// 42 creative single-input effects written from scratch for OpenChatCut.
// All effects use WebGL2 (#version 300 es), u_input sampler, premultiplied alpha out.

export const CREATIVE_EFFECTS = [
  {
    type: 'fx',
    id: 'fx-zoom-blur',
    name: 'تمويه انقضاضي',
    desc: 'تمويه حركي شعاعي يركز على نقطة محددة في الكادر — Zoom Blur',
    props: [
      { key: 'amount', label: 'الشدة', default: 0.35, min: 0, max: 1, step: 0.01 },
      { key: 'center_x', label: 'المركز الأفقي', default: 0.5, min: 0, max: 1, step: 0.01 },
      { key: 'center_y', label: 'المركز الرأسي', default: 0.5, min: 0, max: 1, step: 0.01 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_amount;
uniform float u_center_x;
uniform float u_center_y;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec2 center = vec2(u_center_x, u_center_y);
  vec2 toCenter = center - v_texCoord;
  vec4 sum = vec4(0.0);
  float totalWeight = 0.0;
  const int SAMPLES = 16;
  for (int i = 0; i < SAMPLES; i++) {
    float percent = (float(i) + 0.5) / float(SAMPLES);
    float weight = 1.0 - percent * 0.5;
    vec2 uv = v_texCoord + toCenter * percent * u_amount * 0.45;
    if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
      sum += texture(u_input, uv) * weight;
      totalWeight += weight;
    }
  }
  fragColor = totalWeight > 0.0 ? (sum / totalWeight) : vec4(0.0);
}
`,
  },
  {
    id: 'fx-beat-pulse',
    name: 'نبض الإيقاع',
    desc: 'تكبير دوري نابض متوافق مع النغمات والإيقاعات السريعة — Beat Pulse Zoom',
    props: [
      { key: 'intensity', label: 'الشدة', default: 0.4, min: 0, max: 1, step: 0.01 },
      { key: 'frequency', label: 'التردد', default: 2.0, min: 0.5, max: 8.0, step: 0.1 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_intensity;
uniform float u_frequency;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  float phase = fract(u_time * u_frequency);
  float pulse = pow(1.0 - phase, 3.0) * u_intensity * 0.25;
  float scale = 1.0 + pulse;
  vec2 uv = (v_texCoord - 0.5) / scale + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.0);
  } else {
    fragColor = texture(u_input, uv);
  }
}
`,
  },
  {
    id: 'fx-strobe-flash',
    name: 'وميض ساطع',
    desc: 'ومضات ضوء بيضاء إيقاعية للانتقالات والمشاهد الحماسية — Strobe White Flash',
    props: [
      { key: 'speed', label: 'السرعة', default: 4.0, min: 0.5, max: 12.0, step: 0.5 },
      { key: 'intensity', label: 'السطوع', default: 0.8, min: 0, max: 1, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_speed;
uniform float u_intensity;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec4 c = texture(u_input, v_texCoord);
  float flash = pow(max(0.0, sin(u_time * u_speed * 3.14159265)), 8.0) * u_intensity;
  fragColor = vec4(mix(c.rgb, vec3(c.a), flash), c.a);
}
`,
  },
  {
    id: 'fx-bw-flash',
    name: 'وميض أحادي',
    desc: 'وميض درامي يتناوب بين الألوان والأبيض والأسود — B&W Pulse Flash',
    props: [
      { key: 'speed', label: 'السرعة', default: 3.0, min: 0.5, max: 10.0, step: 0.5 },
      { key: 'intensity', label: 'التباين', default: 1.0, min: 0, max: 1, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_speed;
uniform float u_intensity;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec4 c = texture(u_input, v_texCoord);
  float pulse = 0.5 + 0.5 * sin(u_time * u_speed * 3.14159265);
  float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));
  vec3 bw = vec3(luma);
  bw = mix(vec3(0.5 * c.a), bw, 1.0 + u_intensity * 0.5);
  fragColor = vec4(mix(c.rgb, bw, pulse * u_intensity), c.a);
}
`,
  },
  {
    id: 'fx-vhs-retro',
    name: 'شريط في إتش إس',
    desc: 'مظهر أشرطة الفيديو التناظرية القديمة مع تموج الألوان — VHS Tape Artifacts',
    props: [
      { key: 'noise_amount', label: 'الضوضاء', default: 0.45, min: 0, max: 1, step: 0.01 },
      { key: 'color_bleed', label: 'تسريب الألوان', default: 0.4, min: 0, max: 1, step: 0.01 },
      { key: 'wobble', label: 'التموج', default: 0.3, min: 0, max: 1, step: 0.01 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_noise_amount;
uniform float u_color_bleed;
uniform float u_wobble;
in vec2 v_texCoord;
out vec4 fragColor;
float hash(vec2 p) {
  p = fract(p * vec2(443.897, 441.423));
  p += dot(p, p.yx + 19.19);
  return fract((p.x + p.y) * p.x);
}
void main() {
  vec2 uv = v_texCoord;
  float lineNoise = sin(uv.y * 300.0 + u_time * 20.0) * 0.001 * u_wobble;
  float tapeGlitch = step(0.985, sin(uv.y * 8.0 - u_time * 4.0)) * (hash(vec2(u_time, uv.y)) - 0.5) * 0.04 * u_wobble;
  uv.x += lineNoise + tapeGlitch;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.0);
    return;
  }
  float shift = u_color_bleed * 0.008;
  vec4 rCol = texture(u_input, clamp(uv + vec2(shift, 0.0), 0.0, 1.0));
  vec4 gCol = texture(u_input, uv);
  vec4 bCol = texture(u_input, clamp(uv - vec2(shift, 0.0), 0.0, 1.0));
  float grain = (hash(uv * 100.0 + fract(u_time * 17.0)) - 0.5) * 0.15 * u_noise_amount;
  vec3 col = vec3(rCol.r, gCol.g, bCol.b) + grain * gCol.a;
  fragColor = vec4(col, gCol.a);
}
`,
  },
  {
    id: 'fx-vintage-scratches',
    name: 'خدوش السينما القديمة',
    desc: 'خدوش طولية عشوائية ورعشة ضوء الأفلام الصامتة القديمة — Old Film Scratches',
    props: [
      { key: 'density', label: 'كثافة الخدوش', default: 0.5, min: 0, max: 1, step: 0.01 },
      { key: 'flicker', label: 'الوميض', default: 0.35, min: 0, max: 1, step: 0.01 },
      { key: 'speed', label: 'السرعة', default: 1.0, min: 0.2, max: 3.0, step: 0.1 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_density;
uniform float u_flicker;
uniform float u_speed;
in vec2 v_texCoord;
out vec4 fragColor;
float rand(float x) { return fract(sin(x) * 43758.5453123); }
void main() {
  vec4 col = texture(u_input, v_texCoord);
  float t = floor(u_time * u_speed * 18.0);
  float flick = 1.0 + (rand(t) - 0.5) * 0.25 * u_flicker;
  col.rgb *= flick;
  float scratch1 = smoothstep(0.002, 0.0, abs(v_texCoord.x - rand(t * 1.37)));
  float scratch2 = smoothstep(0.0015, 0.0, abs(v_texCoord.x - rand(t * 2.89)));
  float scratch = (scratch1 * 0.7 + scratch2 * 0.5) * u_density * step(0.3, rand(t * 0.71));
  col.rgb += vec3(scratch * col.a);
  fragColor = col;
}
`,
  },
  {
    id: 'fx-heat-haze',
    name: 'سراب حراري',
    desc: 'تموجات تصاعدية تحاكي حرارة الشمس والرمال الحارقة — Heat Haze Shimmer',
    props: [
      { key: 'strength', label: 'قوة السراب', default: 0.45, min: 0, max: 1, step: 0.01 },
      { key: 'speed', label: 'السرعة', default: 2.5, min: 0.5, max: 6.0, step: 0.1 },
      { key: 'scale', label: 'التردد', default: 25.0, min: 5.0, max: 60.0, step: 1.0 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_strength;
uniform float u_speed;
uniform float u_scale;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec2 uv = v_texCoord;
  float waveX = sin(uv.y * u_scale + u_time * u_speed) * 0.01 * u_strength;
  float waveY = cos(uv.x * u_scale * 0.8 + u_time * u_speed * 1.2) * 0.006 * u_strength;
  vec2 sampledUv = uv + vec2(waveX, waveY);
  if (sampledUv.x < 0.0 || sampledUv.x > 1.0 || sampledUv.y < 0.0 || sampledUv.y > 1.0) {
    fragColor = vec4(0.0);
  } else {
    fragColor = texture(u_input, sampledUv);
  }
}
`,
  },
  {
    id: 'fx-water-wave',
    name: 'أمواج مائية',
    desc: 'تموجات انسيابية أفقية كحركة المسطحات المائية الهادئة — Water Wave Motion',
    props: [
      { key: 'amplitude', label: 'الارتفاع', default: 0.03, min: 0, max: 0.1, step: 0.005 },
      { key: 'frequency', label: 'الكثافة', default: 16.0, min: 2.0, max: 40.0, step: 1.0 },
      { key: 'speed', label: 'السرعة', default: 2.0, min: 0.2, max: 6.0, step: 0.1 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_amplitude;
uniform float u_frequency;
uniform float u_speed;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec2 uv = v_texCoord;
  float wave = sin(uv.y * u_frequency + u_time * u_speed) * u_amplitude;
  vec2 sampledUv = vec2(uv.x + wave, uv.y);
  if (sampledUv.x < 0.0 || sampledUv.x > 1.0 || sampledUv.y < 0.0 || sampledUv.y > 1.0) {
    fragColor = vec4(0.0);
  } else {
    fragColor = texture(u_input, sampledUv);
  }
}
`,
  },
  {
    id: 'fx-water-ripple',
    name: 'دوائر تموج الماء',
    desc: 'تموجات دائرية تتسع من المركز كقطرة ماء تسقط في بركة — Water Droplet Ripple',
    props: [
      { key: 'amplitude', label: 'السعة', default: 0.035, min: 0, max: 0.08, step: 0.005 },
      { key: 'frequency', label: 'التردد', default: 22.0, min: 5.0, max: 50.0, step: 1.0 },
      { key: 'speed', label: 'السرعة', default: 3.0, min: 0.5, max: 8.0, step: 0.2 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_aspect;
uniform float u_amplitude;
uniform float u_frequency;
uniform float u_speed;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec2 p = v_texCoord - vec2(0.5);
  p.x *= u_aspect;
  float d = length(p);
  float ripple = sin(d * u_frequency - u_time * u_speed) * u_amplitude * exp(-d * 2.0);
  vec2 dir = d > 0.0001 ? normalize(p) : vec2(0.0);
  dir.x /= u_aspect;
  vec2 uv = v_texCoord + dir * ripple;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.0);
  } else {
    fragColor = texture(u_input, uv);
  }
}
`,
  },
  {
    id: 'fx-swirl',
    name: 'دوامة ملتفة',
    desc: 'التفاف حلزوني دوامي للمشهد حول المركز — Spiral Swirl Warp',
    props: [
      { key: 'strength', label: 'القوة', default: 3.0, min: -8.0, max: 8.0, step: 0.1 },
      { key: 'radius', label: 'نصف القطر', default: 0.5, min: 0.1, max: 1.0, step: 0.02 },
      { key: 'center_x', label: 'المركز الأفقي', default: 0.5, min: 0, max: 1, step: 0.01 },
      { key: 'center_y', label: 'المركز الرأسي', default: 0.5, min: 0, max: 1, step: 0.01 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_aspect;
uniform float u_strength;
uniform float u_radius;
uniform float u_center_x;
uniform float u_center_y;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec2 center = vec2(u_center_x, u_center_y);
  vec2 p = v_texCoord - center;
  p.x *= u_aspect;
  float d = length(p);
  if (d < u_radius) {
    float percent = (u_radius - d) / u_radius;
    float theta = percent * percent * u_strength;
    float s = sin(theta);
    float c = cos(theta);
    p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  }
  p.x /= u_aspect;
  vec2 uv = p + center;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.0);
  } else {
    fragColor = texture(u_input, uv);
  }
}
`,
  },
  {
    id: 'fx-bulge',
    name: 'انتفاخ محدب',
    desc: 'تشويه عدسة منتفخة تبرز تفاصيل المركز — Spherical Bulge Warp',
    props: [
      { key: 'strength', label: 'القوة', default: 0.55, min: 0, max: 1.0, step: 0.02 },
      { key: 'radius', label: 'نصف القطر', default: 0.45, min: 0.1, max: 0.9, step: 0.02 },
      { key: 'center_x', label: 'المركز الأفقي', default: 0.5, min: 0, max: 1, step: 0.01 },
      { key: 'center_y', label: 'المركز الرأسي', default: 0.5, min: 0, max: 1, step: 0.01 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_aspect;
uniform float u_strength;
uniform float u_radius;
uniform float u_center_x;
uniform float u_center_y;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec2 center = vec2(u_center_x, u_center_y);
  vec2 p = v_texCoord - center;
  p.x *= u_aspect;
  float d = length(p);
  if (d < u_radius) {
    float norm = d / u_radius;
    float factor = pow(sin(norm * 1.5707963), 1.0 - u_strength * 0.8);
    p = (norm > 0.0001) ? normalize(p) * factor * u_radius : p;
  }
  p.x /= u_aspect;
  vec2 uv = p + center;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.0);
  } else {
    fragColor = texture(u_input, uv);
  }
}
`,
  },
  {
    id: 'fx-pinch',
    name: 'انكماش مقعر',
    desc: 'سحب المشهد للداخل باتجاه المركز بأسلوب قمعي — Inward Pinch Warp',
    props: [
      { key: 'strength', label: 'القوة', default: 0.5, min: 0, max: 1.0, step: 0.02 },
      { key: 'radius', label: 'نصف القطر', default: 0.45, min: 0.1, max: 0.9, step: 0.02 },
      { key: 'center_x', label: 'المركز الأفقي', default: 0.5, min: 0, max: 1, step: 0.01 },
      { key: 'center_y', label: 'المركز الرأسي', default: 0.5, min: 0, max: 1, step: 0.01 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_aspect;
uniform float u_strength;
uniform float u_radius;
uniform float u_center_x;
uniform float u_center_y;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec2 center = vec2(u_center_x, u_center_y);
  vec2 p = v_texCoord - center;
  p.x *= u_aspect;
  float d = length(p);
  if (d < u_radius) {
    float norm = d / u_radius;
    float factor = pow(norm, 1.0 + u_strength * 2.0);
    p = (norm > 0.0001) ? normalize(p) * factor * u_radius : p;
  }
  p.x /= u_aspect;
  vec2 uv = p + center;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.0);
  } else {
    fragColor = texture(u_input, uv);
  }
}
`,
  },
  {
    id: 'fx-vortex-tunnel',
    name: 'نفق الدوامة',
    desc: 'نفق لانهائي عميق يلتف بحركة ديناميكية مستمرة — Vortex Depth Tunnel',
    props: [
      { key: 'depth', label: 'العمق', default: 0.6, min: 0, max: 1.0, step: 0.02 },
      { key: 'twist', label: 'الالتواء', default: 1.5, min: -4.0, max: 4.0, step: 0.1 },
      { key: 'speed', label: 'السرعة', default: 1.2, min: 0, max: 4.0, step: 0.1 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_depth;
uniform float u_twist;
uniform float u_speed;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec2 p = v_texCoord - vec2(0.5);
  float r = length(p);
  float a = atan(p.y, p.x);
  float tunnelZ = (0.1 + (1.0 - u_depth) * 0.4) / max(r, 0.001);
  float angle = a + tunnelZ * u_twist + u_time * u_speed;
  vec2 uv = vec2(fract(angle / 6.2831853), fract(tunnelZ));
  vec4 col = texture(u_input, uv);
  float vignette = smoothstep(0.0, 0.4, r);
  fragColor = vec4(col.rgb * vignette, col.a);
}
`,
  },
  {
    id: 'fx-frosted-glass',
    name: 'زجاج مثلج',
    desc: 'انكسار ضوئي مشتت يحاكي النظر عبر زجاج محبب مثلج — Frosted Glass Refraction',
    props: [
      { key: 'roughness', label: 'الخشونة', default: 0.45, min: 0, max: 1.0, step: 0.02 },
      { key: 'scale', label: 'حجم الحبيبات', default: 45.0, min: 10.0, max: 120.0, step: 2.0 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_roughness;
uniform float u_scale;
in vec2 v_texCoord;
out vec4 fragColor;
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
void main() {
  vec2 grid = floor(v_texCoord * u_scale);
  float n1 = hash(grid);
  float n2 = hash(grid + vec2(11.0, 37.0));
  vec2 offset = (vec2(n1, n2) - 0.5) * 0.03 * u_roughness;
  vec2 uv = clamp(v_texCoord + offset, 0.0, 1.0);
  fragColor = texture(u_input, uv);
}
`,
  },
  {
    id: 'fx-neon-cyber',
    name: 'حواف النيون السايبر',
    desc: 'خطوط إشعاعية ملونة زاهية تبرز حواف العناصر بأسلوب سايبربانك — Cyberpunk Neon Glow',
    props: [
      { key: 'glow', label: 'شدة التوهج', default: 1.4, min: 0.2, max: 3.0, step: 0.1 },
      { key: 'thickness', label: 'سماكة الخط', default: 1.5, min: 0.5, max: 4.0, step: 0.1 },
      { key: 'color_shift', label: 'تحول اللون', default: 0.5, min: 0, max: 1.0, step: 0.02 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_resolution_x;
uniform float u_resolution_y;
uniform float u_glow;
uniform float u_thickness;
uniform float u_color_shift;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec2 stepSize = (u_thickness / vec2(1920.0, 1080.0));
  vec4 center = texture(u_input, v_texCoord);
  vec4 left = texture(u_input, v_texCoord - vec2(stepSize.x, 0.0));
  vec4 right = texture(u_input, v_texCoord + vec2(stepSize.x, 0.0));
  vec4 up = texture(u_input, v_texCoord - vec2(0.0, stepSize.y));
  vec4 down = texture(u_input, v_texCoord + vec2(0.0, stepSize.y));
  vec4 diff = abs(left - right) + abs(up - down);
  float edge = dot(diff.rgb, vec3(0.333)) * u_glow;
  vec3 neon1 = vec3(0.0, 0.9, 1.0);
  vec3 neon2 = vec3(1.0, 0.0, 0.7);
  vec3 neon = mix(neon1, neon2, fract(v_texCoord.x + v_texCoord.y + u_color_shift));
  vec3 finalRgb = mix(center.rgb * 0.3, neon, min(1.0, edge * 2.0));
  fragColor = vec4(finalRgb * center.a, center.a);
}
`,
  },
  {
    id: 'fx-comic-ink',
    name: 'حبر القصص المصورة',
    desc: 'أسلوب كتب الكومكس المصورة مع خطوط حبر سوداء وتدرج لوني — Comic Book Ink',
    props: [
      { key: 'line_weight', label: 'سماكة الخط', default: 1.5, min: 0.5, max: 4.0, step: 0.1 },
      { key: 'ink_levels', label: 'مستويات اللون', default: 4.0, min: 2.0, max: 8.0, step: 1.0 },
      { key: 'saturation', label: 'التشبع', default: 1.3, min: 0.5, max: 2.5, step: 0.1 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_line_weight;
uniform float u_ink_levels;
uniform float u_saturation;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec2 d = u_line_weight / vec2(1920.0, 1080.0);
  vec4 c = texture(u_input, v_texCoord);
  float lumaC = dot(c.rgb, vec3(0.299, 0.587, 0.114));
  float lumaR = dot(texture(u_input, v_texCoord + vec2(d.x, 0.0)).rgb, vec3(0.299, 0.587, 0.114));
  float lumaD = dot(texture(u_input, v_texCoord + vec2(0.0, d.y)).rgb, vec3(0.299, 0.587, 0.114));
  float edge = (abs(lumaC - lumaR) + abs(lumaC - lumaD)) * 8.0;
  float inkLine = 1.0 - smoothstep(0.25, 0.5, edge);
  vec3 poster = floor(c.rgb * u_ink_levels + 0.5) / u_ink_levels;
  float gray = dot(poster, vec3(0.299, 0.587, 0.114));
  poster = mix(vec3(gray), poster, u_saturation);
  fragColor = vec4(poster * inkLine * c.a, c.a);
}
`,
  },
  {
    id: 'fx-pencil-sketch',
    name: 'رسم بقلم الرصاص',
    desc: 'تحويل المشهد إلى تخطيط فني مرسوم بأقلام الرصاص على الورق — Graphite Pencil Sketch',
    props: [
      { key: 'intensity', label: 'الحدة', default: 0.85, min: 0, max: 1.5, step: 0.05 },
      { key: 'paper_tint', label: 'نقاء الورق', default: 0.92, min: 0.5, max: 1.0, step: 0.02 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_intensity;
uniform float u_paper_tint;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec2 d = 1.5 / vec2(1920.0, 1080.0);
  vec4 c = texture(u_input, v_texCoord);
  float l0 = dot(c.rgb, vec3(0.299, 0.587, 0.114));
  float l1 = dot(texture(u_input, v_texCoord + vec2(d.x, d.y)).rgb, vec3(0.299, 0.587, 0.114));
  float edge = abs(l0 - l1);
  float sketch = 1.0 - edge * 10.0 * u_intensity;
  vec3 paper = vec3(u_paper_tint, u_paper_tint * 0.98, u_paper_tint * 0.93);
  vec3 col = paper * clamp(sketch, 0.0, 1.0);
  fragColor = vec4(col * c.a, c.a);
}
`,
  },
  {
    id: 'fx-thermal-vision',
    name: 'رؤية حرارية',
    desc: 'محاكاة كاميرات التصوير الحراري بالأشعة تحت الحمراء — FLIR Thermal Imaging',
    props: [
      { key: 'sensitivity', label: 'الحساسية', default: 1.0, min: 0.2, max: 2.5, step: 0.05 },
      { key: 'contrast', label: 'التباين', default: 1.2, min: 0.5, max: 2.0, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_sensitivity;
uniform float u_contrast;
in vec2 v_texCoord;
out vec4 fragColor;
vec3 thermalMap(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.05, 0.05, 0.3);
  vec3 c1 = vec3(0.1, 0.2, 0.8);
  vec3 c2 = vec3(0.9, 0.1, 0.4);
  vec3 c3 = vec3(1.0, 0.8, 0.1);
  vec3 c4 = vec3(1.0, 1.0, 1.0);
  if (t < 0.25) return mix(c0, c1, t / 0.25);
  if (t < 0.5) return mix(c1, c2, (t - 0.25) / 0.25);
  if (t < 0.75) return mix(c2, c3, (t - 0.5) / 0.25);
  return mix(c3, c4, (t - 0.75) / 0.25);
}
void main() {
  vec4 src = texture(u_input, v_texCoord);
  float luma = dot(src.rgb, vec3(0.299, 0.587, 0.114));
  float val = pow(luma * u_sensitivity, u_contrast);
  vec3 col = thermalMap(val);
  fragColor = vec4(col * src.a, src.a);
}
`,
  },
  {
    id: 'fx-night-vision',
    name: 'منظار رؤية ليلية',
    desc: 'منظار عسكري باللون الأخضر الفسفوري مع تحبب ونقاط الشاشة — Night Vision Goggles',
    props: [
      { key: 'brightness', label: 'السطوع', default: 1.3, min: 0.5, max: 3.0, step: 0.1 },
      { key: 'grain_amount', label: 'التحبب', default: 0.4, min: 0, max: 1.0, step: 0.02 },
      { key: 'vignette', label: 'عتمة الحواف', default: 0.6, min: 0, max: 1.0, step: 0.02 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_brightness;
uniform float u_grain_amount;
uniform float u_vignette;
in vec2 v_texCoord;
out vec4 fragColor;
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
void main() {
  vec4 src = texture(u_input, v_texCoord);
  float luma = dot(src.rgb, vec3(0.299, 0.587, 0.114)) * u_brightness;
  float grain = (hash(v_texCoord * 200.0 + fract(u_time * 23.0)) - 0.5) * 0.3 * u_grain_amount;
  float scanline = sin(v_texCoord.y * 600.0) * 0.04;
  float d = length(v_texCoord - 0.5);
  float vig = 1.0 - smoothstep(0.3, 0.75, d) * u_vignette;
  vec3 green = vec3(0.1, 1.0, 0.25) * (luma + grain + scanline) * vig;
  fragColor = vec4(clamp(green, 0.0, 1.0) * src.a, src.a);
}
`,
  },
  {
    id: 'fx-xray',
    name: 'أشعة إكس السينية',
    desc: 'مظهر تصوير إشعاعي عالي التباين بدرجات الأبيض والأسود — X-Ray Radiology',
    props: [
      { key: 'exposure', label: 'التعريض', default: 1.2, min: 0.5, max: 2.5, step: 0.05 },
      { key: 'contrast', label: 'التباين', default: 1.5, min: 0.5, max: 3.0, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_exposure;
uniform float u_contrast;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec4 src = texture(u_input, v_texCoord);
  float luma = dot(src.rgb, vec3(0.299, 0.587, 0.114));
  float inv = 1.0 - luma * u_exposure;
  inv = clamp(inv, 0.0, 1.0);
  float bone = pow(inv, u_contrast);
  vec3 tint = mix(vec3(0.1, 0.2, 0.35), vec3(0.9, 0.95, 1.0), bone);
  fragColor = vec4(tint * src.a, src.a);
}
`,
  },
  {
    id: 'fx-anaglyph-3d',
    name: 'نظارات ثلاثية الأبعاد',
    desc: 'تأثير التجسيم اللوني أحمر/أزرق سماوي لنظارات الثري دي الكلاسيكية — Anaglyph 3D',
    props: [
      { key: 'offset', label: 'الإزاحة', default: 0.015, min: -0.05, max: 0.05, step: 0.002 },
      { key: 'mix_amount', label: 'الشدة', default: 1.0, min: 0, max: 1.0, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_offset;
uniform float u_mix_amount;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec4 base = texture(u_input, v_texCoord);
  vec2 uvR = clamp(v_texCoord + vec2(u_offset, 0.0), 0.0, 1.0);
  vec2 uvGB = clamp(v_texCoord - vec2(u_offset, 0.0), 0.0, 1.0);
  vec4 cR = texture(u_input, uvR);
  vec4 cGB = texture(u_input, uvGB);
  vec3 ana = vec3(cR.r, cGB.g, cGB.b);
  fragColor = vec4(mix(base.rgb, ana, u_mix_amount), base.a);
}
`,
  },
  {
    id: 'fx-hue-animated',
    name: 'دوران الألوان المستمر',
    desc: 'دوران طيفي حيوي يتنقل بسلاسة عبر جميع درجات الألوان — Rainbow Hue Cycle',
    props: [
      { key: 'speed', label: 'السرعة', default: 1.0, min: 0.1, max: 4.0, step: 0.1 },
      { key: 'saturation', label: 'التشبع', default: 1.1, min: 0, max: 2.0, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_speed;
uniform float u_saturation;
in vec2 v_texCoord;
out vec4 fragColor;
vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}
vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}
void main() {
  vec4 src = texture(u_input, v_texCoord);
  vec3 hsv = rgb2hsv(src.rgb);
  hsv.x = fract(hsv.x + u_time * u_speed * 0.2);
  hsv.y = clamp(hsv.y * u_saturation, 0.0, 1.0);
  fragColor = vec4(hsv2rgb(hsv), src.a);
}
`,
  },
  {
    id: 'fx-rainbow-sweep',
    name: 'مسح ألوان الطيف',
    desc: 'أطياف لونية متدرجة تتدفق بنعومة عبر الشاشة — Prismatic Rainbow Sweep',
    props: [
      { key: 'frequency', label: 'التردد', default: 3.0, min: 0.5, max: 8.0, step: 0.2 },
      { key: 'speed', label: 'السرعة', default: 1.5, min: 0.2, max: 5.0, step: 0.1 },
      { key: 'intensity', label: 'الشدة', default: 0.45, min: 0, max: 1.0, step: 0.02 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_frequency;
uniform float u_speed;
uniform float u_intensity;
in vec2 v_texCoord;
out vec4 fragColor;
vec3 rainbow(float t) {
  return 0.5 + 0.5 * cos(6.2831853 * (vec3(0.0, 0.33, 0.67) + t));
}
void main() {
  vec4 src = texture(u_input, v_texCoord);
  float wave = (v_texCoord.x + v_texCoord.y) * u_frequency + u_time * u_speed;
  vec3 spectrum = rainbow(wave);
  vec3 col = mix(src.rgb, src.rgb * spectrum * 1.8, u_intensity);
  fragColor = vec4(col, src.a);
}
`,
  },
  {
    id: 'fx-cinematic-bars',
    name: 'أشرطة سينمائية عريضة',
    desc: 'إطار سينمائي أسود عريض بأبعاد الأفلام العالمية مع حواف ناعمة — Anamorphic Letterbox',
    props: [
      { key: 'bar_size', label: 'حجم الشريط', default: 0.12, min: 0, max: 0.35, step: 0.01 },
      { key: 'feather', label: 'نعومة الحافة', default: 0.005, min: 0, max: 0.03, step: 0.001 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_bar_size;
uniform float u_feather;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec4 src = texture(u_input, v_texCoord);
  float f = max(0.0001, u_feather);
  float maskTop = smoothstep(u_bar_size, u_bar_size + f, v_texCoord.y);
  float maskBottom = smoothstep(1.0 - u_bar_size, 1.0 - u_bar_size - f, v_texCoord.y);
  float barMask = maskTop * maskBottom;
  fragColor = vec4(src.rgb * barMask, src.a * barMask);
}
`,
  },
  {
    id: 'fx-split-dual',
    name: 'شاشة منقسمة ثنائية',
    desc: 'تقسيم الفيديو لشاشتين متجاورتين مع حد فاصل أنيق — Dual Split Screen',
    props: [
      { key: 'border_width', label: 'عرض الفاصل', default: 0.008, min: 0, max: 0.03, step: 0.002 },
      { key: 'zoom', label: 'التقريب', default: 1.15, min: 1.0, max: 2.0, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_border_width;
uniform float u_zoom;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  float halfWidth = 0.5;
  float d = abs(v_texCoord.x - halfWidth);
  if (d < u_border_width) {
    fragColor = vec4(vec3(1.0), 1.0);
    return;
  }
  float localX = v_texCoord.x < halfWidth ? v_texCoord.x * 2.0 : (v_texCoord.x - halfWidth) * 2.0;
  vec2 uv = vec2(localX, v_texCoord.y);
  uv = (uv - 0.5) / u_zoom + 0.5;
  uv = clamp(uv, 0.0, 1.0);
  fragColor = texture(u_input, uv);
}
`,
  },
  {
    id: 'fx-split-tri',
    name: 'شاشة منقسمة ثلاثية',
    desc: 'عرض ثلاثي طولي متوازي بأسلوب المجلات والموضة — Tri Split Screen',
    props: [
      { key: 'border_width', label: 'عرض الفاصل', default: 0.006, min: 0, max: 0.025, step: 0.002 },
      { key: 'zoom', label: 'التقريب', default: 1.2, min: 1.0, max: 2.0, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_border_width;
uniform float u_zoom;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  float third = 1.0 / 3.0;
  float d1 = abs(v_texCoord.x - third);
  float d2 = abs(v_texCoord.x - 2.0 * third);
  if (d1 < u_border_width || d2 < u_border_width) {
    fragColor = vec4(vec3(1.0), 1.0);
    return;
  }
  float colIndex = floor(v_texCoord.x / third);
  float localX = (v_texCoord.x - colIndex * third) * 3.0;
  vec2 uv = vec2(localX, v_texCoord.y);
  uv = (uv - 0.5) / u_zoom + 0.5;
  uv = clamp(uv, 0.0, 1.0);
  fragColor = texture(u_input, uv);
}
`,
  },
  {
    id: 'fx-split-quad',
    name: 'شاشة منقسمة رباعية',
    desc: 'شبكة فيديو 2×2 بأربعة أقسام متماثلة — 2x2 Quad Split Grid',
    props: [
      { key: 'border_width', label: 'عرض الفاصل', default: 0.008, min: 0, max: 0.03, step: 0.002 },
      { key: 'zoom', label: 'التقريب', default: 1.2, min: 1.0, max: 2.0, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_border_width;
uniform float u_zoom;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  float dx = abs(v_texCoord.x - 0.5);
  float dy = abs(v_texCoord.y - 0.5);
  if (dx < u_border_width || dy < u_border_width) {
    fragColor = vec4(vec3(1.0), 1.0);
    return;
  }
  vec2 uv = fract(v_texCoord * 2.0);
  uv = (uv - 0.5) / u_zoom + 0.5;
  uv = clamp(uv, 0.0, 1.0);
  fragColor = texture(u_input, uv);
}
`,
  },
  {
    id: 'fx-quad-mirror',
    name: 'انعكاس مرآة رباعي',
    desc: 'انعكاس متماثل في أربعة اتجاهات متقابلة — Quad 4-Way Mirror',
    props: [
      { key: 'center_x', label: 'المركز الأفقي', default: 0.5, min: 0.2, max: 0.8, step: 0.01 },
      { key: 'center_y', label: 'المركز الرأسي', default: 0.5, min: 0.2, max: 0.8, step: 0.01 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_center_x;
uniform float u_center_y;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec2 uv = v_texCoord;
  uv.x = uv.x > u_center_x ? 2.0 * u_center_x - uv.x : uv.x;
  uv.y = uv.y > u_center_y ? 2.0 * u_center_y - uv.y : uv.y;
  uv = clamp(uv, 0.0, 1.0);
  fragColor = texture(u_input, uv);
}
`,
  },
  {
    id: 'fx-shake-pulse',
    name: 'هزة ارتجاجية',
    desc: 'ارتجاج مباغت للكاميرا يحاكي الصدمات والانفجارات الصوتية — Kinetic Shake Pulse',
    props: [
      { key: 'intensity', label: 'الشدة', default: 0.5, min: 0, max: 1.0, step: 0.02 },
      { key: 'frequency', label: 'التردد', default: 2.0, min: 0.5, max: 6.0, step: 0.1 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_intensity;
uniform float u_frequency;
in vec2 v_texCoord;
out vec4 fragColor;
float hash(float n) { return fract(sin(n) * 43758.5453123); }
void main() {
  float phase = fract(u_time * u_frequency);
  float decay = exp(-phase * 6.0);
  float shock = decay * u_intensity * 0.04;
  float t = floor(u_time * 60.0);
  vec2 offset = vec2(hash(t) - 0.5, hash(t + 100.0) - 0.5) * shock;
  vec2 uv = v_texCoord + offset;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.0);
  } else {
    fragColor = texture(u_input, uv);
  }
}
`,
  },
  {
    id: 'fx-scanlines',
    name: 'خطوط المسح التلفزيوني',
    desc: 'خطوط المسح النقطية الأفقية لشاشات التلفاز الكلاسيكية — TV CRT Scanlines',
    props: [
      { key: 'density', label: 'الكثافة', default: 350.0, min: 50.0, max: 800.0, step: 10.0 },
      { key: 'opacity', label: 'الشفافية', default: 0.45, min: 0, max: 1.0, step: 0.02 },
      { key: 'flicker', label: 'الوميض', default: 0.15, min: 0, max: 0.6, step: 0.02 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_density;
uniform float u_opacity;
uniform float u_flicker;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec4 src = texture(u_input, v_texCoord);
  float line = 0.5 + 0.5 * sin(v_texCoord.y * u_density + u_time * 5.0);
  float f = 1.0 + sin(u_time * 50.0) * 0.05 * u_flicker;
  float dark = mix(1.0, line * f, u_opacity);
  fragColor = vec4(src.rgb * dark, src.a);
}
`,
  },
  {
    id: 'fx-chromatic-zoom',
    name: 'تشتت لوني تكبيري',
    desc: 'فصل قنوات الألوان بتكبير متدرج لكل لون نحو الحواف — Chromatic Zoom Dispersion',
    props: [
      { key: 'aberration', label: 'مقدار التشتت', default: 0.025, min: 0, max: 0.06, step: 0.002 },
      { key: 'center_zoom', label: 'التقريب', default: 1.1, min: 1.0, max: 1.5, step: 0.02 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_aberration;
uniform float u_center_zoom;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec2 p = v_texCoord - 0.5;
  vec2 uvR = p / (u_center_zoom * (1.0 + u_aberration)) + 0.5;
  vec2 uvG = p / u_center_zoom + 0.5;
  vec2 uvB = p / (u_center_zoom * (1.0 - u_aberration)) + 0.5;
  float r = (uvR.x >= 0.0 && uvR.x <= 1.0 && uvR.y >= 0.0 && uvR.y <= 1.0) ? texture(u_input, uvR).r : 0.0;
  float g = (uvG.x >= 0.0 && uvG.x <= 1.0 && uvG.y >= 0.0 && uvG.y <= 1.0) ? texture(u_input, uvG).g : 0.0;
  float b = (uvB.x >= 0.0 && uvB.x <= 1.0 && uvB.y >= 0.0 && uvB.y <= 1.0) ? texture(u_input, uvB).b : 0.0;
  float a = (uvG.x >= 0.0 && uvG.x <= 1.0 && uvG.y >= 0.0 && uvG.y <= 1.0) ? texture(u_input, uvG).a : 0.0;
  fragColor = vec4(r, g, b, a);
}
`,
  },
  {
    id: 'fx-lens-flare',
    name: 'توهج العدسة السينمائي',
    desc: 'شريط ضوئي أفقي ساطع يماثل عدسات الأنامورفيك السينمائية — Anamorphic Lens Flare',
    props: [
      { key: 'intensity', label: 'السطوع', default: 0.75, min: 0, max: 1.5, step: 0.05 },
      { key: 'streak_length', label: 'امتداد الشعاع', default: 0.65, min: 0.1, max: 1.0, step: 0.05 },
      { key: 'pos_x', label: 'الموضع الأفقي', default: 0.35, min: 0, max: 1.0, step: 0.02 },
      { key: 'pos_y', label: 'الموضع الرأسي', default: 0.4, min: 0, max: 1.0, step: 0.02 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_intensity;
uniform float u_streak_length;
uniform float u_pos_x;
uniform float u_pos_y;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec4 src = texture(u_input, v_texCoord);
  vec2 lightPos = vec2(u_pos_x, u_pos_y);
  vec2 diff = v_texCoord - lightPos;
  float distY = abs(diff.y);
  float streak = exp(-distY * 120.0) * exp(-abs(diff.x) / (u_streak_length * 0.8));
  float halo = exp(-length(diff) * 15.0);
  vec3 flareCol = vec3(0.2, 0.6, 1.0) * streak * 2.0 + vec3(1.0, 0.9, 0.7) * halo;
  flareCol *= u_intensity;
  fragColor = vec4(src.rgb + flareCol * src.a, src.a);
}
`,
  },
  {
    id: 'fx-bokeh-sparkles',
    name: 'دوائر بوكيه متلألئة',
    desc: 'دوائر ضوئية ناعمة متحركة تحاكي عزل العدسات المفتوحة — Shimmering Bokeh Sparkles',
    props: [
      { key: 'density', label: 'الكثافة', default: 0.6, min: 0, max: 1.0, step: 0.05 },
      { key: 'size', label: 'حجم الدوائر', default: 0.04, min: 0.01, max: 0.1, step: 0.005 },
      { key: 'speed', label: 'السرعة', default: 0.8, min: 0.1, max: 3.0, step: 0.1 },
      { key: 'brightness', label: 'السطوع', default: 1.2, min: 0.2, max: 2.5, step: 0.1 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_density;
uniform float u_size;
uniform float u_speed;
uniform float u_brightness;
in vec2 v_texCoord;
out vec4 fragColor;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
void main() {
  vec4 src = texture(u_input, v_texCoord);
  vec3 bokeh = vec3(0.0);
  float t = u_time * u_speed;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    vec2 pos = vec2(hash(vec2(fi, 1.0)), fract(hash(vec2(fi, 2.0)) - t * 0.15));
    float d = length(v_texCoord - pos);
    float circle = smoothstep(u_size, u_size * 0.2, d);
    vec3 col = 0.5 + 0.5 * cos(vec3(0.0, 1.0, 2.0) + fi);
    bokeh += col * circle;
  }
  bokeh *= u_density * u_brightness * 0.35;
  fragColor = vec4(src.rgb + bokeh * src.a, src.a);
}
`,
  },
  {
    id: 'fx-rain-overlay',
    name: 'هطول الأمطار',
    desc: 'زخات مطر متساقطة بانسيابية ومائلة مع الرياح — Procedural Rain Overlay',
    props: [
      { key: 'density', label: 'كثافة المطر', default: 0.5, min: 0, max: 1.0, step: 0.05 },
      { key: 'speed', label: 'سرعة الهطول', default: 2.8, min: 0.5, max: 6.0, step: 0.2 },
      { key: 'slant', label: 'ميلان الرياح', default: 0.15, min: -0.5, max: 0.5, step: 0.05 },
      { key: 'opacity', label: 'الوضوح', default: 0.45, min: 0, max: 1.0, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_density;
uniform float u_speed;
uniform float u_slant;
uniform float u_opacity;
in vec2 v_texCoord;
out vec4 fragColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec4 src = texture(u_input, v_texCoord);
  vec2 uv = v_texCoord;
  uv.x -= uv.y * u_slant;
  vec2 rainGrid = vec2(uv.x * 120.0, uv.y * 15.0 + u_time * u_speed * 12.0);
  vec2 id = floor(rainGrid);
  float h = hash(id);
  float drop = 0.0;
  if (h > (1.0 - u_density * 0.4)) {
    float fracY = fract(rainGrid.y);
    float fracX = abs(fract(rainGrid.x) - 0.5);
    drop = smoothstep(0.1, 0.0, fracX) * (1.0 - fracY) * fracY * 4.0;
  }
  vec3 col = src.rgb + vec3(drop * u_opacity * 0.8);
  fragColor = vec4(col, src.a);
}
`,
  },
  {
    id: 'fx-snow-overlay',
    name: 'تساقط الثلوج',
    desc: 'حبات ثلج ناعمة تتهادى برقة مع تموجات الهواء — Drifting Snowflakes',
    props: [
      { key: 'density', label: 'كثافة الثلج', default: 0.6, min: 0, max: 1.0, step: 0.05 },
      { key: 'speed', label: 'سرعة السقوط', default: 1.0, min: 0.2, max: 3.5, step: 0.1 },
      { key: 'sway', label: 'تمايل الرياح', default: 0.35, min: 0, max: 1.0, step: 0.05 },
      { key: 'size', label: 'حجم الحبات', default: 0.018, min: 0.005, max: 0.05, step: 0.002 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_density;
uniform float u_speed;
uniform float u_sway;
uniform float u_size;
in vec2 v_texCoord;
out vec4 fragColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec4 src = texture(u_input, v_texCoord);
  float flakes = 0.0;
  float t = u_time * u_speed;
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float startX = hash(vec2(fi, 1.0));
    float swayX = sin(t * 1.5 + fi) * 0.05 * u_sway;
    vec2 flakePos = vec2(startX + swayX, fract(hash(vec2(fi, 2.0)) - t * 0.2));
    float d = length(v_texCoord - flakePos);
    flakes += smoothstep(u_size, 0.0, d);
  }
  flakes *= u_density * 0.75;
  fragColor = vec4(src.rgb + vec3(flakes * src.a), src.a);
}
`,
  },
  {
    id: 'fx-soft-dream-glow',
    name: 'توهج حالم ناعم',
    desc: 'إشراقة ضبابية ساحرة تنشر هالة دافئة على المناطق المضيئة — Soft Dream Glow Filter',
    props: [
      { key: 'glow_radius', label: 'نطاق التوهج', default: 0.015, min: 0.002, max: 0.04, step: 0.002 },
      { key: 'intensity', label: 'الشدة', default: 0.65, min: 0, max: 1.5, step: 0.05 },
      { key: 'threshold', label: 'عتبة السطوع', default: 0.5, min: 0.1, max: 0.9, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_glow_radius;
uniform float u_intensity;
uniform float u_threshold;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec4 src = texture(u_input, v_texCoord);
  vec4 bloom = vec4(0.0);
  float count = 0.0;
  for (float x = -2.0; x <= 2.0; x += 1.0) {
    for (float y = -2.0; y <= 2.0; y += 1.0) {
      vec2 off = vec2(x, y) * u_glow_radius;
      vec4 tap = texture(u_input, clamp(v_texCoord + off, 0.0, 1.0));
      float lum = dot(tap.rgb, vec3(0.299, 0.587, 0.114));
      float weight = smoothstep(u_threshold, 1.0, lum);
      bloom += tap * weight;
      count += 1.0;
    }
  }
  bloom /= count;
  vec3 col = src.rgb + bloom.rgb * u_intensity;
  fragColor = vec4(col, src.a);
}
`,
  },
  {
    id: 'fx-prism-split',
    name: 'انكسار المنشور الثلاثي',
    desc: 'تشتيت بصري لثلاث نسخ طيفية متمايزة — Triangular Prism Refraction',
    props: [
      { key: 'distance', label: 'مسافة الانكسار', default: 0.018, min: 0, max: 0.05, step: 0.002 },
      { key: 'intensity', label: 'الشدة', default: 0.7, min: 0, max: 1.0, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_distance;
uniform float u_intensity;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec4 base = texture(u_input, v_texCoord);
  vec2 p1 = v_texCoord + vec2(0.0, u_distance);
  vec2 p2 = v_texCoord + vec2(-0.866 * u_distance, -0.5 * u_distance);
  vec2 p3 = v_texCoord + vec2(0.866 * u_distance, -0.5 * u_distance);
  vec4 c1 = texture(u_input, clamp(p1, 0.0, 1.0));
  vec4 c2 = texture(u_input, clamp(p2, 0.0, 1.0));
  vec4 c3 = texture(u_input, clamp(p3, 0.0, 1.0));
  vec3 prism = (c1.rgb + c2.rgb + c3.rgb) / 3.0;
  fragColor = vec4(mix(base.rgb, prism, u_intensity), base.a);
}
`,
  },
  {
    id: 'fx-dither-retro',
    name: 'تنقيط ريترو باير',
    desc: 'مظهر شاشات الحواسيب القديمة ونظام التنقيط المنظم — 8-Bit Bayer Dithering',
    props: [
      { key: 'color_depth', label: 'عمق الألوان', default: 6.0, min: 2.0, max: 16.0, step: 1.0 },
      { key: 'mix_amount', label: 'الشدة', default: 0.75, min: 0, max: 1.0, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_color_depth;
uniform float u_mix_amount;
in vec2 v_texCoord;
out vec4 fragColor;
float bayer4(vec2 p) {
  int x = int(mod(p.x, 4.0));
  int y = int(mod(p.y, 4.0));
  int idx = x + y * 4;
  int m[16] = int[](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return float(m[idx]) / 16.0 - 0.5;
}
void main() {
  vec4 src = texture(u_input, v_texCoord);
  float dither = bayer4(gl_FragCoord.xy) / u_color_depth;
  vec3 quant = floor((src.rgb + dither) * u_color_depth + 0.5) / u_color_depth;
  fragColor = vec4(mix(src.rgb, quant, u_mix_amount), src.a);
}
`,
  },
  {
    id: 'fx-edge-sobel',
    name: 'مخطط الحواف التقني',
    desc: 'إبراز المعالم والتفاصيل الهندسية بأسلوب المخططات التكنولوجية — Tech Blueprint Edge',
    props: [
      { key: 'thickness', label: 'سماكة الخطوط', default: 1.5, min: 0.5, max: 4.0, step: 0.1 },
      { key: 'sensitivity', label: 'الحساسية', default: 1.2, min: 0.2, max: 3.0, step: 0.1 },
      { key: 'mix_amount', label: 'الشدة', default: 0.8, min: 0, max: 1.0, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_thickness;
uniform float u_sensitivity;
uniform float u_mix_amount;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec2 d = u_thickness / vec2(1920.0, 1080.0);
  vec4 c = texture(u_input, v_texCoord);
  float lumaTL = dot(texture(u_input, v_texCoord + vec2(-d.x, -d.y)).rgb, vec3(0.299, 0.587, 0.114));
  float lumaTR = dot(texture(u_input, v_texCoord + vec2(d.x, -d.y)).rgb, vec3(0.299, 0.587, 0.114));
  float lumaBL = dot(texture(u_input, v_texCoord + vec2(-d.x, d.y)).rgb, vec3(0.299, 0.587, 0.114));
  float lumaBR = dot(texture(u_input, v_texCoord + vec2(d.x, d.y)).rgb, vec3(0.299, 0.587, 0.114));
  float gx = -lumaTL + lumaTR - lumaBL + lumaBR;
  float gy = -lumaTL - lumaTR + lumaBL + lumaBR;
  float edge = length(vec2(gx, gy)) * u_sensitivity * 4.0;
  vec3 edgeCol = vec3(0.1, 0.75, 1.0) * edge;
  vec3 outRgb = mix(c.rgb, edgeCol, u_mix_amount);
  fragColor = vec4(outRgb * c.a, c.a);
}
`,
  },
  {
    id: 'fx-solarize',
    name: 'سولارايز فوتوغرافي',
    desc: 'انعكاس درجات الإضاءة الكيميائي في غرف التحميض المظلمة — Sabatier Solarization',
    props: [
      { key: 'threshold', label: 'العتبة', default: 0.5, min: 0.1, max: 0.9, step: 0.05 },
      { key: 'contrast', label: 'التباين', default: 1.4, min: 0.5, max: 3.0, step: 0.1 },
      { key: 'mix_amount', label: 'الشدة', default: 0.85, min: 0, max: 1.0, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_threshold;
uniform float u_contrast;
uniform float u_mix_amount;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec4 src = texture(u_input, v_texCoord);
  vec3 rgb = src.rgb;
  vec3 solar = abs(rgb - vec3(u_threshold)) / (1.0 - u_threshold);
  solar = pow(solar, vec3(u_contrast));
  vec3 col = mix(src.rgb, solar, u_mix_amount);
  fragColor = vec4(col * src.a, src.a);
}
`,
  },
  {
    id: 'fx-color-emboss',
    name: 'نقش بارز ملون',
    desc: 'تجسيم ثلاثي الأبعاد بارز يمنح الصورة ملمس النحت البارز — Bas-Relief Color Emboss',
    props: [
      { key: 'strength', label: 'بروز النقش', default: 2.2, min: 0.2, max: 5.0, step: 0.1 },
      { key: 'angle', label: 'زاوية الضوء', default: 0.785, min: 0, max: 6.28, step: 0.05 },
      { key: 'mix_amount', label: 'الشدة', default: 0.7, min: 0, max: 1.0, step: 0.05 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_strength;
uniform float u_angle;
uniform float u_mix_amount;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  vec2 d = 2.0 / vec2(1920.0, 1080.0);
  vec2 lightDir = vec2(cos(u_angle), sin(u_angle)) * d;
  vec4 c = texture(u_input, v_texCoord);
  vec4 c1 = texture(u_input, v_texCoord - lightDir);
  vec4 c2 = texture(u_input, v_texCoord + lightDir);
  vec3 diff = (c1.rgb - c2.rgb) * u_strength;
  vec3 embossed = c.rgb + diff;
  fragColor = vec4(mix(c.rgb, embossed, u_mix_amount), c.a);
}
`,
  },
  {
    id: 'fx-digital-slice',
    name: 'شرائح التشويش الرقمي',
    desc: 'انزلاق شرائح أفقية مع تشوه لوني متقطع كخلل البث الرقمي — Digital Slice Glitch',
    props: [
      { key: 'frequency', label: 'التردد', default: 2.5, min: 0.5, max: 8.0, step: 0.2 },
      { key: 'slice_depth', label: 'عمق الإزاحة', default: 0.035, min: 0, max: 0.1, step: 0.005 },
      { key: 'rgb_shift', label: 'انفصال الألوان', default: 0.015, min: 0, max: 0.05, step: 0.002 },
    ],
    frag: `#version 300 es
precision highp float;
uniform sampler2D u_input;
uniform float u_time;
uniform float u_frequency;
uniform float u_slice_depth;
uniform float u_rgb_shift;
in vec2 v_texCoord;
out vec4 fragColor;
float hash(float n) { return fract(sin(n) * 43758.5453123); }
void main() {
  vec2 uv = v_texCoord;
  float sliceId = floor(uv.y * 20.0);
  float t = floor(u_time * u_frequency * 8.0);
  float rnd = hash(sliceId + t * 37.0);
  float isGlitch = step(0.75, rnd);
  float shift = (hash(sliceId * 3.0 + t) - 0.5) * u_slice_depth * isGlitch;
  uv.x += shift;
  if (uv.x < 0.0 || uv.x > 1.0) {
    fragColor = vec4(0.0);
    return;
  }
  float r = texture(u_input, clamp(uv + vec2(u_rgb_shift * isGlitch, 0.0), 0.0, 1.0)).r;
  vec4 gCol = texture(u_input, uv);
  float b = texture(u_input, clamp(uv - vec2(u_rgb_shift * isGlitch, 0.0), 0.0, 1.0)).b;
  fragColor = vec4(r, gCol.g, b, gCol.a);
}
`,
  },
];

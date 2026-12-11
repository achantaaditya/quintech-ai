export const coreVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uEnergy;
  uniform float uRipple;

  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec3 vWorldPos;
  varying float vNoise;

  // Compact 3D Simplex Noise
  vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x, 289.0);}
  vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}

  float snoise(vec3 v){
    const vec2  C = vec2(1.0/6.0, 1.0/3.0) ;
    const vec4  D = vec4(0.0, 0.5, 1.0, 2.0);

    vec3 i  = floor(v + dot(v, C.yyy) );
    vec3 x0 =   v - i + dot(i, C.xxx) ;

    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min( g.xyz, l.zxy );
    vec3 i2 = max( g.xyz, l.zxy );

    vec3 x1 = x0 - i1 + 1.0 * C.xxx;
    vec3 x2 = x0 - i2 + 2.0 * C.xxx;
    vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;

    i = mod(i, 289.0 );
    vec4 p = permute( permute( permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0 ))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0 ))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0 ));

    float n_ = 1.0/7.0;
    vec3  ns = n_ * D.wyz - D.xzx;

    vec4 j = p - 49.0 * floor(p * ns.z *ns.z);

    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_ );

    vec4 x = x_ *ns.x + ns.yyyy;
    vec4 y = y_ *ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);

    vec4 b0 = vec4( x.xy, y.xy );
    vec4 b1 = vec4( x.zw, y.zw );

    vec4 s0 = floor(b0)*2.0 + 1.0;
    vec4 s1 = floor(b1)*2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));

    vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy ;
    vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww ;

    vec3 p0 = vec3(a0.xy,h.x);
    vec3 p1 = vec3(a0.zw,h.y);
    vec3 p2 = vec3(a1.xy,h.z);
    vec3 p3 = vec3(a1.zw,h.w);

    vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2, p2), dot(p3,p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;

    vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
    m = m * m;
    return 42.0 * dot( m*m, vec4( dot(p0,x0), dot(p1,x1),
                                  dot(p2,x2), dot(p3,x3) ) );
  }

  void main() {
    float speed = mix(0.45, 1.45, uEnergy);
    float n1 = snoise(position * 1.45 + vec3(uTime * speed * 0.45, uTime * speed * 0.3, 0.0));
    float n2 = snoise(position * 2.8 - vec3(0.0, uTime * speed * 0.55, uTime * speed * 0.35)) * 0.5;
    float noise = n1 + n2;

    // Harmonic ripple wave during streaming
    float wave = sin(position.y * 8.0 - uTime * 6.5) * 0.045 * uRipple;
    float displacement = noise * (0.08 + uEnergy * 0.11) + wave;

    vec3 displaced = position + normal * displacement;
    vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);

    vNormal = normalize(normalMatrix * normal);
    vViewPosition = -mvPosition.xyz;
    vWorldPos = displaced;
    vNoise = noise;

    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const coreFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uEnergy;
  uniform float uRipple;
  uniform float uAurora;
  uniform vec3 uColorPrimary;
  uniform vec3 uColorSecondary;
  uniform vec3 uColorAccent;

  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec3 vWorldPos;
  varying float vNoise;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPosition);

    // Fresnel edge luminescence
    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.35);

    // Flowing cosmic bands
    float band = sin(vWorldPos.y * 3.5 + vNoise * 2.8 - uTime * (1.1 + uEnergy * 1.6)) * 0.5 + 0.5;
    float coreMask = smoothstep(-0.6, 0.9, vNoise);

    vec3 deepBase = mix(vec3(0.05, 0.03, 0.14), vec3(0.16, 0.22, 0.48), uAurora);
    vec3 midColor = mix(uColorPrimary, uColorSecondary, band);
    vec3 color = mix(deepBase, midColor, 0.52 + coreMask * 0.42);

    // Gold / cyan energetic veins along high crests
    float vein = smoothstep(0.45, 0.92, vNoise + uRipple * 0.22);
    color = mix(color, uColorAccent, vein * (0.35 + uEnergy * 0.45));

    // Rim lighting
    vec3 rimColor = mix(uColorSecondary, uColorAccent, 0.25 + uRipple * 0.45);
    color += rimColor * fresnel * (1.25 + uEnergy * 0.85);

    // Subtle specular sheen
    vec3 lightDir = normalize(vec3(0.6, 0.8, 0.9));
    vec3 halfVec = normalize(lightDir + viewDir);
    float spec = pow(max(dot(normal, halfVec), 0.0), 36.0);
    color += vec3(0.95, 0.98, 1.0) * spec * 0.45;

    float alpha = mix(0.92, 0.98, fresnel);
    gl_FragColor = vec4(color, alpha);
  }
`;

export const auraVertexShader = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPosition;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewPosition = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const auraFragmentShader = /* glsl */ `
  uniform vec3 uGlowColor;
  uniform float uIntensity;

  varying vec3 vNormal;
  varying vec3 vViewPosition;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPosition);
    float rim = pow(0.68 - dot(normal, viewDir), 3.2);
    float alpha = clamp(rim, 0.0, 1.0) * uIntensity;
    gl_FragColor = vec4(uGlowColor, alpha);
  }
`;

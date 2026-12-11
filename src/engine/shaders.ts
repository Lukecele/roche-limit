// Custom GLSL shaders & PixiJS v8 Filter effects:
// 1. Gravitational Well & Roche Limit ring shader (pulsing tidal ripples)
// 2. Full-screen Shockwave Distortion Filter on supersonic impacts
import { Filter, GlProgram, Mesh, Geometry, Shader } from 'pixi.js';

const DEFAULT_FILTER_VERT = `
in vec2 aPosition;
out vec2 vTextureCoord;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition( void ) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord( void ) {
  return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void) {
  gl_Position = filterVertexPosition();
  vTextureCoord = filterTextureCoord();
}
`;

const SHOCKWAVE_FRAG = `
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform vec4 uInputSize;
uniform vec2 uCenter;   // normalized UV (0..1)
uniform float uTime;    // 0..1 progress
uniform float uStrength;

void main(void) {
  vec2 uv = vTextureCoord;
  if (uStrength <= 0.001) {
    finalColor = texture(uTexture, uv);
    return;
  }
  vec2 aspect = vec2(uInputSize.x / max(uInputSize.y, 1.0), 1.0);
  vec2 dir = (uv - uCenter) * aspect;
  float dist = length(dir);
  float radius = uTime * 0.65;
  float width = 0.055;
  float diff = dist - radius;
  float wave = exp(-(diff * diff) / (width * width));
  vec2 offset = normalize(dir + vec2(0.0001)) * wave * uStrength * (1.0 - uTime) * 0.032 / aspect;
  // Subtle chromatic dispersion on shockwave front
  float r = texture(uTexture, uv - offset * 1.3).r;
  float g = texture(uTexture, uv - offset).g;
  float b = texture(uTexture, uv - offset * 0.7).b;
  vec4 base = vec4(r, g, b, 1.0);
  // Bright edge highlight
  base.rgb += vec3(1.0, 0.72, 0.38) * wave * uStrength * (1.0 - uTime) * 0.25;
  finalColor = base;
}
`;

export function createShockwaveFilter(): Filter {
  return new Filter({
    glProgram: GlProgram.from({
      vertex: DEFAULT_FILTER_VERT,
      fragment: SHOCKWAVE_FRAG,
      preferredVertexPrecision: 'highp',
      preferredFragmentPrecision: 'highp',
    }),
    resources: {
      shockUniforms: {
        uCenter: { value: new Float32Array([0.5, 0.5]), type: 'vec2<f32>' },
        uTime: { value: 0, type: 'f32' },
        uStrength: { value: 0, type: 'f32' },
      },
    },
  });
}

const GRAVITY_QUAD_VERT = `
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
  vUV = aUV;
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
}
`;

const GRAVITY_WELL_FRAG = `
in vec2 vUV;
out vec4 finalColor;
uniform float uTime;
uniform vec3 uWellColor;
uniform float uRocheRatio; // normalized radius where Roche tidal limit sits (0..1)

void main() {
  vec2 p = (vUV - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;

  // Inward-flowing gravitational wave rings
  float wave = sin(r * 22.0 + uTime * 3.8) * 0.5 + 0.5;
  float edgeFade = smoothstep(1.0, 0.28, r);
  float glow = pow(edgeFade, 1.8) * (0.14 + 0.16 * wave);

  // Crisp glowing Roche Limit tidal ring (inside this ring, objects break & slingshot peaks!)
  float rocheDist = abs(r - uRocheRatio);
  float rocheRing = smoothstep(0.028, 0.0, rocheDist) * 0.65;

  // Outer capture boundary
  float outerRing = smoothstep(0.018, 0.0, abs(r - 0.96)) * 0.28;

  vec3 col = uWellColor * (glow + outerRing) + vec3(1.0, 0.65, 0.25) * rocheRing;
  float alpha = clamp(glow + rocheRing + outerRing, 0.0, 0.9);
  finalColor = vec4(col * alpha, alpha);
}
`;

/** Create an animated GPU shader mesh representing a planet's Gravity Well & Roche Limit. */
export function createGravityWellMesh(radiusPx: number, colorRGB: [number, number, number], rocheRatio = 0.44): {
  mesh: Mesh<Geometry, Shader>;
  update: (timeSec: number) => void;
  destroy: () => void;
} {
  const geo = new Geometry({
    attributes: {
      aPosition: [-radiusPx, -radiusPx, radiusPx, -radiusPx, radiusPx, radiusPx, -radiusPx, radiusPx],
      aUV: [0, 0, 1, 0, 1, 1, 0, 1],
    },
    indexBuffer: [0, 1, 2, 0, 2, 3],
  });

  const glProgram = GlProgram.from({
    vertex: GRAVITY_QUAD_VERT,
    fragment: GRAVITY_WELL_FRAG,
    preferredVertexPrecision: 'highp',
    preferredFragmentPrecision: 'highp',
  });

  const shader = new Shader({
    glProgram,
    resources: {
      wellUniforms: {
        uTime: { value: 0, type: 'f32' },
        uWellColor: { value: new Float32Array(colorRGB), type: 'vec3<f32>' },
        uRocheRatio: { value: rocheRatio, type: 'f32' },
      },
    },
  });

  const mesh = new Mesh({ geometry: geo, shader });
  mesh.blendMode = 'add';
  return {
    mesh,
    update: (timeSec: number) => {
      shader.resources.wellUniforms.uniforms.uTime = timeSec;
    },
    destroy: () => {
      mesh.destroy({ children: true });
      geo.destroy();
    },
  };
}

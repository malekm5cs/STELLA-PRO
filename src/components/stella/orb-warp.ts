/**
 * The orb's living surface, drawn on the graphics chip. Phones use this in
 * place of the SVG filter: it stays sharp on dense screens and costs almost
 * nothing per frame, where the filter is redrawn on the processor.
 */
export type OrbWarp = {
  /** `strength` is the bend as a share of the orb's width; `phase` its drift angle. */
  draw: (cssWidth: number, strength: number, phase: number, now: number) => void;
  dispose: () => void;
};

const MAX_BACKING = 1200;
/** Let a size change settle before paying for a new backing store. */
const RESIZE_SETTLE_MS = 180;

const VERTEX = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAGMENT = `
precision highp float;
uniform sampler2D u_img;
uniform vec2 u_flow;
uniform float u_strength;
uniform float u_aspect;
varying vec2 v_uv;

vec2 hash(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(dot(hash(i), f), dot(hash(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
    mix(dot(hash(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)),
        dot(hash(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x),
    u.y);
}

void main() {
  // About three and a half slow swells across her, whatever her size.
  vec2 p = vec2(v_uv.x, v_uv.y / u_aspect) * 3.6 + u_flow;
  vec2 bend = vec2(noise(p), noise(p + vec2(37.2, 17.9)));
  vec2 uv = v_uv + bend * u_strength * vec2(0.6, 0.6 * u_aspect);
  vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  vec3 c = texture2D(u_img, uv).rgb * inside.x * inside.y;
  float g = dot(c, vec3(0.2126, 0.7152, 0.0722)) * 1.5;
  g = clamp((g - 0.5) * 1.08 + 0.5, 0.0, 1.0);
  gl_FragColor = vec4(vec3(g), 1.0);
}`;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

/** Returns null when the device cannot draw it; the caller keeps the SVG filter. */
export function createOrbWarp(canvas: HTMLCanvasElement, image: HTMLImageElement): OrbWarp | null {
  if (!image.naturalWidth || !image.naturalHeight) return null;
  const options: WebGLContextAttributes = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  };
  const gl2 = canvas.getContext("webgl2", options);
  const gl: WebGLRenderingContext | null = gl2 ?? canvas.getContext("webgl", options);
  if (!gl) return null;

  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "a_pos");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  // Smaller copies of the artwork keep its fine dots calm when she is small.
  // Older devices only allow those for power-of-two pictures, so redraw it as one.
  let source: TexImageSource = image;
  if (!gl2) {
    const square = document.createElement("canvas");
    square.width = 1024;
    square.height = 1024;
    const ctx = square.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(image, 0, 0, 1024, 1024);
    source = square;
  }
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
  try {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  } catch {
    return null;
  }
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const aspect = image.naturalWidth / image.naturalHeight;
  gl.uniform1i(gl.getUniformLocation(program, "u_img"), 0);
  gl.uniform1f(gl.getUniformLocation(program, "u_aspect"), aspect);
  const flow = gl.getUniformLocation(program, "u_flow");
  const strengthAt = gl.getUniformLocation(program, "u_strength");

  let wanted = 0;
  let wantedSince = 0;

  return {
    draw(cssWidth, strength, phase, now) {
      const density = Math.min(window.devicePixelRatio || 1, 3);
      const target = Math.max(32, Math.min(MAX_BACKING, Math.round(cssWidth * density)));
      if (target !== wanted) {
        wanted = target;
        wantedSince = now;
      }
      if (canvas.width !== wanted && (canvas.width <= 300 || now - wantedSince > RESIZE_SETTLE_MS)) {
        canvas.width = wanted;
        canvas.height = Math.round(wanted / aspect);
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
      // The same looping drift as the filter, measured in swells.
      gl.uniform2f(
        flow,
        (Math.cos(phase) * 38 + Math.sin(phase * 0.37) * 12) / 154,
        (Math.sin(phase) * 38 + Math.cos(phase * 0.53) * 12) / 154,
      );
      gl.uniform1f(strengthAt, strength);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

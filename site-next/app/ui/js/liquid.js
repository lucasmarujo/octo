import { hexToRgb } from './accent.js';

export const MAX_BOXES = 12;
const SHRINK = 2;
const FRAME_MS = 30;
const LONGEST_FRAME_MS = 100;
const DRIFT = 0.00025;
const START_AT = 40;
const DIMMED = 0.35;
const CHANNEL_MAX = 255;
const NAMES = ['size', 'drift', 'time', 'force', 'lens', 'unit', 'accent', 'ground', 'light', 'box', 'power'];

const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';
const FRAGMENT = `precision highp float;
#define MOST ${MAX_BOXES}
uniform vec2 size, drift; uniform float time, force, lens, unit, light; uniform vec3 accent, ground;
uniform vec4 box[MOST]; uniform float power[MOST];
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  vec2 spot = gl_FragCoord.xy;
  float inner = 0.0, shine = 0.0, shade = 0.0;
  for (int i = 0; i < MOST; i++) {
    if (power[i] <= 0.0) continue;
    vec2 at = gl_FragCoord.xy - box[i].xy, half_ = box[i].zw;
    float round_ = min(56.0 * unit, min(half_.x, half_.y));
    vec2 q = abs(at) - half_ + round_;
    float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - round_;
    if (edge > 0.5) { shade = max(shade, exp(-edge / max(70.0 * unit, 5.0)) * power[i]); continue; }
    float cover = clamp(0.5 - edge, 0.0, 1.0) * power[i];
    float bezel = min(clamp(90.0 * unit, 9.0, 24.0), min(half_.x, half_.y));
    vec2 out_ = sign(at) * (q.x > 0.0 && q.y > 0.0 ? normalize(q) : (q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0)));
    float slope = 1.0 - clamp(-edge / bezel, 0.0, 1.0);
    float curve = 1.0 - sqrt(max(0.0, 1.0 - slope * slope));
    spot -= out_ * curve * size.y * 0.42 * lens * cover;
    float facing = dot(out_, normalize(vec2(-0.7, 0.75)));
    inner = cover; shine = curve * (0.3 + 0.7 * facing * facing) * cover;
  }
  vec2 p = (spot - 0.5 * size) / size.y * 2.1 + drift;
  float t = time * 0.16;
  for (float i = 1.0; i < 5.0; i++) {
    p.x += 0.62 / i * sin(i * 1.35 * p.y + t * 1.1 + i * 1.7);
    p.y += 0.54 / i * cos(i * 1.2 * p.x - t * 0.9 + i * 2.3);
  }
  float wave = 0.5 + 0.5 * sin(p.x * 1.1 + p.y * 0.9);
  float fold = 0.5 + 0.5 * sin(p.y * 1.5 - p.x * 0.6 + t);
  float glow = smoothstep(0.35, 1.0, wave) * (0.35 + 0.65 * fold);
  float back = 0.10 * smoothstep(0.4, 1.0, 1.0 - wave) * fold;
  vec3 dark = ground + accent * 0.008 + accent * (0.30 * glow + back) * force + (accent * 0.36 + 0.05) * pow(glow, 4.0) * 0.45 * force;
  dark *= 1.0 - 0.3 * shade;
  dark = mix(dark, dark * 0.86 + 0.024 + accent * 0.010, inner);
  dark += (dark * 0.9 + 0.09 + accent * 0.06) * shine * min(lens, 1.4);
  vec3 pale = mix(ground, accent, clamp((0.42 * glow + back) * force, 0.0, 0.8));
  pale *= 1.0 - 0.07 * shade;
  pale = mix(pale, pale * 0.45 + 0.55, inner * 0.7);
  pale = mix(pale, accent * 0.35 + 0.35, shine * 0.45 * min(lens, 1.4));
  gl_FragColor = vec4(mix(dark, pale, light) + (hash(gl_FragCoord.xy + fract(time)) - 0.5) / 160.0, 1.0);
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

const channels = (hex) => hexToRgb(hex).map((channel) => channel / CHANNEL_MAX);

export class Liquid {
  constructor(canvas, scene) {
    this.canvas = canvas;
    this.scene = scene;
    this.calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.boxes = new Float32Array(MAX_BOXES * 4);
    this.powers = new Float32Array(MAX_BOXES);
    this.time = START_AT;
    this.last = 0;
    this.seen = '';
    this.frame = 0;
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.at = null;
    });
    canvas.addEventListener('webglcontextrestored', () => this.build());
    this.gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    this.build();
  }

  build() {
    const { gl } = this;
    this.at = null;
    this.seen = '';
    if (!gl) return;
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
    gl.bindAttribLocation(program, 0, 'p');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.at = Object.fromEntries(NAMES.map((name) => [name, gl.getUniformLocation(program, name)]));
  }

  works() {
    return this.at !== null;
  }

  start() {
    if (this.frame) return;
    const step = (now) => {
      this.frame = requestAnimationFrame(step);
      this.paint(now);
    };
    this.frame = requestAnimationFrame(step);
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  paint(now) {
    if (!this.at) return;
    const { camera, room, look, colors, folders, space } = this.scene();
    if (!room.w || !room.h) return;
    const still = this.calm.matches || look.pace === 0;
    const seen = JSON.stringify([camera.x, camera.y, camera.z, room, look, colors, space && space.key, folders.map((folder) => [folder.x, folder.y, folder.w, folder.h])]);
    if (seen === this.seen && (still || now - this.last < FRAME_MS)) return;
    this.seen = seen;
    if (!still) this.time += (Math.min(LONGEST_FRAME_MS, now - this.last) / 1000) * look.pace;
    this.last = now;
    this.draw(camera, room, look, colors, folders, space);
  }

  draw(camera, room, look, colors, folders, space) {
    const { gl, at, canvas, boxes, powers } = this;
    const [w, h] = [Math.ceil(room.w / SHRINK), Math.ceil(room.h / SHRINK)];
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    const rate = w / room.w;
    powers.fill(0);
    folders.slice(0, MAX_BOXES).forEach((folder, index) => {
      const wide = (folder.w * camera.z * rate) / 2;
      const high = (folder.h * camera.z * rate) / 2;
      boxes.set([(folder.x * camera.z + camera.x) * rate + wide, h - (folder.y * camera.z + camera.y) * rate - high, wide, high], index * 4);
      powers[index] = space && space !== folder ? DIMMED : 1;
    });
    gl.uniform2f(at.size, w, h);
    gl.uniform2f(at.drift, -camera.x * DRIFT, camera.y * DRIFT);
    gl.uniform4fv(at.box, boxes);
    gl.uniform1fv(at.power, powers);
    gl.uniform3fv(at.accent, channels(colors.accent));
    gl.uniform3fv(at.ground, channels(colors.ground));
    gl.uniform1f(at.light, colors.light ? 1 : 0);
    gl.uniform1f(at.lens, look.lens);
    gl.uniform1f(at.unit, camera.z * rate);
    gl.uniform1f(at.time, this.time);
    gl.uniform1f(at.force, look.force);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

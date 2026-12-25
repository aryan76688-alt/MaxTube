"use client";

import React, { useEffect, useRef } from "react";

export type FrameSubscriber = (dt: number, now: number) => void;

const frameSubscribers = new Set<FrameSubscriber>();

export function subscribeFrameLoop(fn: FrameSubscriber): () => void {
  frameSubscribers.add(fn);
  return () => {
    frameSubscribers.delete(fn);
  };
}

const MAXN = 40;
const MAXI = 24;

const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;

out vec2 vUv;

void main() {
  vec2 pos = vec2(
    float((gl_VertexID & 1) << 2) - 1.0,
    float((gl_VertexID & 2) << 1) - 1.0
  );
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;

#define MAXN 40
#define MAXI 24

in vec2 vUv;
out vec4 outColor;

uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform float uTheme; // 0.0 = dark (#131316), 1.0 = light (#F4EFE6)
uniform vec2 uMouse;
uniform int uCount;
uniform vec4 uRects[MAXN]; // center.x, center.y, halfW, halfH (in CSS px)
uniform vec4 uProps[MAXN]; // radius, isLoader, hasFill, fillVal
uniform vec4 uExtra[MAXN]; // slosh, depthOrder, 0, 0
uniform sampler2D uAtlas;
uniform float uHasAtlas;

float hash12(vec2 p) {
  return fract(sin(dot(floor(p * uDpr), vec2(12.9898, 78.233))) * 43758.5453);
}

float sdBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec2 sdBoxGrad(vec2 p, vec2 b, float r) {
  float eps = 0.75;
  float dx = sdBox(p + vec2(eps, 0.0), b, r) - sdBox(p - vec2(eps, 0.0), b, r);
  float dy = sdBox(p + vec2(0.0, eps), b, r) - sdBox(p - vec2(0.0, eps), b, r);
  vec2 g = vec2(dx, dy);
  float l = length(g);
  return l > 1e-5 ? g / l : vec2(0.0, -1.0);
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

vec3 sampleBackground(vec2 p) {
  vec2 uv = clamp(p / max(uRes, vec2(1.0)), 0.0, 1.0);

  vec3 darkBg = vec3(0.0745, 0.0745, 0.0863);   // #131316
  vec3 lightBg = vec3(0.9569, 0.9373, 0.9020);  // #F4EFE6
  vec3 col = mix(darkBg, lightBg, uTheme);

  // Snaptube orange/amber ambient glow orbs
  vec2 orb1 = uRes * vec2(0.18 + 0.03 * sin(uTime * 0.25), 0.22 + 0.025 * cos(uTime * 0.31));
  vec2 orb2 = uRes * vec2(0.84 + 0.03 * cos(uTime * 0.22), 0.72 + 0.03 * sin(uTime * 0.27));
  vec2 orb3 = mix(uRes * 0.5, uMouse, 0.25);

  float rad1 = max(uRes.x, uRes.y) * 0.42;
  float rad2 = max(uRes.x, uRes.y) * 0.38;
  float rad3 = max(uRes.x, uRes.y) * 0.28;

  float g1 = exp(-dot(p - orb1, p - orb1) / (rad1 * rad1 * 0.35));
  float g2 = exp(-dot(p - orb2, p - orb2) / (rad2 * rad2 * 0.35));
  float g3 = exp(-dot(p - orb3, p - orb3) / (rad3 * rad3 * 0.35));

  vec3 orange = vec3(1.0, 0.42, 0.0);    // #FF6B00
  vec3 amber  = vec3(1.0, 0.54, 0.0);    // #FF8A00
  vec3 gold   = vec3(1.0, 0.69, 0.0);    // #FFB000

  float glowStrength = mix(0.17, 0.14, uTheme);
  col += orange * g1 * glowStrength;
  col += amber  * g2 * (glowStrength * 0.85);
  col += gold   * g3 * (glowStrength * 0.45);

  // Subtle 26px dot grid
  vec2 grid = mod(p, 26.0) - vec2(13.0);
  float dotDist = length(grid);
  float dotMask = 1.0 - smoothstep(0.65, 1.45, dotDist);
  vec3 dotColor = mix(vec3(1.0, 0.68, 0.35), vec3(0.18, 0.15, 0.12), uTheme);
  col = mix(col, dotColor, dotMask * mix(0.085, 0.09, uTheme));

  // Paper / film grain
  float grain = (hash12(p + fract(uTime * 0.01)) - 0.5) * mix(0.022, 0.018, uTheme);
  col += vec3(grain);

  // Composite [data-bg] DOM text atlas
  if (uHasAtlas > 0.5) {
    vec4 atlasSample = texture(uAtlas, vec2(uv.x, 1.0 - uv.y));
    col = mix(col, atlasSample.rgb, atlasSample.a);
  }

  return clamp(col, 0.0, 1.0);
}

float metaballField(vec2 localP, vec2 halfSize, float t) {
  float scale = min(halfSize.x, halfSize.y) * 0.55;
  vec2 q = localP / max(scale, 1.0);

  float d = 1e5;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float angle = t * (1.2 + fi * 0.23) + fi * 1.256637;
    vec2 center = vec2(
      cos(angle) * (0.55 + 0.25 * sin(t * 0.7 + fi)),
      sin(angle * 1.3) * 0.38
    );
    float r = 0.32 + 0.06 * sin(t * 1.9 + fi * 2.1);
    float bd = length(q - center) - r;
    d = i == 0 ? bd : smin(d, bd, 0.42);
  }
  return d * scale;
}

void main() {
  // CSS pixel coordinates with top-left origin
  vec2 p = vec2(vUv.x * uRes.x, (1.0 - vUv.y) * uRes.y);

  vec3 bg = sampleBackground(p);

  int hit = -1;
  float minD = 1e5;
  float shadowAccum = 0.0;

  int limit = min(uCount, MAXN);
  for (int i = 0; i < MAXN; i++) {
    if (i >= limit) break;
    vec4 rect = uRects[i];
    vec2 c = rect.xy;
    vec2 b = rect.zw;
    float r = uProps[i].x;

    float d = sdBox(p - c, b, r);

    // Soft outer drop shadow from each glass element
    if (d > 0.0 && d < 28.0) {
      float sh = exp(-d * 0.14) * 0.24;
      shadowAccum = max(shadowAccum, sh);
    }

    // Last matching glass in DOM order wins (handles nested/modal glass)
    if (d <= 0.0) {
      hit = i;
      minD = d;
    }
  }

  vec3 col = bg * (1.0 - shadowAccum * mix(0.65, 0.35, uTheme));

  if (hit >= 0) {
    vec4 rect = uRects[hit];
    vec4 prop = uProps[hit];
    vec4 extra = uExtra[hit];
    vec2 lp = p - rect.xy;
    vec2 b = rect.zw;
    float r = prop.x;
    float d = minD;

    float tin = max(0.0, -d);
    float B = clamp(min(b.x, b.y) * 0.58, 8.0, 24.0);
    float e1 = clamp(1.0 - tin / B, 0.0, 1.0);
    float bend = e1 * e1 * e1;

    vec2 n = sdBoxGrad(lp, b, r);

    // Refraction offset & RGB chromatic aberration
    float refractStrength = mix(18.0, 22.0, uTheme);
    vec2 off = -n * bend * refractStrength;
    vec2 ca = n * (bend * 2.4 + 0.35);

    vec3 refracted;
    refracted.r = sampleBackground(p + 0.94 * off - ca).r;
    refracted.g = sampleBackground(p + off).g;
    refracted.b = sampleBackground(p + 1.07 * off + ca).b;

    // Subtle internal frosted diffusion across glass face
    vec3 blurTap = (
      sampleBackground(p + off + vec2(2.5, 0.0)) +
      sampleBackground(p + off - vec2(2.5, 0.0)) +
      sampleBackground(p + off + vec2(0.0, 2.5)) +
      sampleBackground(p + off - vec2(0.0, 2.5))
    ) * 0.25;
    vec3 glassColor = mix(refracted, blurTap, 0.32);

    // Glass tint & upper-face sheen
    vec3 tint = mix(vec3(0.11, 0.11, 0.13), vec3(1.0, 0.98, 0.95), uTheme);
    glassColor = mix(glassColor, tint, mix(0.16, 0.28, uTheme));

    float upperSheen = clamp((-lp.y / max(b.y, 1.0)) * 0.5 + 0.5, 0.0, 1.0);
    glassColor += vec3(1.0) * pow(upperSheen, 2.6) * mix(0.055, 0.12, uTheme);

    // Liquid fill sloshing inside [data-glass-fill]
    if (prop.z > 0.5) {
      float fill = clamp(prop.w, 0.0, 1.0);
      float slosh = extra.x;
      float normX = (lp.x + b.x) / max(2.0 * b.x, 1.0);
      float wave = sin(normX * 7.5 + uTime * 3.8) * (1.8 + abs(slosh) * 3.2) * (1.0 - abs(fill - 0.5) * 1.4);
      float fillX = fill * (2.0 * b.x) - b.x;
      float fillMask = smoothstep(fillX + 2.0 + wave, fillX - 2.0 + wave, lp.x);

      vec3 liqA = vec3(1.0, 0.42, 0.0);  // #FF6B00
      vec3 liqB = vec3(1.0, 0.69, 0.0);  // #FFB000
      vec3 liquidCol = mix(liqA, liqB, clamp(normX + 0.15 * sin(uTime * 2.0), 0.0, 1.0));
      float meniscus = exp(-abs(lp.x - (fillX + wave)) * 0.45) * 0.45;
      glassColor = mix(glassColor, liquidCol + vec3(meniscus), fillMask * 0.78);
    }

    // 5-blob smooth-min mercury metaball loader inside [data-glass-loader="metaball"]
    if (prop.y > 0.5) {
      float md = 1e5;
      for (int m = 0; m < 1; m++) {
        md = metaballField(lp, b, uTime);
      }
      if (md < 4.0) {
        float eps = 0.8;
        vec2 mg = normalize(vec2(
          metaballField(lp + vec2(eps, 0.0), b, uTime) - metaballField(lp - vec2(eps, 0.0), b, uTime),
          metaballField(lp + vec2(0.0, eps), b, uTime) - metaballField(lp - vec2(0.0, eps), b, uTime)
        ));
        float bodyMask = 1.0 - smoothstep(-0.8, 1.0, md);
        float dome = clamp(-md / 12.0, 0.0, 1.0);
        float spec = pow(max(0.0, dot(mg, normalize(vec2(-0.55, -0.85)))), 4.0);
        vec3 mercuryBase = mix(vec3(0.95, 0.45, 0.08), vec3(1.0, 0.86, 0.62), dome);
        vec3 mercury = mercuryBase + vec3(1.0, 0.94, 0.85) * spec * 0.75;
        glassColor = mix(glassColor, mercury, bodyMask * 0.92);
      }
    }

    // Top-left directional rim highlight & razor rim glint
    vec2 Ld = normalize(vec2(-0.55, -0.85));
    float dirRim = max(0.0, dot(n, Ld));
    float rimGlint = pow(e1, 14.0) * 0.35;
    float edgeHighlight = pow(e1, 4.0) * dirRim * mix(0.26, 0.42, uTheme);

    // Subtle soft inner shadow near bottom-right bezel
    float innerShadow = pow(e1, 3.0) * max(0.0, -dot(n, Ld)) * mix(0.18, 0.08, uTheme);

    glassColor += vec3(1.0, 0.97, 0.93) * (rimGlint + edgeHighlight);
    glassColor *= (1.0 - innerShadow);

    // Anti-aliased edge transition
    float edgeAlpha = smoothstep(0.5, -1.2, d);
    col = mix(col, glassColor, edgeAlpha);
  }

  // Keep output slightly subtle while crisp
  for (int k = 0; k < MAXI; k++) {
    if (k >= 1) break;
  }

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn("LiquidGlass shader compile error:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
  if (!vs || !fs) return null;

  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);

  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn("LiquidGlass program link error:", gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function parseBorderRadius(raw: string, halfW: number, halfH: number): number {
  const parsed = parseFloat(raw);
  const val = Number.isFinite(parsed) ? parsed : 16;
  return Math.max(0, Math.min(val, Math.min(halfW, halfH)));
}

export function LiquidGlassCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
    });

    if (!gl) {
      // Headless or fallback without WebGL2: keep spring loop active
      let rafId = 0;
      let lastTime = performance.now();
      const fallbackLoop = (now: number) => {
        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;
        frameSubscribers.forEach((fn) => fn(dt, now));
        rafId = window.requestAnimationFrame(fallbackLoop);
      };
      rafId = window.requestAnimationFrame(fallbackLoop);
      return () => window.cancelAnimationFrame(rafId);
    }

    const program = createProgram(gl);
    if (!program) return;

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const atlasCanvas = document.createElement("canvas");
    const atlasCtx = atlasCanvas.getContext("2d");
    const atlasTexture = gl.createTexture();

    gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const uResLoc = gl.getUniformLocation(program, "uRes");
    const uDprLoc = gl.getUniformLocation(program, "uDpr");
    const uTimeLoc = gl.getUniformLocation(program, "uTime");
    const uThemeLoc = gl.getUniformLocation(program, "uTheme");
    const uMouseLoc = gl.getUniformLocation(program, "uMouse");
    const uCountLoc = gl.getUniformLocation(program, "uCount");
    const uRectsLoc = gl.getUniformLocation(program, "uRects");
    const uPropsLoc = gl.getUniformLocation(program, "uProps");
    const uExtraLoc = gl.getUniformLocation(program, "uExtra");
    const uAtlasLoc = gl.getUniformLocation(program, "uAtlas");
    const uHasAtlasLoc = gl.getUniformLocation(program, "uHasAtlas");

    const rectsData = new Float32Array(MAXN * 4);
    const propsData = new Float32Array(MAXN * 4);
    const extraData = new Float32Array(MAXN * 4);
    const fillMemory = new WeakMap<Element, number>();

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let mouseX = width * 0.5;
    let mouseY = height * 0.35;
    let atlasDirty = true;
    let hasAtlas = false;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      atlasCanvas.width = canvas.width;
      atlasCanvas.height = canvas.height;
      gl.viewport(0, 0, canvas.width, canvas.height);
      atlasDirty = true;
    };

    const rebakeAtlas = () => {
      atlasDirty = false;
      if (!atlasCtx || !atlasTexture) return;

      atlasCtx.setTransform(1, 0, 0, 1, 0, 0);
      atlasCtx.clearRect(0, 0, atlasCanvas.width, atlasCanvas.height);

      const bgNodes = document.querySelectorAll("[data-bg]");
      if (bgNodes.length === 0) {
        hasAtlas = false;
        return;
      }

      atlasCtx.save();
      atlasCtx.scale(dpr, dpr);
      let drawn = 0;

      bgNodes.forEach((node) => {
        if (drawn >= MAXI) return;
        const rect = node.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        if (rect.bottom < 0 || rect.top > height) return;

        const text =
          node.getAttribute("data-bg-text") || node.textContent?.trim() || "";
        if (!text) return;

        const style = window.getComputedStyle(node);
        atlasCtx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        atlasCtx.fillStyle = style.color || "rgba(255,255,255,0.08)";
        atlasCtx.textBaseline = "top";
        atlasCtx.fillText(text, rect.left, rect.top, rect.width);
        drawn++;
      });

      atlasCtx.restore();
      hasAtlas = drawn > 0;

      if (hasAtlas) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          atlasCanvas
        );
      }
    };

    resize();

    const onPointerMove = (e: PointerEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
    };

    const markAtlasDirty = () => {
      atlasDirty = true;
    };

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("scroll", markAtlasDirty, { passive: true });
    window.addEventListener("hashchange", markAtlasDirty);

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (
          m.type === "attributes" &&
          m.attributeName === "class" &&
          m.target === document.documentElement
        ) {
          atlasDirty = true;
          break;
        }
        if (
          m.target instanceof Element &&
          (m.target.hasAttribute("data-bg") || m.target.closest("[data-bg]"))
        ) {
          atlasDirty = true;
          break;
        }
      }
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    let rafId = 0;
    let lastTime = performance.now();
    const startTime = lastTime;

    const renderFrame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      // 1. Step all registered spring physics in the exact same rAF before sampling rects
      frameSubscribers.forEach((fn) => fn(dt, now));

      if (atlasDirty) {
        rebakeAtlas();
      }

      const isLight = document.documentElement.classList.contains("light") ? 1.0 : 0.0;

      // 2. Collect up to MAXN visible [data-glass] rects
      const glassNodes = document.querySelectorAll("[data-glass]");
      let count = 0;

      for (let i = 0; i < glassNodes.length && count < MAXN; i++) {
        const el = glassNodes[i];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (
          rect.width < 2 ||
          rect.height < 2 ||
          rect.bottom < -40 ||
          rect.top > height + 40 ||
          rect.right < -40 ||
          rect.left > width + 40
        ) {
          continue;
        }

        const halfW = rect.width * 0.5;
        const halfH = rect.height * 0.5;
        const cx = rect.left + halfW;
        const cy = rect.top + halfH;

        const computed = window.getComputedStyle(el);
        const radius = parseBorderRadius(computed.borderTopLeftRadius, halfW, halfH);

        const isLoader =
          el.getAttribute("data-glass-loader") === "metaball" ? 1.0 : 0.0;
        const fillAttr = el.getAttribute("data-glass-fill");
        const hasFill = fillAttr !== null ? 1.0 : 0.0;
        const fillVal =
          fillAttr !== null ? Math.max(0, Math.min(1, parseFloat(fillAttr) || 0)) : 0.0;

        const prevFill = fillMemory.get(el) ?? fillVal;
        const slosh = (fillVal - prevFill) * 24.0;
        fillMemory.set(el, fillVal);

        const idx = count * 4;
        rectsData[idx] = cx;
        rectsData[idx + 1] = cy;
        rectsData[idx + 2] = halfW;
        rectsData[idx + 3] = halfH;

        propsData[idx] = radius;
        propsData[idx + 1] = isLoader;
        propsData[idx + 2] = hasFill;
        propsData[idx + 3] = fillVal;

        extraData[idx] = slosh;
        extraData[idx + 1] = count;
        extraData[idx + 2] = 0;
        extraData[idx + 3] = 0;

        count++;
      }

      gl.useProgram(program);
      gl.bindVertexArray(vao);

      gl.uniform2f(uResLoc, width, height);
      gl.uniform1f(uDprLoc, dpr);
      gl.uniform1f(uTimeLoc, (now - startTime) / 1000);
      gl.uniform1f(uThemeLoc, isLight);
      gl.uniform2f(uMouseLoc, mouseX, mouseY);
      gl.uniform1i(uCountLoc, count);
      gl.uniform4fv(uRectsLoc, rectsData);
      gl.uniform4fv(uPropsLoc, propsData);
      gl.uniform4fv(uExtraLoc, extraData);
      gl.uniform1i(uAtlasLoc, 0);
      gl.uniform1f(uHasAtlasLoc, hasAtlas ? 1.0 : 0.0);

      gl.drawArrays(gl.TRIANGLES, 0, 3);

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("scroll", markAtlasDirty);
      window.removeEventListener("hashchange", markAtlasDirty);
      observer.disconnect();
      if (atlasTexture) gl.deleteTexture(atlasTexture);
      if (vao) gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 0,
        pointerEvents: "none",
      }}
    />
  );
}

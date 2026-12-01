/**
 * The forms the particles take (see components/orb-scene.tsx): one GLSL function, shared by the draw
 * and the simulation, that says where each particle sits in a given form. Units are the subject's
 * radius, y up. Every form is something an AI engineer builds or trains:
 *
 *  0 inflow        tokens streaming into the logo's dot
 *  1 attention     tokens on a line, arcs between the ones that attend to each other
 *  2 network       a feed-forward network, signals crossing it layer by layer
 *  3 agents        an orchestrator, its agents, and each agent's tools
 *  4 retrieval     pages whose highlighted lines feed an answer
 *  5 transactions  a lattice of 7,200 cells with nine (0.13%) flagged
 *  6 convolution   feature maps shrinking layer by layer, a kernel scanning each
 *  7 landscape     a loss surface and the path descending it
 *  8 embeddings    clusters in vector space, a query hopping between them
 *  9 bridge        two hubs and the links between them
 *
 * A particle's seed decides its part: a node, a strand (an edge of the graph, drawn by many particles
 * in a row), or a spark leaving the form. `pulse` is 1 where a signal is passing.
 */
export const SHAPE = { inflow: 0, attention: 1, network: 2, agents: 3, retrieval: 4, transactions: 5, convolution: 6, landscape: 7, embeddings: 8, bridge: 9 } as const;

export const shapes = /* glsl */ `
#define TAU 6.2831853
float h1(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
vec3 rotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
vec3 ball(vec3 dir, float k, float r) { return dir * pow(k, 0.34) * r; }
// A signal at head travelling along u, with a short tail behind it.
float comet(float u, float head, float tail) { float d = head - u; return d < 0.0 ? 0.0 : exp(-d / tail); }
vec3 hashDir(float n) { float z = h1(n) * 2.0 - 1.0, a = h1(n + 0.37) * TAU, s = sqrt(1.0 - z * z); return vec3(cos(a) * s, z, sin(a) * s); }

float layerSize(float l) { return l < 0.5 ? 7.0 : l < 1.5 ? 10.0 : l < 2.5 ? 12.0 : l < 3.5 ? 9.0 : 5.0; }
vec3 layerNode(float l, float i) {
  float n = layerSize(l), a = TAU * (i + 0.5) / n + l * 0.45, r = 0.2 + 0.045 * n;
  return vec3(-1.1 + l * 0.55, cos(a) * r, sin(a) * r);
}
vec3 agentAt(float k, float t) { float a = TAU * k / 6.0 + t * 0.14; return vec3(cos(a) * 0.98, 0.3 * sin(k * 2.4) + 0.05 * sin(t * 0.6 + k), sin(a) * 0.98); }
float mapCells(float l) { return l < 0.5 ? 14.0 : l < 1.5 ? 11.0 : l < 2.5 ? 8.0 : l < 3.5 ? 5.0 : 3.0; }
float mapHalf(float l) { return l < 0.5 ? 0.68 : l < 1.5 ? 0.54 : l < 2.5 ? 0.4 : l < 3.5 ? 0.27 : 0.16; }
vec2 kernelAt(float l, float t) { float n = mapCells(l), s = floor(t * 2.2); return vec2(mod(s, n), mod(floor(s / n), n)); }
vec3 mapCell(float l, vec2 c) { float n = mapCells(l), h = mapHalf(l); return vec3(-1.15 + l * 0.58, ((c.y + 0.5) / n * 2.0 - 1.0) * h, ((c.x + 0.5) / n * 2.0 - 1.0) * h); }
float loss(vec2 p) { return 0.24 * sin(2.3 * p.x + 0.6) * cos(2.1 * p.y) + 0.12 * sin(4.1 * p.x + 1.3 * p.y) + 0.26 * dot(p, p) - 0.42; }
vec2 descent(float s) { float k = 1.0 - s; return vec2(mix(-0.32, 1.12, k) + 0.3 * sin(s * 8.0) * k, mix(0.02, -1.0, k) + 0.22 * cos(s * 8.0) * k); }
vec3 clusterAt(float k) { float a = TAU * k / 7.0; return k < 0.5 ? vec3(0.05, 0.02, 0.0) : vec3(cos(a) * 0.95, sin(a * 2.0 + 0.6) * 0.42, sin(a) * 0.95); }

vec3 formOf(float id, vec3 dir, vec4 seed, float t, out float alpha, out float size, out float pulse) {
  float role = seed.x, pick = seed.y, u = seed.z, j = seed.w;
  vec3 p = vec3(0.0);
  alpha = 0.6; size = 1.6; pulse = 0.0;

  if (id < 0.5) { // inflow
    float go = fract(role + t * mix(0.010, 0.022, j));
    float r = 1.12 + 19.0 * pow(1.0 - go, 1.7);
    float arm = floor(pick * 5.0) / 5.0 * TAU;
    float a = arm + (u - 0.5) * mix(0.5, 1.9, dir.x * 0.5 + 0.5) - log(r) * 1.35 + t * 0.03;
    p = vec3(cos(a) * r, sin(a) * r * mix(1.0, 0.74, smoothstep(1.0, 4.0, r)), dir.z * 0.4); // round at the dot, wide at the edges
    alpha = smoothstep(0.0, 0.2, go) * mix(0.16, 0.7, go * go) * (0.5 + 0.5 * dir.y);
    size = mix(0.9, 2.6, u * u * u);
    pulse = step(0.955, j);

  } else if (id < 1.5) { // attention
    const float N = 24.0;
    if (role < 0.13) {
      float i = floor(pick * N), beat = exp(-fract(t * 0.16 + h1(i)) * 5.0);
      p = vec3((i / (N - 1.0) * 2.0 - 1.0) * 1.75, 0.0, 0.0) + ball(dir, u, 0.013 + 0.017 * h1(i + 0.5) + 0.01 * beat);
      alpha = 0.95; size = 2.0; pulse = beat * step(0.35, j);
    } else {
      // Two candidate arcs; the longer one wins, so long arcs get enough particles to read as lines.
      float e1 = floor(pick * 88.0), e2 = floor(fract(pick * 88.0) * 88.0);
      float s1 = 1.0 + floor(pow(h1(e1), 0.9) * 16.0), s2 = 1.0 + floor(pow(h1(e2), 0.9) * 16.0);
      float e = s1 > s2 ? e1 : e2, span = max(s1, s2), i = floor(h1(e + 7.7) * (N - span));
      float xa = (i / (N - 1.0) * 2.0 - 1.0) * 1.75, xb = ((i + span) / (N - 1.0) * 2.0 - 1.0) * 1.75, R = (xb - xa) * 0.5;
      float phi = (h1(e + 3.1) - 0.5) * 1.5, th = u * 3.14159, w = h1(e + 5.0);
      p = vec3((xa + xb) * 0.5 - cos(th) * R, sin(th) * R * 0.62 * cos(phi), sin(th) * R * 0.62 * sin(phi));
      p += dir * (0.0008 + 0.005 * w * j * j * j);
      alpha = mix(0.14, 0.75, w * w); size = mix(1.1, 2.3, w);
      float go = h1(e + 1.3) > 0.5 ? u : 1.0 - u;
      pulse = comet(go, fract(t * mix(0.07, 0.16, h1(e + 9.0)) + h1(e + 2.0)) * 1.25, 0.05);
    }

  } else if (id < 2.5) { // network
    float head = fract(t * 0.13) * 5.4 - 0.4;
    if (role < 0.24) {
      float l = floor(pick * 5.0), i = floor(fract(pick * 5.0) * layerSize(l));
      float lit = comet(l, head, 0.45);
      p = layerNode(l, i) + ball(dir, u, 0.036 + 0.014 * lit);
      alpha = 0.95; size = 2.1; pulse = lit * step(0.3, j);
    } else {
      float l = floor(pick * 4.0), f = fract(pick * 4.0) * layerSize(l), i = floor(f), k = floor(fract(f) * layerSize(l + 1.0));
      float w = h1(i * 3.1 + k * 7.7 + l * 17.0);
      p = mix(layerNode(l, i), layerNode(l + 1.0, k), u) + dir * 0.0012;
      alpha = mix(0.06, 0.55, w * w); size = mix(1.0, 1.9, w);
      pulse = comet(l + u, head, 0.22) * step(0.45, w);
    }
    p = rotX(rotY(p, 0.45 + 0.5 * sin(t * 0.13)), 0.18);

  } else if (id < 3.5) { // agents
    float k = floor(pick * 6.0), f = fract(pick * 6.0);
    vec3 A = agentAt(k, t);
    if (role < 0.17) {
      p = dir * (0.2 + 0.004 * sin(t * 1.4 + dir.y * 5.0)) * (j < 0.7 ? 1.0 : pow(u, 0.4));
      alpha = 0.85; size = 2.0; pulse = step(0.94, j);
    } else if (role < 0.34) {
      p = A + dir * 0.092 * (j < 0.6 ? 1.0 : pow(u, 0.4)); alpha = 0.9; size = 2.0;
      pulse = exp(-fract(t * 0.22 + h1(k)) * 6.0) * step(0.5, u);
    } else {
      float s = floor(f * 4.0), b = TAU * s / 4.0 + t * 0.35 + k;
      vec3 T = A + vec3(cos(b), sin(b) * 0.85, sin(b + 1.0) * 0.6) * 0.23;
      if (role < 0.42) { p = T + ball(dir, u, 0.028); alpha = 0.9; size = 1.8; }
      else if (role < 0.56) { p = mix(A, T, u) + dir * 0.0012; alpha = 0.4; size = 1.3; pulse = comet(h1(s + k) > 0.5 ? u : 1.0 - u, fract(t * 0.4 + h1(s * 3.0 + k)) * 1.4, 0.12); }
      else if (role < 0.86) {
        float lane = floor(f * 5.0);
        vec3 mid = A * 0.5 + vec3(0.0, (lane - 2.0) * 0.055 + 0.16, 0.0);
        p = mix(mix(vec3(0.0), mid, u), mix(mid, A, u), u) + dir * 0.001;
        alpha = 0.5; size = 1.5; pulse = comet(mod(lane, 2.0) < 0.5 ? u : 1.0 - u, fract(t * 0.18 + h1(k * 5.0 + lane)) * 1.3, 0.07);
      } else {
        float a = pick * TAU * 3.0, ring = floor(u * 3.0);
        p = vec3(cos(a), 0.0, sin(a)) * (0.62 + 0.18 * ring); p.y += 0.03 * sin(a * 3.0 + t * 0.4); alpha = 0.22; size = 1.2;
      }
    }
    p = rotX(p, 0.42);

  } else if (id < 4.5) { // retrieval
    vec3 core = vec3(0.92, 0.02, 0.1);
    float page = floor(pick * 3.0), f = fract(pick * 3.0);
    vec3 at = vec3(-0.5 - 0.17 * page, 0.05 * page, 0.22 - 0.3 * page);
    if (role < 0.15) {
      float e = f * 4.0, side = floor(e), v = (fract(e) * 2.0 - 1.0);
      vec2 c = side < 0.5 ? vec2(v, 1.0) : side < 1.5 ? vec2(v, -1.0) : side < 2.5 ? vec2(1.0, v) : vec2(-1.0, v);
      p = at + vec3(c.x * 0.5, c.y * 0.68, 0.0) + dir * 0.0008; alpha = 0.75 - 0.2 * page; size = 1.6;
    } else if (role < 0.62) {
      float line = floor(f * 17.0), len = line < 1.0 ? 0.5 : mix(0.55, 1.0, h1(line + page * 31.0));
      float hit = page < 0.5 && (mod(line, 6.0) == 3.0) ? 1.0 : 0.0;
      p = at + vec3(-0.41 + 0.82 * len * u, 0.57 - line * 0.071, 0.0) + vec3(dir.x, dir.y, 0.0) * mix(0.0025, 0.009, hit);
      alpha = mix(0.55 - 0.15 * page, 1.0, hit); size = mix(1.4, 2.2, hit);
      pulse = hit * smoothstep(0.0, 0.4, comet(u, fract(t * 0.14 + line * 0.07) * 1.8, 0.5));
    } else if (role < 0.86) {
      float line = 3.0 + 6.0 * floor(f * 2.99), lane = floor(fract(f * 2.99) * 6.0);
      vec3 a = at * step(page, -1.0) + vec3(-0.5, 0.0, 0.22) + vec3(0.41, 0.57 - line * 0.071, 0.0);
      vec3 m1 = a + vec3(0.45, (lane - 2.5) * 0.03, 0.12), m2 = core + vec3(-0.5, (lane - 2.5) * 0.05, 0.0);
      vec3 q1 = mix(a, m1, u), q2 = mix(m1, m2, u), q3 = mix(m2, core, u);
      p = mix(mix(q1, q2, u), mix(q2, q3, u), u) + dir * 0.001;
      alpha = 0.5; size = 1.5; pulse = comet(u, fract(t * 0.17 + h1(line + lane)) * 1.3, 0.08);
    } else {
      p = core + dir * 0.17 * (j < 0.7 ? 1.0 + 0.015 * sin(t * 1.6 + dir.y * 5.0) : pow(u, 0.4)); alpha = 0.9; size = 2.0; pulse = step(0.9, j);
    }
    p = rotX(rotY(p, 0.32 + 0.16 * sin(t * 0.17)), 0.06);

  } else if (id < 5.5) { // transactions
    float flagged = step(role, 0.12);
    vec2 c = flagged > 0.5 ? floor(vec2(h1(floor(pick * 9.0) + 0.2) * 100.0 + 10.0, h1(floor(pick * 9.0) + 0.6) * 46.0 + 7.0)) : floor(vec2(pick * 120.0, u * 60.0));
    vec2 g = (c + 0.5) / vec2(120.0, 60.0) * 2.0 - 1.0;
    p = vec3(g.x * 1.5, 0.05 * sin(g.x * 5.0 + t * 0.5) * cos(g.y * 4.0 - t * 0.35), g.y * 0.95);
    if (flagged > 0.5) {
      float n = floor(pick * 9.0), lift = 0.3 + 0.28 * h1(n + 0.9) + 0.02 * sin(t + n);
      if (j < 0.55) p += vec3(0.0, lift, 0.0) + ball(dir, u, 0.045);
      else p += vec3(0.0, lift * u, 0.0) + dir * 0.0012;
      alpha = 1.0; size = 2.1; pulse = j < 0.55 ? 1.0 : 0.6;
    } else { p += dir * 0.0015; alpha = 0.42; size = 1.5; pulse = smoothstep(0.05, 0.0, abs(g.x - (fract(t * 0.07) * 2.6 - 1.3))) * 0.4; }
    p = rotX(rotY(p, 0.35 + 0.12 * sin(t * 0.11)), 0.5);

  } else if (id < 6.5) { // convolution
    if (role < 0.6) {
      float s = pick, l = s < 0.42 ? 0.0 : s < 0.68 ? 1.0 : s < 0.84 ? 2.0 : s < 0.94 ? 3.0 : 4.0, n = mapCells(l);
      vec2 c = floor(vec2(u, j) * n), k = kernelAt(l, t);
      p = mapCell(l, c) + ball(dir, fract(u * n * 7.3), 0.016 + 0.012 * h1(c.x + c.y * 17.0 + l * 5.0));
      alpha = mix(0.35, 0.95, h1(c.x * 3.0 + c.y * 11.0 + l + floor(t * 0.5) * 0.01)); size = 1.7;
      pulse = max(abs(c.x - k.x), abs(c.y - k.y)) < 1.5 ? 1.0 : 0.0;
    } else if (role < 0.74) {
      float l = floor(pick * 5.0), e = fract(pick * 5.0) * 4.0, v = fract(e) * 2.0 - 1.0, h = mapHalf(l) + 0.035;
      vec2 c = e < 1.0 ? vec2(v, 1.0) : e < 2.0 ? vec2(v, -1.0) : e < 3.0 ? vec2(1.0, v) : vec2(-1.0, v);
      p = vec3(-1.15 + l * 0.58, c.y * h, c.x * h) + dir * 0.0008; alpha = 0.6; size = 1.4;
    } else {
      float l = floor(pick * 4.0), e = floor(fract(pick * 4.0) * 9.0);
      vec2 k = kernelAt(l, t), n2 = vec2(mapCells(l + 1.0) / mapCells(l));
      vec2 from = clamp(k + vec2(mod(e, 3.0) - 1.0, floor(e / 3.0) - 1.0), 0.0, mapCells(l) - 1.0);
      p = mix(mapCell(l, from), mapCell(l + 1.0, floor(k * n2)), u) + dir * 0.0008;
      alpha = 0.4; size = 1.4; pulse = comet(u, fract(t * 0.55 + 0.1 * e) * 1.3, 0.12);
    }
    p = rotX(rotY(p, -0.62 + 0.14 * sin(t * 0.15)), 0.16);

  } else if (id < 7.5) { // landscape
    if (role < 0.88) {
      vec2 g = vec2(pick, u) * 2.0 - 1.0;
      float lines = 30.0;
      if (role < 0.44) g.y = (floor((g.y * 0.5 + 0.5) * lines) + 0.5) / lines * 2.0 - 1.0; else g.x = (floor((g.x * 0.5 + 0.5) * lines) + 0.5) / lines * 2.0 - 1.0;
      g *= 1.35;
      p = vec3(g.x, loss(g) + 0.02 * sin(g.x * 4.0 + t * 0.6), g.y) + dir * 0.0008;
      alpha = mix(0.22, 0.75, smoothstep(0.5, -0.5, p.y)) * (1.0 - smoothstep(1.2, 1.36, max(abs(g.x), abs(g.y))) * 0.6); size = 1.45;
      pulse = smoothstep(0.012, 0.0, abs(fract(p.y * 4.0 + t * 0.08) - 0.5)) * 0.35;
    } else {
      float head = fract(t * 0.075) * 1.35, s = j < 0.75 ? u : min(1.0, head);
      vec2 g = descent(s);
      p = vec3(g.x, loss(g) + 0.05, g.y) + (j < 0.75 ? dir * 0.0035 : ball(dir, pick, 0.055));
      alpha = 1.0; size = 2.2; pulse = j < 0.75 ? max(0.35, comet(s, head, 0.25)) : 1.0;
    }
    p = rotX(rotY(p, 0.6 + t * 0.05), 0.5);

  } else if (id < 8.5) { // embeddings
    float k = floor(pick * 7.0), f = fract(pick * 7.0);
    vec3 C = clusterAt(k);
    float r = 0.24 + 0.1 * h1(k + 0.4);
    if (role < 0.5) {
      p = C + dir * pow(u, 0.62) * r * 1.15; alpha = mix(0.9, 0.3, u); size = mix(1.4, 2.6, j * j);
      pulse = step(0.95, j);
    } else if (role < 0.8) { // near neighbours
      float e = floor(f * 26.0);
      vec3 a = C + hashDir(e + k * 40.0) * r * 0.9, b = C + hashDir(e + 13.3 + k * 40.0) * r * 0.9;
      p = mix(a, b, u) + dir * 0.0008; alpha = 0.3; size = 1.2;
      pulse = comet(u, fract(t * 0.2 + h1(e + k)) * 2.2, 0.12);
    } else { // a query visiting clusters
      float lane = floor(f * 3.0), next = mod(k + 1.0 + lane, 7.0);
      vec3 b = clusterAt(next), m = (C + b) * 0.5 + vec3(0.0, 0.3 + 0.12 * lane, 0.0);
      p = mix(mix(C, m, u), mix(m, b, u), u) + dir * 0.0012; alpha = 0.38; size = 1.4;
      pulse = comet(u, fract(t * 0.15 + h1(k * 3.0 + lane)) * 1.4, 0.07);
    }
    p = rotX(rotY(p, t * 0.07), 0.3);

  } else { // bridge
    float side = pick < 0.5 ? -1.0 : 1.0, f = fract(pick * 2.0);
    if (role < 0.26) {
      p = vec3(side * 1.15, 0.0, 0.0) + dir * 0.17 * (j < 0.65 ? 1.0 + 0.012 * sin(t * 1.3 + dir.y * 5.0) : pow(u, 0.4));
      alpha = 0.85; size = 2.0; pulse = step(0.95, j);
    } else if (role < 0.4) {
      float e = floor(f * 24.0);
      p = vec3(side * 1.15, 0.0, 0.0) + mix(hashDir(e + side * 9.0), hashDir(e + 5.5 + side * 9.0), u) * 0.2; alpha = 0.35; size = 1.2;
    } else {
      float e = floor(pick * 46.0);
      vec3 a = vec3(-1.15, 0.0, 0.0) + hashDir(e) * 0.17, b = vec3(1.15, 0.0, 0.0) + hashDir(e + 77.0) * 0.17;
      vec3 up = vec3(0.0, -0.08 - 0.48 * h1(e + 4.0), (h1(e + 8.0) - 0.5) * 1.0); // slung below, clear of the heading
      vec3 m1 = a + up + vec3(0.35, 0.0, 0.0), m2 = b + up - vec3(0.35, 0.0, 0.0);
      vec3 q1 = mix(a, m1, u), q2 = mix(m1, m2, u), q3 = mix(m2, b, u);
      p = mix(mix(q1, q2, u), mix(q2, q3, u), u) + dir * 0.0012;
      float w = h1(e + 2.0);
      alpha = mix(0.15, 0.7, w); size = mix(1.1, 2.1, w);
      pulse = comet(h1(e + 6.0) > 0.5 ? u : 1.0 - u, fract(t * mix(0.08, 0.16, w) + h1(e)) * 1.3, 0.05);
    }
  }
  return p;
}

// Where a particle is on its own: one form, or on its way from one to the next.
vec3 homeOf(vec3 dir, vec4 seed, float kind, float t, vec3 form, vec2 tilt, float flare, out float alpha, out float size, out float pulse) {
  float a1, s1, l1;
  vec3 p = formOf(form.x, dir, seed, t, a1, s1, l1);
  alpha = a1; size = s1; pulse = l1;
  float b = 0.0;
  if (form.z > 0.0) {
    b = smoothstep(seed.w * 0.4, seed.w * 0.4 + 0.6, form.z);
    if (b > 0.0) {
      vec3 q = formOf(form.y, dir, seed, t, a1, s1, l1);
      p = mix(p, q, b); alpha = mix(alpha, a1, b); size = mix(size, s1, b); pulse = mix(pulse, l1, b);
      float loose = sin(3.14159 * b); // between forms they come apart a little
      p += dir * loose * 0.14 * (form.x < 0.5 ? 0.0 : 1.0);
      alpha *= 1.0 - 0.45 * loose; pulse *= 1.0 - loose;
    }
  }
  if (form.x > 0.5 || form.z > 0.5) p = rotX(rotY(p, tilt.x), tilt.y);
  if (kind > 0.5 && (form.x > 0.5 || form.z > 0.6)) { // sparks leaving the form
    float age = fract(seed.y * 7.0 + t * mix(0.04, 0.1, seed.w));
    p += (dir * vec3(1.0, 0.6, 1.0) + vec3(0.0, 0.45, 0.0)) * age * age * 0.5 * (0.35 + seed.x) * (1.0 + flare);
    alpha = sin(3.14159 * age) * 0.45; size = mix(1.0, 2.4, seed.x * seed.x); pulse = 0.5 * step(0.5, seed.w);
  }
  return p;
}`;

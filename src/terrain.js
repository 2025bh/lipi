/* RIDGELINE world: long multi-region route, surfaces, mud ruts, minimap data. */
(function (root) {
  const R = root.RIDGE = root.RIDGE || {};
  const clamp = R.clamp;
  const lerp = R.lerp;

  const RAW = [
    ['launch', 0, 0, 12, 18, 'asphalt', 0],
    ['', 0, 190, 12, 18, 'asphalt', 0],
    ['', 0, 380, 12.4, 18, 'asphalt', 0],
    ['sweeper', 70, 490, 14, 30, 'asphalt', 0],
    ['', 230, 575, 16, 32, 'asphalt', 0],
    ['', 410, 575, 15, 30, 'asphalt', 0],
    ['', 560, 470, 13, 22, 'asphalt', 0],
    ['', 650, 350, 11, 16, 'asphalt', 0],
    ['', 675, 210, 9.5, 15, 'asphalt', 0],
    ['', 610, 100, 8.5, 14, 'asphalt', 0],
    ['', 500, 25, 8, 13, 'asphalt', 0],
    ['', 370, -15, 7.6, 13, 'asphalt', 0],
    ['', 250, 45, 7.4, 14, 'asphalt', 0],
    ['pad', 120, -30, 6.6, 16, 'asphalt', 0],
    ['skidpad', 10, -105, 6.2, 20, 'asphalt', 0],
    ['', -130, -125, 6.4, 16, 'asphalt', 0],
    ['', -260, -40, 8, 14, 'asphalt', 0],
    ['gravel', -380, 50, 16, 20, 'gravel', 0],
    ['', -490, 190, 26, 22, 'gravel', 0],
    ['', -500, 360, 34, 22, 'gravel', 0],
    ['', -390, 490, 28, 20, 'gravel', 0],
    ['', -220, 560, 20, 18, 'gravel', 0],
    ['', -20, 610, 15, 18, 'gravel', 0],
    ['', 190, 655, 13, 18, 'gravel', 0],
    ['', 390, 640, 12, 16, 'gravel', 0],
    ['', 540, 560, 10, 16, 'gravel', 0],
    ['water', 660, 450, 7.5, 16, 'dirt', 0],
    ['', 760, 340, 4.6, 40, 'water', 0.42],
    ['', 810, 200, 3.6, 46, 'water', 1.2],
    ['', 760, 60, 4.2, 38, 'water', 0.5],
    ['', 640, -30, 6.2, 14, 'dirt', 0],
    ['mud', 520, -120, 3.4, 18, 'mud', 0],
    ['', 360, -200, 3.1, 22, 'mud', 0],
    ['', 210, -230, 3.3, 18, 'mud', 0],
    ['rock', 30, -300, 6, 13, 'rock', 0],
    ['', -50, -360, 10, 12, 'rock', 0],
    ['', -150, -400, 14, 12, 'rock', 0],
    ['', -250, -370, 18, 11, 'rock', 0],
    ['', -310, -310, 22, 11, 'rock', 0]
  ];

  function hills(x, z) {
    return 9 +
      Math.sin(x * 0.0067) * 7.5 +
      Math.cos(z * 0.0058) * 6.5 +
      Math.sin((x + z * 0.8) * 0.0036) * 12 +
      Math.sin(x * 0.028 + z * 0.021) * 1.15;
  }

  R.createWorld = function () {
    const wps = RAW.map(function (r) {
      return { tag: r[0], x: r[1], z: r[2], y: r[3], w: r[4], s: r[5], depth: r[6] || 0 };
    });
    const pts = [];
    for (let i = 0; i < wps.length - 1; i++) {
      const a = wps[i];
      const b = wps[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const n = Math.max(1, Math.round(len / 4));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const sm = t * t * (3 - 2 * t);
        pts.push({
          x: a.x + (b.x - a.x) * t,
          z: a.z + (b.z - a.z) * t,
          y: a.y + (b.y - a.y) * sm,
          w: a.w + (b.w - a.w) * t,
          s: t < 0.55 ? a.s : b.s,
          depth: lerp(a.depth, b.depth, t),
          tag: t < 0.18 ? a.tag : ''
        });
      }
    }
    const last = wps[wps.length - 1];
    pts.push({ x: last.x, z: last.z, y: last.y, w: last.w, s: last.s, depth: last.depth, tag: '' });
    let acc = 0;
    pts[0].dist = 0;
    for (let i = 0; i < pts.length; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[Math.min(pts.length - 1, i + 1)];
      let tx = p1.x - p0.x;
      let tz = p1.z - p0.z;
      const L = Math.hypot(tx, tz) || 1;
      tx /= L; tz /= L;
      pts[i].tx = tx; pts[i].tz = tz;
      pts[i].nx = -tz; pts[i].nz = tx;
      if (i > 0) acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      pts[i].dist = acc;
    }

    const CELL = 30;
    const grid = new Map();
    function gkey(ix, iz) { return ix + ',' + iz; }
    const segs = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const seg = { a: a, b: b, i: i };
      segs.push(seg);
      const minx = Math.min(a.x, b.x) - 24;
      const maxx = Math.max(a.x, b.x) + 24;
      const minz = Math.min(a.z, b.z) - 24;
      const maxz = Math.max(a.z, b.z) + 24;
      for (let ix = Math.floor(minx / CELL); ix <= Math.floor(maxx / CELL); ix++) {
        for (let iz = Math.floor(minz / CELL); iz <= Math.floor(maxz / CELL); iz++) {
          const k = gkey(ix, iz);
          let bucket = grid.get(k);
          if (!bucket) grid.set(k, bucket = []);
          bucket.push(seg);
        }
      }
    }

    function nearestSeg(x, z) {
      const bucket = grid.get(gkey(Math.floor(x / CELL), Math.floor(z / CELL)));
      if (!bucket) return null;
      let best = null;
      let bestD = 1e9;
      for (let i = 0; i < bucket.length; i++) {
        const seg = bucket[i];
        const a = seg.a;
        const b = seg.b;
        const abx = b.x - a.x;
        const abz = b.z - a.z;
        const L2 = abx * abx + abz * abz || 1;
        let t = ((x - a.x) * abx + (z - a.z) * abz) / L2;
        t = clamp(t, 0, 1);
        const px = a.x + abx * t;
        const pz = a.z + abz * t;
        const d = Math.hypot(x - px, z - pz);
        if (d < bestD) {
          bestD = d;
          best = {
            d: d, t: t, x: px, z: pz,
            y: lerp(a.y, b.y, t),
            w: lerp(a.w, b.w, t),
            s: t < 0.5 ? a.s : b.s,
            depth: lerp(a.depth, b.depth, t),
            nx: a.nx, nz: a.nz, tx: a.tx, tz: a.tz,
            dist: lerp(a.dist, b.dist, t),
            lat: (x - px) * a.nx + (z - pz) * a.nz
          };
        }
      }
      return best;
    }

    const pad = { x: -20, z: -150, r: 58, y: 6.2 };
    const mud = { cx: 380, cz: -180, rx: 240, rz: 120, base: 3.15, cols: 120, rows: 64, cell: 4 };
    mud.sink = new Float32Array(mud.cols * mud.rows);
    mud.minX = mud.cx - mud.rx;
    mud.minZ = mud.cz - mud.rz;

    function mudIndex(x, z) {
      const c = Math.floor((x - mud.minX) / mud.cell);
      const r = Math.floor((z - mud.minZ) / mud.cell);
      if (c < 0 || r < 0 || c >= mud.cols || r >= mud.rows) return -1;
      return r * mud.cols + c;
    }
    function sinkAt(x, z) {
      const i = mudIndex(x, z);
      if (i < 0) return 0;
      return mud.sink[i];
    }

    let rockStart = 0;
    for (let i = 0; i < pts.length; i++) if (pts[i].tag === 'rock') { rockStart = pts[i].dist; break; }
    const craters = [];
    const boulders = [];
    for (let i = 0; i < pts.length; i += 3) {
      const p = pts[i];
      if (p.s !== 'rock') continue;
      if (p.dist < rockStart + 15 || p.dist > rockStart + 210) continue;
      const side = ((i / 3) % 2 === 0) ? 1 : -1;
      craters.push({
        x: p.x + p.nx * side * 1.25,
        z: p.z + p.nz * side * 1.25,
        r: 1.35,
        depth: 0.82
      });
      if (i % 9 === 0) {
        boulders.push({
          x: p.x + p.nx * side * -1.1,
          z: p.z + p.nz * side * -0.4,
          rx: 1.1, rz: 0.9, h: 0.85
        });
      }
    }

    function applyRocks(x, z, y, seg) {
      if (!seg || seg.s !== 'rock') {
        for (let i = 0; i < boulders.length; i++) {
          const b = boulders[i];
          const dx = (x - b.x) / b.rx;
          const dz = (z - b.z) / b.rz;
          const d = dx * dx + dz * dz;
          if (d < 1) y = Math.max(y, (seg ? seg.y : y) + b.h * Math.sqrt(1 - d));
        }
        return y;
      }
      const phase = seg.dist - rockStart;
      if (phase > 8 && phase < 230) {
        const step = Math.floor(phase / 8.5);
        const base = 6 + step * 0.36;
        const along = phase - step * 8.5;
        const lip = along < 1.1 ? (1.1 - along) * 0.18 : 0;
        y = base + lip;
      }
      const ad = Math.abs(seg.lat || 0);
      for (let i = 0; i < craters.length; i++) {
        const c = craters[i];
        const d = Math.hypot(x - c.x, z - c.z);
        if (d < c.r) {
          const u = 1 - d / c.r;
          y -= c.depth * u * u;
        }
      }
      for (let i = 0; i < boulders.length; i++) {
        const b = boulders[i];
        const dx = (x - b.x) / b.rx;
        const dz = (z - b.z) / b.rz;
        const d = dx * dx + dz * dz;
        if (d < 1) y += b.h * Math.sqrt(1 - d);
      }
      if (ad > 7) { /* keep */ }
      return y;
    }

    function surfaceInfo(kind, depth) {
      if (kind === 'asphalt') return { mu: 1.08, surface: 'asphalt', hardness: 0.85 };
      if (kind === 'gravel') return { mu: 0.7, surface: 'gravel', hardness: 0.7 };
      if (kind === 'mud') return { mu: 0.36, surface: 'mud', hardness: 0.32 };
      if (kind === 'rock') return { mu: 0.9, surface: 'rock', hardness: 1.55 };
      if (kind === 'water') return { mu: lerp(0.58, 0.2, clamp(depth / 1.05, 0, 1)), surface: 'water', hardness: 0.4 };
      if (kind === 'dirt') return { mu: 0.74, surface: 'dirt', hardness: 0.6 };
      return { mu: 0.68, surface: 'grass', hardness: 0.55 };
    }

    function sample(x, z) {
      const pd = Math.hypot(x - pad.x, z - pad.z);
      if (pd < pad.r) {
        const edge = clamp((pd - (pad.r - 10)) / 10, 0, 1);
        const y = lerp(pad.y, hills(x, z), edge * edge);
        const info = surfaceInfo('asphalt');
        return { y: y, mu: info.mu, surface: 'asphalt', waterDepth: 0, sink: 0, hardness: info.hardness };
      }
      const seg = nearestSeg(x, z);
      let y = hills(x, z);
      let kind = 'grass';
      let depth = 0;
      let lat = 0;
      if (seg) {
        lat = seg.lat;
        const half = seg.w * 0.5;
        const ad = seg.d;
        let roadY = seg.y + Math.abs(lat) * 0.01;
        if (seg.s === 'water') {
          const edge = clamp(ad / Math.max(1, half), 0, 1);
          depth = seg.depth * (1 - edge * edge);
          roadY = seg.y - depth;
          kind = depth > 0.08 ? 'water' : 'dirt';
        } else if (ad < half) kind = seg.s;
        else kind = ad < half + 5 ? seg.s : 'grass';
        if (seg.s === 'rock') {
          seg.lat = lat;
          roadY = applyRocks(x, z, roadY, seg);
          if (ad < half) kind = 'rock';
        }
        if (ad < half) y = roadY;
        else if (ad < half + 34) {
          const tt = (ad - half) / 34;
          const st = tt * tt * (3 - 2 * tt);
          y = lerp(roadY, hills(x, z), st);
          if (st > 0.45 && kind !== 'water') kind = 'grass';
        } else y = hills(x, z);
      }
      const mx = (x - mud.cx) / mud.rx;
      const mz = (z - mud.cz) / mud.rz;
      const e = mx * mx + mz * mz;
      let sink = 0;
      if (e < 1) {
        const outside = seg ? hills(x, z) : y;
        const rim = clamp((e - 0.62) / 0.38, 0, 1);
        const st = rim * rim * (3 - 2 * rim);
        sink = sinkAt(x, z);
        const mudY = mud.base - sink;
        y = lerp(mudY, outside, st);
        if (st < 0.72) {
          kind = 'mud';
          depth = 0;
        }
      } else if (kind === 'rock' || (seg && seg.s === 'rock' && seg.d < seg.w)) {
        y = applyRocks(x, z, y, seg);
      }
      const info = surfaceInfo(kind, depth);
      if (kind === 'mud') info.mu = clamp(0.4 - sink * 0.35, 0.18, 0.42);
      return {
        y: y,
        mu: info.mu,
        surface: info.surface,
        waterDepth: kind === 'water' ? depth : 0,
        sink: sink,
        hardness: info.hardness
      };
    }

    function findTag(tag) {
      for (let i = 0; i < pts.length; i++) if (pts[i].tag === tag) return pts[i];
      return pts[0];
    }
    function poseAt(p, extra) {
      return {
        x: p.x + (extra || 0),
        z: p.z,
        y: p.y,
        heading: Math.atan2(p.tx, p.tz),
        name: ''
      };
    }
    const teleports = [
      Object.assign(poseAt(findTag('launch'), 8), { key: '1', name: '弹射直道' }),
      Object.assign(poseAt(findTag('sweeper')), { key: '2', name: '大弯漂移道' }),
      {
        key: '3', name: '漂移广场',
        x: pad.x + pad.r * 0.72, z: pad.z, y: pad.y,
        heading: 0
      },
      Object.assign(poseAt(findTag('mud')), { key: '4', name: '深泥沼泽' }),
      Object.assign(poseAt(findTag('rock')), { key: '5', name: '交叉轴岩攀' })
    ];
    const regions = [
      { name: '弹射直道', x: 0, z: 180 },
      { name: '大弯漂移', x: 300, z: 560 },
      { name: '连续弯', x: 620, z: 180 },
      { name: '漂移广场', x: pad.x, z: pad.z },
      { name: '砂石拉力', x: -300, z: 400 },
      { name: '溪谷水道', x: 790, z: 200 },
      { name: '深泥沼泽', x: 360, z: -160 },
      { name: '岩攀交叉', x: -60, z: 80 }
    ];
    const checkpoints = [];
    for (let d = 120; d < acc - 80; d += 200) {
      let best = pts[0];
      for (let i = 0; i < pts.length; i++) if (Math.abs(pts[i].dist - d) < Math.abs(best.dist - d)) best = pts[i];
      checkpoints.push({ x: best.x, z: best.z, y: best.y, tx: best.tx, tz: best.tz, nx: best.nx, nz: best.nz, dist: best.dist });
    }

    const trees = [];
    let bounds = { minX: 1e9, maxX: -1e9, minZ: 1e9, maxZ: -1e9 };
    for (let i = 0; i < pts.length; i++) {
      bounds.minX = Math.min(bounds.minX, pts[i].x);
      bounds.maxX = Math.max(bounds.maxX, pts[i].x);
      bounds.minZ = Math.min(bounds.minZ, pts[i].z);
      bounds.maxZ = Math.max(bounds.maxZ, pts[i].z);
    }
    bounds.minX -= 70; bounds.maxX += 70; bounds.minZ -= 70; bounds.maxZ += 70;
    for (let x = bounds.minX; x < bounds.maxX && trees.length < 720; x += 16) {
      for (let z = bounds.minZ; z < bounds.maxZ && trees.length < 720; z += 16) {
        const jx = Math.sin(x * 0.17 + z * 0.11) * 6;
        const jz = Math.cos(z * 0.13 + x * 0.07) * 6;
        const tx = x + jx;
        const tz = z + jz;
        const seg = nearestSeg(tx, tz);
        if (seg && seg.d < seg.w * 0.5 + 7) continue;
        if (Math.hypot(tx - pad.x, tz - pad.z) < pad.r + 4) continue;
        const mx = (tx - mud.cx) / mud.rx;
        const mz = (tz - mud.cz) / mud.rz;
        if (mx * mx + mz * mz < 0.85) continue;
        const s = sample(tx, tz);
        if (s.surface === 'water' || s.waterDepth > 0.2) continue;
        trees.push({ x: tx, z: tz, y: s.y, s: 0.85 + (Math.sin(tx * 2.1) * 0.5 + 0.5) * 0.7, r: 0.75 });
      }
    }

    const api = {
      pts: pts,
      length: acc,
      teleports: teleports,
      regions: regions,
      checkpoints: checkpoints,
      trees: trees,
      bounds: bounds,
      pad: pad,
      sample: sample,
      sinkAt: sinkAt,
      deform: function (contacts, dt) {
        let hit = false;
        for (let i = 0; i < contacts.length; i++) {
          const c = contacts[i];
          if (!c || c.surface !== 'mud') continue;
          const idx = mudIndex(c.x, c.z);
          if (idx < 0) continue;
          const slip = Math.abs(c.slip || 0);
          const add = dt * (0.08 + slip * 0.55) * clamp((c.load || 1000) / 8000, 0.2, 2.2);
          const next = Math.min(0.58, mud.sink[idx] + add);
          if (next !== mud.sink[idx]) {
            mud.sink[idx] = next;
            hit = true;
          }
        }
        if (hit) api._mudDirty = true;
      },
      pushOut: function (v) {
        let hit = false;
        const list = trees;
        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          const dx = v.x - t.x;
          const dz = v.z - t.z;
          const d = Math.hypot(dx, dz);
          const min = t.r + 1.05;
          if (d < min && d > 0.0001) {
            v.x += (dx / d) * (min - d);
            v.z += (dz / d) * (min - d);
            const sp = Math.hypot(v.vx, v.vz);
            if (sp > 6) {
              v.vx *= 0.55;
              v.vz *= 0.55;
              hit = true;
            } else {
              v.vx *= 0.8;
              v.vz *= 0.8;
            }
          }
        }
        v.hitTree = hit;
        if (hit) v.crashPulse = Math.max(v.crashPulse || 0, 0.35);
      },
      validate: function () {
        let minSep = 1e9;
        let pair = '';
        for (let i = 0; i < segs.length; i += 2) {
          for (let j = i + 12; j < segs.length; j += 2) {
            const ax = (segs[i].a.x + segs[i].b.x) * 0.5;
            const az = (segs[i].a.z + segs[i].b.z) * 0.5;
            const bx = (segs[j].a.x + segs[j].b.x) * 0.5;
            const bz = (segs[j].a.z + segs[j].b.z) * 0.5;
            const d = Math.hypot(ax - bx, az - bz);
            if (d < minSep) { minSep = d; pair = i + ':' + j; }
          }
        }
        return { length: acc, minSep: minSep, pair: pair, points: pts.length, trees: trees.length };
      },
      drawMinimap: function (ctx, w, h, car, overview) {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(10,12,14,0.82)';
        ctx.fillRect(0, 0, w, h);
        const colors = { asphalt: '#d7d2c8', gravel: '#c4a36a', mud: '#6a4a32', water: '#3f8fbf', rock: '#9aa0a6', dirt: '#8d7a58', grass: '#314232' };
        let minX = bounds.minX, maxX = bounds.maxX, minZ = bounds.minZ, maxZ = bounds.maxZ;
        if (!overview && car) {
          const span = 220;
          minX = car.x - span; maxX = car.x + span; minZ = car.z - span; maxZ = car.z + span;
        }
        const sx = (w - 16) / (maxX - minX);
        const sy = (h - 16) / (maxZ - minZ);
        const sc = Math.min(sx, sy);
        function px(x) { return 8 + (x - minX) * sc; }
        function py(z) { return h - 8 - (z - minZ) * sc; }
        ctx.lineWidth = overview ? 2 : 3;
        ctx.lineJoin = 'round';
        let prev = pts[0];
        for (let i = 1; i < pts.length; i++) {
          const p = pts[i];
          ctx.strokeStyle = colors[p.s] || '#888';
          ctx.beginPath();
          ctx.moveTo(px(prev.x), py(prev.z));
          ctx.lineTo(px(p.x), py(p.z));
          ctx.stroke();
          prev = p;
        }
        ctx.fillStyle = 'rgba(224,161,90,0.9)';
        for (let i = 0; i < regions.length; i++) {
          const r = regions[i];
          if (r.x < minX || r.x > maxX || r.z < minZ || r.z > maxZ) continue;
          ctx.font = '10px sans-serif';
          ctx.fillText(r.name, px(r.x) + 2, py(r.z));
        }
        if (car) {
          ctx.save();
          ctx.translate(px(car.x), py(car.z));
          ctx.rotate(-car.heading);
          ctx.fillStyle = '#f0d78c';
          ctx.beginPath();
          ctx.moveTo(0, -7);
          ctx.lineTo(5, 6);
          ctx.lineTo(0, 3);
          ctx.lineTo(-5, 6);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    };

    api._mud = mud;
    api._craters = craters;
    api._boulders = boulders;
    api._rockStart = rockStart;
    api.build = function (scene, renderer) { buildView(api, scene, renderer, sample, pts, trees, checkpoints, teleports, pad, boulders); };
    api.syncMudMesh = function () { syncMud(api); };
    return api;
  };

  function canvasTex(paint) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    paint(g, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  function hash2(ix, iy) {
    const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }
  function vnoise(x, y) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = hash2(x0, y0), b = hash2(x0 + 1, y0), c = hash2(x0, y0 + 1), d = hash2(x0 + 1, y0 + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  function fbm(x, y) {
    return vnoise(x, y) * 0.55 + vnoise(x * 2.1, y * 2.1) * 0.28 + vnoise(x * 4.3, y * 4.3) * 0.17;
  }

  function makeTextures() {
    const asphalt = canvasTex(function (g, n) {
      const img = g.createImageData(n, n);
      const d = img.data;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const f = fbm(x * 0.03, y * 0.03);
          const grit = vnoise(x * 0.2, y * 0.2);
          let v = 42 + f * 28 + grit * 18;
          if (vnoise(x * 0.01, y * 0.08) > 0.82) v -= 18;
          const i = (y * n + x) * 4;
          d[i] = v + 2; d[i + 1] = v + 1; d[i + 2] = v; d[i + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
    });
    const gravel = canvasTex(function (g, n) {
      g.fillStyle = '#8d7b5e';
      g.fillRect(0, 0, n, n);
      for (let i = 0; i < 2200; i++) {
        const x = Math.random() * n, y = Math.random() * n;
        const s = 2 + Math.random() * 7;
        const shade = 90 + Math.random() * 90;
        g.fillStyle = 'rgb(' + shade + ',' + (shade - 15) + ',' + (shade - 35) + ')';
        g.beginPath();
        g.ellipse(x, y, s, s * (0.6 + Math.random() * 0.5), Math.random() * 3, 0, 6.28);
        g.fill();
      }
    });
    const mud = canvasTex(function (g, n) {
      const img = g.createImageData(n, n);
      const d = img.data;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const f = fbm(x * 0.02, y * 0.02);
          const v = 48 + f * 30;
          const i = (y * n + x) * 4;
          d[i] = v * 0.55; d[i + 1] = v * 0.38; d[i + 2] = v * 0.22; d[i + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
      g.strokeStyle = 'rgba(90,70,40,0.35)';
      for (let i = 0; i < 30; i++) {
        g.beginPath();
        g.moveTo(Math.random() * n, Math.random() * n);
        g.bezierCurveTo(Math.random() * n, Math.random() * n, Math.random() * n, Math.random() * n, Math.random() * n, Math.random() * n);
        g.stroke();
      }
    });
    const grass = canvasTex(function (g, n) {
      const img = g.createImageData(n, n);
      const d = img.data;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const f = fbm(x * 0.025, y * 0.025);
          const i = (y * n + x) * 4;
          d[i] = 46 + f * 30;
          d[i + 1] = 78 + f * 40;
          d[i + 2] = 38 + f * 16;
          d[i + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
    });
    const rock = canvasTex(function (g, n) {
      const img = g.createImageData(n, n);
      const d = img.data;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const f = fbm(x * 0.035, y * 0.035);
          const v = 96 + f * 50;
          const i = (y * n + x) * 4;
          d[i] = v; d[i + 1] = v - 4; d[i + 2] = v - 10; d[i + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
    });
    asphalt.repeat.set(0.12, 0.12);
    gravel.repeat.set(0.18, 0.18);
    mud.repeat.set(0.16, 0.16);
    grass.repeat.set(0.08, 0.08);
    rock.repeat.set(0.1, 0.1);
    return { asphalt: asphalt, gravel: gravel, mud: mud, grass: grass, rock: rock };
  }

  const SURF = { grass: 0, dirt: 0, asphalt: 1, gravel: 2, mud: 3, rock: 4, water: 5 };

  function buildView(api, scene, renderer, sample, pts, trees, checkpoints, teleports, pad, boulders) {
    const tex = makeTextures();
    const res = 6;
    const b = api.bounds;
    const minX = b.minX, minZ = b.minZ;
    const cols = Math.ceil((b.maxX - b.minX) / res) + 1;
    const rows = Math.ceil((b.maxZ - b.minZ) / res) + 1;
    const count = cols * rows;
    const pos = new Float32Array(count * 3);
    const surf = new Float32Array(count);
    const baseY = new Float32Array(count);
    const mudIds = [];
    let vi = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = minX + c * res;
        const z = minZ + r * res;
        const s = sample(x, z);
        pos[vi * 3] = x;
        pos[vi * 3 + 1] = s.y;
        pos[vi * 3 + 2] = z;
        baseY[vi] = s.y + (s.sink || 0);
        surf[vi] = SURF[s.surface] == null ? 0 : SURF[s.surface];
        if (s.surface === 'mud') mudIds.push(vi);
        vi++;
      }
    }
    const idx = [];
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const i = r * cols + c;
        idx.push(i, i + cols, i + 1, i + 1, i + cols, i + cols + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSurf', new THREE.BufferAttribute(surf, 1));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSun: { value: new THREE.Vector3(0.35, 0.82, 0.25).normalize() },
        uSunColor: { value: new THREE.Color('#fff2d2') },
        uAmbient: { value: new THREE.Color('#6d7884') },
        uFogColor: { value: new THREE.Color('#b9c6d2') },
        uFogDensity: { value: 0.0048 },
        uAsphalt: { value: tex.asphalt },
        uGravel: { value: tex.gravel },
        uMud: { value: tex.mud },
        uGrass: { value: tex.grass },
        uRock: { value: tex.rock }
      },
      vertexShader: [
        'attribute float aSurf;',
        'varying vec3 vN;',
        'varying vec3 vW;',
        'varying float vS;',
        'varying float vDist;',
        'void main(){',
        '  vec4 wpos = modelMatrix * vec4(position,1.0);',
        '  vW = wpos.xyz;',
        '  vN = normalize(mat3(modelMatrix) * normal);',
        '  vS = aSurf;',
        '  vec4 mv = modelViewMatrix * vec4(position,1.0);',
        '  vDist = length(mv.xyz);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision mediump float;',
        'uniform vec3 uSun;',
        'uniform vec3 uSunColor;',
        'uniform vec3 uAmbient;',
        'uniform vec3 uFogColor;',
        'uniform float uFogDensity;',
        'uniform sampler2D uAsphalt;',
        'uniform sampler2D uGravel;',
        'uniform sampler2D uMud;',
        'uniform sampler2D uGrass;',
        'uniform sampler2D uRock;',
        'varying vec3 vN;',
        'varying vec3 vW;',
        'varying float vS;',
        'varying float vDist;',
        'void main(){',
        '  vec2 uv = vW.xz * 0.08;',
        '  vec3 grass = texture2D(uGrass, uv).rgb;',
        '  vec3 asphalt = texture2D(uAsphalt, vW.xz * 0.12).rgb;',
        '  vec3 gravel = texture2D(uGravel, vW.xz * 0.16).rgb;',
        '  vec3 mud = texture2D(uMud, vW.xz * 0.14).rgb;',
        '  vec3 rock = texture2D(uRock, vW.xz * 0.11).rgb;',
        '  float s = floor(vS + 0.5);',
        '  vec3 tex = grass;',
        '  if (s > 0.5 && s < 1.5) tex = asphalt;',
        '  else if (s < 2.5) tex = gravel;',
        '  else if (s < 3.5) tex = mud;',
        '  else if (s < 4.5) tex = rock;',
        '  else if (s > 4.5) tex = mix(rock, vec3(0.12,0.16,0.18), 0.55);',
        '  float ndl = max(dot(normalize(vN), normalize(uSun)), 0.0);',
        '  vec3 col = tex * (uAmbient + uSunColor * ndl * 0.85);',
        '  float fog = 1.0 - exp(-uFogDensity * uFogDensity * vDist * vDist);',
        '  col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    api._terrainMat = mat;
    api._pos = pos;
    api._baseY = baseY;
    api._mudIds = mudIds;
    api._cols = cols;
    api._rows = rows;
    api._minX = minX;
    api._minZ = minZ;
    api._res = res;
    api._geo = geo;

    const waterPts = pts.filter(function (p) { return p.s === 'water'; });
    if (waterPts.length > 1) {
      const wpos = [];
      const wuv = [];
      const wi = [];
      for (let i = 0; i < waterPts.length; i++) {
        const p = waterPts[i];
        const half = p.w * 0.55;
        wpos.push(p.x + p.nx * half, p.y + 0.02, p.z + p.nz * half);
        wpos.push(p.x - p.nx * half, p.y + 0.02, p.z - p.nz * half);
        wuv.push(0, i * 0.2, 1, i * 0.2);
        if (i > 0) {
          const k = i * 2;
          wi.push(k - 2, k, k - 1, k - 1, k, k + 1);
        }
      }
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
      wg.setAttribute('uv', new THREE.Float32BufferAttribute(wuv, 2));
      wg.setIndex(wi);
      wg.computeVertexNormals();
      const wm = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color('#2f7f92') },
          uDeep: { value: new THREE.Color('#0e2c38') }
        },
        vertexShader: [
          'uniform float uTime;',
          'varying vec2 vUv;',
          'varying float vH;',
          'void main(){',
          '  vUv = uv;',
          '  vec3 p = position;',
          '  float w = sin(p.x*0.25 + uTime*1.5)*0.07 + cos(p.z*0.22 + uTime*1.2)*0.06;',
          '  p.y += w;',
          '  vH = w;',
          '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0);',
          '}'
        ].join('\n'),
        fragmentShader: [
          'precision mediump float;',
          'uniform vec3 uColor;',
          'uniform vec3 uDeep;',
          'varying vec2 vUv;',
          'varying float vH;',
          'void main(){',
          '  vec3 c = mix(uDeep, uColor, 0.45 + vH*3.0);',
          '  gl_FragColor = vec4(c, 0.78);',
          '}'
        ].join('\n')
      });
      const water = new THREE.Mesh(wg, wm);
      scene.add(water);
      api._waterMat = wm;
    }

    const lineGeo = new THREE.BufferGeometry();
    const lp = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (a.s !== 'asphalt' && b.s !== 'asphalt') continue;
      const y = Math.max(a.y, b.y) + 0.12;
      function quad(ax, az, bx, bz, cx, cz, dx, dz) {
        lp.push(ax, y, az, bx, y, bz, cx, y, cz, ax, y, az, cx, y, cz, dx, y, dz);
      }
      const hwA = a.w * 0.5 - 0.35;
      const hwB = b.w * 0.5 - 0.35;
      quad(a.x + a.nx * hwA, a.z + a.nz * hwA, b.x + b.nx * hwB, b.z + b.nz * hwB,
        b.x + b.nx * (hwB - 0.18), b.z + b.nz * (hwB - 0.18), a.x + a.nx * (hwA - 0.18), a.z + a.nz * (hwA - 0.18));
      quad(a.x - a.nx * hwA, a.z - a.nz * hwA, b.x - b.nx * hwB, b.z - b.nz * hwB,
        b.x - b.nx * (hwB - 0.18), b.z - b.nz * (hwB - 0.18), a.x - a.nx * (hwA - 0.18), a.z - a.nz * (hwA - 0.18));
      if (Math.floor(a.dist / 8) % 2 === 0) {
        quad(a.x + a.nx * 0.1, a.z + a.nz * 0.1, b.x + b.nx * 0.1, b.z + b.nz * 0.1,
          b.x - b.nx * 0.1, b.z - b.nz * 0.1, a.x - a.nx * 0.1, a.z - a.nz * 0.1);
      }
    }
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    const lines = new THREE.Mesh(lineGeo, new THREE.MeshBasicMaterial({ color: 0xf4f1ea }));
    lines.frustumCulled = false;
    scene.add(lines);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(pad.r - 1.2, pad.r - 0.4, 64),
      new THREE.MeshBasicMaterial({ color: 0xf0d78c, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pad.x, pad.y + 0.15, pad.z);
    scene.add(ring);

    const crownGeo = new THREE.ConeGeometry(1.7, 6.2, 6);
    crownGeo.translate(0, 4.4, 0);
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.5, 5);
    trunkGeo.translate(0, 0.75, 0);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0x1b3324, roughness: 0.9 }), trees.length);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x3d2b1f, roughness: 0.85 }), trees.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.scale.setScalar(t.s);
      dummy.rotation.y = t.x * 0.2;
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
      trunks.setMatrixAt(i, dummy.matrix);
    }
    crowns.castShadow = true;
    scene.add(crowns);
    scene.add(trunks);

    for (let i = 0; i < boulders.length; i++) {
      const bld = boulders[i];
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1, 0),
        new THREE.MeshStandardMaterial({ color: 0x8d8680, roughness: 0.92 })
      );
      const gy = sample(bld.x, bld.z).y;
      rock.position.set(bld.x, gy + bld.h * 0.35, bld.z);
      rock.scale.set(bld.rx, bld.h, bld.rz);
      rock.castShadow = true;
      rock.receiveShadow = true;
      scene.add(rock);
    }

    for (let i = 0; i < checkpoints.length; i++) {
      const cp = checkpoints[i];
      const g = new THREE.Group();
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.2, 0.25), new THREE.MeshStandardMaterial({ color: 0xe0a15a }));
      const p1 = post.clone();
      const p2 = post.clone();
      p1.position.set(cp.nx * 6, 1.6, cp.nz * 6);
      p2.position.set(-cp.nx * 6, 1.6, -cp.nz * 6);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.18, 0.18), new THREE.MeshStandardMaterial({ color: 0xf0d78c, emissive: 0x3a2a10 }));
      beam.position.y = 3.15;
      beam.rotation.y = Math.atan2(-cp.nz, cp.nx);
      g.add(p1); g.add(p2); g.add(beam);
      g.position.set(cp.x, cp.y, cp.z);
      scene.add(g);
    }

    for (let i = 0; i < teleports.length; i++) {
      const t = teleports[i];
      const sign = makeSign(t.key + '  ' + t.name);
      sign.position.set(t.x + Math.cos(t.heading) * 7, sample(t.x, t.z).y + 2.4, t.z - Math.sin(t.heading) * 7);
      sign.rotation.y = t.heading;
      scene.add(sign);
    }
    api.setAtmosphere = function (fogColor, density, sun, ambient, sunColor) {
      mat.uniforms.uFogColor.value.set(fogColor);
      mat.uniforms.uFogDensity.value = density;
      mat.uniforms.uSun.value.copy(sun).normalize();
      mat.uniforms.uAmbient.value.set(ambient);
      mat.uniforms.uSunColor.value.set(sunColor);
    };
  }

  function makeSign(text) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 160;
    const g = c.getContext('2d');
    g.fillStyle = '#16130f';
    g.fillRect(0, 0, 512, 160);
    g.strokeStyle = '#e0a15a';
    g.lineWidth = 8;
    g.strokeRect(8, 8, 496, 144);
    g.fillStyle = '#f3d7a2';
    g.font = 'bold 54px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 84);
    const tex = new THREE.CanvasTexture(c);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 2),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true })
    );
    return m;
  }

  function syncMud(api) {
    if (!api._mudDirty || !api._pos) return;
    api._mudDirty = false;
    const pos = api._pos;
    const ids = api._mudIds;
    for (let k = 0; k < ids.length; k++) {
      const i = ids[k];
      const x = pos[i * 3];
      const z = pos[i * 3 + 2];
      pos[i * 3 + 1] = api._baseY[i] - api.sinkAt(x, z);
    }
    api._geo.attributes.position.needsUpdate = true;
    api._geo.computeVertexNormals();
  }
})(typeof window !== 'undefined' ? window : globalThis);

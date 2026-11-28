/* RIDGELINE loop: drive, camera, HUD, score, weather, particles. */
(function (root) {
  const R = root.RIDGE;
  const clamp = R.clamp;

  const canvas = document.getElementById('view');
  const gl = canvas.getContext('webgl', { antialias: true, powerPreference: 'high-performance' })
    || canvas.getContext('experimental-webgl');
  const renderer = new THREE.WebGLRenderer({ canvas: canvas, context: gl, antialias: true });
  renderer.setPixelRatio(Math.min(1.35, window.devicePixelRatio || 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9eb6c9');
  scene.fog = new THREE.FogExp2('#b7c6d2', 0.0046);
  const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.15, 800);

  const hemi = new THREE.HemisphereLight(0xd5e6f5, 0x6a5340, 0.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4dd, 1.35);
  sun.position.set(80, 120, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 180;
  sun.shadow.camera.left = -40;
  sun.shadow.camera.right = 40;
  sun.shadow.camera.top = 40;
  sun.shadow.camera.bottom = -40;
  scene.add(sun);
  scene.add(sun.target);

  try {
    const faces = [];
    for (let i = 0; i < 6; i++) {
      const c = document.createElement('canvas');
      c.width = c.height = 16;
      const g = c.getContext('2d');
      g.fillStyle = i === 2 ? '#e7eef5' : i === 3 ? '#6a5644' : '#b7c6d4';
      g.fillRect(0, 0, 16, 16);
      faces.push(c);
    }
    const cube = new THREE.CubeTexture(faces);
    cube.needsUpdate = true;
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromCubemap(cube).texture;
    pm.dispose();
  } catch (e) { /* paint still reads under the sun */ }

  const world = R.createWorld();
  world.build(scene, renderer);
  const vehicle = R.createVehicle(world);
  const car = R.createCar(scene);
  const spawn0 = world.teleports[0];
  vehicle.reset({ x: spawn0.x, z: spawn0.z, heading: spawn0.heading, speed: 0, gear: 1, auto: true, drivetrain: '4WD' });
  vehicle._resetting = false;

  const audio = R.createAudio();
  const records = R.records();
  const keys = {};
  const edges = {};
  let started = false;
  let paused = false;
  let muted = false;
  let overviewMap = false;
  let camMode = 0;
  let atmo = 0;
  const atmos = [
    { name: '晴', fog: '#b7c6d2', bg: '#9eb6c9', dens: 0.0046, sun: 1.35, amb: 0.55, sunCol: '#fff4dd', hemi: '#d5e6f5', lights: false, rain: false },
    { name: '黄昏', fog: '#c48a62', bg: '#d4845a', dens: 0.0052, sun: 0.85, amb: 0.38, sunCol: '#ffb068', hemi: '#e7b089', lights: true, rain: false },
    { name: '降雨', fog: '#8e9aa6', bg: '#6d7c8a', dens: 0.0085, sun: 0.4, amb: 0.32, sunCol: '#d5dde6', hemi: '#b7c0c8', lights: true, rain: true },
    { name: '黄昏雨', fog: '#6e5348', bg: '#5c4038', dens: 0.009, sun: 0.32, amb: 0.24, sunCol: '#e29a62', hemi: '#c49a80', lights: true, rain: true }
  ];

  const mini = document.getElementById('minimap');
  const mctx = mini.getContext('2d');
  const el = {};
  ['drift', 'drift-ang', 'drift-dist', 'drift-score', 'drift-best', 'launch', 'sprint', 'toast', 'telemetry',
    'speed', 'gear', 'mode', 'rpmbar', 'drive', 'range', 'diff', 'fuel', 'weather', 'cp', 'handbook', 'pause', 'clickstart'
  ].forEach(function (id) { el[id] = document.getElementById(id); });

  const drift = { active: false, score: 0, dist: 0, best: records.bestDrift || 0, cool: 0, fail: false };
  const sprint = { t0: null, show: 0, text: '', best: records.best0100 || 0 };
  let cpOn = false;
  let cpIndex = 0;
  let cpTime = 0;
  let toastT = 0;
  let toastText = '';
  let debugInput = null;

  function toast(text) {
    toastText = text;
    toastT = 2.2;
  }

  function applyAtmo() {
    const a = atmos[atmo];
    scene.background.set(a.bg);
    scene.fog.color.set(a.fog);
    scene.fog.density = a.dens;
    sun.intensity = a.sun;
    sun.color.set(a.sunCol);
    hemi.intensity = a.amb;
    hemi.color.set(a.hemi);
    if (atmo === 1 || atmo === 3) sun.position.set(-40, 28, -20);
    else sun.position.set(80, 120, 40);
    vehicle.weather = { rain: a.rain };
    if (world.setAtmosphere) {
      world.setAtmosphere(a.fog, a.dens * 0.92, sun.position, a.rain ? '#5c6770' : '#7d8792', a.sunCol);
    }
    if (el.weather) el.weather.textContent = a.name;
  }
  applyAtmo();

  const dot = document.createElement('canvas');
  dot.width = dot.height = 32;
  const dg = dot.getContext('2d');
  const grd = dg.createRadialGradient(16, 16, 2, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  dg.fillStyle = grd;
  dg.fillRect(0, 0, 32, 32);
  const pTex = new THREE.CanvasTexture(dot);
  const PCOUNT = 700;
  const pPos = new Float32Array(PCOUNT * 3);
  const pCol = new Float32Array(PCOUNT * 3);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const points = new THREE.Points(pGeo, new THREE.PointsMaterial({
    size: 0.85, map: pTex, transparent: true, depthWrite: false, vertexColors: true, opacity: 0.85
  }));
  scene.add(points);
  const pool = [];
  for (let i = 0; i < PCOUNT; i++) pool.push({ i: i, life: 0, vx: 0, vy: 0, vz: 0, size: 1 });

  function burst(x, y, z, color, vel, life) {
    for (let n = 0; n < pool.length; n++) {
      const p = pool[n];
      if (p.life > 0) continue;
      p.life = life;
      p.vx = vel.x; p.vy = vel.y; p.vz = vel.z;
      pPos[p.i * 3] = x; pPos[p.i * 3 + 1] = y; pPos[p.i * 3 + 2] = z;
      pCol[p.i * 3] = color[0]; pCol[p.i * 3 + 1] = color[1]; pCol[p.i * 3 + 2] = color[2];
      return;
    }
  }

  const SK = 900;
  const skPos = new Float32Array(SK * 18);
  const skGeo = new THREE.BufferGeometry();
  skGeo.setAttribute('position', new THREE.BufferAttribute(skPos, 3));
  const skMesh = new THREE.Mesh(skGeo, new THREE.MeshBasicMaterial({ color: 0x141414, transparent: true, opacity: 0.82, depthWrite: false }));
  skMesh.frustumCulled = false;
  skMesh.renderOrder = 2;
  scene.add(skMesh);
  let skCursor = 0;
  const skLast = [null, null, null, null];

  function addSkid(i, x, y, z, nx, nz) {
    const prev = skLast[i];
    skLast[i] = { x: x, y: y, z: z };
    if (!prev || Math.hypot(x - prev.x, z - prev.z) > 2.5 || Math.hypot(x - prev.x, z - prev.z) < 0.05) return;
    const w = 0.28;
    const ox = nx * w, oz = nz * w;
    const base = (skCursor % SK) * 18;
    const y0 = Math.max(prev.y, y) + 0.06;
    const verts = [
      prev.x + ox, y0, prev.z + oz, prev.x - ox, y0, prev.z - oz, x - ox, y0, z - oz,
      prev.x + ox, y0, prev.z + oz, x - ox, y0, z - oz, x + ox, y0, z + oz
    ];
    for (let k = 0; k < 18; k++) skPos[base + k] = verts[k];
    skCursor++;
    skGeo.attributes.position.needsUpdate = true;
  }

  function readInput() {
    if (debugInput) return debugInput;
    const throttle = (keys.KeyW || keys.ArrowUp) ? 1 : 0;
    const brake = (keys.KeyS || keys.ArrowDown) ? 1 : 0;
    let steer = 0;
    if (keys.KeyA || keys.ArrowLeft) steer -= 1;
    if (keys.KeyD || keys.ArrowRight) steer += 1;
    const input = {
      throttle: throttle, brake: brake, steer: steer,
      handbrake: !!keys.Space,
      shiftUp: !!edges.KeyE,
      shiftDown: !!edges.KeyQ,
      toggleAuto: !!edges.KeyM,
      toggleDiff: !!edges.KeyX,
      toggleLow: !!edges.KeyL,
      cycleDrive: !!edges.KeyF,
      cycleRide: !!edges.KeyV
    };
    return input;
  }

  function teleport(index) {
    const t = world.teleports[index];
    if (!t) return;
    vehicle._resetting = true;
    vehicle.reset({ x: t.x, z: t.z, heading: t.heading, speed: 0, gear: 1, auto: vehicle.auto, drivetrain: vehicle.drivetrain, lowRange: false });
    vehicle._resetting = false;
    toast(t.name);
    camHold = 0;
  }
  let camHold = 1;

  function togglePause(on) {
    paused = on != null ? on : !paused;
    audio.setPaused(paused);
    el.pause.classList.toggle('hidden', !paused);
  }

  window.addEventListener('keydown', function (e) {
    if (e.repeat) return;
    const block = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'];
    if (block.indexOf(e.code) >= 0) e.preventDefault();
    if (!started) { started = true; audio.start(); el.clickstart.classList.add('hidden'); }
    keys[e.code] = true;
    edges[e.code] = true;
    if (e.code === 'Escape') togglePause();
    if (paused && e.code !== 'Escape') return;
    if (e.code === 'KeyH') el.handbook.classList.toggle('hidden');
    if (e.code === 'KeyB') el.telemetry.classList.toggle('hidden');
    if (e.code === 'KeyC') camMode = (camMode + 1) % 3;
    if (e.code === 'KeyU') { atmo = (atmo + 1) % atmos.length; applyAtmo(); toast(atmos[atmo].name); }
    if (e.code === 'KeyO') { muted = audio.toggleMute(); toast(muted ? '静音' : '声音开'); }
    if (e.code === 'Tab') overviewMap = !overviewMap;
    if (e.code === 'KeyN') {
      cpOn = !cpOn;
      cpIndex = 0;
      cpTime = 0;
      toast(cpOn ? '检查点挑战开始' : '自由驾驶');
    }
    if (e.code === 'KeyR') teleport(0);
    if (e.code === 'Digit1') teleport(0);
    if (e.code === 'Digit2') teleport(1);
    if (e.code === 'Digit3') teleport(2);
    if (e.code === 'Digit4') teleport(3);
    if (e.code === 'Digit5') teleport(4);
  });
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  canvas.addEventListener('pointerdown', function () {
    if (!started) { started = true; audio.start(); el.clickstart.classList.add('hidden'); }
  });
  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  document.querySelectorAll('[data-tp]').forEach(function (btn) {
    btn.addEventListener('click', function () { teleport(Number(btn.getAttribute('data-tp'))); togglePause(false); });
  });
  document.getElementById('resume').addEventListener('click', function () { togglePause(false); });
  document.getElementById('close-help').addEventListener('click', function () { el.handbook.classList.add('hidden'); });

  const camPos = new THREE.Vector3(
    spawn0.x - Math.sin(spawn0.heading) * 9,
    8,
    spawn0.z - Math.cos(spawn0.heading) * 9
  );
  let slipMix = 0;

  function updateCamera(dt) {
    const v = vehicle;
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    const rx = Math.cos(v.heading), rz = -Math.sin(v.heading);
    slipMix = slipMix + (v.bodySlip - slipMix) * Math.min(1, dt * 3);
    const speedFov = 68 + Math.min(16, v.speed * 0.25) + Math.min(9, Math.abs(slipMix) * 10);
    if (Math.abs(camera.fov - speedFov) > 0.2) {
      camera.fov = speedFov;
      camera.updateProjectionMatrix();
    }
    let tx, ty, tz, lx, ly, lz;
    if (camMode === 1) {
      tx = v.x - fx * 2.1 + rx * 0.7; ty = v.y + 1.15; tz = v.z - fz * 2.1 + rz * 0.7;
    } else if (camMode === 2) {
      tx = v.x + fx * 0.4; ty = v.y + 0.85; tz = v.z + fz * 0.4;
    } else {
      const side = -slipMix * 3.6;
      tx = v.x - fx * 8.6 + rx * side;
      ty = v.y + 3.15;
      tz = v.z - fz * 8.6 + rz * side;
    }
    const ground = world.sample(tx, tz);
    if (ty < ground.y + 1.1) ty = ground.y + 1.1;
    const k = camHold < 0.2 ? 1 : 1 - Math.exp(-dt * 3.4);
    camPos.x += (tx - camPos.x) * k;
    camPos.y += (ty - camPos.y) * k;
    camPos.z += (tz - camPos.z) * k;
    camera.position.copy(camPos);
    lx = v.x + fx * (camMode === 2 ? 8 : 5);
    ly = v.y + 0.7;
    lz = v.z + fz * (camMode === 2 ? 8 : 5);
    camera.lookAt(lx, ly, lz);
    camHold += dt;
    sun.position.set(v.x + (atmo === 1 || atmo === 3 ? -30 : 40), v.y + (atmo === 1 || atmo === 3 ? 18 : 50), v.z + 20);
    sun.target.position.set(v.x, v.y, v.z);
    sun.target.updateMatrixWorld();
  }

  function updateDrift(dt) {
    const v = vehicle;
    const ang = Math.abs(v.bodySlip) * 57.3;
    const kmh = v.speed * 3.6;
    const good = ang > 12 && kmh > 28 && v.gear > 0;
    if ((v.hitTree || v.crashPulse > 0.2) && drift.active) {
      drift.active = false;
      drift.fail = true;
      toast('漂移中断');
      return;
    }
    if (good) {
      if (!drift.active) { drift.active = true; drift.score = 0; drift.dist = 0; drift.fail = false; }
      drift.dist += v.speed * dt;
      drift.score += ang * v.speed * dt * 1.15;
      drift.cool = 0;
    } else if (drift.active) {
      drift.cool += dt;
      const dead = kmh < 14 && ang > 45;
      if (dead && drift.cool > 0.55) {
        drift.active = false;
        toast('漂移中断');
      } else if (drift.cool > 0.4 && ang < 8) {
        const s = Math.round(drift.score);
        drift.active = false;
        if (s > drift.best) {
          drift.best = s;
          records.bestDrift = s;
          R.saveRecords(records);
        }
        toast('漂移 ' + s);
      }
    }
    const show = drift.active || drift.cool < 1.2;
    el.drift.classList.toggle('hidden', !show);
    if (show) {
      el['drift-ang'].textContent = ang.toFixed(0) + '°';
      el['drift-dist'].textContent = drift.dist.toFixed(0) + ' m';
      el['drift-score'].textContent = Math.round(drift.active ? drift.score : drift.score).toString();
      el['drift-best'].textContent = '最佳 ' + Math.round(drift.best);
    }
  }

  function updateSprint(dt, now) {
    const v = vehicle;
    const kmh = v.speed * 3.6;
    if (kmh < 1.5 && v.gear > 0 && v.brake < 0.2) sprint.t0 = null;
    if (sprint.t0 == null && kmh > 2 && kmh < 12 && v.throttle > 0.55 && v.gear > 0) sprint.t0 = now;
    if (sprint.t0 != null && v.brake > 0.65) sprint.t0 = null;
    if (sprint.t0 != null && kmh >= 100) {
      const sec = now - sprint.t0;
      sprint.t0 = null;
      let bestNote = '';
      if (!sprint.best || sec < sprint.best) {
        sprint.best = sec;
        records.best0100 = sec;
        R.saveRecords(records);
        bestNote = '  新纪录';
      }
      sprint.text = '0–100  ' + sec.toFixed(2) + 's' + bestNote + (sprint.best ? '   最佳 ' + sprint.best.toFixed(2) + 's' : '');
      sprint.show = 3.4;
    }
    if (sprint.show > 0) {
      sprint.show -= dt;
      el.sprint.classList.remove('hidden');
      el.sprint.textContent = sprint.text;
    } else el.sprint.classList.add('hidden');
  }

  function updateHUD() {
    const v = vehicle;
    const kmh = Math.abs(v.speed) * 3.6;
    el.speed.textContent = Math.round(kmh).toString();
    el.gear.textContent = v.gearName();
    el.mode.textContent = v.auto ? 'AUTO' : '手动';
    el.drive.textContent = v.drivetrain === '4WD' ? '四驱' : v.drivetrain === 'RWD' ? '后驱' : '前驱';
    el.range.textContent = v.lowRange ? 'L' : 'H';
    el.diff.textContent = v.diffLock ? '锁止' : '开放';
    el.diff.classList.toggle('on', v.diffLock);
    el.fuel.textContent = (v.speed > 3 ? v.fuelPer100 : v.fuelLph).toFixed(1) + (v.speed > 3 ? ' L/100' : ' L/h');
    const rpmPct = clamp((v.rpm - 700) / 6000, 0, 1);
    el.rpmbar.style.width = (rpmPct * 100).toFixed(1) + '%';
    let launch = '';
    if (v.launchMode === '4WD') launch = 'LAUNCH READY';
    else if (v.launchMode === 'RWD') launch = 'LINE LOCK';
    else if (v.launchMode === 'FWD') launch = 'BURN';
    el.launch.textContent = launch;
    el.launch.classList.toggle('hidden', !launch);
    if (v.message) { toastText = v.message; toastT = Math.max(toastT, v.messageT); }
    if (toastT > 0) {
      el.toast.textContent = toastText;
      el.toast.classList.remove('hidden');
    } else el.toast.classList.add('hidden');
    if (cpOn) {
      el.cp.classList.remove('hidden');
      el.cp.textContent = 'CP ' + Math.min(cpIndex + 1, world.checkpoints.length) + '/' + world.checkpoints.length + '  ' + cpTime.toFixed(1) + 's';
    } else el.cp.classList.add('hidden');
    if (!el.telemetry.classList.contains('hidden')) {
      const names = { FL: '左前', FR: '右前', RL: '左后', RR: '右后' };
      let html = '';
      for (let i = 0; i < 4; i++) {
        const w = v.wheels[i];
        const cls = w.contact === '抓地' ? 'grip' : w.contact === '打滑' ? 'slip' : w.contact === '烧胎' ? 'burn' : 'air';
        html += '<div class="tel ' + cls + '"><b>' + names[w.id] + '</b><em>' + w.contact + '</em>' +
          '<span>' + (w.load / 1000).toFixed(1) + ' kN</span>' +
          '<span>' + Math.round(w.rpm) + ' rpm</span>' +
          '<span>滑移 ' + w.slipPct + '%</span></div>';
      }
      html += '<div class="tel-extra">驱动 ' + el.drive.textContent +
        ' · 差速 ' + (v.diffLock ? '锁止' : '开放') +
        ' · 俯仰 ' + (v.pitch * 57.3).toFixed(1) + '°' +
        ' · 侧倾 ' + (v.roll * 57.3).toFixed(1) + '°' +
        '<br>转速 ' + Math.round(v.rpm) + ' · 油耗 ' + v.fuelPer100.toFixed(1) + ' L/100km</div>';
      el.telemetry.innerHTML = html;
    }
  }

  function emitFX(dt) {
    const v = vehicle;
    const rain = atmos[atmo].rain;
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i];
      const slip = Math.max(Math.abs(w.slipRatio), Math.abs(w.slipAngle) * 1.2);
      if (!w.grounded) continue;
      if (w.contact === '烧胎' || (w.surface === 'asphalt' && slip > 0.35 && v.speed > 6)) {
        if (Math.random() < 0.8) burst(w.wx, w.gy + 0.3, w.wz, [0.86, 0.86, 0.84], { x: (Math.random() - 0.5) * 1.2, y: 1.4 + Math.random(), z: (Math.random() - 0.5) * 1.2 }, 0.8);
      }
      if (w.surface === 'asphalt' && (slip > 0.28 || w.contact === '烧胎')) {
        const nx = Math.cos(v.heading), nz = -Math.sin(v.heading);
        addSkid(i, w.wx, w.gy, w.wz, nx, nz);
      } else skLast[i] = null;
      if ((w.surface === 'gravel' || w.surface === 'dirt') && v.speed > 6 && Math.random() < 0.55) {
        burst(w.wx, w.gy + 0.25, w.wz, [0.72, 0.62, 0.42], { x: (Math.random() - 0.5) * 2, y: 1.2, z: (Math.random() - 0.5) * 2 }, 0.7);
      }
      if (w.surface === 'mud' && (slip > 0.2 || v.throttle > 0.4) && Math.random() < 0.7) {
        burst(w.wx, w.gy + 0.2, w.wz, [0.35, 0.22, 0.1], { x: (Math.random() - 0.5) * 3, y: 1.6 + Math.random(), z: (Math.random() - 0.5) * 3 }, 0.55);
      }
      if (w.surface === 'water' && v.waterDepth > 0.08 && v.speed > 1 && Math.random() < 0.75) {
        burst(w.wx, w.gy + v.waterDepth, w.wz, [0.75, 0.88, 0.95], { x: (Math.random() - 0.5) * 2.4, y: 2.2, z: (Math.random() - 0.5) * 2.4 }, 0.45);
      }
    }
    for (let e = 0; e < v.events.length; e++) {
      const ev = v.events[e];
      if (ev.type === 'backfire' || (ev.type === 'shift' && ev.down)) {
        const tips = car.exhaustPositions(v);
        tips.forEach(function (p) {
          burst(p.x, p.y, p.z, [1, 0.55, 0.2], { x: (Math.random() - 0.5), y: 0.8, z: (Math.random() - 0.5) }, 0.18);
        });
      }
      if (ev.type === 'impact' && !paused) audio.impact(ev.impulse || 1);
      if (ev.type === 'shift') audio.shift();
      if (ev.type === 'whoosh') audio.whoosh();
      if (ev.type === 'backfire') audio.backfire();
      if (ev.type === 'lock') audio.lock();
      if (ev.type === 'low') audio.low();
    }
    if (v.launchMode === '4WD' && Math.random() < 0.25) {
      const tips = car.exhaustPositions(v);
      burst(tips[0].x, tips[0].y, tips[0].z, [1, 0.45, 0.15], { x: 0, y: 0.6, z: 0 }, 0.12);
    }
    if (rain) {
      for (let n = 0; n < 8; n++) {
        burst(camera.position.x + (Math.random() - 0.5) * 30, camera.position.y + 8, camera.position.z + (Math.random() - 0.5) * 30,
          [0.75, 0.8, 0.85], { x: -2, y: -18, z: 1 }, 0.35);
      }
    }
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (p.life <= 0) { pPos[p.i * 3 + 1] = -999; continue; }
      p.life -= dt;
      p.vy -= 2.2 * dt;
      pPos[p.i * 3] += p.vx * dt;
      pPos[p.i * 3 + 1] += p.vy * dt;
      pPos[p.i * 3 + 2] += p.vz * dt;
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;
  }

  let last = performance.now();
  let fpsS = 0;
  let fpsN = 0;
  let fpsV = 60;

  let drawn = 0;
  function frame(now) {
    drawn += 1;
    if (!autoDrive || drawn < 2) requestAnimationFrame(frame);
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    fpsS += dt; fpsN++;
    if (fpsS >= 0.5) { fpsV = fpsN / fpsS; fpsS = 0; fpsN = 0; }
    if (autoDrive && started && !paused) {
      autoT += dt;
      const phases = root.__phases;
      let pick = phases[phases.length - 1].input;
      for (let i = 0; i < phases.length; i++) if (autoT < phases[i].until) { pick = phases[i].input; break; }
      debugInput = pick;
      if (autoT > 2 && autoT < 2.05) boot.textContent += 'launch ' + (vehicle.launchMode || '-') + ' rpm ' + Math.round(vehicle.rpm) + '\n';
      if (autoT > 6.2 && autoT < 6.3) {
        const finite = [vehicle.x, vehicle.y, vehicle.z, vehicle.rpm, vehicle.speed].every(Number.isFinite);
        boot.textContent += 'kmh ' + (vehicle.speed * 3.6).toFixed(1) + ' gear ' + vehicle.gearName() + ' finite ' + finite + ' fps ' + Math.round(fpsV) + '\n';
      }
    }
    if (!paused && started) {
      const input = readInput();
      vehicle.step(dt, input);
      world.pushOut(vehicle);
      if (vehicle.crashPulse > 0) vehicle.crashPulse -= dt;
      const contacts = vehicle.wheels.map(function (w) {
        return { x: w.wx, z: w.wz, surface: w.surface, slip: w.slipRatio, load: w.load };
      });
      world.deform(contacts, dt);
      world.syncMudMesh();
      if (cpOn) {
        cpTime += dt;
        const cp = world.checkpoints[cpIndex];
        if (cp && Math.hypot(vehicle.x - cp.x, vehicle.z - cp.z) < 9) {
          cpIndex++;
          if (cpIndex >= world.checkpoints.length) {
            toast('巡游完成 ' + cpTime.toFixed(1) + 's');
            cpOn = false;
          }
        }
      }
      updateDrift(dt);
      updateSprint(dt, now / 1000);
      let maxSlip = 0;
      vehicle.wheels.forEach(function (w) { maxSlip = Math.max(maxSlip, Math.abs(w.slipRatio), Math.abs(w.slipAngle)); });
      audio.update({
        rpm: vehicle.rpm,
        throttle: vehicle.throttle,
        boost: vehicle.launchMode === '4WD' ? 0.85 : vehicle.boost,
        slip: clamp(maxSlip, 0, 1),
        surface: vehicle.surface,
        speed: vehicle.speed,
        water: vehicle.waterDepth
      });
      emitFX(dt);
    }
    car.update(vehicle, dt, atmos[atmo].lights);
    updateCamera(dt);
    updateHUD();
    if (toastT > 0) toastT -= dt;
    world.drawMinimap(mctx, mini.width, mini.height, vehicle, overviewMap);
    const fpsEl = document.getElementById('fps');
    if (fpsEl) fpsEl.textContent = Math.round(fpsV) + ' fps';
    renderer.render(scene, camera);
    for (const k in edges) edges[k] = false;
    if (debugInput) debugInput.shiftUp = debugInput.shiftDown = false;
  }

  const boot = document.createElement('div');
  boot.id = 'bootlog';
  boot.style.cssText = 'display:none;position:fixed;left:8px;bottom:8px;color:#9f9;font:12px monospace;z-index:9;white-space:pre;pointer-events:none';
  document.body.appendChild(boot);
  window.addEventListener('error', function (ev) { boot.textContent += (ev.message || ev) + '\n'; });
  const origError = console.error;
  console.error = function () {
    boot.style.display = 'block';
    boot.textContent += Array.prototype.join.call(arguments, ' ') + '\n';
    origError.apply(console, arguments);
  };
  const autoDrive = /autodrive=1/.test(location.search || '');
  let autoT = 0;
  if (autoDrive) {
    started = true;
    el.clickstart.classList.add('hidden');
    const hold = { throttle: 1, brake: 0, steer: 0, handbrake: true };
    const go = { throttle: 1, brake: 0, steer: 0, handbrake: false };
    for (let i = 0; i < 70; i++) vehicle.step(1 / 60, hold);
    for (let i = 0; i < 180; i++) vehicle.step(1 / 60, go);
    boot.style.display = 'block';
    boot.textContent = 'kmh ' + (vehicle.speed * 3.6).toFixed(1) + ' gear ' + vehicle.gearName()
      + ' finite ' + [vehicle.x, vehicle.y, vehicle.z, vehicle.rpm].every(Number.isFinite);
    debugInput = go;
    root.__phases = [{ until: 99, input: go }];
  }

  root.RIDGE_GAME = {
    vehicle: vehicle,
    world: world,
    teleport: teleport,
    setDebugInput: function (v) { debugInput = v; },
    start: function () { started = true; el.clickstart.classList.add('hidden'); },
    get fps() { return fpsV; }
  };
  requestAnimationFrame(frame);
})(window);

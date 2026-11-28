const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ctx = { console, performance: { now: () => Date.now() }, Math };
ctx.globalThis = ctx;
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['src/core.js', 'src/physics.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
}
const R = ctx.RIDGE;
const fails = [];
function assert(cond, msg) {
  if (!cond) {
    fails.push(msg);
    console.log('FAIL', msg);
  } else console.log('OK  ', msg);
}
function input(over) {
  return Object.assign({
    throttle: 0, brake: 0, steer: 0, handbrake: false,
    shiftUp: false, shiftDown: false, toggleAuto: false,
    toggleDiff: false, toggleLow: false, cycleDrive: false, cycleRide: false
  }, over);
}
function run(v, seconds, make, dt) {
  dt = dt || 1 / 120;
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) v.step(dt, make(v, i * dt));
}
function settle(v, seconds) {
  run(v, seconds || 0.6, () => input({}));
}

const flat = R.flatTerrain(1.06, 0);

console.log('\n== straight accel and upshift ==');
{
  const v = R.createVehicle(flat);
  v.reset({ speed: 0, auto: false, gear: 3, drivetrain: '4WD' });
  settle(v, 0.4);
  run(v, 1.2, () => input({ throttle: 1 }));
  const before = { speed: v.speed, rpm: v.rpm, gear: v.gear, x: v.z };
  console.log('  pre', v.gear, v.rpm.toFixed(0), (v.speed * 3.6).toFixed(1));
  let minMul = 1;
  let minSpeed = v.speed;
  v.step(1 / 120, input({ throttle: 1, shiftUp: true }));
  for (let i = 0; i < 20; i++) {
    v.step(1 / 120, input({ throttle: 1 }));
    minMul = Math.min(minMul, v.torqueMul);
    minSpeed = Math.min(minSpeed, v.speed);
  }
  console.log('  post', v.gear, v.rpm.toFixed(0), (v.speed * 3.6).toFixed(1), 'mul', minMul.toFixed(2));
  assert(v.gear === before.gear + 1, 'upshift 3 to 4 without brake');
  assert(minMul >= 0.9, 'shift keeps >=90% torque (min ' + minMul.toFixed(2) + ')');
  assert(minSpeed > before.speed * 0.85, 'speed not dumped during upshift');
  assert(v.auto === false, 'stays manual');
}

console.log('\n== downshift rev match ==');
{
  const v = R.createVehicle(flat);
  v.reset({ speed: 18, auto: false, gear: 4, drivetrain: 'RWD', rpm: 3200 });
  settle(v, 0.3);
  run(v, 0.4, () => input({ throttle: 0.7 }));
  const rpm0 = v.rpm;
  const spd0 = v.speed;
  console.log('  pre', v.gear, rpm0.toFixed(0), (spd0 * 3.6).toFixed(1));
  let backfire = false;
  v.step(1 / 120, input({ throttle: 0.9, shiftDown: true }));
  backfire = v.events.some((e) => e.type === 'backfire') || backfire;
  for (let i = 0; i < 30; i++) {
    v.step(1 / 120, input({ throttle: 0.9 }));
    if (v.events.some((e) => e.type === 'backfire')) backfire = true;
  }
  console.log('  post', v.gear, v.rpm.toFixed(0), (v.speed * 3.6).toFixed(1));
  assert(v.gear === 3, 'downshift 4 to 3');
  assert(backfire, 'downshift backfire event');
  assert(v.rpm > rpm0 * 1.05, 'rev-match raised rpm ' + rpm0.toFixed(0) + ' -> ' + v.rpm.toFixed(0));
  assert(v.speed > spd0 * 0.8, 'downshift keeps speed');
}

console.log('\n== reverse gate ==');
{
  const v = R.createVehicle(flat);
  v.reset({ speed: 5, auto: false, gear: 1, drivetrain: '4WD' });
  settle(v, 0.2);
  run(v, 0.3, () => input({ throttle: 0.3 }));
  v.step(1 / 120, input({ shiftDown: true, brake: 0 }));
  assert(v.gear === 1, 'Q in 1st without brake stays in 1');
  assert(v.message.indexOf('踩刹车') >= 0, 'warns 踩刹车切入倒挡 (' + v.message + ')');
  const spd = v.speed;
  v.step(1 / 120, input({ shiftDown: true, brake: 1, throttle: 0 }));
  for (let i = 0; i < 12; i++) v.step(1 / 120, input({ brake: 1 }));
  console.log('  after R', v.gear, 'kmh', (v.speed * 3.6).toFixed(1), 'vLong', v.vLong.toFixed(2));
  assert(v.gear < 0, 'brake+Q selects R while still rolling');
  assert(Math.abs(v.vLong) > 1.2 || v.speed > 2, 'speed not zeroed on R select');
  const v0 = v.vLong;
  run(v, 0.7, () => input({ throttle: 1, brake: 0 }));
  console.log('  powered R vLong', v0.toFixed(2), '->', v.vLong.toFixed(2), 'kmh', (v.speed * 3.6).toFixed(1));
  assert(v.vLong < v0 - 0.4, 'reverse gear drives opposite the rolling direction');
  v.step(1 / 120, input({ shiftUp: true, brake: 1, throttle: 0 }));
  for (let i = 0; i < 12; i++) v.step(1 / 120, input({ brake: 1 }));
  assert(v.gear === 1, 'brake+E from R selects 1');
}

console.log('\n== auto takeover ==');
{
  const v = R.createVehicle(flat);
  v.reset({ speed: 16, auto: true, gear: 4, drivetrain: '4WD', rpm: 3000 });
  settle(v, 0.2);
  v.step(1 / 120, input({ throttle: 0.5, shiftDown: true }));
  assert(v.auto === false, 'Q takes manual immediately');
}

console.log('\n== low range speed gate ==');
{
  const v = R.createVehicle(flat);
  v.reset({ speed: 16, auto: false, gear: 3 });
  v.step(1 / 60, input({ toggleLow: true }));
  assert(v.lowRange === false, 'L blocked above 35 km/h');
  v.reset({ speed: 6, auto: false, gear: 1 });
  v.step(1 / 60, input({ toggleLow: true }));
  assert(v.lowRange === true, 'L engages below 35 km/h');
}

function launchTrial(mode) {
  const v = R.createVehicle(flat);
  v.reset({ speed: 0, auto: false, gear: 1, drivetrain: mode });
  settle(v, 0.3);
  const z0 = v.z;
  run(v, 0.9, () => input({ throttle: 1, handbrake: true }));
  const frontW = (Math.abs(v.wheels[0].omega) + Math.abs(v.wheels[1].omega)) / 2;
  const rearW = (Math.abs(v.wheels[2].omega) + Math.abs(v.wheels[3].omega)) / 2;
  const moved = Math.hypot(v.x, v.z - z0);
  console.log(' ', mode, 'rpm', v.rpm.toFixed(0), 'frontΩ', frontW.toFixed(1), 'rearΩ', rearW.toFixed(1),
    'move', moved.toFixed(2), 'mode', v.launchMode, 'kmh', (v.speed * 3.6).toFixed(1));
  return { v, frontW, rearW, moved, z0 };
}

console.log('\n== launch FWD / RWD / 4WD ==');
{
  const f = launchTrial('FWD');
  assert(f.v.launchMode === 'FWD', 'FWD launch mode');
  assert(f.frontW > 25 && f.rearW < 8, 'FWD fronts spin, rears locked');
  assert(f.moved < 1.3, 'FWD body stays put (' + f.moved.toFixed(2) + 'm)');
  run(f.v, 1.6, () => input({ throttle: 1, handbrake: false }));
  console.log('  FWD release kmh', (f.v.speed * 3.6).toFixed(1));
  assert(f.v.speed * 3.6 > 35, 'FWD launches after release');

  const r = launchTrial('RWD');
  assert(r.v.launchMode === 'RWD', 'RWD line lock');
  assert(r.rearW > 25 && r.frontW < 10, 'RWD rears spin, fronts locked');
  assert(r.v.rpm > 4700 && r.v.rpm < 6200, 'RWD rpm in 4800-6000 band (' + r.v.rpm.toFixed(0) + ')');
  assert(r.moved < 1.5, 'RWD body held');
  run(r.v, 2.2, () => input({ throttle: 1, handbrake: false }));
  console.log('  RWD release kmh', (r.v.speed * 3.6).toFixed(1));
  assert(r.v.speed * 3.6 > 55, 'RWD launches hard');

  const a = launchTrial('4WD');
  assert(a.v.launchMode === '4WD', '4WD launch mode');
  assert(a.v.rpm > 4400 && a.v.rpm < 5300, '4WD rpm launch window (' + a.v.rpm.toFixed(0) + ')');
  assert(a.moved < 1.2, '4WD body held');
  let t100 = null;
  let t = 0;
  const dt = 1 / 120;
  while (t < 12) {
    a.v.step(dt, input({ throttle: 1 }));
    t += dt;
    if (a.v.speed * 3.6 >= 100) { t100 = t; break; }
  }
  console.log('  4WD 0-100', t100 && t100.toFixed(2));
  assert(t100 && t100 < 8 && t100 > 1.5, '4WD 0-100 in a strong window (' + t100 + ')');
}

console.log('\n== high speed handbrake is drift not line-lock ==');
{
  const v = R.createVehicle(flat);
  v.reset({ speed: 20, auto: false, gear: 3, drivetrain: 'RWD', rpm: 4200 });
  settle(v, 0.2);
  run(v, 0.4, () => input({ throttle: 0.6, handbrake: true, steer: 1 }));
  assert(v.launchMode == null, 'above 12 km/h handbrake is not launch');
  console.log('  slip deg', (Math.abs(v.bodySlip) * 57.3).toFixed(1), 'kmh', (v.speed * 3.6).toFixed(1));
}

function driftRun(throttle) {
  const v = R.createVehicle(flat);
  v.reset({ speed: 22, auto: false, gear: 2, drivetrain: 'RWD', rpm: 4200 });
  const dt = 1 / 120;
  let t = 0;
  let slipTime = 0;
  let minSpeedWhileSlide = 99;
  const trace = [];
  while (t < 4.2) {
    let steer = 0.85;
    let hb = t < 0.38;
    let thr = t < 0.38 ? 0.25 : throttle;
    if (t >= 0.38) {
      const slip = v.bodySlip;
      steer = clampSteer(slip * 1.15);
    }
    v.step(dt, input({ throttle: thr, handbrake: hb, steer: steer }));
    t += dt;
    if (t > 0.7 && Math.abs(v.bodySlip) > 0.18) {
      slipTime += dt;
      minSpeedWhileSlide = Math.min(minSpeedWhileSlide, v.speed);
    }
    if (Math.abs(t % 0.5) < dt) trace.push((t.toFixed(1) + ' kmh=' + (v.speed * 3.6).toFixed(0) + ' slip=' + (v.bodySlip * 57.3).toFixed(0)));
  }
  return { v, slipTime, minSpeedWhileSlide, trace };
}
function clampSteer(s) { return Math.max(-1, Math.min(1, s)); }

console.log('\n== drift with throttle vs without ==');
{
  const on = driftRun(1);
  const off = driftRun(0);
  console.log('  ON ', on.trace.join(' | '));
  console.log('  OFF', off.trace.join(' | '));
  console.log('  slipTime on/off', on.slipTime.toFixed(2), off.slipTime.toFixed(2),
    'end kmh', (on.v.speed * 3.6).toFixed(1), (off.v.speed * 3.6).toFixed(1));
  assert(on.slipTime > 1.2, 'throttle drift holds angle (' + on.slipTime.toFixed(2) + 's)');
  assert(on.v.speed > 11, 'throttle drift keeps speed (' + (on.v.speed * 3.6).toFixed(1) + ' km/h)');
  assert(off.v.speed < on.v.speed * 0.65, 'no-throttle bleeds speed faster');
  assert(off.v.speed < 12, 'no-throttle falls off (' + (off.v.speed * 3.6).toFixed(1) + ' km/h)');
}

console.log('\n== open diff vs locker ==');
{
  const hole = {
    sample(x) {
      const right = x > 0.25;
      return { y: right ? -3 : 0, mu: 1.05, surface: 'rock', waterDepth: 0, sink: 0, hardness: 1 };
    }
  };
  function trial(lock) {
    const v = R.createVehicle(hole);
    v.reset({ speed: 0, auto: false, gear: 1, drivetrain: '4WD', diffLock: lock, lowRange: true });
    settle(v, 0.35);
    run(v, 1.3, () => input({ throttle: 1 }));
    const left = (Math.abs(v.wheels[0].omega) + Math.abs(v.wheels[2].omega)) / 2;
    const right = (Math.abs(v.wheels[1].omega) + Math.abs(v.wheels[3].omega)) / 2;
    console.log('  lock', lock, 'kmh', (v.speed * 3.6).toFixed(2), 'ΩL', left.toFixed(1), 'ΩR', right.toFixed(1),
      'contacts', v.wheels.map((w) => w.id + ':' + w.contact).join(' '));
    return { v, left, right };
  }
  const open = trial(false);
  const locked = trial(true);
  assert(open.right > open.left * 2.2 && open.right > 20, 'open diff spins the unloaded side');
  assert(open.v.speed < 1.6, 'open diff does not drive away (' + open.v.speed.toFixed(2) + ')');
  assert(locked.v.speed > 2.2, 'locker pulls the car (' + (locked.v.speed * 3.6).toFixed(1) + ' km/h)');
}

console.log('\n== finite under noisy input ==');
{
  const v = R.createVehicle(flat);
  v.reset({ speed: 0, auto: true, gear: 1, drivetrain: '4WD' });
  let ok = true;
  for (let i = 0; i < 120 * 20; i++) {
    const t = i / 120;
    v.step(1 / 120, input({
      throttle: (Math.sin(t * 3) * 0.5 + 0.5),
      brake: Math.sin(t * 1.7) > 0.65 ? 1 : 0,
      steer: Math.sin(t * 2.2),
      handbrake: Math.sin(t * 0.7) > 0.82,
      shiftUp: Math.sin(t * 5) > 0.97,
      shiftDown: Math.sin(t * 4) > 0.97
    }));
    if (![v.x, v.y, v.z, v.vx, v.vz, v.rpm, v.heading].every(Number.isFinite)) ok = false;
  }
  assert(ok, '20s noisy drive stays finite');
  console.log('  end kmh', (v.speed * 3.6).toFixed(1), 'gear', v.gearName(), 'y', v.y.toFixed(2));
}

console.log('\n' + (fails.length ? fails.length + ' FAILED' : 'ALL PASSED'));
if (fails.length) {
  fails.forEach((f) => console.log(' -', f));
  process.exit(1);
}

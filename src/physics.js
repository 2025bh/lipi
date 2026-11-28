/* RIDGELINE vehicle: 8-speed gearbox, launch control, drift-capable tires, open diff. */
(function (root) {
  const R = root.RIDGE = root.RIDGE || {};
  const clamp = R.clamp;
  const lerp = R.lerp;
  const approach = R.approach;

  const MASS = 2680;
  const GRAV = 9.81;
  const WR = 0.41;
  const WB = 2.89;
  const TRACK = 1.72;
  const FINAL = 3.55;
  const LOW = 2.72;
  const REDLINE = 6500;
  const IDLE = 780;
  const PEAK = 1040;
  const WHEEL_I = 1.45;
  const SHIFT_TIME = 0.07;
  const SHIFT_KEEP = 0.94;
  const GEARS = { 1: 4.96, 2: 3.30, 3: 2.34, 4: 1.76, 5: 1.36, 6: 1.07, 7: 0.86, 8: 0.71 };
  const REVERSE = -3.40;
  const HALF_WB = WB * 0.5;
  const HALF_TR = TRACK * 0.5;
  const LAYOUT = [
    { id: 'FL', lx: -HALF_TR, lz: HALF_WB, axle: 'F', steer: true },
    { id: 'FR', lx: HALF_TR, lz: HALF_WB, axle: 'F', steer: true },
    { id: 'RL', lx: -HALF_TR, lz: -HALF_WB, axle: 'R', steer: false },
    { id: 'RR', lx: HALF_TR, lz: -HALF_WB, axle: 'R', steer: false }
  ];

  function ratioOf(gear) {
    if (gear < 0) return REVERSE;
    return GEARS[gear] || GEARS[1];
  }

  function engineTorque(rpm, throttle) {
    const r = clamp(rpm, 0, 7200);
    let k;
    if (r < 1000) k = lerp(0.28, 0.5, r / 1000);
    else if (r < 1700) k = lerp(0.5, 0.92, (r - 1000) / 700);
    else if (r < 4700) k = lerp(0.92, 1, (r - 1700) / 3000);
    else if (r < 6100) k = lerp(1, 0.86, (r - 4700) / 1400);
    else k = lerp(0.86, 0.42, (r - 6100) / 900);
    return k * PEAK * clamp(throttle, 0, 1);
  }

function pacejkaLong(slip) {
  const s = Math.sign(slip) || 0;
  const a = Math.abs(slip);
  const peak = 0.16;
  let y;
  if (a < peak) y = Math.sin((a / peak) * 1.5708);
  else y = 0.96 - 0.06 * clamp((a - peak) / 1.1, 0, 1);
  return s * y;
}

function pacejkaLat(slip) {
  const s = Math.sign(slip) || 0;
  const a = Math.abs(slip);
  const peak = 0.15;
  let y;
  if (a < peak) y = Math.sin((a / peak) * 1.5708);
  else y = lerp(1, 0.38, clamp((a - peak) / 0.85, 0, 1));
  return s * y;
}

  function hangOf(ride) {
    if (ride === 'low') return 0.40;
    if (ride === 'high') return 0.76;
    return 0.56;
  }

  function bellyOf(ride) {
    if (ride === 'low') return 0.28;
    if (ride === 'high') return 0.62;
    return 0.42;
  }

  R.flatTerrain = function (mu, y) {
    const m = mu == null ? 1.06 : mu;
    const gy = y || 0;
    return {
      sample() {
        return { y: gy, mu: m, surface: 'asphalt', waterDepth: 0, sink: 0, hardness: 1 };
      }
    };
  };

  R.createVehicle = function (terrain) {
    const wheels = LAYOUT.map(function (L) {
      return {
        id: L.id, lx: L.lx, lz: L.lz, axle: L.axle, steer: L.steer,
        omega: 0, comp: 0, load: MASS * GRAV * 0.25, grounded: true,
        slipRatio: 0, slipAngle: 0, contact: '抓地', rpm: 0, slipPct: 0,
        wx: 0, wz: 0, gy: 0, mu: 1, surface: 'asphalt', driveT: 0,
        prevGround: true, impact: 0, hardness: 1
      };
    });

    const v = {
      x: 0, y: 1.0, z: 0,
      vx: 0, vy: 0, vz: 0,
      heading: 0, yawRate: 0,
      pitch: 0, roll: 0, pitchRate: 0, rollRate: 0,
      speed: 0, vLong: 0, vLat: 0, bodySlip: 0,
      gear: 1, auto: true, rpm: IDLE,
      drivetrain: '4WD', lowRange: false, diffLock: false, ride: 'mid',
      steerAngle: 0, shiftTimer: 0, pendingGear: 1, pulse: 0,
      torqueMul: 1, launchMode: null, launchBoost: 0, boost: 0,
      message: '', messageT: 0,
      fuelPer100: 0, fuelLph: 0,
      wheels: wheels, events: [],
      time: 0, throttle: 0, brake: 0, handbrake: false,
      scraping: false, waterDepth: 0, surface: 'asphalt',
      hitTree: false, crashPulse: 0,
      _good: null
    };

    function say(text) { v.message = text; v.messageT = 2.1; }

    function snapshot() {
      v._good = {
        x: v.x, y: v.y, z: v.z, vx: v.vx, vy: v.vy, vz: v.vz,
        heading: v.heading, yawRate: v.yawRate, pitch: v.pitch, roll: v.roll,
        rpm: v.rpm, gear: v.gear
      };
    }

    function restore() {
      const g = v._good;
      if (!g) return;
      v.x = g.x; v.y = g.y; v.z = g.z;
      v.vx = 0; v.vy = 0; v.vz = 0;
      v.heading = g.heading; v.yawRate = 0;
      v.pitch = 0; v.roll = 0; v.pitchRate = 0; v.rollRate = 0;
      v.rpm = IDLE;
    }

    function requestShift(dir, input) {
      if (v.shiftTimer > 0) return;
      if (v.auto) {
        v.auto = false;
        say('手动模式');
      }
      const g = v.gear;
      const kmh = Math.abs(v.speed) * 3.6;
      if (dir < 0 && g === 1) {
        if (input.brake < 0.25) { say('踩刹车切入倒挡'); return; }
        if (kmh > 25) { say('减速到 25 km/h 内再切入倒挡'); return; }
        beginShift(-1, false);
        return;
      }
      if (dir > 0 && g < 0) {
        if (input.brake < 0.25) { say('踩刹车切入前进挡'); return; }
        if (kmh > 25) { say('减速到 25 km/h 内再切入前进挡'); return; }
        beginShift(1, false);
        return;
      }
      if (g < 0) return;
      const next = g + dir;
      if (next < 1 || next > 8) return;
      if (dir < 0) {
        const pred = v.rpm * Math.abs(ratioOf(next) / ratioOf(g));
        if (pred > 10500) { say('转速过高'); return; }
        beginShift(next, true);
      } else beginShift(next, false);
    }

    function beginShift(next, down) {
      v.shiftTimer = SHIFT_TIME;
      v.pendingGear = next;
      v.events.push({ type: 'shift', down: down, gear: next });
      if (down) {
        const pred = v.rpm * Math.abs(ratioOf(next) / ratioOf(v.gear));
        v.rpm = clamp(Math.max(v.rpm, pred), IDLE, 6900);
        v.pulse = 0.2;
        v.events.push({ type: 'backfire' });
      } else {
        v.events.push({ type: 'whoosh' });
      }
    }

    function autoShift(input) {
      if (!v.auto || v.shiftTimer > 0 || v.launchMode || v.gear < 0) return;
      if (v._autoCd > 0) return;
      const braking = input.brake > 0.35;
      if (v.gear < 8 && v.rpm > 6350 && v.speed > 6 && input.throttle > 0.2 && !braking) {
        beginShift(v.gear + 1, false);
        v.auto = true;
        v._autoCd = 0.45;
      } else if (v.gear > 1 && v.rpm < (braking ? 3600 : 1750) && v.speed > 3) {
        const pred = v.rpm * Math.abs(ratioOf(v.gear - 1) / ratioOf(v.gear));
        if (pred < 8000) {
          beginShift(v.gear - 1, true);
          v.auto = true;
          v._autoCd = braking ? 0.22 : 0.4;
        }
      }
    }

    v.reset = function (pose) {
      pose = pose || {};
      v.x = pose.x || 0;
      v.z = pose.z || 0;
      v.heading = pose.heading || 0;
      v.vx = 0; v.vy = 0; v.vz = 0; v.yawRate = 0;
      v.pitch = 0; v.roll = 0; v.pitchRate = 0; v.rollRate = 0;
      const spd = pose.speed || 0;
      const fx = Math.sin(v.heading);
      const fz = Math.cos(v.heading);
      v.vx = fx * spd;
      v.vz = fz * spd;
      v.speed = Math.abs(spd);
      v.gear = pose.gear != null ? pose.gear : 1;
      v.rpm = pose.rpm || (spd > 1 ? 2200 : IDLE);
      v.auto = pose.auto != null ? pose.auto : v.auto;
      if (pose.drivetrain) v.drivetrain = pose.drivetrain;
      if (pose.lowRange != null) v.lowRange = pose.lowRange;
      if (pose.diffLock != null) v.diffLock = pose.diffLock;
      if (pose.ride) v.ride = pose.ride;
      v.steerAngle = 0;
      v.shiftTimer = 0;
      v.pulse = 0;
      v._autoCd = 0;
      v.launchMode = null;
      v.launchBoost = 0;
      v.hitTree = false;
      v.crashPulse = 0;
      v.waterDepth = 0;
      const sample = terrain.sample(v.x, v.z);
      v.y = (sample.y || 0) + WR + hangOf(v.ride) - 0.1;
      const wom = spd / WR;
      for (let i = 0; i < wheels.length; i++) {
        wheels[i].omega = wom;
        wheels[i].comp = 0.1;
        wheels[i].prevGround = true;
      }
      v.message = '';
      v.messageT = 0;
      snapshot();
    };

    function substep(dt, input, first) {
      v.throttle = input.throttle || 0;
      v.brake = input.brake || 0;
      v.handbrake = !!input.handbrake;
      v.speed = Math.hypot(v.vx, v.vz);
      if (v._autoCd > 0) v._autoCd -= dt;
      if (v.pulse > 0) v.pulse -= dt;
      if (v.messageT > 0) {
        v.messageT -= dt;
        if (v.messageT <= 0) v.message = '';
      }
      if (v.shiftTimer > 0) {
        v.shiftTimer -= dt;
        if (v.shiftTimer <= 0) {
          v.gear = v.pendingGear;
          v.shiftTimer = 0;
        }
      }

      if (first) {
        if (input.shiftDown) requestShift(-1, input);
        if (input.shiftUp) requestShift(1, input);
        if (input.toggleAuto) {
          v.auto = !v.auto;
          say(v.auto ? '自动模式' : '手动模式');
          v.events.push({ type: 'shift' });
        }
        if (input.toggleDiff) {
          v.diffLock = !v.diffLock;
          say(v.diffLock ? '差速锁锁止' : '差速锁打开');
          v.events.push({ type: 'lock' });
        }
        if (input.toggleLow) {
          const kmh = Math.abs(v.speed) * 3.6;
          if (kmh > 35) say('35 km/h 以下才能切换低速挡');
          else {
            v.lowRange = !v.lowRange;
            say(v.lowRange ? '低速四驱 L' : '高速挡 H');
            v.events.push({ type: 'low' });
          }
        }
        if (input.cycleDrive) {
          v.drivetrain = v.drivetrain === '4WD' ? 'RWD' : v.drivetrain === 'RWD' ? 'FWD' : '4WD';
          say(v.drivetrain === '4WD' ? '四驱' : v.drivetrain === 'RWD' ? '后驱' : '前驱');
          v.events.push({ type: 'shift' });
        }
        if (input.cycleRide) {
          v.ride = v.ride === 'mid' ? 'high' : v.ride === 'high' ? 'low' : 'mid';
          say(v.ride === 'high' ? '底盘升高' : v.ride === 'low' ? '底盘降低' : '底盘标准');
        }
        if (v.handbrake && !v._hbWas && !v.launchMode && v.speed > 8) {
          const dir = Math.sign(v.steerAngle || input.steer || 0);
          if (dir) v.yawRate += dir * clamp(0.4 + v.speed * 0.028, 0.45, 1.2);
        }
        v._hbWas = !!v.handbrake;
        autoShift(input);
      }

      const fx = Math.sin(v.heading);
      const fz = Math.cos(v.heading);
      const rx = Math.cos(v.heading);
      const rz = -Math.sin(v.heading);
      v.vLong = v.vx * fx + v.vz * fz;
      v.vLat = v.vx * rx + v.vz * rz;
      v.speed = Math.hypot(v.vx, v.vz);
      v.bodySlip = Math.atan2(v.vLat, Math.max(Math.abs(v.vLong), 0.45));

      const kmh = v.speed * 3.6;
      const wantLaunch = v.handbrake && v.throttle > 0.45 && v.gear >= 1 && kmh < (v.launchMode ? 12 : 10);
      if (wantLaunch) v.launchMode = v.drivetrain;
      else if (!v.handbrake || kmh > 12 || v.gear < 1) {
        if (v.launchMode && !v.handbrake) {
          v.launchBoost = v.launchMode === '4WD' ? 0.42 : 1;
          v._hook = 0.55;
          if (v.launchMode === '4WD') v.events.push({ type: 'backfire' });
        }
        v.launchMode = null;
      }
      if (v._hook > 0) v._hook -= dt;
      v.launchBoost = Math.max(0, v.launchBoost - dt * (v.drivetrain === '4WD' ? 0.55 : 0.42));
      v.boost = v.launchMode === '4WD' ? clamp((v.rpm - 2000) / 3200, 0, 1) : clamp((v.throttle * v.rpm - 1500) / 5000, 0, 1);

      const maxSteer = lerp(0.66, 0.24, clamp(v.speed / 46, 0, 1));
      const drifting = Math.abs(v.bodySlip) > 0.16 && v.speed > 6;
      const steerIn = input.steer || 0;
      const counter = drifting && Math.sign(steerIn) !== 0 && Math.sign(steerIn) === Math.sign(v.bodySlip) ? 1.62 : 1;
      const target = clamp(steerIn, -1, 1) * maxSteer;
      if (Math.abs(steerIn) < 0.04) v.steerAngle *= Math.exp(-dt * (v.speed > 3 ? 5.2 : 2.0));
      else v.steerAngle = approach(v.steerAngle, target, dt, 2.6 * maxSteer * counter / Math.max(0.2, maxSteer));

      const totalRatio = ratioOf(v.gear) * FINAL * (v.lowRange ? LOW : 1);
      let tEng = engineTorque(v.rpm, v.launchMode === '4WD' ? Math.max(v.throttle, 0.85) : v.throttle);
      if (v.rpm > REDLINE) tEng *= clamp(1 - (v.rpm - REDLINE) / 500, 0.08, 1);
      let mul = 1;
      if (v.shiftTimer > 0) mul *= SHIFT_KEEP;
      if (v.pulse > 0) mul *= 1.3;
      mul *= 1 + v.launchBoost;
      v.torqueMul = mul;
      let Tengine = tEng * totalRatio * 0.9 * mul;

      const rain = v.weather && v.weather.rain ? 0.8 : 1;
      const hang = hangOf(v.ride);
      let sumFx = 0;
      let sumFz = 0;
      let sumFyaw = 0;
      let sumSpring = 0;
      let pitchM = 0;
      let rollM = 0;
      let depthMax = 0;
      let surfVote = 'dirt';
      let surfScore = -1;

      for (let i = 0; i < wheels.length; i++) {
        const w = wheels[i];
        const ox = rx * w.lx + fx * w.lz;
        const oz = rz * w.lx + fz * w.lz;
        w.wx = v.x + ox;
        w.wz = v.z + oz;
        const s = terrain.sample(w.wx, w.wz) || { y: 0, mu: 0.8, surface: 'dirt', waterDepth: 0, sink: 0, hardness: 1 };
        w.gy = s.y || 0;
        w.surface = s.surface || 'dirt';
        w.hardness = s.hardness == null ? 1 : s.hardness;
        let mu = (s.mu == null ? 0.8 : s.mu) * rain;
        if (s.surface === 'asphalt' && v.weather && v.weather.rain) mu *= 0.86;
        if ((s.sink || 0) > 0.05) mu *= clamp(1 - s.sink * 0.7, 0.35, 1);
        w.mu = mu;
        if ((s.waterDepth || 0) > depthMax) depthMax = s.waterDepth;
        const sc = s.surface === 'asphalt' ? 3 : 1;
        if (sc > surfScore) { surfScore = sc; surfVote = s.surface; }

        const hubY = v.y + v.pitch * w.lz + v.roll * w.lx - hang;
        const hubVel = v.vy + v.pitchRate * w.lz + v.rollRate * w.lx;
        let pen = (w.gy + WR) - hubY;
        if ((s.sink || 0) > 0) pen += Math.min(0.12, s.sink * 0.25);
        w.grounded = pen > -0.05;
        w.comp = w.grounded ? clamp(pen, 0, 0.38) : 0;
        let spring = w.grounded ? w.comp * 56000 - hubVel * 7800 : 0;
        if (spring < 0) spring = 0;
        if (spring > 48000) spring = 48000;
        w.load = spring;
        w._spring = spring;
        w._ox = ox;
        w._oz = oz;
        if (w.grounded && !w.prevGround) {
          const imp = clamp((-hubVel) * 0.18 + w.comp * 2.2, 0, 8);
          w.impact = imp;
          if (imp > 0.85 && !v._resetting) v.events.push({ type: 'impact', impulse: imp, wheel: w.id });
        } else w.impact = Math.max(0, w.impact - dt * 4);
        w.prevGround = w.grounded;
      }

      const arbF = (wheels[0].grounded && wheels[1].grounded)
        ? clamp((wheels[0].comp - wheels[1].comp) * 7000, -5000, 5000) : 0;
      const arbR = (wheels[2].grounded && wheels[3].grounded)
        ? clamp((wheels[2].comp - wheels[3].comp) * 5600, -4200, 4200) : 0;
      wheels[0]._spring += arbF;
      wheels[1]._spring -= arbF;
      wheels[2]._spring += arbR;
      wheels[3]._spring -= arbR;
      for (let i = 0; i < 4; i++) {
        if (wheels[i]._spring < 0) wheels[i]._spring = 0;
        wheels[i].load = wheels[i].grounded ? wheels[i]._spring : 0;
        sumSpring += wheels[i]._spring;
        pitchM += wheels[i]._spring * wheels[i].lz;
        rollM += wheels[i]._spring * wheels[i].lx;
      }

      const driveFront = v.drivetrain !== 'RWD';
      const driveRear = v.drivetrain !== 'FWD';
      const lineLock = v.launchMode === 'RWD';
      const fwdBurn = v.launchMode === 'FWD';
      const awdHold = v.launchMode === '4WD';
      const driftHand = v.handbrake && !v.launchMode;

      function capOf(w) {
        if (!w.grounded) return 12;
        return w.load * w.mu * WR + 20;
      }
      function splitAxle(T, wL, wR) {
        const capL = capOf(wL);
        const capR = capOf(wR);
        const sign = Math.sign(T) || 1;
        const Tabs = Math.abs(T);
        if (Tabs < 1) return [0, 0];
        if (v.diffLock) {
          const sum = capL + capR;
          if (sum < 1) return [0, 0];
          const use = Math.min(Tabs, sum);
          return [sign * use * capL / sum, sign * use * capR / sum];
        }
        const share = Tabs * 0.5;
        const lowCap = Math.min(capL, capR);
        const highCap = Math.max(capL, capR);
        const unloaded = lowCap < 90 || lowCap < highCap * 0.12;
        if (unloaded || v.drivetrain === 'FWD') {
          const tEq = Math.min(share, capL, capR);
          return [sign * tEq, sign * tEq];
        }
        const bias = 2.75;
        const allowL = Math.min(capL, Math.max(lowCap, lowCap * bias));
        const allowR = Math.min(capR, Math.max(lowCap, lowCap * bias));
        let tL = Math.min(share, allowL);
        let tR = Math.min(share, allowR);
        let spare = Tabs - tL - tR;
        if (spare > 0 && allowL - tL >= allowR - tR) {
          const add = Math.min(spare, allowL - tL);
          tL += add;
          spare -= add;
        }
        if (spare > 0) tR = Math.min(allowR, tR + spare);
        return [sign * tL, sign * tR];
      }

      let frontFrac = driveFront ? (driveRear ? (Math.abs(v.bodySlip) > 0.2 ? 0.28 : 0.38) : 1) : 0;
      let rearFrac = 1 - frontFrac;
      if (v.diffLock && driveFront && driveRear) {
        const capF = capOf(wheels[0]) + capOf(wheels[1]);
        const capR = capOf(wheels[2]) + capOf(wheels[3]);
        const sum = capF + capR + 1;
        frontFrac = capF / sum;
        rearFrac = capR / sum;
      }
      const Ts = splitAxle(driveFront ? Tengine * frontFrac : 0, wheels[0], wheels[1]);
      const Tr = splitAxle(driveRear ? Tengine * rearFrac : 0, wheels[2], wheels[3]);
      const driveT = [Ts[0], Ts[1], Tr[0], Tr[1]];

      if (!v.diffLock) {
        for (let a = 0; a < 2; a++) {
          const iL = a * 2;
          const iR = iL + 1;
          const T = a === 0 ? Tengine * frontFrac : Tengine * rearFrac;
          if (Math.abs(T) < 30) continue;
          const sign = Math.sign(T) || 1;
          const share = Math.abs(T) * 0.5;
          const wL = wheels[iL];
          const wR = wheels[iR];
          const weak = capOf(wL) < capOf(wR) ? wL : wR;
          const strong = weak === wL ? wR : wL;
          const gap = share - Math.min(share, capOf(weak));
          if (gap > 40 && v.throttle > 0.15) {
            weak.omega += sign * (gap / WHEEL_I) * dt;
            if (!weak.grounded || weak.load < strong.load * 0.35) {
              const target = sign * 175;
              weak.omega = approach(weak.omega, target, dt, 220);
            }
          }
        }
      } else {
        for (let a = 0; a < 2; a++) {
          const wL = wheels[a * 2];
          const wR = wheels[a * 2 + 1];
          if (wL.grounded && !wR.grounded) wR.omega = approach(wR.omega, wL.omega, dt, 80);
          else if (wR.grounded && !wL.grounded) wL.omega = approach(wL.omega, wR.omega, dt, 80);
          else {
            const avg = (wL.omega + wR.omega) * 0.5;
            wL.omega = lerp(wL.omega, avg, clamp(dt * 12, 0, 1));
            wR.omega = lerp(wR.omega, avg, clamp(dt * 12, 0, 1));
          }
        }
      }

      let drivenOmega = 0;
      let drivenN = 0;

      for (let i = 0; i < 4; i++) {
        const w = wheels[i];
        const steered = w.steer ? v.heading + v.steerAngle : v.heading;
        const wfx = Math.sin(steered);
        const wfz = Math.cos(steered);
        const wrx = Math.cos(steered);
        const wrz = -Math.sin(steered);
        const vxw = v.vx + v.yawRate * (w.lz * rx - w.lx * fx);
        const vzw = v.vz + v.yawRate * (w.lz * rz - w.lx * fz);
        const vLong = vxw * wfx + vzw * wfz;
        const vLat = vxw * wrx + vzw * wrz;
        const slipAng = Math.atan2(vLat, Math.max(Math.abs(vLong), 0.7));
        const slipRatio = (w.omega * WR - vLong) / Math.max(Math.abs(vLong), 1.15);
        w.slipAngle = slipAng;
        w.slipRatio = slipRatio;

        let latMu = 1;
        let brakeT = v.brake * (w.axle === 'F' ? 5200 : 3400);
        if (fwdBurn && w.axle === 'R') brakeT += 14000;
        if (lineLock && w.axle === 'F') brakeT += 12000;
        if (awdHold) brakeT += 7000;
        if (driftHand && w.axle === 'R') {
          latMu *= 0.22;
          brakeT += 2800;
        }
        if (v.launchMode && w.surface === 'asphalt') { /* burnout smoke uses slip */ }

        let N = w.load;
        if (v.launchBoost > 0 && Math.abs(driveT[i]) > 25 && w.grounded) {
          const floor = MASS * GRAV * (v.drivetrain === 'FWD' ? 0.2 : 0.18);
          if (N < floor) N = floor;
        }
        const absDeg = Math.abs(slipAng) * 57.3;
        const driven = Math.abs(driveT[i]) > 25;
        const inWindow = absDeg > 10 && absDeg < 68 && v.speed > 5;
        if (w.axle === 'R' && v.throttle > 0.55 && absDeg > 12 && absDeg < 60 && !driftHand) latMu *= 0.78;
        let Fx = pacejkaLong(slipRatio) * w.mu * N;
        let Fy = -pacejkaLat(slipAng) * w.mu * latMu * N;
        if (Math.abs(vLong) < 0.4 && Math.abs(w.omega) < 0.8) Fy *= 0.35;

        const maxF = Math.max(1, w.mu * N);
        if (driven && v.throttle > 0.32 && inWindow && !driftHand) {
          const preserve = 0.8 + 0.15 * v.throttle;
          const fxKeep = clamp(Fx, -maxF * preserve, maxF * preserve);
          const extra = Math.max(0, v.throttle * maxF * 0.55 - Math.abs(fxKeep));
          Fx = fxKeep + Math.sign(driveT[i] || 1) * extra;
          Fx = clamp(Fx, -maxF * 0.98, maxF * 0.98);
          const room = Math.sqrt(Math.max(0, maxF * maxF - Fx * Fx));
          const fall = absDeg > 36 ? lerp(1, 0.72, (absDeg - 36) / 16) : 1;
          Fy = clamp(Fy * fall, -room, room);
        } else {
          const mag = Math.hypot(Fx, Fy);
          const lim = maxF * (driftHand && w.axle === 'R' ? 0.55 : 1);
          if (mag > lim) { Fx *= lim / mag; Fy *= lim / mag; }
        }

        if (v.brake > 0.05 && w.grounded) {
          const capB = w.mu * N * (w.axle === 'F' ? 1.15 : 0.85) * v.brake;
          const oppose = -Math.sign(vLong || w.omega || 1) * capB;
          if (Math.abs(oppose) > Math.abs(Fx) || Math.sign(oppose) !== Math.sign(Fx)) {
            Fx = clamp(Fx + oppose, -maxF, maxF);
          }
        }

        Fx += -Math.sign(vLong || 1) * (55 + (w.surface === 'mud' ? 180 : 30));
        if ((w.surface === 'mud') && w.grounded) Fx += -Math.sign(vLong || 1) * (220 + (terrain && 0));

        const signO = Math.sign(w.omega || vLong || 1);
        let Tbrake = brakeT;
        if (awdHold) Tbrake += 2000;
        const Tb = -signO * Tbrake;
        const domega = (driveT[i] + Tb - Fx * WR) / WHEEL_I;
        w.omega += domega * dt;
        if (fwdBurn && w.axle === 'R') w.omega = 0;
        if (lineLock && w.axle === 'F') w.omega = 0;
        if (awdHold) w.omega = approach(w.omega, 0, dt, 90);
        if (v._hook > 0 && driven && w.grounded && !v.launchMode) {
          const aim = vLong / WR + Math.sign(driveT[i] || 1) * (4 + v.launchBoost * 14);
          w.omega = approach(w.omega, aim, dt, 180);
        }
        w.omega = clamp(w.omega, -230, 230);
        w.driveT = driveT[i];
        w.rpm = Math.abs(w.omega) * 9.549;
        w.slipPct = Math.round(clamp(Math.abs(slipRatio) * 100, 0, 999));

        const burning = w.grounded && Math.abs(w.omega) > 14 && v.throttle > 0.45 && Math.abs(slipRatio) > 0.4 && (v.launchMode || v.speed < 8);
        if (!w.grounded || w.load < 280) w.contact = '悬空';
        else if (burning) w.contact = '烧胎';
        else if (absDeg > 12 || Math.abs(slipRatio) > 0.18) w.contact = '打滑';
        else w.contact = '抓地';

        const worldX = wfx * Fx + wrx * Fy;
        const worldZ = wfz * Fx + wrz * Fy;
        sumFx += worldX;
        sumFz += worldZ;
        sumFyaw += w._oz * worldX - w._ox * worldZ;

        if (driven && (driveFront && w.axle === 'F' || driveRear && w.axle === 'R')) {
          drivenOmega += w.omega;
          drivenN++;
        }
        w._fx = Fx;
      }

      if (v.diffLock) {
        for (let a = 0; a < 2; a++) {
          const wL = wheels[a * 2];
          const wR = wheels[a * 2 + 1];
          if (wL.grounded && !wR.grounded) wR.omega = wL.omega;
          else if (wR.grounded && !wL.grounded) wL.omega = wR.omega;
          else {
            const avg = (wL.omega + wR.omega) * 0.5;
            wL.omega = avg;
            wR.omega = avg;
          }
          wL.rpm = Math.abs(wL.omega) * 9.549;
          wR.rpm = Math.abs(wR.omega) * 9.549;
        }
      }

      if (v.launchBoost > 0 && !v.launchMode && v.gear > 0 && v.drivetrain !== '4WD') {
        const kick = MASS * 8.2 * Math.min(1, v.launchBoost);
        sumFx += fx * kick;
        sumFz += fz * kick;
      }
      if (v.throttle > 0.42 && Math.abs(v.bodySlip) > 0.18 && Math.abs(v.bodySlip) < 1.15 && v.speed > 7 && !v.handbrake && v.gear > 0 && !v.launchMode) {
        const bias = v.drivetrain === 'FWD' ? 0.55 : 0.85;
        const push = MASS * (1.6 + v.throttle * 2.8) * bias;
        sumFx += fx * push;
        sumFz += fz * push;
      }
      if (v.throttle < 0.18 && Math.abs(v.bodySlip) > 0.16 && v.speed > 5 && !v.launchMode) {
        const scrub = MASS * (3.2 + Math.abs(v.bodySlip) * 2.4);
        const signL = Math.sign(v.vLong || 1);
        sumFx -= fx * signL * scrub;
        sumFz -= fz * signL * scrub;
      }

      if (v.throttle < 0.08 && v.brake < 0.1 && !v.handbrake && !v.launchMode && v.speed > 2) {
        const engB = Math.min(5200, Math.abs(totalRatio) * 95 * (0.35 + v.rpm / 6000));
        const sign = Math.sign(v.vLong || 1);
        sumFx -= fx * sign * engB;
        sumFz -= fz * sign * engB;
      }

      if ((v.waterDepth = depthMax) > 0.06) {
        const sub = clamp(depthMax / 0.9, 0, 1.45);
        const sp = Math.max(0.2, v.speed);
        const drag = sp * sp * sub * 260 + sp * sub * 520;
        sumFx -= (v.vx / sp) * drag;
        sumFz -= (v.vz / sp) * drag;
      }

      v.surface = surfVote;
      const ax = sumFx / MASS;
      const az = sumFz / MASS;
      v.vx += ax * dt;
      v.vz += az * dt;
      v.vy += (sumSpring - MASS * GRAV) / MASS * dt;
      v.yawRate += (sumFyaw / 4800) * dt;

      let yawDamp = 0.7;
      const countering = Math.sign(steerIn) !== 0 && Math.sign(steerIn) === Math.sign(v.bodySlip);
      if (Math.abs(v.bodySlip) > 0.18 && v.throttle > 0.4 && countering) yawDamp = 0.22;
      else if (Math.abs(v.bodySlip) > 0.85) yawDamp = 2.1;
      else if (drifting && v.throttle < 0.15) yawDamp = 0.45;
      v.yawRate *= Math.exp(-yawDamp * dt);
      const slipAbs = Math.abs(v.bodySlip);
      if (slipAbs > 0.42) {
        v.yawRate += Math.sign(v.bodySlip || 1) * (slipAbs - 0.42) * 2.4 * dt;
      }
      const yawCap = lerp(2.2, 1.05, clamp(v.speed / 28, 0, 1));
      v.yawRate = clamp(v.yawRate, -yawCap, yawCap);

      if (lineLock) v.yawRate += Math.sin(v.time * 21) * 0.55 * dt;

      const longA = (ax * fx + az * fz);
      v.pitchRate += (pitchM / 4200 + longA * 0.11) * dt;
      v.rollRate += (rollM / 2100) * dt;
      v.pitchRate *= Math.exp(-3.4 * dt);
      v.rollRate *= Math.exp(-3.6 * dt);
      v.pitch += v.pitchRate * dt;
      v.roll += v.rollRate * dt;
      if (v.launchMode === '4WD' || v.launchMode === 'FWD') v.pitch = approach(v.pitch, 0.055, dt, 0.5);
      v.pitch = clamp(v.pitch, -0.2, 0.16);
      v.roll = clamp(v.roll, -0.32, 0.32);
      if (Math.abs(v.pitch) > 0.195) v.pitchRate = 0;
      if (Math.abs(v.roll) > 0.31) v.rollRate = 0;

      if (v.launchMode && v.speed < 3.2) {
        const k = clamp(dt * (v.launchMode === 'RWD' ? 9 : 14), 0, 1);
        v.vx *= (1 - k);
        v.vz *= (1 - k);
        if (v.launchMode !== 'RWD') v.yawRate *= (1 - clamp(dt * 8, 0, 1));
      }

      v.x += v.vx * dt;
      v.y += v.vy * dt;
      v.z += v.vz * dt;
      v.heading += v.yawRate * dt;

      const spC = terrain.sample(v.x, v.z) || { y: 0 };
      const belly = bellyOf(v.ride);
      const floorY = v.y - belly;
      if (spC.y > floorY) {
        const pen = spC.y - floorY;
        v.y += pen;
        if (v.vy < 0) v.vy = 0;
        if (pen > 0.04) {
          v.scraping = true;
          const damp = clamp(pen * 6, 0, 0.45);
          v.vx *= (1 - damp * dt * 8);
          v.vz *= (1 - damp * dt * 8);
        } else v.scraping = false;
      } else v.scraping = false;

      const coupled = drivenN ? Math.abs(drivenOmega / drivenN) * Math.abs(totalRatio) * 9.549 : 0;
      if (awdHold && v.throttle > 0.4) v.rpm = approach(v.rpm, 4950, dt, 5200);
      else if (lineLock && v.throttle > 0.4) v.rpm = approach(v.rpm, 5450, dt, 6200);
      else if (fwdBurn && v.throttle > 0.4) v.rpm = approach(v.rpm, Math.max(coupled, 5600), dt, 7000);
      else if (v.throttle > 0.12 && coupled < 1200) v.rpm = approach(v.rpm, IDLE + v.throttle * 4600, dt, 7000);
      else v.rpm = approach(v.rpm, Math.max(IDLE, coupled), dt, 11000);
      if (v.rpm > 6760) v.rpm = 6680;
      if (v.rpm < 680) v.rpm = 680;

      const sp = Math.hypot(v.vx, v.vz);
      if (sp > 92) {
        v.vx *= 92 / sp;
        v.vz *= 92 / sp;
      }
      v.surface = surfVote;
    }

    v.step = function (frameDt, input) {
      input = input || {};
      v.events = [];
      v.hitTree = false;
      const dt = clamp(frameDt, 0.0005, 0.05);
      const n = 4;
      for (let i = 0; i < n; i++) substep(dt / n, input, i === 0);
      v.time += dt;
      v.speed = Math.hypot(v.vx, v.vz);
      const fx = Math.sin(v.heading);
      const fz = Math.cos(v.heading);
      const rx = Math.cos(v.heading);
      const rz = -Math.sin(v.heading);
      v.vLong = v.vx * fx + v.vz * fz;
      v.vLat = v.vx * rx + v.vz * rz;
      v.bodySlip = Math.atan2(v.vLat, Math.max(Math.abs(v.vLong), 0.45));
      const lph = (0.8 + v.throttle * 22 * (v.rpm / 4200)) * (v.lowRange ? 1.7 : 1) * (v.gear > 5 ? 0.75 : 1.15);
      v.fuelLph = lph;
      v.fuelPer100 = v.speed > 2 ? (lph / (v.speed * 3.6)) * 100 : lph * 3.2;
      if (![v.x, v.y, v.z, v.vx, v.vz, v.rpm, v.heading, v.yawRate].every(Number.isFinite)) restore();
      else snapshot();
    };

    v.gearName = function () {
      if (v.shiftTimer > 0 && v.pendingGear) return v.pendingGear < 0 ? 'R' : String(v.pendingGear);
      return v.gear < 0 ? 'R' : String(v.gear);
    };

    v.reset({ x: 0, z: 0, heading: 0, speed: 0 });
    return v;
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* RIDGELINE core: math, records, Web Audio. Classic script, attaches to RIDGE. */
(function (root) {
  const R = root.RIDGE = root.RIDGE || {};

  R.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  R.lerp = function (a, b, t) { return a + (b - a) * t; };
  R.smooth = function (t) { t = R.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  R.approach = function (cur, target, dt, rate) {
    const d = target - cur;
    const m = rate * dt;
    if (Math.abs(d) <= m) return target;
    return cur + Math.sign(d) * m;
  };
  R.damp = function (v, dt, k) { return v * Math.exp(-k * dt); };
  R.hypot = function (x, z) { return Math.hypot(x, z); };
  R.finite = function (v, fallback) { return Number.isFinite(v) ? v : fallback; };

  const STORE = 'ridgeline-records-v2';
  R.records = function () {
    try {
      const raw = root.localStorage && root.localStorage.getItem(STORE);
      if (raw) return Object.assign({ bestDrift: 0, best0100: 0 }, JSON.parse(raw));
    } catch (e) { /* private mode */ }
    return { bestDrift: 0, best0100: 0 };
  };
  R.saveRecords = function (rec) {
    try { if (root.localStorage) root.localStorage.setItem(STORE, JSON.stringify(rec)); } catch (e) {}
  };

  R.createAudio = function () {
    let ctx = null;
    let master = null;
    let muted = false;
    let paused = false;
    let alive = false;
    let oscA = null;
    let oscB = null;
    let oscGain = null;
    let sub = null;
    let subGain = null;
    let turbo = null;
    let turboGain = null;
    let tireSrc = null;
    let tireFilter = null;
    let tireGain = null;
    let noiseBuf = null;

    function ok() { return alive && ctx && !muted && !paused && ctx.state !== 'closed'; }

    function noiseBuffer() {
      const len = ctx.sampleRate * 1;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let s = 0;
      for (let i = 0; i < len; i++) {
        s = (s + 0.02 * (Math.random() * 2 - 1)) * 0.98;
        d[i] = (Math.random() * 2 - 1) * 0.6 + s;
      }
      return buf;
    }

    function envGain(peak, dur, type) {
      const g = ctx.createGain();
      const t = ctx.currentTime;
      g.gain.setValueAtTime(Math.max(0.0001, peak), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      if (type === 'lowpass') {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 420;
        g.connect(f);
        f.connect(master);
      } else g.connect(master);
      return g;
    }

    const api = {
      start() {
        if (alive) {
          if (ctx.state === 'suspended') ctx.resume();
          return;
        }
        const AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.85;
        master.connect(ctx.destination);

        oscA = ctx.createOscillator();
        oscA.type = 'sawtooth';
        oscB = ctx.createOscillator();
        oscB.type = 'square';
        oscGain = ctx.createGain();
        oscGain.gain.value = 0.0001;
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = 800;
        filt.Q.value = 0.7;
        oscA.connect(filt);
        oscB.connect(filt);
        filt.connect(oscGain);
        oscGain.connect(master);
        oscA.start();
        oscB.start();
        api._filt = filt;

        sub = ctx.createOscillator();
        sub.type = 'sine';
        subGain = ctx.createGain();
        subGain.gain.value = 0.0001;
        sub.connect(subGain);
        subGain.connect(master);
        sub.start();

        turbo = ctx.createOscillator();
        turbo.type = 'sine';
        turboGain = ctx.createGain();
        turboGain.gain.value = 0.0001;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1800;
        bp.Q.value = 4;
        turbo.connect(bp);
        bp.connect(turboGain);
        turboGain.connect(master);
        turbo.start();

        noiseBuf = noiseBuffer();
        tireSrc = ctx.createBufferSource();
        tireSrc.buffer = noiseBuf;
        tireSrc.loop = true;
        tireFilter = ctx.createBiquadFilter();
        tireFilter.type = 'bandpass';
        tireFilter.frequency.value = 1400;
        tireFilter.Q.value = 1.4;
        tireGain = ctx.createGain();
        tireGain.gain.value = 0.0001;
        tireSrc.connect(tireFilter);
        tireFilter.connect(tireGain);
        tireGain.connect(master);
        tireSrc.start();
        alive = true;
      },
      setMuted(m) {
        muted = !!m;
        if (master) master.gain.value = muted || paused ? 0 : 0.85;
      },
      setPaused(p) {
        paused = !!p;
        if (master) master.gain.value = muted || paused ? 0 : 0.85;
        if (!p && ctx && ctx.state === 'suspended') ctx.resume();
      },
      toggleMute() {
        api.setMuted(!muted);
        return muted;
      },
      get muted() { return muted; },
      update(s) {
        if (!ok()) return;
        const rpm = R.clamp(s.rpm || 800, 600, 7200);
        const load = R.clamp(s.throttle || 0, 0, 1);
        const f = 28 + rpm * 0.021;
        const t = ctx.currentTime;
        oscA.frequency.setTargetAtTime(f, t, 0.04);
        oscB.frequency.setTargetAtTime(f * 2.01, t, 0.04);
        oscB.detune.setTargetAtTime(6 + load * 10, t, 0.05);
        api._filt.frequency.setTargetAtTime(380 + rpm * 0.42 + load * 500, t, 0.05);
        const g = 0.012 + load * 0.05 + (rpm / 7200) * 0.03;
        oscGain.gain.setTargetAtTime(g, t, 0.05);
        sub.frequency.setTargetAtTime(f * 0.5, t, 0.05);
        subGain.gain.setTargetAtTime(0.02 + load * 0.045, t, 0.05);
        const boost = R.clamp(s.boost || 0, 0, 1);
        turbo.frequency.setTargetAtTime(700 + boost * 2100 + rpm * 0.05, t, 0.08);
        turboGain.gain.setTargetAtTime(boost * boost * 0.045 * (0.4 + load), t, 0.08);

        const slip = R.clamp(s.slip || 0, 0, 1);
        const surf = s.surface || 'asphalt';
        let tf = 900;
        let tq = 1.2;
        let tg = 0;
        if (surf === 'asphalt') {
          tf = 1100 + slip * 1800;
          tq = 4.5;
          tg = slip * slip * 0.09;
        } else if (surf === 'gravel' || surf === 'dirt') {
          tf = 480;
          tq = 0.7;
          tg = slip * 0.05 + Math.min(0.04, (s.speed || 0) * 0.001);
        } else if (surf === 'mud') {
          tf = 240;
          tq = 0.6;
          tg = slip * 0.06;
        } else if (surf === 'water') {
          tf = 700;
          tq = 0.5;
          tg = Math.min(0.07, (s.speed || 0) * 0.002 * (s.water || 0));
        } else if (surf === 'rock') {
          tf = 600;
          tq = 0.8;
          tg = slip * 0.03;
        }
        tireFilter.frequency.setTargetAtTime(tf, t, 0.06);
        tireFilter.Q.setTargetAtTime(tq, t, 0.06);
        tireGain.gain.setTargetAtTime(tg, t, 0.05);
      },
      shift() { api._click(520, 0.05, 0.04); },
      lock() { api._click(240, 0.09, 0.06); },
      low() { api._click(180, 0.12, 0.07); },
      backfire() {
        if (!ok()) return;
        const t = ctx.currentTime;
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(140, t);
        o.frequency.exponentialRampToValueAtTime(48, t + 0.16);
        const g = envGain(0.18, 0.18);
        o.connect(g);
        o.start(t);
        o.stop(t + 0.2);
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 320;
        const ng = envGain(0.22, 0.14);
        src.connect(bp);
        bp.connect(ng);
        src.start(t);
        src.stop(t + 0.16);
      },
      whoosh() {
        if (!ok()) return;
        const t = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 2;
        bp.frequency.setValueAtTime(2400, t);
        bp.frequency.exponentialRampToValueAtTime(500, t + 0.28);
        const g = envGain(0.1, 0.3);
        src.connect(bp);
        bp.connect(g);
        src.start(t);
        src.stop(t + 0.32);
      },
      impact(amount) {
        if (!ok()) return;
        const t = ctx.currentTime;
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(70 + amount * 20, t);
        o.frequency.exponentialRampToValueAtTime(32, t + 0.14);
        const g = envGain(R.clamp(0.08 + amount * 0.08, 0.05, 0.28), 0.16, 'lowpass');
        o.connect(g);
        o.start(t);
        o.stop(t + 0.18);
      },
      _click(freq, dur, peak) {
        if (!ok()) return;
        const t = ctx.currentTime;
        const o = ctx.createOscillator();
        o.type = 'square';
        o.frequency.value = freq;
        const g = envGain(peak, dur);
        o.connect(g);
        o.start(t);
        o.stop(t + dur + 0.02);
      }
    };
    return api;
  };
})(typeof window !== 'undefined' ? window : globalThis);

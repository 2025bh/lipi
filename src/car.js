/* RIDGELINE copper G-Class: body, lights, squashy tires. */
(function (root) {
  const R = root.RIDGE = root.RIDGE || {};
  const WR = 0.41;

  function mesh(geo, mat, x, y, z, parent) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  R.createCar = function (scene) {
    const copper = new THREE.MeshStandardMaterial({ color: 0xc48a45, metalness: 0.84, roughness: 0.3 });
    const black = new THREE.MeshStandardMaterial({ color: 0x141414, metalness: 0.2, roughness: 0.62 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, metalness: 1, roughness: 0.16 });
    const glass = new THREE.MeshStandardMaterial({ color: 0xb7dbe6, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.42 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.92 });
    const lampWhite = new THREE.MeshStandardMaterial({ color: 0xfff6df, emissive: 0x000000, roughness: 0.3 });
    const lampRed = new THREE.MeshStandardMaterial({ color: 0xff2a1a, emissive: 0x2a0000, roughness: 0.4 });
    const lampRev = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, emissive: 0x000000, roughness: 0.35 });
    const lampRoof = new THREE.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0x000000, roughness: 0.3 });

    const rootG = new THREE.Group();
    const body = new THREE.Group();
    rootG.add(body);
    scene.add(rootG);

    mesh(new THREE.BoxGeometry(1.78, 0.72, 2.05), copper, 0, 0.22, -0.05, body);
    mesh(new THREE.BoxGeometry(1.72, 0.62, 1.15), copper, 0, 0.28, 1.15, body);
    mesh(new THREE.BoxGeometry(1.66, 0.42, 0.95), copper, 0, 0.18, 1.55, body);
    mesh(new THREE.BoxGeometry(1.74, 0.55, 0.9), copper, 0, 0.2, -1.25, body);
    mesh(new THREE.BoxGeometry(1.62, 0.1, 1.85), black, 0, 0.86, 0.05, body);
    mesh(new THREE.BoxGeometry(1.86, 0.28, 4.15), black, 0, -0.18, 0.05, body);
    mesh(new THREE.BoxGeometry(0.16, 0.42, 1.15), black, -0.96, 0.02, 1.15, body);
    mesh(new THREE.BoxGeometry(0.16, 0.42, 1.15), black, 0.96, 0.02, 1.15, body);
    mesh(new THREE.BoxGeometry(0.18, 0.38, 0.95), black, -0.96, 0.02, -1.2, body);
    mesh(new THREE.BoxGeometry(0.18, 0.38, 0.95), black, 0.96, 0.02, -1.2, body);

    const windshield = mesh(new THREE.BoxGeometry(1.48, 0.62, 0.06), glass, 0, 0.58, 0.78, body);
    windshield.rotation.x = -0.42;
    mesh(new THREE.BoxGeometry(0.06, 0.42, 1.15), glass, -0.86, 0.52, -0.15, body);
    mesh(new THREE.BoxGeometry(0.06, 0.42, 1.15), glass, 0.86, 0.52, -0.15, body);
    mesh(new THREE.BoxGeometry(1.4, 0.4, 0.06), glass, 0, 0.55, -1.05, body);

    mesh(new THREE.BoxGeometry(1.35, 0.42, 0.08), black, 0, 0.22, 2.02, body);
    for (let i = 0; i < 4; i++) mesh(new THREE.BoxGeometry(1.15, 0.035, 0.02), chrome, 0, 0.08 + i * 0.09, 2.07, body);
    const star = new THREE.Group();
    star.position.set(0, 0.24, 2.1);
    for (let i = 0; i < 3; i++) {
      const arm = mesh(new THREE.BoxGeometry(0.28, 0.045, 0.04), chrome, 0, 0, 0, star);
      arm.rotation.z = i * 2.094;
    }
    body.add(star);

    const headlights = [];
    [-0.62, 0.62].forEach(function (x) {
      const h = mesh(new THREE.SphereGeometry(0.16, 16, 12), lampWhite, x, 0.22, 2.0, body);
      headlights.push(h);
      mesh(new THREE.TorusGeometry(0.18, 0.025, 8, 16), chrome, x, 0.22, 2.0, body);
    });
    mesh(new THREE.BoxGeometry(1.9, 0.16, 0.28), chrome, 0, -0.05, 2.05, body);

    const brakes = [];
    const reverses = [];
    [-0.62, 0.62].forEach(function (x) {
      brakes.push(mesh(new THREE.BoxGeometry(0.28, 0.16, 0.06), lampRed, x, 0.32, -1.72, body));
      reverses.push(mesh(new THREE.BoxGeometry(0.16, 0.1, 0.05), lampRev, x * 0.45, 0.18, -1.73, body));
    });
    mesh(new THREE.BoxGeometry(1.7, 0.14, 0.22), chrome, 0, -0.02, -1.68, body);

    const spare = new THREE.Group();
    const spareTire = mesh(new THREE.TorusGeometry(0.34, 0.1, 10, 16), rubber, 0, 0, 0, spare);
    spareTire.rotation.x = Math.PI / 2;
    mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12), chrome, 0, 0, 0.02, spare).rotation.x = Math.PI / 2;
    spare.position.set(0, 0.42, -1.78);
    body.add(spare);

    const roofLamps = [];
    [-0.54, -0.18, 0.18, 0.54].forEach(function (x) {
      roofLamps.push(mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 10), lampRoof, x, 0.98, 0.15, body));
    });
    mesh(new THREE.BoxGeometry(1.35, 0.05, 0.16), black, 0, 0.92, 0.15, body);
    mesh(new THREE.BoxGeometry(0.16, 0.08, 1.3), black, -0.92, -0.28, 0.2, body);
    mesh(new THREE.BoxGeometry(0.16, 0.08, 1.3), black, 0.92, -0.28, 0.2, body);
    [-0.55, 0.55].forEach(function (x) {
      mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.16, 8), chrome, x, -0.08, -1.55, body).rotation.x = Math.PI / 2;
    });

    const spots = [];
    const targets = [];
    [-0.55, 0.55].forEach(function (x) {
      const spot = new THREE.SpotLight(0xfff2d4, 0, 42, 0.55, 0.4, 1.2);
      spot.position.set(x, 0.22, 2.1);
      const target = new THREE.Object3D();
      target.position.set(x * 0.4, -0.4, 18);
      rootG.add(target);
      spot.target = target;
      spot.castShadow = false;
      rootG.add(spot);
      spots.push(spot);
      targets.push(target);
    });
    const roofSpot = new THREE.SpotLight(0xfff6e4, 0, 55, 0.7, 0.45, 1);
    roofSpot.position.set(0, 1.05, 0.2);
    const roofTarget = new THREE.Object3D();
    roofTarget.position.set(0, -1, 24);
    rootG.add(roofTarget);
    roofSpot.target = roofTarget;
    rootG.add(roofSpot);

    const wheels = [];
    const layout = [
      { lx: -0.86, lz: 1.445, steer: true },
      { lx: 0.86, lz: 1.445, steer: true },
      { lx: -0.86, lz: -1.445, steer: false },
      { lx: 0.86, lz: -1.445, steer: false }
    ];
    layout.forEach(function (L) {
      const g = new THREE.Group();
      const spin = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.TorusGeometry(WR, 0.155, 14, 24), rubber);
      tire.rotation.y = Math.PI / 2;
      tire.castShadow = true;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.2, 18), chrome);
      rim.rotation.z = Math.PI / 2;
      spin.add(tire);
      spin.add(rim);
      for (let s = 0; s < 6; s++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.05), chrome);
        spoke.rotation.z = s * Math.PI / 3;
        spoke.position.x = L.lx > 0 ? 0.08 : -0.08;
        spin.add(spoke);
      }
      g.add(spin);
      g.position.set(L.lx, -0.4, L.lz);
      rootG.add(g);
      wheels.push({ group: g, spin: spin, tire: tire, steer: L.steer, angle: 0 });
    });

    return {
      object: rootG,
      update: function (v, dt, lightsOn) {
        rootG.position.set(v.x, v.y, v.z);
        rootG.rotation.y = v.heading;
        body.rotation.x = v.pitch * 1.75;
        body.rotation.z = v.roll * 1.5;
        const brakeOn = v.brake > 0.15;
        const revOn = v.gear < 0;
        brakes.forEach(function (m) { m.material.emissive.setHex(brakeOn ? 0xff1a10 : 0x2a0000); });
        reverses.forEach(function (m) { m.material.emissive.setHex(revOn ? 0xf2f2f2 : 0x000000); });
        const lamp = lightsOn ? 0xfff3cf : 0x000000;
        headlights.forEach(function (m) { m.material.emissive.setHex(lamp); });
        roofLamps.forEach(function (m) { m.material.emissive.setHex(lightsOn ? 0xffe7b0 : 0x000000); });
        const spotI = lightsOn ? 7.5 : 0;
        spots.forEach(function (s) { s.intensity = spotI; });
        roofSpot.intensity = lightsOn ? 5.5 : 0;
        for (let i = 0; i < 4; i++) {
          const vis = wheels[i];
          const w = v.wheels[i];
          const squash = Math.min(0.26, (w.comp || 0) * 0.85 + (w.hardness || 1) * Math.min(0.08, (w.comp || 0) * 0.25));
          vis.tire.scale.set(1 + squash * 0.85, 1 - squash, 1 + squash * 0.85);
          vis.tire.position.y = -squash * 0.22;
          const ground = (w.gy || 0) + WR - squash * 0.15;
          vis.group.position.y = ground - v.y;
          vis.group.position.x = w.lx;
          vis.group.position.z = w.lz;
          if (vis.steer) vis.group.rotation.y = v.steerAngle;
          vis.angle += -(w.omega || 0) * dt;
          vis.spin.rotation.x = vis.angle;
        }
      },
      exhaustPositions: function (v) {
        const fx = Math.sin(v.heading);
        const fz = Math.cos(v.heading);
        const rx = Math.cos(v.heading);
        const rz = -Math.sin(v.heading);
        function p(lx, lz) {
          return { x: v.x + rx * lx + fx * lz, y: v.y - 0.15, z: v.z + rz * lx + fz * lz };
        }
        return [p(-0.55, -1.7), p(0.55, -1.7)];
      }
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);

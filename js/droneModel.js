// Генератор высокодетализированной 3D-модели промышленного БПЛА (в стиле DJI Matrice 30T / SAR)
function createDetailedDrone(options = {}) {
  const {
    role = 'scout', // 'scout' | 'rescue'
    frameType = 'standard', // 'light' | 'standard' | 'heavy'
    hasPayload = true
  } = options;

  const root = new THREE.Group();
  const parts = {};
  const propellers = [];

  // Материалы
  const carbonMat = new THREE.MeshStandardMaterial({
    color: frameType === 'heavy' ? 0x262b30 : 0x1b2025,
    roughness: 0.45,
    metalness: 0.35
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x707b86,
    roughness: 0.3,
    metalness: 0.8
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x2c343c,
    roughness: 0.4,
    metalness: 0.7
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: role === 'rescue' ? 0xd99b26 : 0x4d9e9e,
    roughness: 0.4,
    metalness: 0.2
  });
  const batteryMat = new THREE.MeshStandardMaterial({
    color: 0x222930,
    roughness: 0.5,
    metalness: 0.2
  });
  const lensGlassMat = new THREE.MeshStandardMaterial({
    color: 0x102838,
    roughness: 0.1,
    metalness: 0.9
  });
  const propMat = new THREE.MeshStandardMaterial({
    color: 0x15181c,
    roughness: 0.35,
    metalness: 0.2
  });

  // 1. РАМА И ЛУЧИ (frame)
  const frameGroup = new THREE.Group();
  frameGroup.userData = { partId: 'frame', explodeOffset: new THREE.Vector3(0, 0, 0) };

  const bodyCore = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 1.45), carbonMat);
  bodyCore.castShadow = true;
  frameGroup.add(bodyCore);

  const topPlate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 1.3), darkMetalMat);
  topPlate.position.y = 0.13;
  frameGroup.add(topPlate);

  // Полосы маркировки роли на корпусе
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.06, 0.16), accentMat);
  stripe.position.set(0, 0.135, -0.45);
  frameGroup.add(stripe);

  // Посадочные опоры (шасси)
  const skidOffsets = [-0.48, 0.48];
  skidOffsets.forEach((x) => {
    const leg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.55, 8), carbonMat);
    leg1.position.set(x, -0.32, 0.38);
    leg1.rotation.z = x > 0 ? -0.18 : 0.18;
    frameGroup.add(leg1);

    const leg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.55, 8), carbonMat);
    leg2.position.set(x, -0.32, -0.38);
    leg2.rotation.z = x > 0 ? -0.18 : 0.18;
    frameGroup.add(leg2);

    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.25, 8), darkMetalMat);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(x * 1.1, -0.56, 0);
    frameGroup.add(skid);
  });

  // 4 карбоновых луча
  const armAngles = [
    { x: -1, z: -1, front: true },
    { x: 1, z: -1, front: true },
    { x: -1, z: 1, front: false },
    { x: 1, z: 1, front: false }
  ];
  const armThick = frameType === 'heavy' ? 0.075 : 0.055;

  armAngles.forEach((a) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, armThick, 1.25), carbonMat);
    const angle = Math.atan2(a.x, a.z);
    arm.position.set(a.x * 0.62, 0.04, a.z * 0.62);
    arm.rotation.y = angle;
    arm.castShadow = true;
    frameGroup.add(arm);
  });

  parts.frame = frameGroup;
  root.add(frameGroup);

  // 2. БЕСКОЛЛЕКТОРНЫЕ МОТОРЫ И ПРОПЕЛЛЕРЫ (motors)
  const motorsGroup = new THREE.Group();
  motorsGroup.userData = { partId: 'motors', explodeOffset: new THREE.Vector3(0, 0.55, 0) };

  armAngles.forEach((a, idx) => {
    const mx = a.x * 1.05;
    const mz = a.z * 1.05;

    const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.08, 12), darkMetalMat);
    mount.position.set(mx, 0.08, mz);
    motorsGroup.add(mount);

    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 16), metalMat);
    bell.position.set(mx, 0.17, mz);
    motorsGroup.add(bell);

    // Навигационный LED под мотором
    const ledMat = new THREE.MeshBasicMaterial({ color: a.front ? 0xff3b30 : 0x34c759 });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), ledMat);
    led.position.set(mx, 0.01, mz);
    motorsGroup.add(led);

    // Пропеллер
    const propPivot = new THREE.Group();
    propPivot.position.set(mx, 0.26, mz);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.05, 10), darkMetalMat);
    propPivot.add(hub);

    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.014, 0.11), propMat);
    blade1.rotation.x = 0.08;
    propPivot.add(blade1);

    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.014, 1.15), propMat);
    blade2.rotation.z = -0.08;
    propPivot.add(blade2);

    // Полупрозрачный диск размытия вращения винта
    const blurDisc = new THREE.Mesh(
      new THREE.RingGeometry(0.12, 0.58, 24),
      new THREE.MeshBasicMaterial({
        color: 0x90a4b8,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide
      })
    );
    blurDisc.rotation.x = -Math.PI / 2;
    propPivot.add(blurDisc);

    propPivot.userData.dir = idx % 2 === 0 ? 1 : -1;
    propellers.push(propPivot);
    motorsGroup.add(propPivot);
  });

  parts.motors = motorsGroup;
  root.add(motorsGroup);

  // 3. СИЛОВАЯ БАТАРЕЯ LiPo (battery)
  const batteryGroup = new THREE.Group();
  batteryGroup.userData = { partId: 'battery', explodeOffset: new THREE.Vector3(0, 0.95, 0) };

  const batBody = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.24, 0.78), batteryMat);
  batBody.position.set(0, 0.28, 0.12);
  batBody.castShadow = true;
  batteryGroup.add(batBody);

  const batStrip = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.03, 0.06), new THREE.MeshBasicMaterial({ color: 0x4e9a65 }));
  batStrip.position.set(0, 0.405, 0.42);
  batteryGroup.add(batStrip);

  parts.battery = batteryGroup;
  root.add(batteryGroup);

  // 4. ПОЛЕТНЫЙ КОНТРОЛЛЕР И RTK GPS (fc)
  const fcGroup = new THREE.Group();
  fcGroup.userData = { partId: 'fc', explodeOffset: new THREE.Vector3(0, 0.65, -0.65) };

  const gpsMast = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.28, 8), metalMat);
  gpsMast.position.set(0, 0.29, -0.45);
  fcGroup.add(gpsMast);

  const gpsPuck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.05, 16), darkMetalMat);
  gpsPuck.position.set(0, 0.44, -0.45);
  fcGroup.add(gpsPuck);

  const ant1 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6), carbonMat);
  ant1.position.set(-0.22, 0.24, 0.56);
  ant1.rotation.x = 0.25;
  fcGroup.add(ant1);

  const ant2 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6), carbonMat);
  ant2.position.set(0.22, 0.24, 0.56);
  ant2.rotation.x = 0.25;
  fcGroup.add(ant2);

  parts.fc = fcGroup;
  root.add(fcGroup);

  // 5. ТРЕХОСЕВОЙ ПОДВЕС КАМЕРЫ RGB + ТЕПЛОВИЗОР FLIR (gimbal)
  const gimbalGroup = new THREE.Group();
  gimbalGroup.userData = { partId: 'gimbal', explodeOffset: new THREE.Vector3(0, -0.45, -0.75) };

  const gimbalMount = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.24), darkMetalMat);
  gimbalMount.position.set(0, -0.15, -0.55);
  gimbalGroup.add(gimbalMount);

  const camHousing = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.28), darkMetalMat);
  camHousing.position.set(0, -0.32, -0.6);
  gimbalGroup.add(camHousing);

  // RGB объектив
  const rgbLens = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.08, 16), lensGlassMat);
  rgbLens.rotation.x = Math.PI / 2;
  rgbLens.position.set(-0.08, -0.32, -0.75);
  gimbalGroup.add(rgbLens);

  // Тепловизор FLIR объектив
  const flirRing = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.07, 16), accentMat);
  flirRing.rotation.x = Math.PI / 2;
  flirRing.position.set(0.08, -0.32, -0.74);
  gimbalGroup.add(flirRing);

  parts.gimbal = gimbalGroup;
  root.add(gimbalGroup);

  // 6. МЕХАНИЗМ СБРОСА И СПАСАТЕЛЬНЫЙ КОНТЕЙНЕР (payload)
  const payloadGroup = new THREE.Group();
  payloadGroup.userData = { partId: 'payload', explodeOffset: new THREE.Vector3(0, -0.85, 0.25) };

  const dropLock = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.28), metalMat);
  dropLock.position.set(0, -0.14, 0.08);
  payloadGroup.add(dropLock);

  if (hasPayload) {
    const medBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.22, 0.44),
      new THREE.MeshStandardMaterial({ color: 0xb83232, roughness: 0.4, metalness: 0.1 })
    );
    medBox.position.set(0, -0.31, 0.08);
    payloadGroup.add(medBox);

    // Белый крест на контейнере
    const cross1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.02), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    cross1.position.set(0, -0.31, 0.31);
    payloadGroup.add(cross1);
    const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.02), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    cross2.position.set(0, -0.31, 0.31);
    payloadGroup.add(cross2);
  }

  parts.payload = payloadGroup;
  root.add(payloadGroup);

  root.userData = {
    parts,
    propellers
  };

  return root;
}

window.createDetailedDrone = createDetailedDrone;

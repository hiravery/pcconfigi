// Процедурный генератор реалистичных PBR-текстур (почва, кора, хвоя, вода, бетонная площадка)
window.SarTextures = {
  createForestFloor() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#24331d';
    ctx.fillRect(0, 0, 512, 512);

    // Мох, хвоя, земля
    for (let i = 0; i < 6500; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const r = 1 + Math.random() * 3.5;
      const pick = Math.random();
      if (pick < 0.35) ctx.fillStyle = 'rgba(28, 42, 22, 0.55)';
      else if (pick < 0.65) ctx.fillStyle = 'rgba(48, 66, 34, 0.45)';
      else if (pick < 0.85) ctx.fillStyle = 'rgba(62, 50, 32, 0.4)';
      else ctx.fillStyle = 'rgba(72, 86, 44, 0.35)';
      ctx.fillRect(x, y, r, r);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(28, 28);
    return tex;
  },

  createBark() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#3d2b1f';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 420; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const w = 2 + Math.random() * 4;
      const h = 14 + Math.random() * 32;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(25, 16, 10, 0.55)' : 'rgba(84, 61, 44, 0.35)';
      ctx.fillRect(x, y, w, h);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  },

  createPineNeedles() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#183620';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 3200; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      ctx.strokeStyle = Math.random() > 0.4 ? '#224a2b' : '#102616';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random() - 0.5) * 8, y + 4 + Math.random() * 5);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return tex;
  },

  createHelipad() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#2d343c';
    ctx.fillRect(0, 0, 512, 512);

    // Плиты и потертости бетона
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 6, 6);
    }
    ctx.strokeStyle = '#1e2329';
    ctx.lineWidth = 3;
    for (let p = 64; p < 512; p += 64) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, 512);
      ctx.moveTo(0, p);
      ctx.lineTo(512, p);
      ctx.stroke();
    }

    // Желтый круг и белая буква H
    ctx.strokeStyle = '#d99b26';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(256, 256, 190, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#dce4ec';
    ctx.fillRect(166, 146, 36, 220);
    ctx.fillRect(310, 146, 36, 220);
    ctx.fillRect(166, 238, 180, 36);

    return new THREE.CanvasTexture(c);
  },

  createWaterNormal() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgb(128,128,255)';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 900; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const r = 100 + Math.floor(Math.random() * 55);
      const g = 100 + Math.floor(Math.random() * 55);
      ctx.fillStyle = `rgba(${r},${g},255,0.45)`;
      ctx.fillRect(x, y, 12, 3);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 6);
    return tex;
  }
};

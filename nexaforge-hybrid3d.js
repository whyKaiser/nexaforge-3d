import * as THREE from 'three';

const canvas = document.getElementById('hero3dCanvas');
const hero = document.querySelector('.cinematic-hero');

if (canvas && hero) {
  const media = window.matchMedia('(min-width: 821px) and (pointer: fine)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let renderer = null;
  let scene = null;
  let camera = null;
  let group = null;
  let ringA = null;
  let ringB = null;
  let points = null;
  let clock = null;
  let frame = 0;
  let running = false;
  let visible = true;
  let contextLost = false;
  let disposed = false;
  let initializationFailed = false;
  let width = 1;
  let height = 1;
  let targetX = 0;
  let targetY = 0;
  let pointerX = 0;
  let pointerY = 0;

  const activeProfile = () => document.documentElement.dataset.performance || 'balanced';
  const shouldRun = () => !disposed && !contextLost && visible && !document.hidden && media.matches && !reducedMotion.matches && activeProfile() !== 'eco';

  const resize = () => {
    if (!renderer || !camera) return;
    const rect = hero.getBoundingClientRect();
    const nextWidth = Math.max(1, Math.round(rect.width));
    const nextHeight = Math.max(1, Math.round(rect.height));
    if (nextWidth === width && nextHeight === height) return;
    width = nextWidth;
    height = nextHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };

  const initialize = () => {
    if (renderer || disposed || initializationFailed || !shouldRun()) return Boolean(renderer);
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: activeProfile() === 'full' && window.devicePixelRatio <= 1.5,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, activeProfile() === 'full' ? 1.4 : 1));
      renderer.outputColorSpace = THREE.SRGBColorSpace;

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(35, 1, 0.1, 20);
      camera.position.set(0, 0, 5.8);

      group = new THREE.Group();
      group.position.set(1.62, -0.02, 0);
      group.rotation.set(-0.15, 0.42, -0.1);
      scene.add(group);

      const coreGeometry = new THREE.IcosahedronGeometry(1.05, 4);
      const core = new THREE.Mesh(
        coreGeometry,
        new THREE.MeshPhysicalMaterial({
          color: 0x11162b,
          metalness: 0.62,
          roughness: 0.24,
          transmission: 0.14,
          thickness: 0.7,
          transparent: true,
          opacity: 0.68,
        }),
      );
      group.add(core);

      const wire = new THREE.Mesh(
        coreGeometry,
        new THREE.MeshBasicMaterial({ color: 0x65e7ff, wireframe: true, transparent: true, opacity: 0.3 }),
      );
      wire.scale.setScalar(1.035);
      group.add(wire);

      const pointGeometry = new THREE.BufferGeometry();
      pointGeometry.setAttribute('position', coreGeometry.attributes.position.clone());
      points = new THREE.Points(
        pointGeometry,
        new THREE.PointsMaterial({ color: 0xa884ff, size: 0.022, transparent: true, opacity: 0.8, sizeAttenuation: true }),
      );
      points.scale.setScalar(1.075);
      group.add(points);

      const ringMaterial = new THREE.MeshBasicMaterial({ color: 0x7b73ff, wireframe: true, transparent: true, opacity: 0.25 });
      ringA = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.008, 4, 128), ringMaterial);
      ringA.rotation.set(1.18, 0.18, 0.4);
      group.add(ringA);
      ringB = ringA.clone();
      ringB.scale.setScalar(0.84);
      ringB.rotation.set(0.24, 1.08, -0.58);
      group.add(ringB);

      const key = new THREE.PointLight(0x55dcff, 7.5, 8);
      key.position.set(2.8, 2.2, 3.2);
      scene.add(key);
      const rim = new THREE.PointLight(0x8a5cff, 6.2, 7);
      rim.position.set(0.3, -1.8, 2.2);
      scene.add(rim);
      scene.add(new THREE.AmbientLight(0x33427d, 0.65));
      clock = new THREE.Clock();

      resize();
      renderer.render(scene, camera);
      hero.classList.add('webgl-ready');
      canvas.addEventListener('webglcontextlost', event => {
        event.preventDefault();
        contextLost = true;
        stop();
        hero.classList.remove('webgl-ready');
      }, { once: true });
      return true;
    } catch (error) {
      initializationFailed = true;
      hero.classList.remove('webgl-ready');
      console.warn('[NexaForge] Hybrid 3D hero fell back to the static artwork.', error);
      renderer?.dispose?.();
      renderer = null;
      return false;
    }
  };

  const render = () => {
    if (!running || contextLost || !renderer || !scene || !camera || !clock) return;
    const elapsed = clock.getElapsedTime();
    pointerX += (targetX - pointerX) * 0.045;
    pointerY += (targetY - pointerY) * 0.045;
    group.rotation.y = 0.42 + pointerX * 0.3 + elapsed * 0.045;
    group.rotation.x = -0.15 + pointerY * 0.2 + Math.sin(elapsed * 0.55) * 0.035;
    ringA.rotation.z = elapsed * 0.08;
    ringB.rotation.z = -elapsed * 0.11;
    points.rotation.y = -elapsed * 0.06;
    renderer.render(scene, camera);
    frame = requestAnimationFrame(render);
  };

  function start() {
    if (!shouldRun() || running) return;
    if (!initialize()) return;
    running = true;
    clock.getDelta();
    frame = requestAnimationFrame(render);
  }

  function stop() {
    running = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  const resizeObserver = new ResizeObserver(() => { resize(); start(); });
  resizeObserver.observe(hero);
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    visible = Boolean(entry?.isIntersecting);
    if (visible) start(); else stop();
  }, { rootMargin: '160px 0px', threshold: 0.01 });
  visibilityObserver.observe(hero);

  hero.addEventListener('pointermove', event => {
    const rect = hero.getBoundingClientRect();
    targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    targetY = -((event.clientY - rect.top) / rect.height - 0.5) * 2;
  }, { passive: true });
  hero.addEventListener('pointerleave', () => { targetX = 0; targetY = 0; }, { passive: true });
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());
  media.addEventListener('change', event => event.matches ? start() : stop());
  reducedMotion.addEventListener('change', event => event.matches ? stop() : start());
  window.addEventListener('nexaforge:performancechange', event => {
    if (event.detail?.resolved === 'eco') {
      stop();
      return;
    }
    if (renderer) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, event.detail?.resolved === 'full' ? 1.4 : 1));
      width = 0;
      height = 0;
      resize();
    }
    start();
  });
  window.addEventListener('pagehide', () => {
    disposed = true;
    stop();
    resizeObserver.disconnect();
    visibilityObserver.disconnect();
    scene?.traverse(object => {
      object.geometry?.dispose?.();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.filter(Boolean).forEach(material => material.dispose?.());
    });
    renderer?.dispose?.();
    renderer = null;
  }, { once: true });

  start();
}

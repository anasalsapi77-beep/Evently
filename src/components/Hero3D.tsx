import { useEffect, useRef } from "react";
import * as THREE from "three";

/**
 * Cinematic hero scene: a large 3D ticket that follows the pointer, orbiting
 * mini-tickets, a glowing ring and a particle field. It is decorative only
 * (aria-hidden, pointer-events: none) and degrades gracefully:
 *  - no WebGL            -> renders nothing
 *  - reduced motion      -> renders a single still frame
 *  - hidden / off-screen -> the render loop pauses
 */

const PALETTE = {
  violet: 0x7c5cff,
  magenta: 0xff4f8b,
  amber: 0xffb84d,
  cyan: 0x3de0ff,
  ink: 0x120d2b,
};

function createTicketShape(width: number, height: number, radius: number, notch: number) {
  const x = -width / 2;
  const y = -height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, -notch);
  shape.absarc(x + width, 0, notch, -Math.PI / 2, Math.PI / 2, true);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, notch);
  shape.absarc(x, 0, notch, Math.PI / 2, -Math.PI / 2, true);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

function createTicketTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 576;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const gradient = ctx.createLinearGradient(0, 0, 1024, 576);
  gradient.addColorStop(0, "#5b3df0");
  gradient.addColorStop(0.55, "#a23cff");
  gradient.addColorStop(1, "#ff4f8b");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1024, 576);

  // soft light streaks
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = "#ffffff";
  for (let i = 0; i < 7; i += 1) {
    ctx.save();
    ctx.translate(120 + i * 150, 0);
    ctx.rotate(-0.38);
    ctx.fillRect(0, -80, 46, 900);
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 118px 'Bricolage Grotesque', 'DM Sans', system-ui, sans-serif";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("evently", 70, 250);
  ctx.fillStyle = "#ffd36e";
  ctx.fillText(".", 70 + ctx.measureText("evently").width, 250);

  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.font = "600 34px 'DM Sans', system-ui, sans-serif";
  ctx.fillText("ADMIT ONE  ·  LIVE  ·  CONNECT  ·  EXPERIENCE", 74, 322);

  // perforation line
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 4;
  ctx.setLineDash([14, 14]);
  ctx.beginPath();
  ctx.moveTo(740, 40);
  ctx.lineTo(740, 536);
  ctx.stroke();
  ctx.setLineDash([]);

  // barcode on the stub
  ctx.fillStyle = "#ffffff";
  let bx = 776;
  const widths = [6, 3, 9, 4, 6, 3, 11, 4, 7, 3, 5, 9, 3, 6, 4, 8];
  widths.forEach((w, index) => {
    if (bx + w < 990) ctx.fillRect(bx, 150 + (index % 3) * 4, w, 250 - (index % 3) * 8);
    bx += w + 6;
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export default function Hero3D() {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isSmall = window.matchMedia("(max-width: 720px)").matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !isSmall, alpha: true, powerPreference: "high-performance" });
    } catch {
      return undefined; // WebGL unavailable: the CSS hero still looks complete.
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSmall ? 1.5 : 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60);
    camera.position.set(0, 0, 8.4);

    // Lights
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const key = new THREE.DirectionalLight(0xffffff, 1.35);
    key.position.set(3, 4, 6);
    scene.add(key);
    const violetLight = new THREE.PointLight(PALETTE.violet, 55, 18);
    violetLight.position.set(-4, 2, 3);
    scene.add(violetLight);
    const magentaLight = new THREE.PointLight(PALETTE.magenta, 45, 18);
    magentaLight.position.set(4, -2, 3);
    scene.add(magentaLight);

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    // Hero ticket
    const stage = new THREE.Group();
    scene.add(stage);
    const ticket = new THREE.Group();
    stage.add(ticket);

    const W = 3.6;
    const H = 2.05;
    const bodyGeometry = track(
      new THREE.ExtrudeGeometry(createTicketShape(W, H, 0.18, 0.22), {
        depth: 0.14,
        bevelEnabled: true,
        bevelSize: 0.035,
        bevelThickness: 0.035,
        bevelSegments: 4,
        curveSegments: 28,
      }),
    );
    bodyGeometry.center();
    const bodyMaterial = track(
      new THREE.MeshStandardMaterial({ color: PALETTE.ink, metalness: 0.7, roughness: 0.28 }),
    );
    ticket.add(new THREE.Mesh(bodyGeometry, bodyMaterial));

    const texture = createTicketTexture();
    if (texture) {
      track(texture);
      const faceGeometry = track(new THREE.PlaneGeometry(W - 0.12, H - 0.12));
      const faceMaterial = track(
        new THREE.MeshStandardMaterial({ map: texture, metalness: 0.15, roughness: 0.38, emissive: 0x2a1670, emissiveMap: texture, emissiveIntensity: 0.35 }),
      );
      const front = new THREE.Mesh(faceGeometry, faceMaterial);
      front.position.z = 0.0905 + 0.0;
      const back = new THREE.Mesh(faceGeometry, faceMaterial);
      back.position.z = -0.0905;
      back.rotation.y = Math.PI;
      ticket.add(front, back);
    }

    // Glowing ring behind the ticket
    const ringGeometry = track(new THREE.TorusGeometry(2.9, 0.018, 16, 180));
    const ringMaterial = track(new THREE.MeshBasicMaterial({ color: PALETTE.cyan, transparent: true, opacity: 0.65 }));
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.rotation.x = Math.PI / 2.6;
    stage.add(ring);
    const ring2 = new THREE.Mesh(
      track(new THREE.TorusGeometry(3.45, 0.012, 16, 180)),
      track(new THREE.MeshBasicMaterial({ color: PALETTE.amber, transparent: true, opacity: 0.45 })),
    );
    ring2.rotation.set(Math.PI / 2.2, 0.5, 0);
    stage.add(ring2);

    // Orbiting mini tickets
    const miniGeometry = track(
      new THREE.ExtrudeGeometry(createTicketShape(1.1, 0.64, 0.08, 0.08), {
        depth: 0.05,
        bevelEnabled: true,
        bevelSize: 0.015,
        bevelThickness: 0.015,
        bevelSegments: 2,
      }),
    );
    miniGeometry.center();
    const miniColors = [PALETTE.amber, PALETTE.magenta, PALETTE.cyan, PALETTE.violet, PALETTE.amber];
    const minis = miniColors.map((color, index) => {
      const material = track(
        new THREE.MeshStandardMaterial({ color, metalness: 0.45, roughness: 0.3, emissive: color, emissiveIntensity: 0.18 }),
      );
      const mesh = new THREE.Mesh(miniGeometry, material);
      const orbit = new THREE.Group();
      orbit.add(mesh);
      stage.add(orbit);
      return { mesh, orbit, radius: 3.1 + (index % 3) * 0.45, speed: 0.22 + index * 0.05, phase: (index / miniColors.length) * Math.PI * 2, tilt: 0.25 + index * 0.17 };
    });

    // Particles
    const count = isSmall ? 260 : 620;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const r = 3.6 + Math.random() * 7;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta) * 0.7;
      positions[i * 3 + 2] = r * Math.cos(phi) - 2;
    }
    const particleGeometry = track(new THREE.BufferGeometry());
    particleGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const particleMaterial = track(
      new THREE.PointsMaterial({ color: 0xcdbfff, size: 0.045, transparent: true, opacity: 0.85, depthWrite: false }),
    );
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    // Pointer + scroll state
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointerMove = (event: PointerEvent) => {
      pointer.tx = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = (event.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    function resize() {
      if (!host) return;
      const { width, height } = host.getBoundingClientRect();
      if (width === 0 || height === 0) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      const wide = camera.aspect > 1.15;
      // Wide screens: ticket sits on the right of the copy. Narrow: centred and smaller.
      stage.position.set(wide ? 2.35 : 0, wide ? 0.1 : 1.35, 0);
      const scale = wide ? 1 : Math.max(0.5, Math.min(0.78, camera.aspect * 0.8));
      stage.scale.setScalar(scale);
      camera.updateProjectionMatrix();
    }
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    resize();

    const clock = new THREE.Clock();
    let frame = 0;
    let running = false;
    let onScreen = true;

    function render() {
      const t = clock.getElapsedTime();
      pointer.x += (pointer.tx - pointer.x) * 0.06;
      pointer.y += (pointer.ty - pointer.y) * 0.06;

      const heroHeight = host?.getBoundingClientRect().height || 1;
      const scrolled = Math.min(1, Math.max(0, window.scrollY / heroHeight));

      ticket.rotation.y = Math.sin(t * 0.45) * 0.38 + pointer.x * 0.55 + scrolled * 1.6;
      ticket.rotation.x = -pointer.y * 0.32 + Math.sin(t * 0.6) * 0.05;
      ticket.rotation.z = Math.sin(t * 0.35) * 0.06 - 0.06;
      ticket.position.y = Math.sin(t * 0.9) * 0.12 - scrolled * 0.8;

      ring.rotation.z = t * 0.25;
      ring2.rotation.z = -t * 0.18;
      ring.scale.setScalar(1 + Math.sin(t * 1.2) * 0.015);

      minis.forEach(({ mesh, orbit, radius, speed, phase, tilt }) => {
        const a = t * speed + phase;
        orbit.position.set(Math.cos(a) * radius, Math.sin(a * 1.3) * 0.9, Math.sin(a) * radius * 0.55 - 0.4);
        mesh.rotation.set(Math.sin(a) * tilt, a * 0.8, Math.cos(a) * tilt);
      });

      particles.rotation.y = t * 0.02 + pointer.x * 0.08;
      particles.rotation.x = pointer.y * 0.05;

      violetLight.position.x = -4 + pointer.x * 3;
      magentaLight.position.y = -2 - pointer.y * 3;

      renderer.render(scene, camera);
    }

    function loop() {
      if (!running) return;
      render();
      frame = requestAnimationFrame(loop);
    }
    function start() {
      if (running || reducedMotion) return;
      running = true;
      clock.start();
      frame = requestAnimationFrame(loop);
    }
    function stop() {
      running = false;
      cancelAnimationFrame(frame);
    }

    if (reducedMotion) {
      render();
    } else {
      start();
    }

    const intersection = new IntersectionObserver(
      ([entry]) => {
        onScreen = entry.isIntersecting;
        if (onScreen && !document.hidden) start();
        else stop();
      },
      { threshold: 0 },
    );
    intersection.observe(host);

    const onVisibility = () => {
      if (document.hidden) stop();
      else if (onScreen) start();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stop();
      intersection.disconnect();
      resizeObserver.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onPointerMove);
      disposables.forEach((item) => item.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={hostRef} className="hero3d" aria-hidden="true" />;
}

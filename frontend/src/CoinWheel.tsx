import { useEffect, useRef, type RefObject } from "react";
import * as THREE from "three";
import { funds } from "./Coins";

const enamel = { working: "#ffb31a", single: "#ff6f4d", nonworking: "#ab95ff", superstar: "#62dba0" } as const;
const COUNT = 20;
const SEAT = Math.PI * 2 / COUNT;

/** Soft boxes in a warm room, baked once into the reflections on the metal and enamel. */
function studio(renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color("#b39a6c");
  const light = (color: string, power: number, size: [number, number], at: [number, number, number]) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  light("#ffffff", 7, [6, 3], [-4, 7, 5]);
  light("#fff3d6", 4, [3, 8], [8, 2, 4]);
  light("#d8ffe9", 2.4, [8, 3], [0, -7, 5]);
  light("#ffffff", 1.6, [10, 10], [0, 0, 12]);
  const generator = new THREE.PMREMGenerator(renderer);
  const map = generator.fromScene(room, .04).texture;
  generator.dispose();
  room.traverse(node => { if (node instanceof THREE.Mesh) { node.geometry.dispose(); node.material.dispose(); } });
  return map;
}

const lathe = (points: [number, number][]) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 72).rotateX(Math.PI / 2);

/**
 * Twenty enamel coins, one per USDT of the entry, set on a wheel that rises from the foot of the hero.
 * `picked` holds the index of the chosen fund, or -1. Its coins turn to the top and come forward.
 */
export default function CoinWheel({ picked, onFail }: { picked: RefObject<number>; onFail: () => void }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = host.current;
    if (!box) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" }); }
    catch { onFail(); return; }
    renderer.toneMapping = THREE.NeutralToneMapping;
    box.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const environment = studio(renderer);
    scene.environment = environment;
    scene.environmentIntensity = .85;
    const key = new THREE.DirectionalLight("#fff6e0", 1.5);
    key.position.set(-.5, 1, 1.2);
    scene.add(key);
    const camera = new THREE.PerspectiveCamera(24, 1, 10, 12_000);
    const wheel = new THREE.Group();
    scene.add(wheel);

    const rim = lathe([[0, -.07], [.76, -.07], [.79, -.13], [.93, -.13], [.98, -.1], [1, -.05], [1, .05], [.98, .1], [.93, .13], [.79, .13], [.76, .07], [0, .07]]);
    const face = lathe([[0, -.1], [.5, -.1], [.53, -.078], [.57, -.078], [.6, -.1], [.75, -.09], [.75, .09], [.6, .1], [.57, .078], [.53, .078], [.5, .1], [0, .1]]);
    const gold = new THREE.MeshStandardMaterial({ color: "#ffd98a", metalness: 1, roughness: .28 });
    const coats = funds.map(fund => new THREE.MeshPhysicalMaterial({ color: enamel[fund.key], roughness: .32, metalness: .05, clearcoat: 1, clearcoatRoughness: .08 }));
    const starts = funds.map((_, i) => funds.slice(0, i).reduce((sum, fund) => sum + fund.value, 0));
    const coins = funds.flatMap((fund, group) => Array.from({ length: fund.value }, () => group)).map((group, index) => {
      const coin = new THREE.Group();
      coin.add(new THREE.Mesh(rim, gold), new THREE.Mesh(face, coats[group]));
      wheel.add(coin);
      return { coin, group, index, lift: 0 };
    });

    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pointer = { x: 0, y: 0, ex: 0, ey: 0 };
    const onPointer = (event: PointerEvent) => { pointer.x = event.clientX / innerWidth * 2 - 1; pointer.y = event.clientY / innerHeight * 2 - 1; };
    if (!still) addEventListener("pointermove", onPointer, { passive: true });

    // One world unit is one CSS pixel, so the wheel lines up with the text around it.
    let radius = 1, coinSize = 1;
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = box;
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio, width < 820 ? 1.5 : 1.75));
      renderer.setSize(width, height);
      camera.aspect = width / height;
      const distance = height / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      camera.position.set(0, 0, distance);
      camera.far = distance * 2;
      camera.updateProjectionMatrix();
      const style = getComputedStyle(box);
      radius = parseFloat(style.getPropertyValue("--radius")) * (style.getPropertyValue("--radius").includes("vw") ? innerWidth / 100 : 1);
      coinSize = radius * Math.sin(SEAT / 2) * .9;
      // The top coin always clears the headline and buttons, whatever their height.
      const clear = (box.parentElement?.querySelector<HTMLElement>(".v-intro")?.offsetHeight ?? height * .3) + radius * .045 + coinSize * 1.12 + 12;
      wheel.position.y = height / 2 - clear - radius;
    };

    let turn = -.9, entered = still ? 1 : 0, before = 0;
    const draw = (time: number) => {
      const step = Math.min(.05, (time - before) / 1000);
      before = time;
      const t = still ? 0 : time / 1000;
      const choice = picked.current ?? -1;
      const follow = still ? 1 : 1 - Math.exp(-step * 4.5);
      entered += (1 - entered) * (still ? 1 : 1 - Math.exp(-step * 2.4));
      if (choice < 0) { if (!still) turn += step * .07; }
      else {
        // Shortest way round to put the middle of the chosen fund at the top.
        const goal = (starts[choice] + (funds[choice].value - 1) / 2) * SEAT;
        const delta = Math.atan2(Math.sin(goal - turn), Math.cos(goal - turn));
        turn += delta * follow;
      }
      pointer.ex += (pointer.x - pointer.ex) * .05;
      pointer.ey += (pointer.y - pointer.ey) * .05;
      for (const item of coins) {
        item.lift += ((choice === item.group ? 1 : choice < 0 ? 0 : -1) - item.lift) * follow;
        const angle = item.index * SEAT - turn;
        const up = Math.max(0, item.lift), down = Math.max(0, -item.lift);
        const reach = radius * (1 + up * .045);
        item.coin.position.set(Math.sin(angle) * reach, Math.cos(angle) * reach, up * coinSize * .8 - down * coinSize * 1.6);
        item.coin.scale.setScalar(coinSize * (1 - down * .2) * Math.max(.001, entered));
        item.coin.rotation.set(
          .16 + pointer.ey * .22 + Math.sin(t * .8 + item.index * .7) * .1,
          -.22 + pointer.ex * .38 + Math.cos(t * .65 + item.index * .5) * .16 + item.lift * Math.PI + (1 - entered) * 5, 0);
      }
      renderer.render(scene, camera);
    };

    resize();
    const sizes = new ResizeObserver(resize);
    sizes.observe(box);
    // Nothing is drawn while the hero is off screen or the tab is hidden.
    const seen = new IntersectionObserver(([entry]) => renderer.setAnimationLoop(entry.isIntersecting ? draw : null));
    seen.observe(box);
    const lost = (event: Event) => { event.preventDefault(); onFail(); };
    renderer.domElement.addEventListener("webglcontextlost", lost);

    return () => {
      removeEventListener("pointermove", onPointer);
      renderer.domElement.removeEventListener("webglcontextlost", lost);
      sizes.disconnect(); seen.disconnect();
      renderer.setAnimationLoop(null);
      rim.dispose(); face.dispose(); gold.dispose(); coats.forEach(coat => coat.dispose()); environment.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [picked, onFail]);

  return <div ref={host} className="coin-wheel" aria-hidden="true"/>;
}

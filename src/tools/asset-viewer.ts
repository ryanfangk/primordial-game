// A standalone page for judging models in the game's own renderer before they go into a level.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const params = new URLSearchParams(location.search);
const asset = params.get('asset') ?? 'creature/k6-raptor/k6-raptor.glb';
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b0d10);
const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 100);
camera.position.set(3.2, 1.4, 3.0);
const controls = new OrbitControls(camera, renderer.domElement); controls.target.set(0, 0.75, 0); controls.update();

const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.9 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

const rig = new THREE.Group(); scene.add(rig);
const key = new THREE.DirectionalLight(0xfff1dc, 2.2); key.position.set(3, 4, 2.5); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
const rim = new THREE.DirectionalLight(0xbfd4ff, 1.4); rim.position.set(-2.5, 3, -3);
const hemi = new THREE.HemisphereLight(0xb8c4d0, 0x2a2420, 0.5);
const corridor = new THREE.PointLight(0xdfe8ff, 6, 9, 1.6); corridor.position.set(0.5, 2.6, 0.5); corridor.castShadow = true;
const torch = new THREE.SpotLight(0xfff4e0, 30, 14, 0.42, 0.45, 1.6); torch.position.set(2.6, 1.5, 2.2); torch.castShadow = true;
torch.target.position.set(0.6, 0.9, 0); scene.add(torch.target);
function setLight(mode: string) {
  rig.clear();
  scene.environment = mode === 'studio' ? envTex : null;
  if (mode === 'studio') rig.add(key, rim, hemi);
  if (mode === 'lab') { rig.add(corridor, new THREE.HemisphereLight(0x9aa6b4, 0x1a1816, 0.25)); scene.background = new THREE.Color(0x07080a); }
  if (mode === 'torch') { rig.add(torch, new THREE.AmbientLight(0x202838, 0.15)); scene.background = new THREE.Color(0x020304); }
  if (mode === 'studio') scene.background = new THREE.Color(0x0b0d10);
}
const lightSel = document.getElementById('light') as HTMLSelectElement;
lightSel.value = params.get('light') ?? 'studio'; setLight(lightSel.value);
lightSel.onchange = () => setLight(lightSel.value);

let mixer: THREE.AnimationMixer | undefined; let action: THREE.AnimationAction | undefined;
new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(`${import.meta.env.BASE_URL}assets/${asset}`, (g) => {
  let tris = 0;
  g.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
    tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats as THREE.MeshStandardMaterial[]) {
      if (mat.alphaTest > 0 || mat.transparent) { mat.transparent = false; mat.alphaTest = 0.4; mat.side = THREE.DoubleSide; }
    }
  });
  scene.add(g.scene);
  if (g.animations.length) {
    mixer = new THREE.AnimationMixer(g.scene);
    action = mixer.clipAction(g.animations[0]); action.play();
  }
  (document.getElementById('stats') as HTMLElement).textContent = `${Math.round(tris).toLocaleString()} triangles`;
  (window as unknown as { __viewerReady: boolean }).__viewerReady = true;
}, undefined, (e) => { (document.getElementById('stats') as HTMLElement).textContent = `could not load ${asset}: ${e}`; });
const poseBtn = document.getElementById('pose') as HTMLButtonElement;
poseBtn.onclick = () => { if (!action) return; action.enabled = !action.enabled; poseBtn.textContent = action.enabled ? 'Rest pose' : 'Stalk pose'; };
const view = params.get('view');
if (view === 'side') camera.position.set(0.2, 1.0, 5.2);
if (view === 'head') { camera.position.set(1.95, 1.2, 0.8); controls.target.set(1.3, 1.0, 0); }
controls.update();
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { mixer?.update(clock.getDelta()); renderer.render(scene, camera); });

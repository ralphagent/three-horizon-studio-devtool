import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadUSDA } from './utils/usda-loader';


const WAVELENGTH = 5;       // m
const SPEED = 1;            // m/s
const WATER_HEIGHT = 0.5;   // m, water raised above its original level
const MODELS = import.meta.env.BASE_URL + 'models/';
const WAVE_ASSETS = MODELS + 'Wave/'
const WATERPIPE_ASSETS = MODELS + 'Waterpipe/'

// --- scene ---
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x202830);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 1000);
camera.position.set(25, 12, -30);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 3, 10);
controls.update();

// --- lights ---
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.add(new THREE.HemisphereLight(0x6f8fff, 0x1a2233, 1.2));   // blue-tinted ambient
const sun = new THREE.DirectionalLight(0xfff0dd, 3);
sun.position.set(-5, 18, 40);   // far end of the tunnel, so the floor reflects it toward the camera
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 60 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.05;
scene.add(sun);

// --- models groups ---
const water = new THREE.Group();
water.position.y = WATER_HEIGHT;
const pipe = new THREE.Group();
scene.add(water, pipe);

// Insert models into groups
// only the water casts shadows, so the tunnel ceiling doesn't block the sun
loadUSDA(WAVE_ASSETS + 'wave.usda', true).then(g => water.add(g));
for (const name of ['Tunnel', 'Grate']) {
  loadUSDA(`${WATERPIPE_ASSETS}${name}.usda`, false).then(g => pipe.add(g));
}

// --- loop: translate 0 -> WAVELENGTH along X, then snap back to 0 ---
// const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
//   water.position.x = (clock.getElapsedTime() * SPEED) % WAVELENGTH;
  renderer.render(scene, camera);
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
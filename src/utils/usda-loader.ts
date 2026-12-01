import * as THREE from 'three';
import { parseUSDA, type MaterialDef } from './usda-parser';

const ENV_INTENSITY = 1.5;

/** Fetches a .usda file and builds its meshes. Texture paths are resolved relative to the file. */
export async function loadUSDA(url: string, castShadow: boolean): Promise<THREE.Group> {
  const fileUrl = new URL(url, location.href);
  const { rotation, meshes, materials } = parseUSDA(await (await fetch(fileUrl)).text());

  const loader = new THREE.TextureLoader();
  const cache = new Map<string, THREE.Texture>();
  const texture = (path: string, srgb: boolean): THREE.Texture => {
    const href = new URL(path, fileUrl).href;
    let t = cache.get(href);
    if (!t) {
      t = loader.load(href);   // flipY (default) matches USD's v axis pointing up
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      cache.set(href, t);
    }
    return t;
  };

  const makeMaterial = (def: MaterialDef): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide,
      roughness: def.roughness ?? 0.5,
      metalness: def.metallic ?? 0,
      envMapIntensity: ENV_INTENSITY,
    });
    if (def.color) m.color.setRGB(def.color[0], def.color[1], def.color[2]);
    if (def.map) { m.map = texture(def.map, true); m.color.set(0xffffff); }
    if (def.normalMap) m.normalMap = texture(def.normalMap, false);
    if (def.emissive && Math.max(...def.emissive) > 0) {
      m.emissive.set(0xffffff);
      m.emissiveIntensity = Math.max(...def.emissive);
      if (m.map) m.emissiveMap = m.map;
    }
    return m;
  };

  const group = new THREE.Group();
  const [rx, ry, rz] = rotation.map(THREE.MathUtils.degToRad);
  group.rotation.set(rx, ry, rz);   // root transform of the file (e.g. Z-up -> Y-up)

  const made: Record<string, THREE.MeshStandardMaterial> = {};
  for (const { geometry, material } of meshes) {
    const name = material ?? Object.keys(materials)[0];
    made[name] ??= makeMaterial(materials[name] ?? {});
    const mesh = new THREE.Mesh(geometry, made[name]);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
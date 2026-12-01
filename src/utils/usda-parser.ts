import * as THREE from 'three';

export interface MaterialDef {
  roughness?: number;
  metallic?: number;
  color?: number[];
  emissive?: number[];
  map?: string;        // texture path as written in the .usda (relative to that file)
  normalMap?: string;
}

export interface ParsedMesh {
  geometry: THREE.BufferGeometry;
  material: string | null;
}

export interface ParsedUSDA {
  rotation: [number, number, number];   // root rotateXYZ, degrees
  meshes: ParsedMesh[];
  materials: Record<string, MaterialDef>;
}

const nums = (s: string): number[] => (s.match(/-?[\d.]+(?:e[-+]?\d+)?/gi) ?? []).map(Number);

function parseMesh(seg: string): THREE.BufferGeometry {
  const find = (name: string): number[] | null => {
    const m = seg.match(new RegExp(name + '\\s*=\\s*\\[([^\\]]*)\\]'));
    return m ? nums(m[1]) : null;
  };
  const pts = find('point3f\\[\\] points')!;
  const counts = find('int\\[\\] faceVertexCounts')!;
  const idx = find('int\\[\\] faceVertexIndices')!;
  const st = find('texCoord2f\\[\\] primvars:st');
  const stIdx = find('int\\[\\] primvars:st:indices');

  // fan-triangulate; each entry is a "corner" index into idx
  const corners: number[] = [];
  let o = 0;
  for (const c of counts) {
    for (let i = 1; i < c - 1; i++) corners.push(o, o + i, o + i + 1);
    o += c;
  }

  // smooth normals computed on the position-only mesh
  const base = new THREE.BufferGeometry();
  base.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  base.setIndex(corners.map(c => idx[c]));
  base.computeVertexNormals();
  const n = base.attributes.normal.array;

  // one output vertex per unique (position, uv) pair
  const perVertexUV = st !== null && st.length / 2 === pts.length / 3;
  const map = new Map<string, number>();
  const P: number[] = [], N: number[] = [], UV: number[] = [], I: number[] = [];
  for (const c of corners) {
    const v = idx[c];
    const u = st ? (stIdx ? stIdx[c] : (perVertexUV ? v : c)) : 0;
    const key = v + '_' + u;
    let k = map.get(key);
    if (k === undefined) {
      k = P.length / 3;
      map.set(key, k);
      P.push(pts[3 * v], pts[3 * v + 1], pts[3 * v + 2]);
      N.push(n[3 * v], n[3 * v + 1], n[3 * v + 2]);
      if (st) UV.push(st[2 * u], st[2 * u + 1]);
    }
    I.push(k);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  if (st) g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setIndex(I);
  return g;
}

function parseMaterials(text: string): Record<string, MaterialDef> {
  const out: Record<string, MaterialDef> = {};
  for (const p of text.split(/(?=def Material ")/).slice(1)) {
    const name = p.match(/def Material "(\w+)"/)![1];
    const num = (k: string): number | undefined => {
      const m = p.match(new RegExp('inputs:' + k + '\\s*=\\s*(-?[\\d.]+)'));
      return m ? +m[1] : undefined;
    };
    const vec = (k: string): number[] | undefined => {
      const m = p.match(new RegExp('inputs:' + k + '\\s*=\\s*\\(([^)]*)\\)'));
      return m ? nums(m[1]) : undefined;
    };
    const tex = (k: string): string | undefined => {   // texture path feeding input k
      const c = p.match(new RegExp('inputs:' + k + '\\.connect\\s*=\\s*<[^>]*/(\\w+)\\.outputs'));
      if (!c) return undefined;
      const i = p.indexOf('def Shader "' + c[1] + '"');
      return p.slice(i).match(/inputs:file\s*=\s*@([^@]+)@/)?.[1];
    };
    out[name] = {
      roughness: num('roughness'), metallic: num('metallic'),
      color: vec('diffuseColor'), emissive: vec('emissiveColor'),
      map: tex('diffuseColor'), normalMap: tex('normal'),
    };
  }
  return out;
}

export function parseUSDA(text: string): ParsedUSDA {
  const rot = text.match(/xformOp:rotateXYZ\s*=\s*\(([^)]*)\)/);
  const r = rot ? nums(rot[1]) : [0, 0, 0];

  const meshes = [...text.matchAll(/def Mesh "(\w+)"/g)].map(m => {
    const start = m.index!;
    const next = text.slice(start + 1).search(/def (Mesh|Scope) "/);
    const seg = next < 0 ? text.slice(start) : text.slice(start, start + 1 + next);
    const b = seg.match(/material:binding\s*=\s*<[^>]*\/([^/>]+)>/);
    return { geometry: parseMesh(seg), material: b ? b[1] : null };
  });

  return { rotation: [r[0], r[1], r[2]], meshes, materials: parseMaterials(text) };
}
import * as THREE from 'three';
import type { ArenaBounds } from '../character/CharacterController';
import { createGlowMaterial, createSkyMaterial, createStylizedCloudMaterial } from '../shaders/skyShaders';
import { getNestTextures } from './NestTextures';

export const NEST_WIDTH = 9.2;
export const NEST_DEPTH = 7.4;
export const NEST_HEIGHT = 3.85;
export const NEST_HALF_W = NEST_WIDTH * 0.5;
export const NEST_HALF_D = NEST_DEPTH * 0.5;

export const NEST_WALK_BOUNDS: ArenaBounds = {
  minX: -NEST_HALF_W + 0.48,
  maxX: NEST_HALF_W - 0.48,
  minZ: -NEST_HALF_D + 0.48,
  maxZ: NEST_HALF_D - 0.48,
};

export interface NestWallPlane {
  id: 'back' | 'left' | 'right';
  plane: THREE.Plane;
  normal: THREE.Vector3;
  rotY: number;
  minU: number;
  maxU: number;
  minY: number;
  maxY: number;
}

export interface NestRoomHandle {
  group: THREE.Group;
  furnitureRoot: THREE.Group;
  gridOverlay: THREE.Object3D;
  floorPlane: THREE.Plane;
  wallPlanes: NestWallPlane[];
  portalPosition: THREE.Vector3;
  portalFacingYaw: number;
  setEditMode: (editing: boolean) => void;
  updateCutaway: (cameraPos: THREE.Vector3, editMode: boolean) => void;
  update: (elapsed: number, delta: number) => void;
}

function createPlacementGrid(): THREE.Group {
  const group = new THREE.Group();
  const vertices: number[] = [];
  const step = 0.5;
  const halfW = NEST_HALF_W - 0.15;
  const halfD = NEST_HALF_D - 0.15;

  for (let x = -4.0; x <= 4.0 + 1e-4; x += step) {
    vertices.push(x, 0.008, -halfD, x, 0.008, halfD);
  }
  for (let z = -3.5; z <= 3.5 + 1e-4; z += step) {
    vertices.push(-halfW, 0.008, z, halfW, 0.008, z);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  const mat = new THREE.LineBasicMaterial({
    color: '#ffe5a8',
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  group.add(new THREE.LineSegments(geo, mat));

  // Crisp glowing inner border frame
  const borderPts = [
    new THREE.Vector3(-halfW, 0.01, -halfD),
    new THREE.Vector3(halfW, 0.01, -halfD),
    new THREE.Vector3(halfW, 0.01, halfD),
    new THREE.Vector3(-halfW, 0.01, halfD),
    new THREE.Vector3(-halfW, 0.01, -halfD),
  ];
  const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPts);
  const borderMat = new THREE.LineBasicMaterial({
    color: '#ffe4a3',
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  group.add(new THREE.Line(borderGeo, borderMat));
  group.visible = false;
  return group;
}

export function buildNestRoom(surfaceTint: THREE.Color = new THREE.Color('#ffffff')): NestRoomHandle {
  const group = new THREE.Group();
  group.name = 'NestRoomRoot';

  const furnitureRoot = new THREE.Group();
  furnitureRoot.name = 'NestFurnitureRoot';
  group.add(furnitureRoot);

  // Materials matching Sky's Nesting Season warm sandstone + honey timber + starlight gold
  const tex = getNestTextures();
  const stoneMat = createSkyMaterial({ color: '#e3dad0', roughness: 0.84, rimColor: '#ffe3ba', rimStrength: 0.24 });
  const stoneDarkMat = createSkyMaterial({ color: '#bfb2a2', roughness: 0.88, rimColor: '#ffdcb2', rimStrength: 0.2 });
  const plasterMat = createSkyMaterial({ color: '#f4ece0', roughness: 0.88, rimColor: '#ffe8c6', rimStrength: 0.2 });
  const timberMat = createSkyMaterial({ color: '#946848', roughness: 0.76, rimColor: '#ffd8a8', rimStrength: 0.22 });
  if (tex) {
    stoneMat.map = tex.stoneBlock.map;
    stoneMat.bumpMap = tex.stoneBlock.bumpMap;
    stoneMat.bumpScale = 0.028;

    stoneDarkMat.map = tex.stone.map;
    stoneDarkMat.bumpMap = tex.stone.bumpMap;
    stoneDarkMat.bumpScale = 0.025;

    plasterMat.map = tex.plaster.map;
    plasterMat.bumpMap = tex.plaster.bumpMap;
    plasterMat.bumpScale = 0.018;

    timberMat.map = tex.wood.map;
    timberMat.bumpMap = tex.wood.bumpMap;
    timberMat.bumpScale = 0.022;
  }
  const goldTrimMat = createGlowMaterial('#ffe4a3', 1.25);

  const floorMat = new THREE.MeshStandardMaterial({
    map: tex?.woodFloor.map ?? null,
    bumpMap: tex?.woodFloor.bumpMap ?? null,
    bumpScale: 0.02,
    roughness: 0.64,
    metalness: 0.04,
  });

  // 1. Structural Floor & Carved Stone Foundation
  const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(NEST_WIDTH, 0.24, NEST_DEPTH), floorMat);
  floorMesh.position.set(0, -0.12, 0);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Outer carved sandstone plinth extending into a scenic rear cloud balcony
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(NEST_WIDTH + 0.9, 0.42, NEST_DEPTH + 1.8), stoneDarkMat);
  plinth.position.set(0, -0.34, -0.45);
  plinth.receiveShadow = true;
  group.add(plinth);

  // Decorative stone border inlaid around the wood floor
  const borderThickness = 0.28;
  const borderLong = new THREE.BoxGeometry(NEST_WIDTH, 0.012, borderThickness);
  const borderShort = new THREE.BoxGeometry(borderThickness, 0.012, NEST_DEPTH - borderThickness * 2);
  for (const z of [-NEST_HALF_D + borderThickness * 0.5, NEST_HALF_D - borderThickness * 0.5]) {
    const b = new THREE.Mesh(borderLong, stoneMat);
    b.position.set(0, 0.002, z);
    b.receiveShadow = true;
    group.add(b);
  }
  for (const x of [-NEST_HALF_W + borderThickness * 0.5, NEST_HALF_W - borderThickness * 0.5]) {
    const b = new THREE.Mesh(borderShort, stoneMat);
    b.position.set(x, 0.002, 0);
    b.receiveShadow = true;
    group.add(b);
  }

  // Subtle glowing gold center medallion inlay
  const ringInlay = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.01, 48), goldTrimMat);
  ringInlay.rotation.x = -Math.PI * 0.5;
  ringInlay.position.y = 0.004;
  group.add(ringInlay);

  // 2. Back Wall (z = -NEST_HALF_D) with Grand Arched Sky Window
  const backWall = new THREE.Group();
  backWall.name = 'NestWallBack';
  const winW = 4.4;
  const sideW = (NEST_WIDTH - winW) * 0.5;
  const sillH = 0.62;
  const wallT = 0.28;

  // Left & Right solid piers framing the panoramic window
  for (const side of [-1, 1]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(sideW, NEST_HEIGHT, wallT), plasterMat);
    pier.position.set(side * (winW * 0.5 + sideW * 0.5), NEST_HEIGHT * 0.5, -NEST_HALF_D - wallT * 0.5);
    pier.receiveShadow = true;
    pier.castShadow = true;
    backWall.add(pier);

    // Lower stone wainscot
    const wainscot = new THREE.Mesh(new THREE.BoxGeometry(sideW, 0.88, wallT + 0.06), stoneMat);
    wainscot.position.set(side * (winW * 0.5 + sideW * 0.5), 0.44, -NEST_HALF_D - wallT * 0.5 + 0.02);
    backWall.add(wainscot);

    // Timber column framing window
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.24, NEST_HEIGHT, 0.34), timberMat);
    col.position.set(side * (winW * 0.5 + 0.04), NEST_HEIGHT * 0.5, -NEST_HALF_D - 0.12);
    col.castShadow = true;
    backWall.add(col);
  }

  // Low stone window sill under the panoramic arch
  const sill = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.24, sillH, wallT + 0.18), stoneMat);
  sill.position.set(0, sillH * 0.5, -NEST_HALF_D - wallT * 0.5 + 0.06);
  sill.receiveShadow = true;
  backWall.add(sill);

  // Top lintel & carved arch header above the panoramic window
  const headerH = 0.65;
  const header = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.3, headerH, wallT + 0.04), plasterMat);
  header.position.set(0, NEST_HEIGHT - headerH * 0.5, -NEST_HALF_D - wallT * 0.5);
  backWall.add(header);

  const timberBeamTop = new THREE.Mesh(new THREE.BoxGeometry(NEST_WIDTH + 0.2, 0.2, 0.36), timberMat);
  timberBeamTop.position.set(0, NEST_HEIGHT - 0.1, -NEST_HALF_D - 0.12);
  backWall.add(timberBeamTop);

  // Graceful stone arch trim inside the window top
  const archHalf = new THREE.Mesh(
    new THREE.TorusGeometry(winW * 0.49, 0.11, 10, 32, Math.PI),
    stoneMat
  );
  archHalf.position.set(0, sillH + 0.92, -NEST_HALF_D - 0.12);
  archHalf.scale.set(1, 0.88, 1.3);
  backWall.add(archHalf);

  // Delicate timber mullions in the window
  for (const mx of [-1.05, 1.05]) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.35, 0.09), timberMat);
    mullion.position.set(mx, sillH + 1.18, -NEST_HALF_D - 0.12);
    backWall.add(mullion);
  }
  const transom = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.08, 0.09), timberMat);
  transom.position.set(0, sillH + 1.15, -NEST_HALF_D - 0.12);
  backWall.add(transom);

  // Exterior cloud balcony railing visible through the window
  const railBar = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.12, 0.16), stoneMat);
  railBar.position.set(0, 0.85, -NEST_HALF_D - 1.25);
  backWall.add(railBar);
  for (let bx = -2.5; bx <= 2.5; bx += 1.0) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.85, 8), stoneDarkMat);
    post.position.set(bx, 0.425, -NEST_HALF_D - 1.25);
    backWall.add(post);
  }
  group.add(backWall);

  // 3. Left Wall (x = -NEST_HALF_W) — solid wall with cozy wainscot & corner pilasters
  const leftWall = new THREE.Group();
  leftWall.name = 'NestWallLeft';
  const leftPanel = new THREE.Mesh(new THREE.BoxGeometry(wallT, NEST_HEIGHT, NEST_DEPTH + wallT * 2), plasterMat);
  leftPanel.position.set(-NEST_HALF_W - wallT * 0.5, NEST_HEIGHT * 0.5, 0);
  leftPanel.receiveShadow = true;
  leftPanel.castShadow = true;
  leftWall.add(leftPanel);

  const leftWainscot = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.06, 0.88, NEST_DEPTH), stoneMat);
  leftWainscot.position.set(-NEST_HALF_W - wallT * 0.5 + 0.03, 0.44, 0);
  leftWall.add(leftWainscot);

  for (const lz of [-NEST_HALF_D, -1.2, 1.2, NEST_HALF_D]) {
    const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.22, NEST_HEIGHT, 0.22), timberMat);
    pilaster.position.set(-NEST_HALF_W - 0.06, NEST_HEIGHT * 0.5, lz);
    leftWall.add(pilaster);
  }
  const leftTopBeam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, NEST_DEPTH + 0.3), timberMat);
  leftTopBeam.position.set(-NEST_HALF_W - 0.1, NEST_HEIGHT - 0.1, 0);
  leftWall.add(leftTopBeam);
  group.add(leftWall);

  // 4. Right Wall (x = +NEST_HALF_W) — solid wall for hanging art, sconces & bookshelves
  const rightWall = new THREE.Group();
  rightWall.name = 'NestWallRight';
  const rightPanel = new THREE.Mesh(new THREE.BoxGeometry(wallT, NEST_HEIGHT, NEST_DEPTH + wallT * 2), plasterMat);
  rightPanel.position.set(NEST_HALF_W + wallT * 0.5, NEST_HEIGHT * 0.5, 0);
  rightPanel.receiveShadow = true;
  rightPanel.castShadow = true;
  rightWall.add(rightPanel);

  const rightWainscot = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.06, 0.88, NEST_DEPTH), stoneMat);
  rightWainscot.position.set(NEST_HALF_W + wallT * 0.5 - 0.03, 0.44, 0);
  rightWall.add(rightWainscot);

  for (const rz of [-NEST_HALF_D, -1.2, 1.2, NEST_HALF_D]) {
    const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.22, NEST_HEIGHT, 0.22), timberMat);
    pilaster.position.set(NEST_HALF_W + 0.06, NEST_HEIGHT * 0.5, rz);
    rightWall.add(pilaster);
  }
  const rightTopBeam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, NEST_DEPTH + 0.3), timberMat);
  rightTopBeam.position.set(NEST_HALF_W + 0.1, NEST_HEIGHT - 0.1, 0);
  rightWall.add(rightTopBeam);
  group.add(rightWall);

  // 5. Front Wall (z = +NEST_HALF_D) — auto-cutaway when viewing from front!
  const frontWall = new THREE.Group();
  frontWall.name = 'NestWallFront';
  const frontPanel = new THREE.Mesh(new THREE.BoxGeometry(NEST_WIDTH + wallT * 2, NEST_HEIGHT, wallT), plasterMat);
  frontPanel.position.set(0, NEST_HEIGHT * 0.5, NEST_HALF_D + wallT * 0.5);
  frontWall.add(frontPanel);
  const frontWainscot = new THREE.Mesh(new THREE.BoxGeometry(NEST_WIDTH, 0.88, wallT + 0.06), stoneMat);
  frontWainscot.position.set(0, 0.44, NEST_HALF_D + wallT * 0.5 - 0.03);
  frontWall.add(frontWainscot);
  group.add(frontWall);

  // 6. Exposed Ceiling Timber Rafters (auto-cutaway in overhead view!)
  const roofGroup = new THREE.Group();
  roofGroup.name = 'NestRoof';
  for (const rz of [-2.4, -0.8, 0.8, 2.4]) {
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(NEST_WIDTH + 0.3, 0.18, 0.2), timberMat);
    rafter.position.set(0, NEST_HEIGHT - 0.06, rz);
    roofGroup.add(rafter);
  }
  const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, NEST_DEPTH + 0.4), timberMat);
  ridgeBeam.position.set(0, NEST_HEIGHT + 0.08, 0);
  roofGroup.add(ridgeBeam);
  group.add(roofGroup);

  // 7. Ambient Cloud Sea Outside the Window
  const cloudMat = createStylizedCloudMaterial(surfaceTint, '#ffe6ce', '#b69cc2', '#fff1c9');
  const clouds: { mesh: THREE.Mesh; baseX: number; phase: number }[] = [];
  const cloudSpots: [number, number, number, number][] = [
    [-7.5, -1.6, -11.5, 4.4],
    [0.5, -2.0, -13.5, 5.4],
    [8.2, -1.4, -10.8, 4.2],
    [-11.5, -2.2, -3.5, 4.8],
    [11.5, -2.0, -3.2, 4.6],
  ];
  for (let i = 0; i < cloudSpots.length; i++) {
    const [cx, cy, cz, s] = cloudSpots[i];
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), cloudMat);
    puff.scale.set(s * 1.45, s * 0.46, s * 0.95);
    puff.position.set(cx, cy, cz);
    group.add(puff);
    clouds.push({ mesh: puff, baseX: cx, phase: i * 1.3 });
  }

  // 8. Warm Sunbeam Indoor Dust Motes
  const moteCount = 46;
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(moteCount * 3);
  const motePhases = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * (NEST_WIDTH - 1.2);
    motePos[i * 3 + 1] = 0.4 + Math.random() * 2.8;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * (NEST_DEPTH - 1.2);
    motePhases[i] = Math.random() * Math.PI * 2;
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: '#ffe8b0',
    size: 0.055,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);

  // Subtle cozy interior fill light so corners always stay inviting
  const cozyFill = new THREE.PointLight('#ffdfb0', 0.95, 13, 1.5);
  cozyFill.position.set(0, 3.1, 0.3);
  group.add(cozyFill);

  // 9. Starlight Placement Grid Overlay (Edit Mode only)
  const gridOverlay = createPlacementGrid();
  group.add(gridOverlay);

  // 10. Wall & Floor Raycast Planes for NestManager
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const wallPlanes: NestWallPlane[] = [
    {
      id: 'back',
      plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), NEST_HALF_D - 0.02),
      normal: new THREE.Vector3(0, 0, 1),
      rotY: 0,
      minU: -NEST_HALF_W + 0.45,
      maxU: NEST_HALF_W - 0.45,
      minY: 1.05,
      maxY: 2.85,
    },
    {
      id: 'left',
      plane: new THREE.Plane(new THREE.Vector3(1, 0, 0), NEST_HALF_W - 0.02),
      normal: new THREE.Vector3(1, 0, 0),
      rotY: Math.PI * 0.5,
      minU: -NEST_HALF_D + 0.55,
      maxU: NEST_HALF_D - 0.55,
      minY: 1.05,
      maxY: 2.85,
    },
    {
      id: 'right',
      plane: new THREE.Plane(new THREE.Vector3(-1, 0, 0), NEST_HALF_W - 0.02),
      normal: new THREE.Vector3(-1, 0, 0),
      rotY: -Math.PI * 0.5,
      minU: -NEST_HALF_D + 0.55,
      maxU: NEST_HALF_D - 0.55,
      minY: 1.05,
      maxY: 2.85,
    },
  ];

  // Return portal position in front-left corner
  const portalPosition = new THREE.Vector3(-3.35, 0, 2.55);
  const portalFacingYaw = Math.PI * 0.25;

  return {
    group,
    furnitureRoot,
    gridOverlay,
    floorPlane,
    wallPlanes,
    portalPosition,
    portalFacingYaw,
    setEditMode(editing: boolean) {
      gridOverlay.visible = editing;
    },
    updateCutaway(cameraPos: THREE.Vector3, editMode: boolean) {
      // Automatically hide walls sitting between camera and interior center
      frontWall.visible = !editMode && cameraPos.z < NEST_HALF_D - 0.7;
      backWall.visible = cameraPos.z > -NEST_HALF_D + 0.75;
      leftWall.visible = cameraPos.x > -NEST_HALF_W + 0.75;
      rightWall.visible = cameraPos.x < NEST_HALF_W - 0.75;
      roofGroup.visible = !editMode && cameraPos.y < NEST_HEIGHT - 0.65;
    },
    update(elapsed: number, delta: number) {
      for (const c of clouds) {
        c.mesh.position.x = c.baseX + Math.sin(elapsed * 0.12 + c.phase) * 0.75;
      }
      const posAttr = moteGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < moteCount; i++) {
        let y = posAttr.getY(i) + delta * 0.06;
        if (y > 3.25) y = 0.35;
        posAttr.setY(i, y);
        posAttr.setX(i, posAttr.getX(i) + Math.sin(elapsed * 0.7 + motePhases[i]) * delta * 0.04);
      }
      posAttr.needsUpdate = true;
    },
  };
}

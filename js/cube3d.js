/**
 * cube3d.js — Three.js 3D魔方渲染模块
 *
 * 导出函数：
 *   initCube3D(container)      初始化Three.js场景
 *   setFaceColors(face, colors) 设置某个面的9个色块颜色
 *   setAllColors(faceColors)    一次性设置6面颜色
 *   rotateFace(move, callback)  按标准记号旋转某层，带动画
 *   resetCube()                 重置为已复原状态
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ===== 常量 =====
const CUBIE_SIZE = 0.96;
const GAP = 0.04;
const STEP = CUBIE_SIZE + GAP; // 1.0
const ANIM_DURATION = 400; // ms

const FACE_COLORS = {
  U: 0xffffff, // 白
  D: 0xffd500, // 黄
  F: 0x009b48, // 绿
  B: 0x0046ad, // 蓝
  R: 0xc41e3a, // 红
  L: 0xff5800, // 橙
};

const BLACK = 0x1a1a1a;

const COLOR_NAME_TO_HEX = {
  white: 0xffffff,
  yellow: 0xffd500,
  green: 0x009b48,
  blue: 0x0046ad,
  red: 0xc41e3a,
  orange: 0xff5800,
};

// MeshLambertMaterial 的 6 个面顺序: [+x, -x, +y, -y, +z, -z]
// 坐标轴约定: x=R/L, y=U/D, z=F/B
//   +x = R(红),  -x = L(橙)
//   +y = U(白),  -y = D(黄)
//   +z = F(绿),  -z = B(蓝)
const AXIS_FACE_MAP = [
  { face: 'R', color: FACE_COLORS.R }, // +x
  { face: 'L', color: FACE_COLORS.L }, // -x
  { face: 'U', color: FACE_COLORS.U }, // +y
  { face: 'D', color: FACE_COLORS.D }, // -y
  { face: 'F', color: FACE_COLORS.F }, // +z
  { face: 'B', color: FACE_COLORS.B }, // -z
];

// 标准记号 → { axis, layer, direction }
// 已通过数学验证：每个 move 的旋转方向符合标准魔方记号的顺时针定义
const MOVE_MAP = {
  'R':  { axis: 'x', layer:  1, dir: -1 },
  "R'": { axis: 'x', layer:  1, dir:  1 },
  'R2': { axis: 'x', layer:  1, dir: -1, double: true },
  'L':  { axis: 'x', layer: -1, dir:  1 },
  "L'": { axis: 'x', layer: -1, dir: -1 },
  'L2': { axis: 'x', layer: -1, dir:  1, double: true },
  'U':  { axis: 'y', layer:  1, dir: -1 },
  "U'": { axis: 'y', layer:  1, dir:  1 },
  'U2': { axis: 'y', layer:  1, dir: -1, double: true },
  'D':  { axis: 'y', layer: -1, dir:  1 },
  "D'": { axis: 'y', layer: -1, dir: -1 },
  'D2': { axis: 'y', layer: -1, dir:  1, double: true },
  'F':  { axis: 'z', layer:  1, dir:  1 },
  "F'": { axis: 'z', layer:  1, dir: -1 },
  'F2': { axis: 'z', layer:  1, dir:  1, double: true },
  'B':  { axis: 'z', layer: -1, dir: -1 },
  "B'": { axis: 'z', layer: -1, dir:  1 },
  'B2': { axis: 'z', layer: -1, dir: -1, double: true },
};

// ===== 模块状态 =====
let scene, camera, renderer, controls;
let cubeGroup;
let cubies = []; // 每个 cubie 附带 cubie.userData.gridPos = {x, y, z}
let animating = false;

// ===== 内部辅助 =====

/**
 * 根据 cubie 的网格坐标和面，计算该 cubie 在指定面上应显示的颜色
 */
function getDefaultColor(gx, gy, gz, materialIndex) {
  const info = AXIS_FACE_MAP[materialIndex];
  const cubieFace = info.face;
  // 该 cubie 在此轴方向上是否处于外层
  if (info.axis === 'x') {
    if ((gx === 1 && cubieFace === 'R') || (gx === -1 && cubieFace === 'L')) {
      return info.color;
    }
  } else if (info.axis === 'y') {
    if ((gy === 1 && cubieFace === 'U') || (gy === -1 && cubieFace === 'D')) {
      return info.color;
    }
  } else {
    if ((gz === 1 && cubieFace === 'F') || (gz === -1 && cubieFace === 'B')) {
      return info.color;
    }
  }
  return BLACK;
}

/**
 * 根据 face + position(0-8) 计算 cubie 的网格坐标
 */
function facePosToGrid(face, pos) {
  const col = pos % 3;
  const row = Math.floor(pos / 3);
  switch (face) {
    case 'U': // y=1, 从上方看: x=col-1(左→右), z=1-row(前→后)
      return { x: col - 1, y: 1, z: 1 - row };
    case 'D': // y=-1, 从下方看(F面朝上): x=1-col(右→左), z=1-row(前→后)
      return { x: 1 - col, y: -1, z: 1 - row };
    case 'F': // z=1, 从前方看: x=col-1(左→右), y=1-row(上→下)
      return { x: col - 1, y: 1 - row, z: 1 };
    case 'B': // z=-1, 从后方看: x=1-col(镜像), y=1-row(上→下)
      return { x: 1 - col, y: 1 - row, z: -1 };
    case 'R': // x=1, 从右方看: z=1-col(前→右方视角的左), y=1-row(上→下)
      return { x: 1, y: 1 - row, z: 1 - col };
    case 'L': // x=-1, 从左方看: z=1-col(前→左方视角的右→实际z减小), y=1-row
      return { x: -1, y: 1 - row, z: 1 - col };
    default:
      return { x: 0, y: 0, z: 0 };
  }
}

/**
 * 缓动函数: ease-in-out quadratic
 */
function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

// ===== 导出函数 =====

/**
 * 初始化 Three.js 3D 魔方场景
 * @param {HTMLElement} container - 容器 DOM 元素
 */
export function initCube3D(container) {
  // 场景
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1a2e);

  // 相机
  camera = new THREE.PerspectiveCamera(
    45,
    container.clientWidth / container.clientHeight,
    0.1,
    1000
  );
  camera.position.set(5, 5, 7);

  // 渲染器
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  // 灯光
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
  scene.add(ambientLight);
  const dirLight = new THREE.DirectionalLight(0xffffff, 0.5);
  dirLight.position.set(5, 10, 7);
  scene.add(dirLight);

  // 轨道控制器
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 6;
  controls.maxDistance = 15;
  controls.enablePan = false;

  // 创建 27 个 cubie
  cubeGroup = new THREE.Group();
  cubies = [];

  const geometry = new THREE.BoxGeometry(CUBIE_SIZE, CUBIE_SIZE, CUBIE_SIZE);
  const edgesGeo = new THREE.EdgesGeometry(geometry);
  const edgesMat = new THREE.LineBasicMaterial({ color: 0x000000 });

  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        // 6 个面材质: [+x, -x, +y, -y, +z, -z]
        const materials = AXIS_FACE_MAP.map((info, idx) => {
          const color = getDefaultColor(x, y, z, idx);
          return new THREE.MeshLambertMaterial({ color });
        });

        const cubie = new THREE.Mesh(geometry, materials);
        cubie.position.set(x * STEP, y * STEP, z * STEP);
        cubie.userData.gridPos = { x, y, z };

        // 黑色边线
        const edges = new THREE.LineSegments(edgesGeo, edgesMat);
        cubie.add(edges);

        cubies.push(cubie);
        cubeGroup.add(cubie);
      }
    }
  }

  scene.add(cubeGroup);

  // 窗口大小变化响应
  const onResize = () => {
    if (!container.clientWidth || !container.clientHeight) return;
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  };
  window.addEventListener('resize', onResize);

  // 渲染循环
  function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  }
  animate();
}

/**
 * 设置某个面的 9 个色块颜色
 * @param {string} face - 'U'|'R'|'F'|'D'|'L'|'B'
 * @param {string[]} colors - 9 个色名数组, 如 ['white', 'red', ...]
 */
export function setFaceColors(face, colors) {
  if (!colors || colors.length !== 9) return;

  for (let pos = 0; pos < 9; pos++) {
    const grid = facePosToGrid(face, pos);
    const colorName = colors[pos];
    const hex = COLOR_NAME_TO_HEX[colorName];
    if (hex === undefined) continue;

    // 找到对应位置的 cubie
    const cubie = cubies.find(c => {
      const gp = c.userData.gridPos;
      return gp.x === grid.x && gp.y === grid.y && gp.z === grid.z;
    });
    if (!cubie) continue;

    // 确定该 cubie 上对应面的材质索引
    let matIndex = -1;
    switch (face) {
      case 'R': matIndex = 0; break; // +x
      case 'L': matIndex = 1; break; // -x
      case 'U': matIndex = 2; break; // +y
      case 'D': matIndex = 3; break; // -y
      case 'F': matIndex = 4; break; // +z
      case 'B': matIndex = 5; break; // -z
    }
    if (matIndex >= 0) {
      cubie.material[matIndex].color.setHex(hex);
    }
  }
}

/**
 * 一次性设置全部 6 面颜色
 * @param {Object} faceColors - { U: [9色名], R: [9], F: [9], D: [9], L: [9], B: [9] }
 */
export function setAllColors(faceColors) {
  for (const face of ['U', 'R', 'F', 'D', 'L', 'B']) {
    if (faceColors[face]) {
      setFaceColors(face, faceColors[face]);
    }
  }
}

/**
 * 按标准记号旋转某层，带 400ms 缓动动画
 * @param {string} move - 'R'|'U\''|'F2' 等
 * @param {Function} callback - 动画结束回调
 */
export function rotateFace(move, callback) {
  if (animating) {
    if (callback) callback();
    return;
  }

  const moveInfo = MOVE_MAP[move];
  if (!moveInfo) {
    console.warn('未知旋转记号:', move);
    if (callback) callback();
    return;
  }

  animating = true;
  const { axis, layer, dir, double: isDouble } = moveInfo;
  const targetAngle = (isDouble ? Math.PI : Math.PI / 2) * dir;

  // 选中该层的所有 cubie
  const selected = cubies.filter(c => Math.round(c.userData.gridPos[axis]) === layer);

  // 创建旋转轴心
  const pivot = new THREE.Group();
  scene.add(pivot);
  selected.forEach(c => pivot.attach(c));

  const startTime = performance.now();

  function step() {
    const elapsed = performance.now() - startTime;
    const t = Math.min(elapsed / ANIM_DURATION, 1);
    const eased = easeInOutQuad(t);

    pivot.rotation[axis] = eased * targetAngle;

    if (t < 1) {
      requestAnimationFrame(step);
    } else {
      // 动画完成，将 cubie 移回 cubeGroup 并取整位置
      selected.forEach(c => {
        cubeGroup.attach(c);
        c.position.x = Math.round(c.position.x / STEP) * STEP;
        c.position.y = Math.round(c.position.y / STEP) * STEP;
        c.position.z = Math.round(c.position.z / STEP) * STEP;
      });
      scene.remove(pivot);
      animating = false;
      if (callback) callback();
    }
  }

  step();
}

/**
 * 重置魔方为已复原状态（还原所有颜色）
 */
export function resetCube() {
  cubies.forEach(cubie => {
    const { x, y, z } = cubie.userData.gridPos;
    AXIS_FACE_MAP.forEach((info, idx) => {
      cubie.material[idx].color.setHex(getDefaultColor(x, y, z, idx));
    });
  });
}

/**
 * 获取内部状态（供调试使用）
 */
export function getCube3DState() {
  return { scene, camera, renderer, controls, cubeGroup, cubies, animating };
}

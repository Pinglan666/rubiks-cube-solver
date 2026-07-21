/**
 * deduce.js - 5面推算第6面算法（回溯版 v3）
 * facelet串格式：URFDLB，每面9字符，索引0-53
 * U:0-8, R:9-17, F:18-26, D:27-35, L:36-44, B:45-53
 *
 * v3改进：合并角块和棱块回溯，在叶子节点验证cube合法性
 * (piece唯一性 + twist + flip + parity)，消除无效分配
 */

// 标准角块定义（与cubejs一致）
const CORNER_PIECES = {
  URF: ['U', 'R', 'F'], UFL: ['U', 'F', 'L'],
  ULB: ['U', 'L', 'B'], UBR: ['U', 'B', 'R'],
  DFR: ['D', 'F', 'R'], DLF: ['D', 'L', 'F'],
  DBL: ['D', 'B', 'L'], DRB: ['D', 'R', 'B']
};

// 标准棱块定义（与cubejs一致）
const EDGE_PIECES = {
  UR: ['U', 'R'], UF: ['U', 'F'], UL: ['U', 'L'], UB: ['U', 'B'],
  DR: ['D', 'R'], DF: ['D', 'F'], DL: ['D', 'L'], DB: ['D', 'B'],
  FR: ['F', 'R'], FL: ['F', 'L'], BL: ['B', 'L'], BR: ['B', 'R']
};

// 角块在facelet串中的索引（来自cubejs源码 cornerFacelet）
const CORNER_INDICES = {
  URF: [8, 9, 20],    UFL: [6, 18, 38],
  ULB: [0, 36, 47],   UBR: [2, 11, 45],
  DFR: [29, 26, 15],  DLF: [27, 44, 24],
  DBL: [33, 42, 53],  DRB: [35, 17, 51]
};

// 棱块在facelet串中的索引（来自cubejs源码 edgeFacelet）
const EDGE_INDICES = {
  UR: [5, 10],  UF: [7, 19],  UL: [3, 37],  UB: [1, 46],
  DR: [32, 16], DF: [28, 25], DL: [30, 43], DB: [34, 52],
  FR: [23, 12], FL: [21, 41], BL: [50, 39], BR: [48, 14]
};

// 非B角块位置（所有面片都在已扫描面上）
const NON_B_CORNERS = ['URF', 'UFL', 'DFR', 'DLF'];
// 非B棱块位置
const NON_B_EDGES = ['UR', 'UF', 'UL', 'DR', 'DF', 'DL', 'FR', 'FL'];

// B面角块位置：known = 非B面索引, unknown = B面索引
const B_CORNERS = [
  { name: 'ULB', known: [0, 36], unknown: 47 },
  { name: 'UBR', known: [2, 11], unknown: 45 },
  { name: 'DBL', known: [33, 42], unknown: 53 },
  { name: 'DRB', known: [35, 17], unknown: 51 }
];

// B面棱块位置
const B_EDGES = [
  { name: 'UB', known: 1, unknown: 46 },
  { name: 'DB', known: 34, unknown: 52 },
  { name: 'BL', known: 39, unknown: 50 },
  { name: 'BR', known: 14, unknown: 48 }
];

/**
 * 获取Cube引用（用于验证魔方状态合法性）
 */
function getCubeRef() {
  if (typeof globalThis !== 'undefined' && globalThis.Cube) return globalThis.Cube;
  return null;
}

/**
 * 计算排列奇偶性 (0=偶, 1=奇)
 */
function permParity(arr) {
  let inv = 0;
  for (let i = 0; i < arr.length; i++)
    for (let j = i + 1; j < arr.length; j++)
      if (arr[i] > arr[j]) inv++;
  return inv % 2;
}

/**
 * 验证facelet串是否表示一个合法的魔方状态
 * 检查：piece唯一性 + twist + flip + parity
 */
function isValidCubeState(faceletStr) {
  const Cube = getCubeRef();
  if (!Cube) return true; // 无法验证时放行

  try {
    const cube = Cube.fromString(faceletStr);

    // piece唯一性
    if (new Set(cube.cp).size !== 8) return false;
    if (new Set(cube.ep).size !== 12) return false;

    // twist sum = 0 (mod 3)
    if (cube.co.reduce((a, b) => a + b, 0) % 3 !== 0) return false;

    // flip sum = 0 (mod 2)
    if (cube.eo.reduce((a, b) => a + b, 0) % 2 !== 0) return false;

    // permutation parity match
    if (permParity(cube.cp) !== permParity(cube.ep)) return false;

    return true;
  } catch (e) {
    return false;
  }
}

/**
 * 根据5面扫描数据构建完整的54字符facelet串
 */
export function buildFaceletString(scannedFaces, colorToFace) {
  const facelet = new Array(54).fill('?');
  const faceOffsets = { U: 0, R: 9, F: 18, D: 27, L: 36, B: 45 };

  for (const [face, colors] of Object.entries(scannedFaces)) {
    const offset = faceOffsets[face];
    if (offset === undefined) continue;
    for (let i = 0; i < 9; i++) {
      const color = colors[i];
      if (color && color !== 'unknown' && colorToFace[color]) {
        facelet[offset + i] = colorToFace[color];
      }
    }
  }

  facelet[49] = 'B'; // B面中心

  deduceBItems(facelet);

  const unknownCount = facelet.filter(c => c === '?').length;
  if (unknownCount > 0) {
    console.warn(`buildFaceletString: 仍有${unknownCount}个位置未确定`);
  }

  return facelet.join('');
}

/**
 * 通过非B位置的facelet值识别已使用的piece
 * 然后用合并回溯法将剩余piece分配给B面位置
 * 在叶子节点验证cube合法性（twist + flip + parity + piece唯一性）
 */
function deduceBItems(facelet) {
  // === 1. 识别非B角块位置上的piece ===
  const usedCornerPieces = new Set();
  for (const posName of NON_B_CORNERS) {
    const indices = CORNER_INDICES[posName];
    const values = indices.map(i => facelet[i]);
    if (values.every(v => v !== '?')) {
      const sortedVals = [...values].sort().join('');
      for (const [pieceName, pieceFaces] of Object.entries(CORNER_PIECES)) {
        const sortedPiece = [...pieceFaces].sort().join('');
        if (sortedVals === sortedPiece) {
          usedCornerPieces.add(pieceName);
          break;
        }
      }
    }
  }

  // 剩余候选角块
  const cornerCandidates = Object.entries(CORNER_PIECES)
    .filter(([name]) => !usedCornerPieces.has(name))
    .map(([name, faces]) => ({ name, faces }));

  // 为每个B角块位置找匹配的候选
  const cornerTasks = B_CORNERS.map(bc => {
    const knownColors = bc.known.map(i => facelet[i]).filter(v => v !== '?');
    const matching = cornerCandidates.filter(c =>
      knownColors.every(kc => c.faces.includes(kc))
    );
    return { ...bc, knownColors, matching, type: 'corner' };
  });

  // === 2. 识别非B棱块位置上的piece ===
  const usedEdgePieces = new Set();
  for (const posName of NON_B_EDGES) {
    const indices = EDGE_INDICES[posName];
    const values = indices.map(i => facelet[i]);
    if (values.every(v => v !== '?') && values[0] !== values[1]) {
      const sortedVals = [...values].sort().join('');
      for (const [pieceName, pieceFaces] of Object.entries(EDGE_PIECES)) {
        const sortedPiece = [...pieceFaces].sort().join('');
        if (sortedVals === sortedPiece) {
          usedEdgePieces.add(pieceName);
          break;
        }
      }
    }
  }

  // 剩余候选棱块
  const edgeCandidates = Object.entries(EDGE_PIECES)
    .filter(([name]) => !usedEdgePieces.has(name))
    .map(([name, faces]) => ({ name, faces }));

  // 为每个B棱块位置找匹配的候选
  const edgeTasks = B_EDGES.map(be => {
    const knownColor = facelet[be.known];
    const matching = edgeCandidates.filter(c => c.faces.includes(knownColor));
    return { ...be, knownColor, matching, type: 'edge' };
  });

  // === 3. 合并回溯：角块 + 棱块，叶子节点验证cube合法性 ===
  const allTasks = [...cornerTasks, ...edgeTasks];
  const cornerUsed = new Set();
  const edgeUsed = new Set();

  function solve(idx) {
    if (idx >= allTasks.length) {
      // 叶子节点：验证颜色计数
      const counts = { U: 0, R: 0, F: 0, D: 0, L: 0, B: 0 };
      for (let i = 0; i < 54; i++) {
        if (facelet[i] !== '?' && counts.hasOwnProperty(facelet[i])) {
          counts[facelet[i]]++;
        }
      }
      for (const c of Object.values(counts)) {
        if (c !== 9) return false;
      }
      // 验证cube合法性
      return isValidCubeState(facelet.join(''));
    }

    const task = allTasks[idx];
    const used = task.type === 'corner' ? cornerUsed : edgeUsed;

    for (const cand of task.matching) {
      if (used.has(cand.name)) continue;

      let bColor;
      if (task.type === 'corner') {
        bColor = cand.faces.find(f => !task.knownColors.includes(f));
      } else {
        bColor = cand.faces.find(f => f !== task.knownColor);
      }
      if (!bColor) continue;

      facelet[task.unknown] = bColor;
      used.add(cand.name);

      if (solve(idx + 1)) return true;

      facelet[task.unknown] = '?';
      used.delete(cand.name);
    }

    return false;
  }

  solve(0);
}

/**
 * 验证facelet串
 */
export function validateFacelet(facelet) {
  const errors = [];
  if (facelet.length !== 54) {
    errors.push(`长度错误: ${facelet.length}，应为54`);
    return { valid: false, errors };
  }
  const centers = ['U', 'R', 'F', 'D', 'L', 'B'];
  const centerIndices = [4, 13, 22, 31, 40, 49];
  for (let i = 0; i < 6; i++) {
    if (facelet[centerIndices[i]] !== centers[i]) {
      errors.push(`中心块错误: ${centers[i]}面中心应为${centers[i]}，实际为${facelet[centerIndices[i]]}`);
    }
  }
  const faceCounts = { U: 0, R: 0, F: 0, D: 0, L: 0, B: 0 };
  for (const c of facelet) {
    if (faceCounts.hasOwnProperty(c)) faceCounts[c]++;
    else errors.push(`无效字符: ${c}`);
  }
  for (const [face, count] of Object.entries(faceCounts)) {
    if (count !== 9) errors.push(`${face}面数量错误: ${count}，应为9`);
  }
  return { valid: errors.length === 0, errors };
}

/**
 * solver.js - cubejs求解器集成模块
 * 封装cubejs库的初始化和求解接口
 */

// 面名中文映射
const FACE_NAMES = {
  U: '顶面', R: '右面', F: '前面', D: '底面', L: '左面', B: '后面'
};

// 方向中文映射
const DIR_NAMES = {
  cw: '顺时针', ccw: '逆时针', double: '旋转'
};

/**
 * 初始化cubejs求解表
 * 使用setTimeout异步调用避免阻塞UI
 * @param {Function} callback 求解表就绪后的回调
 */
export function initSolver(callback) {
  setTimeout(() => {
    try {
      if (typeof window !== 'undefined' && window.Cube && window.Cube.initSolver) {
        window.Cube.initSolver();
        console.log('solver.js: 求解表初始化完成');
        if (callback) callback();
      } else {
        console.error('solver.js: window.Cube 未找到，请确认 libs/cube.js 和 libs/solve.js 已加载');
        if (callback) callback(new Error('Cube库未加载'));
      }
    } catch (err) {
      console.error('solver.js: 初始化失败', err);
      if (callback) callback(err);
    }
  }, 100);
}

/**
 * 求解魔方
 * @param {string} faceletString 54字符facelet串
 * @returns {string|null} 解法字符串，如 "R U R' U' F2 ..."，失败返回null
 */
export function solveCube(faceletString) {
  try {
    if (!window.Cube || !window.Cube.fromString) {
      console.error('solver.js: Cube.fromString 不可用');
      return null;
    }
    
    const cube = window.Cube.fromString(faceletString);
    const solution = cube.solve();
    
    if (solution && typeof solution === 'string') {
      console.log('solver.js: 求解成功', solution);
      return solution.trim();
    } else {
      console.error('solver.js: 求解返回无效结果', solution);
      return null;
    }
  } catch (err) {
    console.error('solver.js: 求解失败', err);
    return null;
  }
}

/**
 * 解析解法字符串为结构化数组
 * @param {string} solutionString 解法字符串，如 "R U R' U' F2 R2"
 * @returns {Array} [{face, dir, amount, notation, description}, ...]
 */
export function parseMoves(solutionString) {
  if (!solutionString || typeof solutionString !== 'string') {
    return [];
  }
  
  const moves = [];
  const regex = /([URFDLB])(['2]?)/g;
  let match;
  
  while ((match = regex.exec(solutionString)) !== null) {
    const face = match[1];
    const suffix = match[2];
    
    let dir, amount, notation;
    
    if (suffix === "'") {
      dir = 'ccw';
      amount = 1;
      notation = face + "'";
    } else if (suffix === '2') {
      dir = 'double';
      amount = 2;
      notation = face + '2';
    } else {
      dir = 'cw';
      amount = 1;
      notation = face;
    }
    
    const faceName = FACE_NAMES[face] || face;
    const dirName = DIR_NAMES[dir] || dir;
    const degrees = amount === 1 ? '90°' : '180°';
    const description = `${faceName} ${dirName} ${degrees}`;
    
    moves.push({
      face,
      dir,
      amount,
      notation,
      description
    });
  }
  
  return moves;
}

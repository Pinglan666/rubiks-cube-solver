/**
 * app.js — 主逻辑 + 阶段管理模块
 * 
 * 正确导入并使用所有算法模块：
 *   colorDetect.js — 颜色检测
 *   deduce.js — 5面推算第6面
 *   solver.js — cubejs求解器
 *   scanner.js — 摄像头扫描
 *   guide.js — AR引导
 *   cube3d.js — 3D魔方渲染
 */

import { initCube3D, setFaceColors, setAllColors, rotateFace, resetCube } from './cube3d.js';
import { startCamera, stopCamera, drawScanGrid, captureFace, getGridBounds } from './scanner.js';
import { startGuideCamera, stopGuideCamera, drawMoveOverlay } from './guide.js';
import { buildColorMap } from './colorDetect.js';
import { buildFaceletString, validateFacelet } from './deduce.js';
import { initSolver, solveCube, parseMoves } from './solver.js';

// ===== 常量 =====

const SCAN_FACES = [
  { name: 'F', label: '前面(F)', color: '#009b48' },
  { name: 'U', label: '上面(U)', color: '#ffffff' },
  { name: 'R', label: '右面(R)', color: '#c41e3a' },
  { name: 'D', label: '下面(D)', color: '#ffd500' },
  { name: 'L', label: '左面(L)', color: '#ff5800' },
];

// 面字母 → 颜色名（标准配色，用于3D预览）
const FACE_TO_COLOR = {
  U: 'white', D: 'yellow', F: 'green', B: 'blue', R: 'red', L: 'orange',
};

// 颜色名 → CSS色值（用于扫描预览）
const COLOR_CSS = {
  white: '#ffffff', yellow: '#ffd500', green: '#009b48',
  blue: '#0046ad', red: '#c41e3a', orange: '#ff5800', unknown: '#555555',
};

// ===== 应用状态 =====
let currentPhase = 'idle';
let scanIndex = 0;
const scannedColors = {};       // { F: [9色名], U: [...], R: [...], D: [...], L: [...] }
let solveResult = [];           // [{face, dir, amount, notation, description}, ...]
let guideStepIndex = 0;
let solverReady = false;

const $ = (id) => document.getElementById(id);

// ===== 初始化 =====
document.addEventListener('DOMContentLoaded', () => {
  initApp();
});

async function initApp() {
  // 1. 初始化3D魔方预览（WebGL不可用时优雅降级）
  const container = $('cube3d-container');
  if (container) {
    try {
      initCube3D(container);
    } catch (err) {
      console.warn('3D预览不可用（WebGL未支持），跳过3D功能:', err.message);
      container.innerHTML = '<div style="color:#999;text-align:center;padding:40px;font-size:0.9rem;">3D预览不可用<br>不影响扫描和求解功能</div>';
    }
  }

  // 2. 异步初始化求解器
  initSolver((err) => {
    const statusEl = $('solver-status');
    if (err) {
      if (statusEl) statusEl.textContent = '求解器加载失败，请刷新页面';
      console.error('求解器初始化失败:', err);
    } else {
      solverReady = true;
      if (statusEl) statusEl.textContent = '求解器已就绪';
      console.log('求解器初始化成功');
    }
  });

  // 3. 绑定事件
  bindEvents();
}

// ===== 事件绑定 =====
function bindEvents() {
  $('btn-start-scan')?.addEventListener('click', () => switchPhase('scan'));
  $('btn-scan-back')?.addEventListener('click', () => switchPhase('idle'));
  $('btn-capture')?.addEventListener('click', () => handleCapture());

  $('btn-prev')?.addEventListener('click', () => {
    if (guideStepIndex > 0) {
      guideStepIndex--;
      updateGuideUI();
    }
  });

  $('btn-next')?.addEventListener('click', () => {
    if (guideStepIndex < solveResult.length - 1) {
      guideStepIndex++;
      updateGuideUI();
    } else {
      switchPhase('done');
    }
  });

  $('btn-restart')?.addEventListener('click', () => {
    resetApp();
    switchPhase('idle');
  });

  $('btn-verify-back')?.addEventListener('click', () => {
    // 回到扫描阶段
    switchPhase('scan');
  });

  $('btn-verify-confirm')?.addEventListener('click', () => {
    switchPhase('solve');
  });
}

// ===== 阶段切换 =====
function switchPhase(phase) {
  exitPhase(currentPhase);
  currentPhase = phase;
  document.querySelectorAll('.phase').forEach(el => el.classList.remove('active'));
  const phaseEl = $(`phase-${phase}`);
  if (phaseEl) phaseEl.classList.add('active');
  enterPhase(phase);
}

function exitPhase(phase) {
  switch (phase) {
    case 'scan': stopCamera(); break;
    case 'guide': stopGuideCamera(); break;
  }
}

async function enterPhase(phase) {
  switch (phase) {
    case 'idle':
      try { resetCube(); } catch(e) {}
      break;

    case 'scan':
      scanIndex = 0;
      for (const key of Object.keys(scannedColors)) delete scannedColors[key];
      updateScanUI();
      try {
        const video = $('camera-video');
        await startCamera(video);
        requestAnimationFrame(() => {
          const canvas = $('scan-canvas');
          if (canvas && video.videoWidth) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            drawScanGrid(canvas);
          }
        });
      } catch (err) {
        showToast('无法访问摄像头: ' + err.message);
        switchPhase('idle');
      }
      break;

    case 'verify':
      await handleVerify();
      break;

    case 'solve':
      await handleSolve();
      break;

    case 'guide':
      guideStepIndex = 0;
      try {
        const guideVideo = $('guide-video');
        await startGuideCamera(guideVideo);
        updateGuideUI();
      } catch (err) {
        showToast('引导摄像头启动失败: ' + err.message);
      }
      break;

    case 'done':
      break;
  }
}

// ===== 扫描逻辑 =====
function updateScanUI() {
  const faceInfo = SCAN_FACES[scanIndex];
  const faceNameEl = $('scan-face-name');
  const progressEl = $('scan-progress');
  const dotsEl = $('scan-dots');

  if (faceNameEl) faceNameEl.textContent = faceInfo.label;
  if (progressEl) progressEl.textContent = `第 ${scanIndex + 1} 面 / 共 5 面`;

  if (dotsEl) {
    const dots = dotsEl.querySelectorAll('.scan-dot');
    dots.forEach((dot, i) => {
      dot.classList.remove('done', 'current');
      if (i < scanIndex) dot.classList.add('done');
      else if (i === scanIndex) dot.classList.add('current');
    });
  }

  const previewEl = $('scan-preview');
  if (previewEl) previewEl.innerHTML = '';

  const canvas = $('scan-canvas');
  const video = $('camera-video');
  if (canvas && video && video.videoWidth) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    drawScanGrid(canvas);
  }
}

function handleCapture() {
  const video = $('camera-video');
  const canvas = $('scan-canvas');
  if (!video || !canvas || !video.videoWidth) {
    showToast('摄像头未就绪，请稍候');
    return;
  }

  const faceInfo = SCAN_FACES[scanIndex];
  const result = captureFace(video, canvas, faceInfo.name);

  showScanPreview(result.colors);

  if (!result.valid) {
    showToast(`${result.unknowns.length} 个色块识别失败，请调整光线后重试`);
  }

  // 保存该面颜色
  scannedColors[faceInfo.name] = result.colors;

  // 更新3D预览
  try { setFaceColors(faceInfo.name, result.colors); } catch(e) {}

  setTimeout(() => {
    scanIndex++;
    if (scanIndex >= SCAN_FACES.length) {
      switchPhase('verify');
    } else {
      updateScanUI();
    }
  }, 800);
}

function showScanPreview(colors) {
  const previewEl = $('scan-preview');
  if (!previewEl) return;
  previewEl.innerHTML = '';
  colors.forEach(c => {
    const cell = document.createElement('div');
    cell.className = 'preview-cell';
    cell.style.background = COLOR_CSS[c] || COLOR_CSS.unknown;
    previewEl.appendChild(cell);
  });
}

// ===== B面验证逻辑 =====
let deducedFacelet = null;

async function handleVerify() {
  try {
    // 1. 构建颜色→面映射
    const { colorToFace, faceToColor } = buildColorMap(scannedColors);

    // 补全第6个颜色→B面映射
    const allColors = ['white', 'yellow', 'red', 'orange', 'blue', 'green'];
    for (const c of allColors) {
      if (!colorToFace[c]) {
        colorToFace[c] = 'B';
        break;
      }
    }
    console.log('颜色映射(完整):', colorToFace);

    // 2. 构建facelet串
    const facelet = buildFaceletString(scannedColors, colorToFace);
    console.log('Facelet:', facelet, '长度:', facelet.length);
    deducedFacelet = { facelet, colorToFace };

    // 3. 更新3D预览B面
    const bFaceLetters = facelet.substring(45, 54).split('');
    const bFaceColors = bFaceLetters.map(letter => {
      for (const [color, face] of Object.entries(colorToFace)) {
        if (face === letter) return color;
      }
      return FACE_TO_COLOR[letter] || 'unknown';
    });
    try { setFaceColors('B', bFaceColors); } catch(e) {}

    // 4. 显示B面颜色网格供用户确认
    const gridEl = $('verify-bface-grid');
    if (gridEl) {
      gridEl.innerHTML = '';
      bFaceColors.forEach(c => {
        const cell = document.createElement('div');
        cell.className = 'verify-cell';
        cell.style.background = COLOR_CSS[c] || COLOR_CSS.unknown;
        gridEl.appendChild(cell);
      });
    }
  } catch (err) {
    console.error('B面推算失败:', err);
    showToast('颜色数据处理失败，请重新扫描');
    setTimeout(() => switchPhase('scan'), 2000);
  }
}

// ===== 求解逻辑 =====
async function handleSolve() {
  try {
    if (!deducedFacelet) {
      showToast('数据丢失，请重新扫描');
      setTimeout(() => switchPhase('scan'), 2000);
      return;
    }

    const { facelet, colorToFace } = deducedFacelet;
    console.log('使用已验证的Facelet:', facelet);

    // 验证facelet
    const validation = validateFacelet(facelet);
    if (!validation.valid) {
      console.warn('Facelet验证问题:', validation.errors);
    }

    if (facelet.includes('?') || facelet.length !== 54) {
      showToast('颜色数据异常，请重新扫描');
      setTimeout(() => switchPhase('idle'), 2000);
      return;
    }

    // 求解
    if (!solverReady) {
      showToast('求解器尚未就绪，请稍候...');
      setTimeout(() => switchPhase('idle'), 2000);
      return;
    }

    const solution = solveCube(facelet);

    if (!solution) {
      throw new Error('求解器返回空结果，可能facelet串无效');
    }

    // 6. 解析解法
    solveResult = parseMoves(solution);
    console.log('求解结果:', solution, '共', solveResult.length, '步');

    if (solveResult.length === 0) {
      showToast('魔方已经是复原状态！');
      switchPhase('done');
      return;
    }

    setTimeout(() => switchPhase('guide'), 1000);

  } catch (err) {
    console.error('求解失败:', err);
    showToast('求解失败: ' + err.message);
    setTimeout(() => switchPhase('idle'), 2000);
  }
}

// ===== 引导逻辑 =====
function updateGuideUI() {
  const moveData = solveResult[guideStepIndex];
  if (!moveData) return;

  const totalSteps = solveResult.length;

  // 更新DOM
  const stepCurrentEl = $('guide-step-current');
  const stepTotalEl = $('guide-step-total');
  const notationEl = $('guide-notation');
  const descEl = $('guide-desc');
  const progressFillEl = $('guide-progress-fill');
  const btnPrev = $('btn-prev');
  const btnNext = $('btn-next');

  if (stepCurrentEl) stepCurrentEl.textContent = guideStepIndex + 1;
  if (stepTotalEl) stepTotalEl.textContent = totalSteps;
  if (notationEl) notationEl.textContent = moveData.notation;
  if (descEl) descEl.textContent = moveData.description;

  if (progressFillEl) {
    const pct = ((guideStepIndex + 1) / totalSteps) * 100;
    progressFillEl.style.width = pct + '%';
  }

  if (btnPrev) btnPrev.disabled = guideStepIndex === 0;
  if (btnNext) btnNext.textContent = guideStepIndex >= totalSteps - 1 ? '完成' : '下一步';

  // 绘制AR叠加层
  const canvas = $('guide-canvas');
  if (canvas) {
    drawMoveOverlay(canvas, moveData, guideStepIndex, totalSteps);
  }

  // 3D动画演示
  try { rotateFace(moveData.notation, () => {}); } catch(e) {}
}

// ===== 工具函数 =====
function showToast(message, duration = 3000) {
  const toast = $('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), duration);
}

function resetApp() {
  scanIndex = 0;
  for (const key of Object.keys(scannedColors)) delete scannedColors[key];
  solveResult = [];
  guideStepIndex = 0;
  deducedFacelet = null;
  try { resetCube(); } catch(e) {}
}

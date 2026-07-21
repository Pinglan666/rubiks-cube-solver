/**
 * guide.js — AR引导叠加层模块
 *
 * 导出函数：
 *   startGuideCamera(videoElement)                        启动引导阶段摄像头
 *   stopGuideCamera()                                     关闭引导摄像头
 *   drawMoveOverlay(canvas, move, stepIndex, totalSteps)  绘制当前步骤的AR叠加
 *
 * AR叠加层绘制规格：
 *   - 背景：摄像头video全屏 + 半透明黑色遮罩
 *   - 中心：3×3网格(200×200px)，填充当前面的颜色(半透明)
 *   - 网格上：粗箭头(8px宽，#FFD700黄色带黑色描边)指示旋转方向
 *   - 上方：魔方记号(72px白色粗体，带红色阴影)
 *   - 下方：中文描述(16px白色)
 *   - 顶部：步骤计数
 *   - 底部：进度条 + 按钮
 */

// 模块状态
let guideStream = null;

// 面的颜色映射（用于3×3网格填充）
const FACE_COLOR_CSS = {
  U: '#ffffff',
  D: '#ffd500',
  F: '#009b48',
  B: '#0046ad',
  R: '#c41e3a',
  L: '#ff5800',
};

/**
 * 启动引导阶段摄像头
 * @param {HTMLVideoElement} videoElement
 * @returns {Promise<MediaStream>}
 */
export async function startGuideCamera(videoElement) {
  if (guideStream) {
    stopGuideCamera();
  }

  const constraints = {
    video: {
      facingMode: 'environment',
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
    audio: false,
  };

  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    videoElement.srcObject = stream;
    guideStream = stream;

    await new Promise((resolve, reject) => {
      videoElement.onloadedmetadata = () => {
        videoElement.play().then(resolve).catch(reject);
      };
      setTimeout(() => reject(new Error('引导摄像头启动超时')), 10000);
    });

    return stream;
  } catch (err) {
    console.error('引导摄像头启动失败:', err);
    throw err;
  }
}

/**
 * 关闭引导摄像头
 */
export function stopGuideCamera() {
  if (guideStream) {
    guideStream.getTracks().forEach(track => track.stop());
    guideStream = null;
  }
}

/**
 * 绘制当前步骤的AR叠加层
 * @param {HTMLCanvasElement} canvas
 * @param {Object} move - { face, dir, amount, notation, description }
 * @param {number} stepIndex - 当前步骤索引(0-based)
 * @param {number} totalSteps - 总步骤数
 * @param {Object} [faceColors] - 当前各面颜色状态(可选，用于填充网格)
 */
export function drawMoveOverlay(canvas, move, stepIndex, totalSteps, faceColors) {
  const ctx = canvas.getContext('2d');

  // 设置 canvas 尺寸与显示尺寸一致
  const displayWidth = canvas.clientWidth;
  const displayHeight = canvas.clientHeight;
  if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
    canvas.width = displayWidth;
    canvas.height = displayHeight;
  }

  const w = canvas.width;
  const h = canvas.height;

  // 清除画布
  ctx.clearRect(0, 0, w, h);

  // 半透明黑色遮罩
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fillRect(0, 0, w, h);

  // ===== 中心 3×3 网格 =====
  const gridSize = 200;
  const cellSize = gridSize / 3;
  const gridX = (w - gridSize) / 2;
  const gridY = (h - gridSize) / 2;

  // 填充当前面颜色（半透明）
  const faceColor = FACE_COLOR_CSS[move.face] || '#888888';
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const cx = gridX + col * cellSize;
      const cy = gridY + row * cellSize;
      ctx.fillStyle = faceColor + '66'; // 半透明
      ctx.fillRect(cx + 1, cy + 1, cellSize - 2, cellSize - 2);
    }
  }

  // 网格边框
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(gridX, gridY, gridSize, gridSize);

  // 内部网格线
  ctx.beginPath();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 3; i++) {
    ctx.moveTo(gridX + i * cellSize, gridY);
    ctx.lineTo(gridX + i * cellSize, gridY + gridSize);
    ctx.moveTo(gridX, gridY + i * cellSize);
    ctx.lineTo(gridX + gridSize, gridY + i * cellSize);
  }
  ctx.stroke();

  // ===== 旋转箭头 =====
  drawArrow(ctx, move.face, move.dir, move.amount, gridX, gridY, gridSize);

  // ===== 顶部步骤计数 =====
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(`步骤 ${stepIndex + 1} / ${totalSteps}`, w / 2, 50);

  // ===== 魔方记号（大字体） =====
  ctx.font = 'bold 72px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // 红色阴影
  ctx.shadowColor = 'rgba(233, 69, 96, 0.6)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(move.notation, w / 2, gridY - 60);
  // 重置阴影
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;

  // ===== 中文描述 =====
  ctx.font = '16px -apple-system, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(move.description || '', w / 2, gridY + gridSize + 30);

  // ===== 底部进度条 =====
  const barY = h - 100;
  const barWidth = w - 60;
  const barX = 30;
  const barHeight = 4;

  // 进度条背景
  ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.fillRect(barX, barY, barWidth, barHeight);

  // 进度条填充
  const progress = (stepIndex + 1) / totalSteps;
  ctx.fillStyle = '#e94560';
  ctx.fillRect(barX, barY, barWidth * progress, barHeight);
}

/**
 * 在网格上绘制旋转箭头
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} face - 面名
 * @param {string} dir - 'cw'|'ccw'|'double'
 * @param {number} amount - 1 或 2
 * @param {number} gx - 网格左上角 x
 * @param {number} gy - 网格左上角 y
 * @param {number} gridSize - 网格尺寸
 */
function drawArrow(ctx, face, dir, amount, gx, gy, gridSize) {
  const cx = gx + gridSize / 2;
  const cy = gy + gridSize / 2;
  const radius = gridSize * 0.35;

  ctx.save();

  // 箭头样式
  const arrowColor = '#FFD700';
  const strokeColor = '#000000';
  const lineWidth = 8;

  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 根据面和方向确定箭头绘制方式
  if (amount === 2 || dir === 'double') {
    // 180°: 双箭头（上下两个弯箭头）
    drawDoubleArrow(ctx, cx, cy, radius, arrowColor, strokeColor);
  } else if (dir === 'cw') {
    drawCWArrow(ctx, face, cx, cy, radius, arrowColor, strokeColor);
  } else {
    drawCCWArrow(ctx, face, cx, cy, radius, arrowColor, strokeColor);
  }

  ctx.restore();
}

/**
 * 绘制顺时针箭头
 */
function drawCWArrow(ctx, face, cx, cy, radius, color, stroke) {
  // 箭头方向规则（从规格书5.6节）：
  // U: 向右弯  D: 向左弯  R: 向上弯  L: 向下弯  F: 向右弯  B: 向左弯
  let startAngle, endAngle, anticlockwise;

  switch (face) {
    case 'U':
    case 'F':
      // 向右弯: 从左到右的弧线
      startAngle = Math.PI * 0.8;
      endAngle = Math.PI * 0.2;
      anticlockwise = true;
      break;
    case 'D':
    case 'B':
      // 向左弯: 从右到左的弧线
      startAngle = Math.PI * 0.2;
      endAngle = Math.PI * 0.8;
      anticlockwise = false;
      break;
    case 'R':
      // 向上弯: 从下到上的弧线
      startAngle = Math.PI * 0.3;
      endAngle = Math.PI * 1.7;
      anticlockwise = false;
      break;
    case 'L':
      // 向下弯: 从上到下的弧线
      startAngle = Math.PI * 1.7;
      endAngle = Math.PI * 0.3;
      anticlockwise = false;
      break;
    default:
      startAngle = 0;
      endAngle = Math.PI * 1.5;
      anticlockwise = false;
  }

  // 绘制黑色描边（底层）
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 12;
  drawArc(ctx, cx, cy, radius, startAngle, endAngle, anticlockwise);

  // 绘制黄色箭头（上层）
  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  drawArc(ctx, cx, cy, radius, startAngle, endAngle, anticlockwise);

  // 绘制箭头头部
  const arrowAngle = anticlockwise ? startAngle : endAngle;
  const arrowDir = anticlockwise ? 1 : -1;
  drawArrowHead(ctx, cx, cy, radius, arrowAngle, arrowDir, color, stroke);
}

/**
 * 绘制逆时针箭头
 */
function drawCCWArrow(ctx, face, cx, cy, radius, color, stroke) {
  let startAngle, endAngle, anticlockwise;

  switch (face) {
    case 'U':
    case 'F':
      // 向左弯（CW的反方向）
      startAngle = Math.PI * 0.2;
      endAngle = Math.PI * 0.8;
      anticlockwise = false;
      break;
    case 'D':
    case 'B':
      // 向右弯
      startAngle = Math.PI * 0.8;
      endAngle = Math.PI * 0.2;
      anticlockwise = true;
      break;
    case 'R':
      // 向下弯
      startAngle = Math.PI * 1.7;
      endAngle = Math.PI * 0.3;
      anticlockwise = false;
      break;
    case 'L':
      // 向上弯
      startAngle = Math.PI * 0.3;
      endAngle = Math.PI * 1.7;
      anticlockwise = false;
      break;
    default:
      startAngle = Math.PI * 1.5;
      endAngle = 0;
      anticlockwise = false;
  }

  // 黑色描边
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 12;
  drawArc(ctx, cx, cy, radius, startAngle, endAngle, anticlockwise);

  // 黄色箭头
  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  drawArc(ctx, cx, cy, radius, startAngle, endAngle, anticlockwise);

  // 箭头头部
  const arrowAngle = anticlockwise ? startAngle : endAngle;
  const arrowDir = anticlockwise ? 1 : -1;
  drawArrowHead(ctx, cx, cy, radius, arrowAngle, arrowDir, color, stroke);
}

/**
 * 绘制180°双箭头
 */
function drawDoubleArrow(ctx, cx, cy, radius, color, stroke) {
  // 上半弧（向右箭头）
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, Math.PI, 0, false);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, Math.PI, 0, false);
  ctx.stroke();

  // 右箭头
  drawArrowHead(ctx, cx, cy, radius, 0, -1, color, stroke);

  // 下半弧（向左箭头）
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI, false);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI, false);
  ctx.stroke();

  // 左箭头
  drawArrowHead(ctx, cx, cy, radius, Math.PI, 1, color, stroke);
}

/**
 * 绘制弧线（不填充）
 */
function drawArc(ctx, cx, cy, radius, startAngle, endAngle, anticlockwise) {
  ctx.beginPath();
  ctx.arc(cx, cy, radius, startAngle, endAngle, anticlockwise);
  ctx.stroke();
}

/**
 * 绘制箭头头部（三角形）
 */
function drawArrowHead(ctx, cx, cy, radius, angle, direction, color, stroke) {
  const headSize = 16;
  // 箭头末端位置
  const ex = cx + Math.cos(angle) * radius;
  const ey = cy + Math.sin(angle) * radius;

  // 箭头方向：沿弧线切线方向
  const tangentAngle = angle + (direction > 0 ? Math.PI / 2 : -Math.PI / 2);

  const x1 = ex + Math.cos(tangentAngle + 0.4) * headSize;
  const y1 = ey + Math.sin(tangentAngle + 0.4) * headSize;
  const x2 = ex + Math.cos(tangentAngle - 0.4) * headSize;
  const y2 = ey + Math.sin(tangentAngle - 0.4) * headSize;

  // 黑色描边
  ctx.fillStyle = stroke;
  ctx.beginPath();
  ctx.moveTo(ex, ey);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.closePath();
  ctx.fill();

  // 黄色填充
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(ex, ey);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.closePath();
  ctx.fill();
}

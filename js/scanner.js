/**
 * scanner.js — 摄像头扫描模块
 * 导出：startCamera, stopCamera, getGridBounds, drawScanGrid, captureFace
 */

import { classifyColor } from './colorDetect.js';

let currentStream = null;

/**
 * 启动后置摄像头
 */
export async function startCamera(videoElement) {
  if (currentStream) stopCamera();
  const constraints = {
    video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  };
  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    videoElement.srcObject = stream;
    currentStream = stream;
    await new Promise((resolve, reject) => {
      videoElement.onloadedmetadata = () => {
        videoElement.play().then(resolve).catch(reject);
      };
      setTimeout(() => reject(new Error('摄像头启动超时')), 10000);
    });
    return stream;
  } catch (err) {
    console.error('摄像头启动失败:', err);
    throw err;
  }
}

/**
 * 关闭摄像头流
 */
export function stopCamera() {
  if (currentStream) {
    currentStream.getTracks().forEach(track => track.stop());
    currentStream = null;
  }
}

/**
 * 计算画布上居中的3×3网格边界
 */
export function getGridBounds(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const gridSize = Math.min(w, h) * 0.6;
  const x = (w - gridSize) / 2;
  const y = (h - gridSize) / 2;
  const cellSize = gridSize / 3;
  return { x, y, size: gridSize, cellSize };
}

/**
 * 在canvas上绘制3×3半透明白色扫描引导框
 */
export function drawScanGrid(canvas, gridBounds) {
  const ctx = canvas.getContext('2d');
  const bounds = gridBounds || getGridBounds(canvas);
  const { x, y, size, cellSize } = bounds;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // 半透明遮罩
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(0, 0, canvas.width, y);
  ctx.fillRect(0, y + size, canvas.width, canvas.height - y - size);
  ctx.fillRect(0, y, x, size);
  ctx.fillRect(x + size, y, canvas.width - x - size, size);

  // 网格线
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, size, size);
  ctx.beginPath();
  for (let i = 1; i < 3; i++) {
    ctx.moveTo(x + i * cellSize, y);
    ctx.lineTo(x + i * cellSize, y + size);
    ctx.moveTo(x, y + i * cellSize);
    ctx.lineTo(x + size, y + i * cellSize);
  }
  ctx.stroke();

  // 中心十字准星
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 1;
  const cx = x + size / 2;
  const cy = y + size / 2;
  ctx.beginPath();
  ctx.moveTo(cx - 8, cy); ctx.lineTo(cx + 8, cy);
  ctx.moveTo(cx, cy - 8); ctx.lineTo(cx, cy + 8);
  ctx.stroke();
}

/**
 * 从视频帧采样9个色块颜色
 * @returns {{ colors: string[], valid: boolean, unknowns: number[], gridBounds: Object }}
 */
export function captureFace(video, canvas, faceName) {
  const ctx = canvas.getContext('2d');
  const vw = video.videoWidth;
  const vh = video.videoHeight;

  canvas.width = vw;
  canvas.height = vh;
  ctx.drawImage(video, 0, 0, vw, vh);

  const bounds = getGridBounds(canvas);
  const { x: gx, y: gy, cellSize } = bounds;
  const sampleSize = 20;

  const colors = [];
  const unknowns = [];

  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const cellCenterX = gx + col * cellSize + cellSize / 2;
      const cellCenterY = gy + row * cellSize + cellSize / 2;
      const sx = Math.round(cellCenterX - sampleSize / 2);
      const sy = Math.round(cellCenterY - sampleSize / 2);

      let totalR = 0, totalG = 0, totalB = 0, count = 0;
      try {
        const imageData = ctx.getImageData(sx, sy, sampleSize, sampleSize);
        const data = imageData.data;
        for (let i = 0; i < data.length; i += 4) {
          totalR += data[i];
          totalG += data[i + 1];
          totalB += data[i + 2];
          count++;
        }
      } catch (e) {
        console.warn('采样失败:', e);
      }

      const avgR = count > 0 ? Math.round(totalR / count) : 0;
      const avgG = count > 0 ? Math.round(totalG / count) : 0;
      const avgB = count > 0 ? Math.round(totalB / count) : 0;

      // 直接调用 colorDetect.js 的 classifyColor
      const colorName = classifyColor([avgR, avgG, avgB]);

      const idx = row * 3 + col;
      colors[idx] = colorName;
      if (colorName === 'unknown') unknowns.push(idx);
    }
  }

  return { colors, valid: unknowns.length === 0, unknowns, gridBounds: bounds };
}

/**
 * colorDetect.js - 颜色检测模块
 * 负责从图像中检测魔方色块颜色，使用HSV色彩空间分类
 */

// 标准6色的HSV参考值（近似范围）
const COLOR_RANGES = {
  white:  { hMin: 0,   hMax: 180, sMin: 0,   sMax: 30,  vMin: 200, vMax: 255 },
  yellow: { hMin: 20,  hMax: 40,  sMin: 100, sMax: 255, vMin: 150, vMax: 255 },
  red:    { hMin: 0,   hMax: 10,  sMin: 100, sMax: 255, vMin: 100, vMax: 255 },  // 红色色相环两端
  red2:   { hMin: 170, hMax: 180, sMin: 100, sMax: 255, vMin: 100, vMax: 255 },
  orange: { hMin: 10,  hMax: 25,  sMin: 100, sMax: 255, vMin: 150, vMax: 255 },
  blue:   { hMin: 100, hMax: 130, sMin: 100, sMax: 255, vMin: 80,  vMax: 255 },
  green:  { hMin: 40,  hMax: 90,  sMin: 80,  sMax: 255, vMin: 80,  vMax: 255 }
};

// 标准6色的RGB参考中心值（用于fallback距离分类）
const COLOR_CENTERS = {
  white:  [255, 255, 255],
  yellow: [255, 213, 0],
  red:    [196, 30, 58],
  orange: [255, 88, 0],
  blue:   [0, 70, 173],
  green:  [0, 155, 72]
};

/**
 * RGB转HSV
 * @param {number} r 0-255
 * @param {number} g 0-255
 * @param {number} b 0-255
 * @returns {number[]} [h(0-180), s(0-255), v(0-255)]
 */
export function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  
  let h = 0;
  if (delta !== 0) {
    if (max === r) {
      h = 60 * (((g - b) / delta) % 6);
    } else if (max === g) {
      h = 60 * (((b - r) / delta) + 2);
    } else {
      h = 60 * (((r - g) / delta) + 4);
    }
  }
  if (h < 0) h += 360;
  
  // h映射到0-180范围（OpenCV风格）
  h = h / 2;
  
  const s = max === 0 ? 0 : (delta / max) * 255;
  const v = max * 255;
  
  return [Math.round(h), Math.round(s), Math.round(v)];
}

/**
 * 将RGB颜色分类为6种颜色之一
 * @param {number[]} rgb [r, g, b]
 * @returns {string} 颜色名：'white'|'yellow'|'red'|'orange'|'blue'|'green'|'unknown'
 */
export function classifyColor(rgb) {
  const [r, g, b] = rgb;
  const [h, s, v] = rgbToHsv(r, g, b);
  
  // 先检查白色（低饱和度 + 高亮度）
  if (s <= 30 && v >= 200) {
    return 'white';
  }
  
  // 检查灰色/黑色（低亮度）
  if (v < 60) {
    return 'unknown';
  }
  
  // HSV范围匹配
  for (const [color, range] of Object.entries(COLOR_RANGES)) {
    if (color === 'red2') continue; // red2合并到red判断
    
    if (h >= range.hMin && h <= range.hMax &&
        s >= range.sMin && s <= range.sMax &&
        v >= range.vMin && v <= range.vMax) {
      return color === 'red2' ? 'red' : color;
    }
  }
  
  // 红色特殊处理（色相环两端）
  if ((h >= 170 || h <= 10) && s >= 100 && v >= 100) {
    return 'red';
  }
  
  // Fallback：用RGB欧氏距离找最近的颜色
  let minDist = Infinity;
  let closest = 'unknown';
  for (const [color, center] of Object.entries(COLOR_CENTERS)) {
    const dist = Math.sqrt(
      Math.pow(r - center[0], 2) +
      Math.pow(g - center[1], 2) +
      Math.pow(b - center[2], 2)
    );
    if (dist < minDist) {
      minDist = dist;
      closest = color;
    }
  }
  
  return closest;
}

/**
 * 从图像数据中检测9个色块的颜色
 * @param {ImageData|HTMLCanvasElement} imageData 图像数据或canvas元素
 * @returns {Object} {colors: [9个颜色名], rgbs: [9个[r,g,b]], valid: boolean, unknowns: [未知索引]}
 */
export function detectColors(imageData) {
  let data, width, height;
  
  if (imageData instanceof ImageData) {
    data = imageData.data;
    width = imageData.width;
    height = imageData.height;
  } else if (imageData instanceof HTMLCanvasElement) {
    const ctx = imageData.getContext('2d');
    width = imageData.width;
    height = imageData.height;
    const imgData = ctx.getImageData(0, 0, width, height);
    data = imgData.data;
  } else {
    throw new Error('detectColors: 参数必须是ImageData或HTMLCanvasElement');
  }
  
  // 计算3×3网格每个格子的大小
  const cellWidth = Math.floor(width / 3);
  const cellHeight = Math.floor(height / 3);
  const sampleSize = 20; // 采样区域大小
  
  const colors = [];
  const rgbs = [];
  
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      // 格子中心点
      const centerX = Math.floor((col + 0.5) * cellWidth);
      const centerY = Math.floor((row + 0.5) * cellHeight);
      
      // 在中心取sampleSize×sampleSize区域的平均RGB
      let totalR = 0, totalG = 0, totalB = 0, count = 0;
      const halfSample = Math.floor(sampleSize / 2);
      
      for (let dy = -halfSample; dy <= halfSample; dy++) {
        for (let dx = -halfSample; dx <= halfSample; dx++) {
          const px = centerX + dx;
          const py = centerY + dy;
          
          if (px >= 0 && px < width && py >= 0 && py < height) {
            const idx = (py * width + px) * 4;
            totalR += data[idx];
            totalG += data[idx + 1];
            totalB += data[idx + 2];
            count++;
          }
        }
      }
      
      const avgR = Math.round(totalR / count);
      const avgG = Math.round(totalG / count);
      const avgB = Math.round(totalB / count);
      
      rgbs.push([avgR, avgG, avgB]);
      colors.push(classifyColor([avgR, avgG, avgB]));
    }
  }
  
  // 检查是否有unknown
  const unknowns = [];
  colors.forEach((c, i) => {
    if (c === 'unknown') unknowns.push(i);
  });
  
  return {
    colors,
    rgbs,
    valid: unknowns.length === 0,
    unknowns
  };
}

/**
 * 根据已扫描的5面数据建立颜色→面名映射
 * @param {Object} scannedFaces {F:[9], U:[9], R:[9], D:[9], L:[9]} 每面9个颜色名
 * @returns {Object} {colorToFace: {white:'U',...}, faceToColor: {U:'white',...}}
 */
export function buildColorMap(scannedFaces) {
  // 统计每种颜色在各面出现的次数
  const colorFaceCount = {};
  
  for (const [face, colors] of Object.entries(scannedFaces)) {
    for (const color of colors) {
      if (color === 'unknown') continue;
      if (!colorFaceCount[color]) colorFaceCount[color] = {};
      colorFaceCount[color][face] = (colorFaceCount[color][face] || 0) + 1;
    }
  }
  
  // 每个颜色的中心块颜色应该在该面出现最多
  // 但更简单的方法：每个面的中心块(index 4)决定该面的颜色
  const colorToFace = {};
  const faceToColor = {};
  
  for (const [face, colors] of Object.entries(scannedFaces)) {
    const centerColor = colors[4]; // 中心块颜色
    if (centerColor && centerColor !== 'unknown') {
      colorToFace[centerColor] = face;
      faceToColor[face] = centerColor;
    }
  }
  
  return { colorToFace, faceToColor };
}

# 魔方助手 — 项目规格与协作方案

> 版本：v1.0 | 创建：2026-07-21 | 项目经理：小满

---

## 一、项目概述

开发一个**手机浏览器Web App**，用户用摄像头扫描打乱的三阶魔方，系统自动计算复原步骤，并通过摄像头实时画面上的半透明箭头和面标记逐步引导用户完成复原。

**平台兼容**：iOS Safari + Android Chrome  
**部署要求**：HTTPS（摄像头API强制要求）

---

## 二、确认需求清单

| # | 需求项 | 详细说明 |
|---|--------|---------|
| 1 | 形态 | Web App，手机浏览器直接打开，无需安装 |
| 2 | 扫描 | 摄像头逐面扫描，屏幕显示3×3网格引导框，扫5面自动推算第6面 |
| 3 | 颜色识别 | 实时识别9个色块颜色，支持标准6色配色（白黄红橙蓝绿） |
| 4 | 求解 | 使用cubejs库（Kociemba两相算法），≤22步求解 |
| 5 | 复原引导 | 摄像头画面作背景 + 屏幕叠加半透明面标记和箭头（伪AR方案） |
| 6 | 视觉提示 | 高亮当前要转的面（醒目色），粗箭头标方向，显示标准记号(R/U/F等) |
| 7 | 步骤推进 | 用户手动点"下一步"，每步更新提示 |
| 8 | 专业性 | 显示标准魔方记号，步骤计数，显示总步数 |
| 9 | 跨平台 | iOS + Android浏览器兼容 |

---

## 三、技术架构

### 技术栈
- **HTML5 + CSS3 + JavaScript（ES Module）**
- **3D渲染**：Three.js r160（CDN加载，importmap方式）
- **求解算法**：cubejs（Kociemba两相算法，本地文件）
- **摄像头**：getUserMedia API
- **颜色检测**：Canvas 2D + HSV色彩空间分类
- **无需后端**：纯前端应用

### 脚本加载方案
```html
<!-- cubejs：普通script标签，立即执行 -->
<script src="libs/cube.js"></script>
<script src="libs/solve.js"></script>

<!-- Three.js：importmap + ES Module -->
<script type="importmap">
{ "imports": {
    "three": "https://unpkg.com/three@0.160.0/build/three.module.js",
    "three/addons/": "https://unpkg.com/three@0.160.0/examples/jsm/"
}}
</script>

<!-- 应用代码：ES Module，最后执行，可访问 window.Cube 和 import THREE -->
<script type="module" src="js/app.js"></script>
```

### 应用阶段（Phase）系统
```
IDLE（首页+3D预览）→ SCAN（扫描5面）→ SOLVE（计算中）→ GUIDE（AR引导复原）→ DONE（完成）
```

---

## 四、文件结构

```
/home/user/rubiks-cube-solver/
├── index.html              # 主页面（变形金刚）
├── css/
│   └── style.css           # 全部样式（变形金刚）
├── js/
│   ├── cube3d.js           # Three.js 3D魔方渲染（变形金刚）
│   ├── scanner.js          # 摄像头+扫描流程UI（变形金刚）
│   ├── colorDetect.js      # 颜色检测算法（齐天大圣）
│   ├── deduce.js           # 5面推算第6面算法（齐天大圣）
│   ├── solver.js           # cubejs求解器集成（齐天大圣）
│   ├── guide.js            # AR引导叠加层（变形金刚）
│   └── app.js              # 主逻辑+阶段管理（变形金刚）
├── libs/                   # cubejs库（已下载✓）
│   ├── cube.js
│   ├── solve.js
│   ├── async.js
│   └── worker.js
└── PROJECT_SPEC.md         # 本文档（小满）
```

---

## 五、模块API定义

所有模块通过ES Module export暴露接口，app.js统一import调用。

### 5.1 cube3d.js（3D魔方）
```javascript
// 导出函数
export function initCube3D(container)      // 初始化Three.js场景，container为DOM元素
export function setFaceColors(face, colors) // face:'U'|'R'|'F'|'D'|'L'|'B', colors:[9]色名
export function setAllColors(faceColors)    // faceColors:{U:[...],R:[...],...} 一次性设置全部
export function rotateFace(move, callback)  // move:'R'|'U\'|'F2'等，callback动画结束回调
export function resetCube()                 // 重置为已复原状态
```

**3D动画映射表**（标准记号→Three.js旋转）：
```
记号  | 轴   | 层(layer) | 方向(dir) | 角度
R     | x    | 1         | -1        | 90°
R'    | x    | 1         | +1        | 90°
R2    | x    | 1         | -1        | 180°
L     | x    | -1        | +1        | 90°
L'    | x    | -1        | -1        | 90°
U     | y    | 1         | -1        | 90°
U'    | y    | 1         | +1        | 90°
D     | y    | -1        | +1        | 90°
D'    | y    | -1        | -1        | 90°
F     | z    | 1         | -1        | 90°
F'    | z    | 1         | +1        | 90°
B     | z    | -1        | +1        | 90°
B'    | z    | -1        | -1        | 90°
（2后缀=180°，方向不影响结果）
```

**魔方颜色值**：
```javascript
const FACE_COLORS = {
  U: 0xffffff, D: 0xffd500, F: 0x009b48,
  B: 0x0046ad, R: 0xc41e3a, L: 0xff5800
};
```

**cubie构建**：27个小方块(BoxGeometry 0.96)，间距0.04，步长1.0。每个面用MeshLambertMaterial，非贴纸面为黑色(0x1a1a1a)。

### 5.2 colorDetect.js（颜色检测）
```javascript
export function classifyColor(r, g, b)     // →'white'|'yellow'|'red'|'orange'|'blue'|'green'|'unknown'
export function detectColors(video, canvas, gridBounds) // →[9]色名数组
export function buildColorMap(scannedFaces) // →{white:'U',red:'R',...} 颜色→面字母映射
```

**颜色分类算法（HSV空间）**：
```
白: S<0.25 且 V>0.6
黄: H∈[50,80) 且 S>0.25 且 V>0.4
红: H<20 或 H>340 且 S>0.25
橙: H∈[20,50) 且 S>0.25
绿: H∈[80,170) 且 S>0.25
蓝: H∈[170,260) 且 S>0.25
```

**采样方法**：在每个网格单元中心取20×20像素区域，平均RGB后分类。

**颜色映射构建**：扫描5个面的中心色块，建立 {颜色→面字母} 映射。第6个颜色（未出现在5个中心中）即为B面颜色。

### 5.3 deduce.js（5面推算）
```javascript
export function deduceBFace(scannedFaces, colorToFace) // →[9]色名数组(B面9个色块)
export function buildFaceletString(scannedFaces, colorToFace) // →54字符facelet串
```

**facelet串格式**（cubejs URFDLB顺序）：
```
索引 0-8:  U面 (U0~U8)
索引 9-17: R面 (R0~R8)
索引 18-26: F面 (F0~F8)
索引 27-35: D面 (D0~D8)
索引 36-44: L面 (L0~L8)
索引 45-53: B面 (B0~B8)

每面编号：
0 1 2
3 4 5
6 7 8
（从面外看，U面顶部=B方向，F面顶部=U方向）
```

**扫描顺序与方向**：
```
1. F面：正面朝摄像头，上方朝上
2. U面：向前倾斜，背面在屏幕上方
3. R面：向左旋转，顶面在屏幕上方
4. D面：向后倾斜，正面在屏幕上方
5. L面：向右旋转，顶面在屏幕上方
B面：推算
```

**推算算法**（piece-based deduction）：

1. 从5个已扫面构建facelet数组，B面8个非中心格标'?'
2. B面中心(index 49) = 剩余颜色对应的面字母

**角块推算**（4个B面角块）：
```
位置    | 已知面片(已扫描)        | 未知面片
ULB    | U0, L0 (index 0, 36)   | B2 (index 47)
UBR    | U2, R2 (index 2, 11)   | B0 (index 45)
DBL    | D6, L6 (index 33, 42)  | B8 (index 53)
DRB    | D8, R8 (index 35, 17)  | B6 (index 51)
```
每个B面角块已知2个颜色，在4个候选角块({U,L,B},{U,B,R},{D,B,L},{D,R,B})中唯一匹配，确定第3个颜色。

**棱块推算**（4个B面棱块）：
```
位置    | 已知面片(已扫描)        | 未知面片
UB     | U1 (index 1)           | B1 (index 46)
DB     | D7 (index 34)          | B7 (index 52)
BL     | L3 (index 39)          | B3 (index 48)
BR     | R5 (index 14)          | B5 (index 50)
```
先识别8个完全已知棱块的piece，剩余4个piece即为B面棱块。每个B面棱块已知1个颜色，在4个候选中唯一匹配（4个候选的非B颜色分别为U/D/L/R，互不相同）。

### 5.4 solver.js（求解器）
```javascript
export function initSolver(callback)        // 初始化求解表(4-5秒)，callback就绪回调
export function solveCube(faceletString)    // →解法字符串 "R U R' U' F2 ..."
export function parseMoves(solutionString)  // →[{face,dir,amount,notation,description}]
```

**cubejs用法**：
```javascript
// window.Cube 由 libs/cube.js 和 libs/solve.js 提供
Cube.initSolver();                          // 初始化(4-5秒)
const cube = Cube.fromString(faceletString); // 从54字符facelet串创建
const solution = cube.solve();               // → "R U R' U' F2 ..."
```

**解法解析**：
```javascript
// 输入: "R U R' U' F2 R2"
// 输出: [
//   {face:'R', dir:'cw',  amount:1, notation:'R',  description:'右面 顺时针 90°'},
//   {face:'U', dir:'cw',  amount:1, notation:'U',  description:'顶面 顺时针 90°'},
//   {face:'R', dir:'ccw', amount:1, notation:"R'", description:'右面 逆时针 90°'},
//   ...
// ]
```

**中文描述映射**：
```
U→顶面  R→右面  F→前面  D→底面  L→左面  B→后面
（无后缀）→顺时针 90°
' →逆时针 90°
2 →旋转 180°
```

### 5.5 scanner.js（扫描流程）
```javascript
export function startCamera(videoElement)   // 启动摄像头
export function stopCamera()                // 关闭摄像头
export function drawScanGrid(canvas)        // 绘制3×3扫描引导框
export function captureFace(video, canvas, faceName) // →{colors:[9], valid:boolean, unknowns:[indices]}
```

**扫描流程**：
1. 启动摄像头，video元素全屏显示
2. canvas叠加3×3网格（半透明白线，居中，尺寸约60%屏幕宽度）
3. 引导文字提示当前扫描第几面、怎么拿魔方
4. 用户对准后点"捕获此面"
5. 调用colorDetect.detectColors()获取9色
6. 显示捕获结果（9个彩色小方块预览）
7. 若有unknown颜色，提示重试；否则进入下一面
8. 5面扫完后调用deduce.buildFaceletString()

**进度指示**：5个圆点，已扫=绿色，当前=红色放大，未扫=灰色

### 5.6 guide.js（AR引导）
```javascript
export function startGuideCamera(videoElement) // 启动引导阶段摄像头
export function stopGuideCamera()
export function drawMoveOverlay(canvas, move, stepIndex, totalSteps) // 绘制当前步骤的AR叠加
```

**AR叠加层绘制规格**：
```
背景：摄像头video全屏 + 半透明黑色遮罩(rgba(0,0,0,0.3))
中心：3×3网格(200×200px)，填充当前面的颜色
网格上：粗箭头(8px宽，亮黄色#FFD700带黑色描边)指示旋转方向
上方：魔方记号(72px白色粗体，带红色阴影)
下方：中文描述(16px白色)
顶部：步骤计数 "步骤 3/20"
底部：进度条 + [上一步] [下一步] 按钮
```

**箭头方向规则**：
```
面 | 顺时针(CW)箭头方向 | 逆时针(CCW)箭头方向
U  | 向右弯            | 向左弯
D  | 向左弯            | 向右弯
R  | 向上弯            | 向下弯
L  | 向下弯            | 向上弯
F  | 向右弯            | 向左弯
B  | 向左弯            | 向右弯
180°: 双箭头
```

### 5.7 app.js（主逻辑）
```javascript
// 导入所有模块，管理阶段切换，连接UI事件
import * as Cube3D from './cube3d.js';
import * as ColorDetect from './colorDetect.js';
import * as Deduce from './deduce.js';
import * as Solver from './solver.js';
import * as Scanner from './scanner.js';
import * as Guide from './guide.js';

// 全局状态
const state = {
  phase: 'idle',
  scanOrder: ['F', 'U', 'R', 'D', 'L'],
  currentScanIndex: 0,
  scannedFaces: {},     // {F:[9], U:[9], R:[9], D:[9], L:[9]}
  colorToFace: {},      // {white:'U', red:'R', ...}
  faceletString: '',
  solution: [],         // [{face,dir,amount,notation,description}]
  currentStep: 0,
  solverReady: false,
};

// 阶段切换
function switchPhase(name) // 'idle'|'scan'|'solve'|'guide'|'done'

// 事件绑定
// - btn-start-scan → 开始扫描
// - btn-capture → 捕获当前面
// - btn-next → 下一步
// - btn-prev → 上一步
```

---

## 六、已完成工作

| 项目 | 状态 | 位置 |
|------|------|------|
| cubejs库下载 | ✅完成 | /home/user/rubiks-cube-solver/libs/ |
| HTTP服务器 | ✅运行中 | localhost:8000 |
| style.css初版 | ✅已写 | 需复制到css/目录 |
| 项目目录结构 | ✅已建 | css/ js/ lib/ libs/ |
| Coze项目 | ✅已建 | 魔方助手 (ID: 7664877572660019498) |

---

## 七、任务分工总表

| # | 任务 | 负责Agent | 依赖 | 产出文件 |
|---|------|-----------|------|----------|
| 1 | 项目规格说明书 | 小满 | - | PROJECT_SPEC.md ✅ |
| 2 | 库文件+目录结构 | 小满 | - | libs/ ✅ |
| 3 | 主页面HTML结构 | 变形金刚 | #2 | index.html |
| 4 | 全部CSS样式 | 变形金刚 | #2 | css/style.css |
| 5 | 3D魔方渲染模块 | 变形金刚 | #3 | js/cube3d.js |
| 6 | 颜色检测算法 | 齐天大圣 | - | js/colorDetect.js |
| 7 | 5面推算算法 | 齐天大圣 | - | js/deduce.js |
| 8 | 求解器集成 | 齐天大圣 | - | js/solver.js |
| 9 | 扫描界面模块 | 变形金刚 | #5,#6 | js/scanner.js |
| 10 | AR引导模块 | 变形金刚 | #8 | js/guide.js |
| 11 | 主逻辑+阶段管理 | 变形金刚 | #5-#10 | js/app.js |
| 12 | 集成测试 | 小满 | #3-#11 | 测试报告 |
| 13 | Bug修复 | 变形金刚/齐天大圣 | #12 | 修复代码 |
| 14 | 部署上线 | 小满 | #12,#13 | 公网URL |

---

## 八、分阶段执行计划

### 阶段0：准备（小满）✅已完成
- 下载cubejs库
- 建立目录结构
- 编写项目规格说明书
- 复制style.css到云电脑

### 阶段1：并行开发（变形金刚 + 齐天大圣同时）

**变形金刚任务**：
1. 创建 `index.html`（HTML结构，加载所有脚本）
2. 完善 `css/style.css`（已有初版，需补充扫描和引导阶段样式）
3. 实现 `js/cube3d.js`（Three.js 3D魔方）

**齐天大圣任务**：
1. 实现 `js/colorDetect.js`（颜色检测）
2. 实现 `js/deduce.js`（5面推算）
3. 实现 `js/solver.js`（求解器集成）

### 阶段2：扫描界面（变形金刚，依赖阶段1）
- 实现 `js/scanner.js`（摄像头+扫描流程）
- 依赖 colorDetect.js 的 detectColors() 和 buildColorMap()

### 阶段3：AR引导（变形金刚，依赖阶段1）
- 实现 `js/guide.js`（AR叠加层）
- 依赖 solver.js 的 parseMoves()

### 阶段4：主逻辑集成（变形金刚，依赖阶段1-3）
- 实现 `js/app.js`（导入所有模块，阶段切换，事件绑定）
- 连接所有模块

### 阶段5：集成测试（小满，依赖阶段4）
- 在云电脑浏览器 localhost:8000 测试全流程
- 报告Bug，分配修复任务

### 阶段6：部署上线（小满，依赖阶段5）
- 部署到公网（GitHub Pages 或 Netlify）
- 手机访问测试

---

## 九、给变形金刚（Claude Code）的指令

### 指令A：创建index.html
```
请在 /home/user/rubiks-cube-solver/ 目录下创建 index.html 文件。

要求：
1. HTML5页面，viewport适配手机（width=device-width, initial-scale=1.0, user-scalable=no）
2. 页面分为5个phase容器，通过CSS class="active"控制显示：
   - #phase-idle：3D魔方展示区(#cube3d-container) + 标题 + "开始扫描"按钮
   - #phase-scan：video#camera-video + canvas#scan-canvas + 扫描UI(引导文字、进度圆点、捕获按钮)
   - #phase-solve：加载动画 + "正在计算复原方案..."
   - #phase-guide：video#guide-video + canvas#guide-canvas + 引导UI(步骤计数、记号显示、上一步/下一步按钮)
   - #phase-done：完成提示 + "再来一次"按钮
3. 脚本加载顺序：
   <script src="libs/cube.js"></script>
   <script src="libs/solve.js"></script>
   <script type="importmap">...</script>（Three.js r160）
   <script type="module" src="js/app.js"></script>
4. 引用 css/style.css
5. 所有DOM元素的id必须与本文档API定义一致
```

### 指令B：完善style.css
```
请完善 /home/user/rubiks-cube-solver/css/style.css 文件。

参考已有的style.css初版（在 /app/data/所有对话/主对话/rubiks-cube-solver/style.css），
补充以下样式：
1. 5个phase容器的切换（display:none/flex）
2. 扫描阶段：video全屏背景 + canvas叠加 + 底部UI栏
3. 引导阶段：video全屏背景 + canvas叠加 + 底部按钮栏 + 顶部步骤计数 + 中心记号显示
4. 移动端优化：按钮足够大(至少44px高)，文字清晰，全屏沉浸式
5. 配色方案：深色背景(#111)，主色#e94560，辅助色#0f3460
```

### 指令C：实现cube3d.js
```
请在 /home/user/rubiks-cube-solver/js/ 目录下创建 cube3d.js 文件。

实现Three.js 3D魔方渲染模块，ES Module格式，导出以下函数：
- initCube3D(container): 初始化场景，27个cubie组成3×3×3魔方，带OrbitControls拖动旋转
- setFaceColors(face, colors): 设置某个面的9个色块颜色
- setAllColors(faceColors): 一次性设置6面颜色
- rotateFace(move, callback): 按标准记号(R/U/F/D/L/B + '/2)旋转某层，带动画
- resetCube(): 重置为已复原状态

技术细节：
- Three.js r160，importmap方式import
- 每个cubie是BoxGeometry(0.96,0.96,0.96)，间距0.04，步长1.0
- 6个面颜色：U=0xffffff(白) D=0xffd500(黄) F=0x009b48(绿) B=0x0046ad(蓝) R=0xc41e3a(红) L=0xff5800(橙)
- 非贴纸面为黑色(0x1a1a1a)
- 使用MeshLambertMaterial + AmbientLight(0.8) + DirectionalLight(0.5)
- 旋转动画：使用Group pivot，400ms缓动动画，完成后位置取整
- 3D动画映射表见项目规格说明书第五节5.1

参考已有代码：/app/data/所有对话/主对话/rubiks-cube-solver/index.html 中的Three.js部分
```

### 指令D：实现scanner.js（阶段2）
```
请在 /home/user/rubiks-cube-solver/js/ 目录下创建 scanner.js 文件。

实现摄像头扫描模块，ES Module格式，导出：
- startCamera(videoElement): 用getUserMedia启动后置摄像头
- stopCamera(): 关闭摄像头流
- drawScanGrid(canvas): 在canvas上绘制3×3半透明白色网格引导框
- captureFace(video, canvas, faceName): 从视频帧采样9个色块颜色

扫描流程：
1. 摄像头画面全屏显示
2. canvas叠加3×3网格（居中，尺寸约60%屏幕宽度）
3. 每个格子中心取20×20像素区域平均RGB
4. 调用 colorDetect.js 的 classifyColor() 分类
5. 返回 {colors:[9个色名], valid:是否全部已知, unknowns:未知色块索引}

注意：
- 后置摄像头优先：facingMode: 'environment'
- video元素需要playsinline属性（iOS兼容）
- canvas尺寸要与video实际尺寸匹配
```

### 指令E：实现guide.js（阶段3）
```
请在 /home/user/rubiks-cube-solver/js/ 目录下创建 guide.js 文件。

实现AR引导叠加层模块，ES Module格式，导出：
- startGuideCamera(videoElement): 启动引导阶段摄像头
- stopGuideCamera(): 关闭
- drawMoveOverlay(canvas, move, stepIndex, totalSteps): 绘制当前步骤的AR叠加

绘制规格：
1. canvas全屏覆盖在video上
2. 中心绘制3×3网格(200×200px)，填充当前面的颜色(半透明)
3. 网格上绘制粗箭头(8px宽，#FFD700黄色带黑色描边)，方向见规格书5.6节
4. 箭头类型：CW=顺时针弯箭头，CCW=逆时针弯箭头，180°=双箭头
5. 清除画布后重绘每一步

箭头用Canvas 2D API的arc+lineTo绘制弯曲箭头。
```

### 指令F：实现app.js（阶段4）
```
请在 /home/user/rubiks-cube-solver/js/ 目录下创建 app.js 文件。

实现主逻辑模块，ES Module格式，import所有其他模块。

功能：
1. 导入 cube3d.js, colorDetect.js, deduce.js, solver.js, scanner.js, guide.js
2. 通过 window.Cube 访问cubejs库
3. 管理阶段切换：idle→scan→solve→guide→done
4. 绑定所有按钮事件
5. 扫描流程：按F→U→R→D→L顺序引导用户扫描5面，每面捕获后显示预览
6. 扫描完成后调用deduce.buildFaceletString()构建facelet串
7. 调用solver.solveCube()求解
8. 解析解法后进入guide阶段，逐步显示AR引导
9. 页面加载时异步初始化求解器(Cube.initSolver())

状态管理使用一个state对象，阶段切换通过添加/移除CSS class="active"。
```

---

## 十、给齐天大圣（Codex）的指令

### 指令G：实现colorDetect.js
```
请在 /home/user/rubiks-cube-solver/js/ 目录下创建 colorDetect.js 文件。

实现颜色检测模块，ES Module格式，导出：
- classifyColor(r, g, b): 输入RGB(0-255)，返回色名
- detectColors(video, canvas, gridBounds): 从视频帧检测9个色块
- buildColorMap(scannedFaces): 构建{颜色→面字母}映射

颜色分类算法（HSV空间）：
白: S<0.25 且 V>0.6
黄: H∈[50,80) 且 S>0.25 且 V>0.4
红: H<20 或 H>340 且 S>0.25
橙: H∈[20,50) 且 S>0.25
绿: H∈[80,170) 且 S>0.25
蓝: H∈[170,260) 且 S>0.25
其他: 'unknown'

detectColors：
1. 将video当前帧绘制到canvas
2. gridBounds定义3×3网格的位置和大小
3. 每个格子中心取20×20像素区域，平均RGB
4. 调用classifyColor分类
5. 返回[9]色名数组

buildColorMap：
1. 输入scannedFaces = {F:[9色名], U:[9], R:[9], D:[9], L:[9]}
2. 每个面的第4个元素(index 4)是中心色
3. 5个中心色对应5个面字母
4. 第6个颜色(未出现在中心中)对应B面
5. 返回 {white:'U', red:'R', green:'F', yellow:'D', orange:'L', blue:'B'} 格式
```

### 指令H：实现deduce.js
```
请在 /home/user/rubiks-cube-solver/js/ 目录下创建 deduce.js 文件。

实现5面推算第6面算法，ES Module格式，导出：
- deduceBFace(scannedFaces, colorToFace): 返回B面[9]色名
- buildFaceletString(scannedFaces, colorToFace): 返回54字符facelet串

facelet串格式（URFDLB顺序，每面9字符）：
索引 0-8:U面 9-17:R面 18-26:F面 27-35:D面 36-44:L面 45-53:B面
每面编号：0 1 2 / 3 4 5 / 6 7 8（从面外看）
每个字符是面字母(U/R/F/D/L/B)，表示该位置的色块属于哪个面的颜色。

推算算法：
1. 从5个已扫面(F,U,R,D,L)填充facelet数组，B面8个非中心格标'?'
2. B面中心(index 49)='B'
3. 角块推算（4个B面角块，每个已知2个面片）：
   - ULB: 已知 U0(index 0), L0(index 36)，未知 B2(index 47)
   - UBR: 已知 U2(index 2), R2(index 11)，未知 B0(index 45)
   - DBL: 已知 D6(index 33), L6(index 42)，未知 B8(index 53)
   - DRB: 已知 D8(index 35), R8(index 17)，未知 B6(index 51)
   候选角块（非B颜色对）：{U,L},{U,R},{D,L},{D,R}，每对唯一匹配
4. 棱块推算（4个B面棱块，每个已知1个面片）：
   - UB: 已知 U1(index 1)，未知 B1(index 46)
   - DB: 已知 D7(index 34)，未知 B7(index 52)
   - BL: 已知 L3(index 39)，未知 B3(index 48)
   - BR: 已知 R5(index 14)，未知 B5(index 50)
   先识别8个完全已知棱块，剩余4个候选棱块的非B颜色分别为U/D/L/R，唯一匹配
5. 返回完整54字符facelet串

标准角块piece（面字母集合）：
URF:{U,R,F} UFL:{U,F,L} ULB:{U,L,B} UBR:{U,B,R}
DFR:{D,F,R} DLF:{D,L,F} DBL:{D,B,L} DRB:{D,R,B}

标准棱块piece：
UR:{U,R} UF:{U,F} UL:{U,L} UB:{U,B}
DR:{D,R} DF:{D,F} DL:{D,L} DB:{D,B}
FR:{F,R} FL:{F,L} BL:{B,L} BR:{B,R}
```

### 指令I：实现solver.js
```
请在 /home/user/rubiks-cube-solver/js/ 目录下创建 solver.js 文件。

实现求解器集成模块，ES Module格式，导出：
- initSolver(callback): 初始化cubejs求解表
- solveCube(faceletString): 求解，返回解法字符串
- parseMoves(solutionString): 解析解法为结构化数组

cubejs用法：
- window.Cube 由 libs/cube.js 和 libs/solve.js 提供（普通script标签加载）
- Cube.initSolver(): 初始化求解表(4-5秒，同步阻塞)
- Cube.fromString(faceletString): 从54字符facelet串创建Cube实例
- cube.solve(): 返回解法字符串 "R U R' U' F2 ..."

initSolver：
- 使用setTimeout异步调用Cube.initSolver()，避免阻塞UI
- 完成后调用callback()

solveCube：
- 调用Cube.fromString(faceletString)创建cube
- 调用cube.solve()获取解法
- 返回解法字符串

parseMoves：
- 输入: "R U R' U' F2 R2"
- 用正则 /([URFDLB])(['2]?)/g 解析每个move
- 输出: [{face:'R', dir:'cw', amount:1, notation:'R', description:'右面 顺时针 90°'}, ...]
- dir: 'cw'(无后缀) | 'ccw'('后缀) | 'double'(2后缀)
- amount: 1 | 2
- 面名中文：U→顶面 R→右面 F→前面 D→底面 L→左面 B→后面
- 方向中文：cw→顺时针 ccw→逆时针 double→旋转
- 度数：amount=1→90° amount=2→180°
```

---

## 十一、验收标准

| # | 测试项 | 通过标准 |
|---|--------|---------|
| 1 | 页面加载 | localhost:8000打开，3D魔方正常显示可拖动 |
| 2 | 摄像头 | 点击"开始扫描"后摄像头正常启动 |
| 3 | 扫描引导 | 3×3网格显示，引导文字正确切换5面 |
| 4 | 颜色检测 | 对准魔方面，能识别6种颜色 |
| 5 | 5面推算 | 扫描5面后，B面颜色正确推算 |
| 6 | 求解 | facelet串正确，solve()返回有效解法 |
| 7 | 引导界面 | 摄像头背景+箭头叠加显示正确 |
| 8 | 步骤推进 | 上一步/下一步按钮正常工作 |
| 9 | 记号显示 | R/U/F等记号和中文描述正确 |
| 10 | 手机访问 | 部署后手机浏览器可访问，摄像头可用 |

---

## 十二、部署方案

### 当前测试
- 云电脑HTTP服务器已运行在 localhost:8000
- 云电脑浏览器可直接测试（localhost被视为安全上下文，摄像头可用）

### 手机部署（二选一）

**方案A：GitHub Pages（推荐）**
1. 创建GitHub仓库
2. 上传所有文件
3. 开启GitHub Pages
4. 自动获得HTTPS URL
5. 手机浏览器直接访问

**方案B：Netlify拖拽部署**
1. 打开 app.netlify.com/drop
2. 拖拽项目文件夹
3. 自动获得HTTPS URL

两种方案都提供HTTPS，满足摄像头API要求。

---

## 附录A：标准颜色值参考

| 颜色 | RGB | HEX | 对应面(标准) |
|------|-----|-----|-------------|
| 白 | 255,255,255 | #FFFFFF | U |
| 黄 | 255,213,0 | #FFD500 | D |
| 绿 | 0,155,72 | #009B48 | F |
| 蓝 | 0,70,173 | #0046AD | B |
| 红 | 196,30,58 | #C41E3A | R |
| 橙 | 255,88,0 | #FF5800 | L |

注意：实际魔方颜色可能有偏差，颜色检测算法需有一定容错性。

---

## 附录B：协作约定

1. **文件隔离**：变形金刚负责 index.html, css/, js/cube3d.js, js/scanner.js, js/guide.js, js/app.js；齐天大圣负责 js/colorDetect.js, js/deduce.js, js/solver.js
2. **API契约**：各模块严格按照第五节API定义导出函数，函数签名不可更改
3. **提交前自测**：每个模块提交前确保无语法错误，函数可正常调用
4. **问题上报**：遇到API不匹配或依赖缺失，通过小满协调
5. **版本管理**：修改他人文件前先通知小满

---

*本文档由小满编写，是三个智能体协作的唯一规格依据。如有变更，由小满统一更新。*

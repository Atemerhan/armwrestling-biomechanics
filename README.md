# Armwrestling Biomechanics Analysis Platform

[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](./LICENSE)
[![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933.svg)](https://nodejs.org/)
[![Python 3.10+](https://img.shields.io/badge/Python-3.10%2B-38bdf8.svg)](https://www.python.org/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](./CONTRIBUTING.md)

**[简体中文](./README.md) · [English](./README_EN.md) · [重建与几何边界](./docs/reconstruction.md) · [内置样片授权](./datasets/SOURCE.md) · [贡献指南](./CONTRIBUTING.md)**

面向腕力运动（Armwrestling）的**视频锁定双人三维竞赛臂重建工作台**与**WAF 规格双肘垫测力传感器桌仿真套件**。

| 核心模块 | 功能摘要 | 入口与源码 |
| --- | --- | --- |
| **视频同步三维重建工作台** | RTMO-S + MediaPipe 多人姿态检测、切镜打断与双向光流补点、骨骼/浅层肌肉解剖图谱拟合、`.armproject` 离线项目归档 | [`run.py`](./run.py) · [`frontend/`](./frontend/) · [`backend/`](./backend/) · [`anatomy/`](./anatomy/) |
| **WAF 双肘垫传感器桌仿真** | 按 WAF 标准尺寸构建的双垫 8 路测力模型（200 Hz），实时解算合力、压力中心（CoP）、离垫与边缘受力事件，支持单文件离线 HTML 与 OpenSCAD 装配体 | [`docs/smart-table/smart-table.html`](./docs/smart-table/smart-table.html) · [`docs/smart-table/smart-arm-table.scad`](./docs/smart-table/smart-arm-table.scad) |
| **公有领域样片与逐帧验证** | 内置 DVIDS 美国公有领域实拍对抗样片（296 帧）与独立留出集评测脚本，以及 East vs West 赛事逐帧复核记录 | [`datasets/SOURCE.md`](./datasets/SOURCE.md) · [`scripts/validate_sample.py`](./scripts/validate_sample.py) |

---

## 双肘垫传感器桌仿真

下载离线 HTML，用浏览器打开即可播放或逐样本检查。工作台底部也有「打开传感器桌仿真」入口。选择 A 或 B 侧，可比较垫内拖肘、整臂离垫、垫内靠边、肘尖越界但前臂留垫四种动作。界面显示两块肘垫各四路载荷、竖向合力、受力中心和事件持续时间，可导出 CSV。三维视图可切换整桌、俯视和肘垫分层。[下载离线仿真](https://github.com/Atemerhan/armwrestling-biomechanics/raw/refs/heads/main/docs/smart-table/smart-table.html) · [OpenSCAD 装配模型](docs/smart-table/smart-arm-table.scad)

![模拟 A 侧整臂离垫，B 侧仍承重，曲线上可见 160 毫秒的卸载区间](docs/smart-table/simulation.jpg)

**桌体与测量。** 站式桌面 914 × 660 mm，高 1016 mm，泡棉肘垫 178 × 178 × 51 mm；这些基准尺寸取自 WAF 设备规则第 2 节。每块肘垫的泡棉下设浮动板，四个测力点将竖向载荷传给固定底座，组件嵌入桌面凹槽。打开 SCAD 文件，把 `explode = 0` 改为 `1` 可展开装配。结构尺寸与受力模型为概念设计，制造前仍需设计固定件、侧向导向、过载保护，并验证强度与标定。[WAF 2026 规则原文](https://www.waf-armwrestling.com/wp-content/uploads/2026/10/2026-WAF-Rules.pdf)

**仿真复核。** 每段 5 秒，按 200 Hz 生成 1,000 组双人读数。四个支点位于垫中心的 (±78, ±78) mm，顺序为左下、右下、右上、左上（各垫局部坐标）。模拟器按双线性权重分配竖向力，并加入确定性小幅扰动。四路之和给出合力，支反力的一阶矩除以合力给出受力中心。总载荷低于 6 N 连续 8 个样本提示疑似离垫，此时不输出受力中心；任一坐标绝对值达到 62 mm 连续 20 个样本提示边缘受力。阈值仅用于演示。

| 预设动作 | 仿真结果 |
| --- | --- |
| 垫内拖肘 | 受力中心移动，无事件 |
| 整臂离垫 | 2.000–2.160 s 卸载，2.035 s 确认提示，记录 160 ms |
| 垫内靠边 / 肘尖越界但前臂留垫 | 稳定段的预设肘尖分别在中心外 73 / 99 mm，垫边在 89 mm。两种情况的四路载荷逐样本相同，均只提示边缘受力 |

紫圈和“预设肘尖”显示模拟输入，事件检测仅使用载荷。越界复核需要独立的肘尖位置观测。现阶段没有接入实物、录像或 EVW 选手数据。运行 `node --test tests/smart-table.test.mjs` 复核上述情形，运行 `node scripts/export_smart_table.mjs` 重新生成离线页面和 CAD 文件。

## EVW 27 第 4 回合实测 · Devon Larratt 对 Ibragim Sagov

**右手赛，2026-10-24。** 转播记分牌显示第 4 回合，德文以 2–1 领先。测试取自用户提供的赛事录屏 **00:00.000 至 00:06.000**（结束时刻不含），涵盖裁判整理握手到双方发力的连续正面镜头。主画面左边是萨格夫（A），右边是德文（B）。时间码以录屏起点为零，尚未定位到全场视频的绝对时间。[官方全场视频](https://www.youtube.com/watch?v=Psa9fXADTag)

在 1112 × 512 录屏上取左上角 (104, 0) 起的 648 × 512 主画面，排除右侧重复拍摄同一动作的俯视小窗。用 Firefox 工作台导入这段 30 fps 视频，以 RTMO-S 和手部模型分析全部 180 帧。裁判在准备阶段遮住部分手腕和肘垫。以下截图均来自**全自动运行**，左图是实拍叠加关键点，右图是工作台同帧输出。图注使用视频帧的起始时间，截图时播放器定位在该帧内 1 毫秒处。

| 180 帧逐帧统计 | 全自动 | 人工标记一帧后重新追踪 |
| --- | ---: | ---: |
| 双方右肩、肘、腕六点齐全（含追踪点） | 173 | 179 |
| 两条竞赛臂同时通过长度约束并绘出 | 135（75.0%） | 141（78.3%） |
| 只能绘出一条竞赛臂 | 45 | 39 |
| 最长连续绘出双臂 | 48 帧（1.60 秒） | 48 帧（1.60 秒） |
| 两条拟合臂均保留手掌基准点（中指掌指关节） | 0 | 0 |

自动分析中有 161 帧由模型直接给出六点。人工辅助另从自动结果出发，在第 147 帧（4.867 秒）按画面目测标记 A 的右肘 (311, 416)、右腕 (385, 344)，以及 B 的右肘 (465, 418)、右腕 (432, 342)，再运行双向光流并重新拟合。坐标单位为裁切后图像的像素，原点在左上角。校正后有 13 帧新增双臂显示，另有 7 帧失去双臂显示，净增 6 帧。第 147 帧本身虽然补齐了六点，B 臂仍未通过长度约束。这四点用于校正，不能充当独立精度验证。两次运行的六点覆盖、各臂拟合和手掌基准点均按帧记录。[下载逐帧核对表（CSV）](docs/experiments/evw27-r4-frames.csv)

**0.500 秒 · 第 16 帧。** 两臂均可绘出，裁判的手与比赛双方的手腕重叠。

![第 16 帧，准备阶段的实拍和自动双臂拟合](docs/images/evw27-r4-016.jpg)

**2.000 秒 · 第 61 帧。** 原片中两人仍在握手，这一帧工作台只画出德文的右臂，参考桌也随之隐藏。

![第 61 帧，实拍中双方在场，三维视图只显示一条竞赛臂](docs/images/evw27-r4-061.jpg)

**3.600 秒 · 第 109 帧。** 双方开始发力，右侧恢复两条竞赛臂。原片中的握手连续，三维图中的两手之间有空隙。由 0.500 秒至 5.300 秒，自动定位的 A、B 右腕在主画面中分别向右移动约 61、73 像素，与原片中握手位置的移动方向一致。这项对照只能验证画面内的移动方向。

![第 109 帧，原片中双手紧握，三维视图中缺少共同握手点](docs/images/evw27-r4-109.jpg)

**穿模检查。** 对工作台最终显示的骨骼和浅层肌肉网格逐帧复算深度分离量。自动运行的 135 个双臂帧、人工辅助的 141 个双臂帧，均未检出残留的臂–臂或臂–参考桌相交。其中分别有 101、107 帧使用了前后错开两臂的渲染修正。真实抓握在图中断开，说明避免网格相交本身不足以恢复真实接触。

**为什么右图只有手臂，桌子也与实拍不同。** 当前渲染器只把比赛侧的肩、肘、腕和可用手部点接到解剖图谱上，未重建双方躯干。右侧的参考桌由两个估计肘点定位、缩放、旋转，再为避开手臂网格下移。这次没有标定真实桌角和肘垫，录屏中的俯视小窗也未参与三维求解。因而无法从这次输出判断肘是否压在真实肘垫上，或躯干侧倾是否与比赛一致。

**验收结果：** 片段可用于观察部分二维手臂运动；连续双人三维动作、真实握手及肘垫接触均未通过验证。

## East vs West 实战测试 · Devon Larratt 对 Genadi Kvikvinia

新版用本地 RTMO-S 重新分析同一段第 4 回合转播。经 Firefox 工作台导入，全程自动处理 225 帧。下图停在 3.000 秒（第 91 帧）。切镜后德文在画面左侧，仍保留 B 身份。左图标出肩、肘、腕，右图是工作台用这些点拟合的竞赛臂。

![第 91 帧原片关键点与两条竞赛臂的自动拟合，未使用人工标记](docs/images/evw-r4-rtmo.jpg)

| 全片逐帧统计 | 帧数 |
| --- | ---: |
| 模型直接给出双方全部 6 个肩肘腕点 | 46 / 225 |
| 允许短时光流补点后，双方 6 点齐全 | 62 / 225 |
| 双方同时通过长度约束并显示竞赛臂 | 54 / 225（24.0%） |

连续显示双臂最长为 19 帧（第 90–108 帧）。与先前留存的德文第 91 帧目视标注相比，右肩、右肘、右腕分别相差 3.4、4.2、8.2 像素，按原始 498 × 282 画幅计算。抓握接触、肘垫位置与实际三维深度尚待验证。片段来自 [Vellentonn / Tenor](https://tenor.com/view/eastvswestarmwrestling-eastvswest-evw-armwrestling-devon-larrat-gif-15033978759601332946)。

<details>
<summary>同一帧的旧版结果与人工辅助对照</summary>

将第 4 回合的一段转播短片重新导入 Firefox 工作台。片长 7.50 秒，共 225 帧。镜头中有裁判，片段中途切换了机位。素材导入前转为方形像素，测试沿用 `c699bb4` 的默认右手比赛分析设置。[短片来源 · Vellentonn / Tenor](https://tenor.com/view/eastvswestarmwrestling-eastvswest-evw-armwrestling-devon-larrat-gif-15033978759601332946)

**自动分析**　视频完整解码，姿态模型和手部模型均已加载；225 帧中没有一帧输出可关联的双人姿态。下图停在 3.000 秒（界面第 91 帧），右侧显示关节数据不足。

![East vs West 第四回合，3.000 秒自动分析未能重建双人姿态](docs/images/evw-r4-auto.jpg)

**一次人工辅助**　在同一帧标出黑衣 Devon 的右肩、右肘、右腕，再双向追踪。第 91–99 帧连续拟合出他的单侧竞赛臂。下图为 3.200 秒（第 97 帧），距人工取点帧已有 6 帧。Genadi 的手臂、双方抓握与肘垫接触仍未重建。

![人工标记后 6 帧的光流结果，右侧仅显示 Devon 的估计竞赛臂](docs/images/evw-r4-assisted.jpg)

在两个未参与追踪的人工抽查帧上，第 85 帧只追到右肩，第 97 帧三个关节均有预测。在原始 498 × 282 编码画幅上，第 97 帧肩、肘、腕与目视标注相差约 3.3、6.8、4.9 像素。这次抽查仅评价二维定位。该片段的双人同步重建验收未通过。

</details>

## 比赛实拍与追踪预览

Firefox 实拍工作台停在第 111 帧（3.670 秒）。左侧是录像与关键点。右侧仅显示可拟合的竞赛臂及参考桌。B 的手掌在这帧缺少可用手部数据。当前尚未实现完整双人身体与抓握仿真。

![实拍视频、同帧三维估计、视频缩略图及关节运动分析面板](docs/images/workbench.jpg)

以下两幅局部视图使用同一帧（3.670 秒），由工作台的关键点绘制与三维渲染模块分别导出。

| 原视频与双人关键点 | 同一时刻的三维估计 |
| --- | --- |
| ![真实腕力比赛上叠加的双人关键点](docs/images/points.jpg) | ![工作台生成的同帧三维骨架与解剖结构](docs/images/scene.jpg) |

蓝色与红色分别表示运动员 A、B。这段样片使用人工关键帧辅助追踪。桌面采用参考几何，单机位深度仍待独立验证。

<details>
<summary>查看比赛中的 5 个原始画面</summary>

![比赛原片第 0、62、127、217 和 275 帧，按从左到右、从上到下排列](docs/images/sequence.jpg)

镜头移动与双手遮挡可在这些原始画面中直接观察。素材来自 DVIDS，摄影为 Lance Cpl. Alexander Peterson。[原片来源与署名](datasets/SOURCE.md)

</details>

## 启动工作台

使用 Python 3.11 或 3.12，并安装 FFmpeg 和 ffprobe。首次安装依赖和模型需要联网。

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements-model.txt
python -m backend.fetch_models
python scripts/prepare_browser_models.py
python run.py
```

本地服务使用 RTMO-S 多人姿态模型（权重 37.8 MiB），按两条前臂的位置选择参赛者。遇到明显切镜时终止光流，再用衣着颜色核对身份。模型安装时下载并校验 SHA-256，浏览器静态模式沿用 MediaPipe Lite。仅需轻量模型的新安装可运行 `python -m backend.fetch_models --lite`。

Windows PowerShell 中使用 `.venv\Scripts\Activate.ps1` 激活环境。浏览器打开 http://127.0.0.1:8765 。内置实拍样片的来源和授权见 [datasets/SOURCE.md](datasets/SOURCE.md)。用户上传的录像、分析任务和下载的模型保存在本机。

## 验证当前版本

```sh
npm test
python build.py
python -m unittest discover -s tests
python -m backend.pipeline datasets/bout.mp4 --output auto.json
python scripts/validate_sample.py auto.json datasets/bout-heldout.json
python scripts/validate_sample.py datasets/bout-analysis.json datasets/bout-heldout.json
```

样片有 296 帧。独立抽查的 5 帧共有 32 个二维标注点。误差按每种方法实际给出预测的点计算，各方法覆盖的点集不同。

| 处理方式 | 有预测的标注点 | 中位误差 | 均方根误差 |
| --- | ---: | ---: | ---: |
| RTMO-S 自动追踪 | 27 / 32 | 17.59 px | 22.47 px |
| 旧版自动追踪 | 8 / 32 | 67.79 px | 68.54 px |
| 10 帧人工标记辅助追踪 | 23 / 32 | 13.32 px | 45.21 px |

上述数值描述该样片的二维结果。三维深度与肌肉激活尚无独立测量。

## 复现校正与保存流程

导入视频，在「关键帧校正」选择运动员、关节，点击视频上的对应位置。再次打开校正面板，选择「追踪已标记的关节」。在「重建质量 → 查看详情」可查看比赛侧肩、肘、腕的来源与光流起始帧。通过「导出 → 保存完整项目」下载文件，再从「视频与项目 → 打开 .armproject」恢复。已传播的关节校正可在起始帧撤回。

在工作台服务运行时，用第二个终端执行真实浏览器回归测试（需要 Firefox 和 Python Playwright）。

```sh
python -m pip install playwright
python -m playwright install firefox
python tests/browser_workflow.py
```

该测试重新上传内置实拍视频，在选手 A 的右腕点击一次，检查前后光流结果。随后在新浏览器会话中打开保存的项目，核对原视频字节、逐帧结果、书签和当前帧，检查 PNG 与 JSON 导出，再验证重新分析和撤回校正。

[坐标系、接触约束和已知局限](docs/reconstruction.md)

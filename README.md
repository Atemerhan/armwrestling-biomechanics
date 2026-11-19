# Armwrestling Biomechanics Analysis Platform
Video-locked dual-athlete reconstruction and anatomical analysis for armwrestling.

## 比赛实拍与追踪预览

下图取自[双人追踪开发版](https://github.com/Atemerhan/armwrestling-biomechanics/commit/ed6fb8f2e605216ad50ec0f16e937f5aa7d6c11c)。两幅视图使用同一帧（3.670 秒），由工作台的关键点绘制与三维渲染模块分别导出。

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

Windows PowerShell 中使用 `.venv\Scripts\Activate.ps1` 激活环境。浏览器打开 http://127.0.0.1:8765 。内置实拍样片的来源和授权见 [datasets/SOURCE.md](datasets/SOURCE.md)。用户上传的录像、分析任务和下载的模型保存在本机。

## 验证当前版本

```sh
npm test
python build.py
python scripts/validate_sample.py datasets/bout-analysis.json datasets/bout-heldout.json
```

场景测试覆盖二维坐标回投、缺失观测、手部深度、左右手选择以及四点桌面拟合。随附样片的留出验证集包含 5 帧和 32 个人工二维点，已有分析结果匹配 17 个点，中位像素误差 12.49，均方根误差 90.43。漏检和较大的偏差仍需复核。该检查无法验证三维深度。单机位下的肌肉参与是定性解释。

[坐标系、接触约束和已知局限](docs/reconstruction.md)

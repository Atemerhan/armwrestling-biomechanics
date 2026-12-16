# Armwrestling Biomechanics Analysis Platform

[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](./LICENSE)
[![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933.svg)](https://nodejs.org/)
[![Python 3.10+](https://img.shields.io/badge/Python-3.10%2B-38bdf8.svg)](https://www.python.org/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](./CONTRIBUTING.md)

**[简体中文](./README.md) · [English](./README_EN.md) · [Reconstruction Spec (CN)](./docs/reconstruction.md) · [Sample Provenance](./datasets/SOURCE.md) · [Contributing](./CONTRIBUTING.md)**

Video-locked dual-athlete 3D arm reconstruction, anatomical visualization workbench, and WAF-dimension dual load-cell smart armwrestling table simulator.

| Module | Summary | Entry Points |
| --- | --- | --- |
| **Video-Locked Biomechanics Workbench** | RTMO-S + MediaPipe dual-athlete tracking, shot-cut gating, bidirectional optical-flow keyframe propagation, constrained bone & superficial muscle atlas fitting, and portable `.armproject` archives | [`run.py`](./run.py) · [`frontend/`](./frontend/) · [`backend/`](./backend/) · [`anatomy/`](./anatomy/) |
| **Dual Load-Cell Smart Table Simulator** | WAF-standard table & dual 4-corner load-cell floating elbow pads (200 Hz), computing vertical resultant force, center of pressure (CoP), lift-off / edge-loading alerts, CSV export, standalone HTML, and OpenSCAD CAD | [`docs/smart-table/smart-table.html`](./docs/smart-table/smart-table.html) · [`docs/smart-table/smart-arm-table.scad`](./docs/smart-table/smart-arm-table.scad) |
| **Public-Domain Benchmark & Frame Audits** | Bundled U.S. Public Domain bout video (`datasets/bout.mp4`, 296 frames via DVIDS) with held-out 2D landmark evaluation scripts and frame-level East vs West reconstruction audits | [`datasets/SOURCE.md`](./datasets/SOURCE.md) · [`scripts/validate_sample.py`](./scripts/validate_sample.py) |

---

## 1. Dual Sensor-Pad Smart Table Simulation

Download the standalone HTML simulator and open it directly in any modern browser (also accessible via the **"Open Sensor-Table Simulation"** button in the workbench footer). Switch between Athlete A and Athlete B to inspect four canonical elbow scenarios: **in-pad drag**, **full arm lift-off**, **in-pad near-edge loading**, and **elbow-tip foul with forearm remaining on pad**.

- Displays 4 load channels per pad (8 total), vertical resultant force, center of pressure (CoP), and event durations with CSV export.
- 3D view toggles between full table, top-down orthographic, and exploded pad assembly.
- [Download Standalone HTML Simulator](https://github.com/Atemerhan/armwrestling-biomechanics/raw/refs/heads/main/docs/smart-table/smart-table.html) · [OpenSCAD Assembly (`smart-arm-table.scad`)](./docs/smart-table/smart-arm-table.scad)

![Smart table simulation showing a 160 ms lift-off interval on Side A while Side B stays loaded](docs/smart-table/simulation.jpg)

### Geometry & Instrumentation Model

- **WAF Baseline Dimensions**: Standing tabletop `914 × 660 mm`, height `1016 mm`, foam elbow pads `178 × 178 × 51 mm` (per WAF Equipment Rules Section 2).
- **Load Path**: Beneath each foam pad sits a floating plate supported by four corner load sensors at `(±78, ±78) mm` in pad-local coordinates (bottom-left, bottom-right, top-right, top-left), recessed into the tabletop pocket. Set `explode = 1` in `smart-arm-table.scad` to inspect the exploded stack. *(Note: mechanical drawings are conceptual; fasteners, lateral overload stops, and calibration fixtures must be engineered before fabrication.)*
- **200 Hz Deterministic Verification**: Each 5-second preset generates 1,000 dual-pad samples at 200 Hz using bilinear vertical load distribution plus small deterministic perturbation:
  - Total vertical load `< 6 N` for 8 consecutive samples triggers a **suspected lift-off** alert (CoP suppressed while unloaded).
  - Either CoP coordinate reaching `|x| ≥ 62 mm` or `|y| ≥ 62 mm` for 20 consecutive samples triggers an **edge-loading** alert.

| Preset Motion | Deterministic Simulation Outcome |
| --- | --- |
| In-pad elbow drag | CoP shifts smoothly inside pad bounds; 0 events |
| Full arm lift-off | Unloaded `2.000–2.160 s`, confirmed at `2.035 s`, recorded duration `160 ms` |
| Near-edge in-pad vs. Elbow-tip outside pad (forearm still on pad) | Preset elbow tip at `73 mm` vs `99 mm` from pad center (pad edge at `89 mm`). Both produce identical 4-channel vertical load curves and trigger only edge-loading—demonstrating that **load cells alone cannot distinguish an elbow-tip overhang foul when forearm contact remains inside the pad**; independent optical/spatial tip tracking is required. |

Run `npm test` (or `node --test tests/smart-table.test.mjs`) to verify all presets, and `npm run export:smart-table` to regenerate the standalone HTML and OpenSCAD files.

---

## 2. Video-Locked Dual-Athlete Workbench & Empirical Trials

![Workbench showing synchronized video landmarks, 3D anatomical arm estimate, filmstrip, and joint kinematics](docs/images/workbench.jpg)

| Original Video + Dual-Athlete Landmarks | Synchronized 3D Anatomical Estimate |
| --- | --- |
| ![Dual-athlete landmarks overlaid on real bout footage](docs/images/points.jpg) | ![Same-frame 3D skeleton and muscle atlas rendering](docs/images/scene.jpg) |

### EVW 27 Round 4 Trial · Devon Larratt vs. Ibragim Sagov

Tested on a 180-frame (`6.000 s`, 30 fps) continuous front-camera clip cropped to `648 × 512` (excluding the picture-in-picture overhead inset), analyzed automatically with RTMO-S + hand landmarks in the Firefox workbench, and compared against a single-frame manual correction at frame 147 (`4.867 s`) propagated via bidirectional optical flow:

| Metric across 180 Frames | Fully Automatic | 1-Frame Manual Seed + Optical Flow |
| --- | ---: | ---: |
| All 6 competing shoulder/elbow/wrist landmarks present | 173 | 179 |
| Both competing arms pass segment-length constraints & render | 135 (75.0%) | 141 (78.3%) |
| Only one competing arm rendered | 45 | 39 |
| Longest continuous dual-arm span | 48 frames (1.60 s) | 48 frames (1.60 s) |

Frame-by-frame audit data is available in [`docs/experiments/evw27-r4-frames.csv`](./docs/experiments/evw27-r4-frames.csv). Mesh intersection audits confirm zero residual arm–arm or arm–table triangle intersections across all rendered dual-arm frames, while honestly documenting single-camera limitations (no torso reconstruction, uncalibrated table corners, and open grip gaps when depth separation is enforced).

### Built-In Public-Domain Sample Benchmark (`datasets/bout.mp4`)

Evaluated across 32 held-out 2D manual landmarks on 5 independent frames of the 296-frame U.S. Marine Corps / DVIDS public-domain sample ([`datasets/SOURCE.md`](./datasets/SOURCE.md)):

| Pipeline Mode | Matched Landmarks | Median 2D Error | RMSE |
| --- | ---: | ---: | ---: |
| **RTMO-S Automatic Tracking** | 27 / 32 | **17.59 px** | **22.47 px** |
| Legacy Automatic Baseline | 8 / 32 | 67.79 px | 68.54 px |
| 10-Keyframe Assisted Optical Flow | 23 / 32 | **13.32 px** | 45.21 px |

---

## 3. Quick Start

### Run Unit Tests & Static Build (Zero Heavy Model Download)

Requires **Node.js 20+** and **Python 3.10+**:

```bash
npm test
npm run build
python -m unittest discover -s tests -p "test_*.py" -v
python scripts/validate_sample.py datasets/bout-analysis.json datasets/bout-heldout.json
```

### Launch Full Local Analysis Workbench (`http://127.0.0.1:8765`)

Requires **Python 3.11 or 3.12**, **FFmpeg**, and **ffprobe** on `PATH`:

```bash
python -m venv .venv
# Linux / macOS:
source .venv/bin/activate
# Windows PowerShell:
# .venv\Scripts\Activate.ps1

python -m pip install -r backend/requirements-model.txt
python -m backend.fetch_models        # Downloads & SHA-256 verifies RTMO-S (37.8 MiB) + hand weights
python scripts/prepare_browser_models.py
python run.py
```

Open <http://127.0.0.1:8765> in your browser. Use `python -m backend.fetch_models --lite` if you only need lightweight models. Uploaded videos, analysis jobs, and model weights remain purely local on your machine.

### Browser End-to-End Regression Test

With `python run.py` running in one terminal, run Playwright Firefox verification in a second terminal:

```bash
python -m pip install playwright
python -m playwright install firefox
python tests/browser_workflow.py
```

---

## License & Media Attribution

- **Source Code**: Released under the [MIT License](./LICENSE).
- **Icons**: Lucide icons under ISC/MIT ([`frontend/lucide-LICENSE.txt`](./frontend/lucide-LICENSE.txt)).
- **Bundled Video Sample (`datasets/bout.mp4`)**: U.S. Public Domain via DVIDS (*Arm Wrestling with 2/6 B-Roll*, VIRIN `240725-M-FL591-1001`, Lance Cpl. Alexander Peterson). Full attribution and non-endorsement notice in [`datasets/SOURCE.md`](./datasets/SOURCE.md).

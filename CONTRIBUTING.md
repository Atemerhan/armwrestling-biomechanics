# Contributing to Armwrestling Biomechanics Analysis Platform

Thank you for contributing to open, reproducible biomechanics tooling for armwrestling!

## Scope & Evidence Standards

This repository prioritizes **verifiable measurements and explicit epistemic boundaries**:

1. **Never fabricate depth or hidden contacts**: Single-camera 2D projections cannot independently prove 3D contact force, muscle activation, or elbow-pad boundary crossing without calibrated multi-view or load-cell instrumentation. Keep rendered tolerances, depth assumptions, and failure modes explicit in both UI and docs (see [`docs/reconstruction.md`](./docs/reconstruction.md)).
2. **Media Provenance**: Only commit media assets that are clearly licensed for redistribution (e.g., Public Domain / permissive CC with full attribution in [`datasets/SOURCE.md`](./datasets/SOURCE.md)). Do not commit copyrighted broadcast video files.
3. **Deterministic Simulation & Portable Projects**: Smart-table load simulations and `.armproject` round-trips must remain deterministic and covered by unit tests.

## Local Development & Verification

```bash
git clone https://github.com/Atemerhan/armwrestling-biomechanics.git
cd armwrestling-biomechanics

# 1. Run frontend geometry, scene, archive, and smart-table tests (Node.js 20+)
npm test

# 2. Run Python shot-association unit tests
python -m unittest discover -s tests -p "test_*.py" -v

# 3. Assemble static bundle into dist/
npm run build

# 4. Verify held-out 2D landmark benchmark on the built-in public-domain bout
python scripts/validate_sample.py datasets/bout-analysis.json datasets/bout-heldout.json
```

To run the full local FastAPI + RTMO-S analysis server (`http://127.0.0.1:8765`), install Python 3.11/3.12 + FFmpeg and follow the model setup steps in [`README.md`](./README.md) / [`README_EN.md`](./README_EN.md).

## Pull Request Checklist

- [ ] `npm test` and `python -m unittest discover -s tests -p "test_*.py"` pass.
- [ ] `npm run build` succeeds cleanly without tracked artifacts in `dist/`.
- [ ] Any new quantitative claim in `README.md` / `README_EN.md` includes exact frame counts, denominators, and evaluation caveats.

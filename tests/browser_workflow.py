"""Exercise a real upload, correction, optical flow, persistence, and undo via the UI.

Start python run.py with the pose model installed, then run:
python tests/browser_workflow.py [--url http://127.0.0.1:8765] [--screenshot PATH]
Requires Playwright for Python and its Firefox browser.
"""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import tempfile

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
VIDEO = ROOT / "datasets/bout.mp4"
SEED = json.loads((ROOT / "datasets/bout-seeds.json").read_text())[3]
FRAME = SEED["frame"]
WRIST = SEED["athletes"]["A"]["points"]["rightWrist"]


def download(page, button, path):
    page.locator("#export").click()
    with page.expect_download() as event:
        page.locator("#" + button).click()
    event.value.save_as(path)
    page.locator("#close").click()


def read_project(path):
    raw = path.read_bytes()
    assert raw[:8] == b"ARMLAB01"
    size, = struct.unpack(">I", raw[8:12])
    metadata = json.loads(raw[12:12+size])
    assert raw[12+size:] == VIDEO.read_bytes()
    assert metadata["mediaHash"] == hashlib.sha256(raw[12+size:]).hexdigest()
    return metadata


def wait_for_toast(page, expected):
    page.wait_for_function("msg=>document.querySelector('#toast').textContent.includes(msg)",
                           arg=expected, timeout=240_000)


def run(url, screenshot, folder):
    with sync_playwright() as playwright:
        browser = playwright.firefox.launch()
        page = browser.new_page(viewport={"width": 1600, "height": 1000})
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.goto(url)
        page.wait_for_function("document.querySelector('#frameNum').textContent.includes('0111')")
        page.locator("#vidInput").set_input_files(VIDEO)
        wait_for_toast(page, "分析完成，建议")
        baseline_path = folder / "automatic.armproject"
        download(page, "saveProject", baseline_path)
        expect(page.locator("#filmstrip img")).to_have_count(6, timeout=20000)
        original = read_project(baseline_path)["data"]
        assert original["model"] and original["quality"]["frameCount"] == 296
        pts = original["metadata"]["pts"]
        page.locator("#scrub").evaluate("""(el,value)=>{
          el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}))
        }""", pts[FRAME]+.001)
        page.wait_for_function("n=>document.querySelector('#frameNum').textContent.endsWith(n)",
                               arg=f"{FRAME+1:04d}")
        page.locator("#calibrate").click()
        page.locator("#markP").click()
        box = page.locator("#videoarea").bounding_box()
        page.mouse.click(box["x"]+box["width"]*WRIST["x"], box["y"]+box["height"]*WRIST["y"])
        page.locator("#calibrate").click()
        page.locator("#propagateP").click()
        wait_for_toast(page, "已更新关键帧")
        page.locator("#bookmark").click()
        corrected_path = folder / "corrected.armproject"
        download(page, "saveProject", corrected_path)
        saved = read_project(corrected_path)
        rows = saved["data"]["frames"]
        assert [s["frame"] for s in saved["data"]["seeds"]] == [FRAME]
        manual = rows[FRAME]["athletes"]["A"]["points"]["rightWrist"]
        assert manual["source"] == "manual"
        assert abs(manual["x"]-WRIST["x"]) < 3/box["width"]
        assert abs(manual["y"]-WRIST["y"]) < 3/box["height"]
        nearby = []
        for row in rows:
            point = row["athletes"].get("A", {}).get("points", {}).get("rightWrist", {})
            if point.get("seedSource") == "manual" and point.get("seedFrame") == FRAME:
                assert abs(row["t"]-pts[FRAME]) <= 1.1
                nearby.append(row["i"])
        assert any(i < FRAME for i in nearby) and any(i > FRAME for i in nearby)
        assert saved["bookmarks"] and not saved["edits"]
        if screenshot:
            page.wait_for_function("document.querySelector('#toast').textContent===''")
            page.screenshot(path=screenshot, full_page=True)
        # New browser context has no job ID or in-memory state from the upload.
        page.close()
        page = browser.new_page()
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.goto(url)
        page.wait_for_function("document.querySelector('#frameNum').textContent.includes('0111')")
        page.locator("#projInput").set_input_files(corrected_path)
        wait_for_toast(page, "项目和视频校验通过")
        page.wait_for_function("n=>document.querySelector('#frameNum').textContent.endsWith(n)",
                               arg=f"{FRAME+1:04d}")
        again = folder / "reopened.armproject"
        download(page, "saveProject", again)
        restored = read_project(again)
        assert restored["data"] == saved["data"] and restored["bookmarks"] == saved["bookmarks"]
        expect(page.locator("#filmstrip img")).to_have_count(6, timeout=20000)
        page.locator("#qualityMore").click()
        assert "人工校正" in page.locator("#db table").inner_text()
        page.locator("#close").click()
        report = folder / "frame.json"
        download(page, "saveJSON", report)
        result = json.loads(report.read_text())
        assert result["manualFrames"] == [FRAME]
        assert result["currentFrame"]["A"]["points"]["rightWrist"] == manual
        pic = folder / "frame.png"
        download(page, "savePic", pic)
        assert struct.unpack(">II", pic.read_bytes()[16:24]) == (1920, 1080)
        page.locator("#files").click()
        page.locator("#repeatAnalysis").click()
        wait_for_toast(page, "分析完成，建议")
        download(page, "saveProject", again)
        repeated = read_project(again)["data"]
        assert repeated["seeds"] == saved["data"]["seeds"]
        assert repeated["frames"][FRAME]["athletes"]["A"]["points"]["rightWrist"] == manual
        page.locator("#calibrate").click()
        page.locator("#removeSeed").click()
        wait_for_toast(page, "已撤回该帧")
        download(page, "saveProject", again)
        undone = read_project(again)["data"]
        assert not undone["seeds"]
        assert not any(p.get("seedSource")=="manual" or p["source"]=="manual"
                       for f in undone["frames"] for a in f["athletes"].values()
                       for p in a["points"].values())
        assert undone["quality"] == original["quality"]
        assert not errors, errors
        print(f"PASS: {len(rows)} frames; corrected frame {FRAME}; "
              f"wrist tracked in {len(nearby)} neighbouring frames; save/reopen, exports, reanalysis and undo.")
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8765")
    parser.add_argument("--screenshot", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as work:
        run(args.url, args.screenshot, Path(work))

"""Run the application and its analysis API from the same loopback address."""
from pathlib import Path
import runpy
import uvicorn
from fastapi.staticfiles import StaticFiles
from backend.app import app

root = Path(__file__).resolve().parent
runpy.run_path(str(root / "build.py"))
app.mount("/", StaticFiles(directory=root / "dist", html=True), name="studio")
if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8765)

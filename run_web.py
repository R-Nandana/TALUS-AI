"""TALUS — Run Modern React Control Room.
Launches the high-performance React + Vite web frontend on port 3000.
"""
import os
import sys
import subprocess

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
WEB_DIR = os.path.join(ROOT_DIR, "web")

if __name__ == "__main__":
    print("=" * 60)
    print("  TALUS — Autonomous Mine Defense Control Room")
    print("  Serving React + Vite Interface on http://localhost:3000")
    print("  Ensure FastAPI backend is running on http://127.0.0.1:8000")
    print("=" * 60)
    
    port = os.getenv("PORT", "3000")
    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
    try:
        subprocess.run([npm_cmd, "run", "dev", "--", "--port", str(port)], cwd=WEB_DIR, check=True)
    except KeyboardInterrupt:
        print("\nTALUS Web server stopped.")
    except Exception as exc:
        print(f"Error starting web server: {exc}")

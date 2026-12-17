import os, sys, subprocess

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
web_dir = os.path.join(ROOT_DIR, "web")
legacy_app_path = os.path.join(ROOT_DIR, "frontend", "app.py")

if __name__ == "__main__":
    # If user specifies --streamlit or --legacy, run the legacy Streamlit dashboard
    if "--streamlit" in sys.argv or "--legacy" in sys.argv:
        port = os.getenv("PORT", "8501")
        print(f"Starting Legacy Streamlit UI on http://localhost:{port}...")
        subprocess.run([sys.executable, "-m", "streamlit", "run", legacy_app_path, "--server.address=0.0.0.0", f"--server.port={port}"])
    else:
        # Default: High-performance Modern React + Vite Control Room
        port = os.getenv("PORT", "3000")
        npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
        print(f"Starting TALUS Modern React Control Room on http://localhost:{port}...")
        print("(Pass --legacy or --streamlit if you ever wish to run the old Streamlit interface)")
        try:
            subprocess.run([npm_cmd, "run", "dev", "--", "--port", str(port)], cwd=web_dir)
        except KeyboardInterrupt:
            pass

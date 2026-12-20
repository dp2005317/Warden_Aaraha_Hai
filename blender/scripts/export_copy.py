"""Run the original Blender export pipeline in a separate project, never the source tree."""
from pathlib import Path
import os
import shutil
import subprocess
import sys
import tempfile

project = Path(__file__).resolve().parents[2]
source = Path(os.getenv('WARDEN_SOURCE', project.parent/'WARDEN-Block-C-Full'))/'assets'
blender = sys.argv[1] if len(sys.argv)>1 else 'blender'
out = project/'blender'/'exports'
with tempfile.TemporaryDirectory() as folder:
    run = Path(folder)
    (run/'work').mkdir()
    (run/'checkpoints').mkdir()
    # Keep the generator's relative paths and operate only on a disposable copy.
    shutil.copytree(source, run/'assets')
    subprocess.run([sys.executable,'assets/source/sizes.py'],cwd=run,check=True)
    subprocess.run([blender,'--background','--factory-startup','--disable-autoexec','--python-exit-code','1','-P','assets/source/build.py'],cwd=run,check=True)
    subprocess.run([sys.executable,'assets/source/verify.py'],cwd=run,check=True)
    for name in ('models','animations','collisions'):
        shutil.copytree(run/'assets'/name, out/name, dirs_exist_ok=True)

import os
import sys
from pathlib import Path
from django.core.wsgi import get_wsgi_application

backend_dir = Path(__file__).resolve().parent.parent
root_dir = backend_dir.parent
for p in (str(root_dir), str(backend_dir)):
    if p not in sys.path:
        sys.path.insert(0, p)

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "apiforge_project.settings")
application = get_wsgi_application()

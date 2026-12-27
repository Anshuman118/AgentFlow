"""Print portable configuration for the current virtual environment."""
import json
import sys
from pathlib import Path

print(json.dumps({"mcpServers": {"agentflow": {
    "command": sys.executable,
    "args": [str(Path(__file__).resolve().with_name("server.py"))]
}}}, indent=2))

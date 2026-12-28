#!/bin/bash
set -eu
cd "$(dirname "$0")"
umask 077
if [ ! -x .venv/bin/python ] || ! cmp -s requirements.txt .venv/.installed; then
  echo "Setting up AgentFlow in a private Python environment…"
  if command -v uv >/dev/null 2>&1; then
    UV=uv
  else
    python3 -m venv .bootstrap
    .bootstrap/bin/python -m pip install --disable-pip-version-check uv
    UV=.bootstrap/bin/uv
  fi
  if [ ! -x .venv/bin/python ]; then
    "$UV" venv --python 3.12 .venv
  fi
  "$UV" pip install --python .venv/bin/python -r requirements.txt
  cp requirements.txt .venv/.installed
fi
if [ "${1:-}" = "--test" ]; then
  exec .venv/bin/python -m unittest discover -s tests -v
fi
exec .venv/bin/python app.py "$@"

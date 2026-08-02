#!/bin/bash
set -e
cd "$(dirname "$0")"

echo "🎹 琴行排課系統"
echo "=============="

python3 -m pip install -r requirements.txt -q
python3 app.py

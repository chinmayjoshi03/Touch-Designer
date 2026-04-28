#!/bin/bash
cd "$(dirname "$0")"
echo "🪄 Starting Hand Magic..."
echo ""
python3 hand_magic.py
echo ""
echo "Hand Magic has ended. Press any key to close."
read -n 1

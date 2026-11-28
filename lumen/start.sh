#!/usr/bin/env bash
cd "$(dirname "$0")"
if [ ! -f .env ]; then cp .env.example .env; echo "Created .env — paste your API keys into it, then run ./start.sh again."; exit 0; fi
node server.js

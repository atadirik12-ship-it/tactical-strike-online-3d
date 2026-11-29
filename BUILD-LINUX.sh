#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
npm install
npm run prepare:mobile
npm run build:linux

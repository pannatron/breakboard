#!/bin/bash
# Pushes the latest Breakboard code to GitHub (pannatron/breakboard)
cd "$(dirname "$0")"
git add -A
git commit -m "แก้ชื่อลูกค้า (รวมชื่อซ้ำ), คีย์ด่วนนับซองซ้าย/ขวา, คีย์หลาย SP ลงทีเดียว

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013pVqtMyCShaC4VQUWWynRh"
git push origin HEAD
echo
echo "เสร็จแล้ว ปิดหน้าต่างนี้ได้"

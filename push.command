#!/bin/bash
# Pushes the latest Breakboard code to GitHub (pannatron/breakboard)
cd "$(dirname "$0")"
git add -A
git commit -m "เพิ่ม: หน้าตั้งค่าร้าน อัปโหลดรูปพื้นหลังจางๆ + ลายพื้นหลัง

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013pVqtMyCShaC4VQUWWynRh"
git push origin HEAD
echo
echo "เสร็จแล้ว ปิดหน้าต่างนี้ได้"

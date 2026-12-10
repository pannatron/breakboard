#!/bin/bash
# Pushes the latest Breakboard code to GitHub (pannatron/breakboard)
cd "$(dirname "$0")"
git add -A
git commit -m "อัปเดต: บัญชีเครดิต, สรุปกระดาน, ลิงก์ผู้เล่น, กำไร/ขาดทุนรายคน

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_013pVqtMyCShaC4VQUWWynRh"
git push origin HEAD
echo
echo "เสร็จแล้ว ปิดหน้าต่างนี้ได้"

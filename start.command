#!/bin/zsh
# ดับเบิลคลิกไฟล์นี้เพื่อติดตั้ง Claude CLI (ถ้ายังไม่มี) และเปิด Breakboard ที่ http://localhost:3000
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:$PATH"
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"

echo "== 1/4 Claude CLI =="
if command -v claude >/dev/null 2>&1; then
  echo "มีแล้ว: $(claude --version 2>/dev/null)"
else
  curl -fsSL https://claude.ai/install.sh | bash
  export PATH="$HOME/.local/bin:$PATH"
  command -v claude >/dev/null && echo "ติดตั้งแล้ว: $(claude --version 2>/dev/null)" || echo "ติดตั้ง Claude CLI ไม่สำเร็จ (ข้ามไปเปิดเว็บต่อ)"
fi

echo "== 2/4 Node.js =="
if ! command -v node >/dev/null 2>&1; then
  echo "ไม่พบ Node.js ติดตั้งก่อนด้วย: nvm install 20  (หรือ brew install node)"; read "?กด Enter เพื่อปิด"; exit 1
fi
echo "node $(node -v)"

echo "== 3/4 ติดตั้งแพ็กเกจ =="
[ -f .env ] || cp .env.example .env
[ -d node_modules ] || npm install || { read "?ติดตั้งไม่สำเร็จ กด Enter เพื่อปิด"; exit 1; }

echo "== 4/4 เปิด Breakboard ที่ http://localhost:3000 (ปิดหน้าต่างนี้เพื่อหยุด) =="
( sleep 6 && open "http://localhost:3000" ) &
npm run dev

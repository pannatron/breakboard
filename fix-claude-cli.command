#!/bin/zsh
# แก้สิทธิ์โฟลเดอร์ ~/.local แล้วติดตั้ง Claude CLI ใหม่
echo "จะขอรหัสผ่านเครื่อง Mac (พิมพ์แล้วจะไม่ขึ้นตัวอักษร เป็นเรื่องปกติ)"
sudo chown -R "$USER":staff "$HOME/.local" || { read "?แก้สิทธิ์ไม่สำเร็จ กด Enter เพื่อปิด"; exit 1; }
curl -fsSL https://claude.ai/install.sh | bash
export PATH="$HOME/.local/bin:$PATH"
grep -q '.local/bin' "$HOME/.zshrc" 2>/dev/null || echo 'export PATH="$HOME/.local/bin:$PATH"' >> "$HOME/.zshrc"
echo; command -v claude && claude --version && echo "เสร็จแล้ว เปิด Terminal ใหม่แล้วพิมพ์ claude ได้เลย"
read "?กด Enter เพื่อปิด"

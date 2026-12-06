# FloatCheck AI

Ứng dụng desktop nổi trên màn hình Windows (`.exe`, viết bằng Electron) hỗ trợ:
- **Icon nổi luôn trên cùng** (kéo thả tự do, ẩn xuống khay hệ thống).
- **Dịch nhanh** (Anh / Trung ↔ Việt, kèm Pinyin & từ vựng).
- **Kiểm tra ngữ pháp Tiếng Anh / Tiếng Trung** từ chữ bôi đen hoặc ảnh chụp màn hình.
- **Chế độ 1 — Tra đáp án AI**: Quét trang hiện tại / chụp vùng màn hình để AI học thuật kiểm tra đáp án + giải thích ngắn.
- **Chế độ 2 — Chấm theo Đáp án đã gửi**: Dán hoặc chụp ảnh tờ đáp án chuẩn vào tab **Đáp án**, sau khi làm bài xong bấm **Quét toàn trang** để so sánh đúng/sai tức thì kèm giải thích ngắn.
- **Hỗ trợ đa AI**: Google Gemini (`gemini-3.8-flash` mặc định), OpenAI (ChatGPT), hoặc bất kỳ Custom Agent / OpenAI-compatible API nào.

## Phím tắt toàn hệ thống
- `Ctrl + Shift + S`: Chụp vùng màn hình để Dịch / Kiểm tra.
- `Ctrl + Shift + A`: Quét toàn trang hiện tại để chấm đáp án nhanh.
- `Ctrl + Shift + D`: Tự động copy chữ đang bôi đen và mở bảng kiểm tra.

## Chạy ở chế độ phát triển
```powershell
npm.cmd install
npm.cmd start
```

## Đóng gói file `.exe`
```powershell
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
npm.cmd run build:win
```
File `.exe` chạy ngay không cần cài đặt sẽ nằm tại `dist/FloatCheck-AI.exe`.

# D18 — Cập nhật sau D17

Nguồn gói ngày 02/12/2026. Mã ứng dụng nguồn: c658c13493c9d9e49e273019fb47ac84ea88512c.
Đây là gói cập nhật, không phải FullBackup hoặc bản sao database. Giữ nguyên 20 ZIP giai đoạn trước và gói bổ sung caff94c đã có. D18 là tên gói bàn giao theo yêu cầu, không thêm đợt hoặc mã US/AC vào Roadmap v4.1.


## Bản tích hợp và ZIP cập nhật

Bản tích hợp sau PR D17 #20 (mốc 1ca4839dabf1e8fbaed25355140c58764e6f7afe) giữ dependency và các sửa fixture đã có trên main. Ngoài nội dung gói nguồn, sửa hai bài kiểm thử D05/D06 để dùng mã địa bàn mẫu ngẫu nhiên và dọn đúng dữ liệu mẫu khi kết thúc; tránh trùng mã khi Windows tái sử dụng PID. Bước chờ đăng nhập trong bài test sinh viên đã có từ PR D11/D17 tiếp tục được giữ.

ZIP cập nhật được xuất từ commit D18 đã kiểm thử; SHA trong tên ZIP là commit tích hợp, khác SHA mã ứng dụng nguồn c658c13. Áp dụng sau D17 trên main đã cập nhật. Kết quả tích hợp mới ghi trong PR D18 và nhật ký; các bằng chứng cloud bên dưới thuộc lượt 02/12, không phải lần chạy cloud mới.

## Nội dung

- Tìm chuỗi con trong tên hoặc mô tả, không phân biệt hoa/thường và dấu tiếng Việt; đ/Đ tương đương d. “pha che” khớp “pha chế”. Tin phụ bếp có thể khớp nếu mô tả chứa từ khóa.
- Debounce 400 ms, chờ kết thúc bộ gõ tiếng Việt. Kính lúp/Enter tìm ngay, thu gọn bộ lọc và cuộn đến kết quả. Xóa từ khóa áp dụng ngay, giữ lọc khác và về trang 1.
- Kèm cập nhật sau D17: bộ chọn ngành chỉ dùng danh mục active, xử lý URL ngành không khả dụng; bỏ thông tin nhóm ở footer; cấu hình Express phục vụ frontend và Render preview.
- SRS Word/Backlog cập nhật FR3, AC3.6/AC3.9, không thêm mã. API Word/Markdown đồng bộ quy tắc tìm kiếm. Excel kiểm thử giữ kết quả cũ và thêm 15 dòng cho c658c13.
- Kèm những ảnh minh chứng và HTML đã có mà các link của Excel cần, chưa tồn tại trong D17. Không tạo ảnh hoặc kết quả test mới chỉ để đóng gói.

## Cách áp dụng

1. Áp dụng sau gói D17 cuối cùng. Nếu đã áp dụng gói sửa danh mục caff94c thì vẫn dùng được D18; các file mã mới lấy đúng bản c658c13.
2. Chép nội dung bên trong thư mục cdtn2-nhom5-ViecLamSinhVien của gói vào checkout cần cập nhật, giữ nguyên cấu trúc. Rà diff trước khi commit. Không chép vào thư mục dự án khác hoặc ghi đè thay đổi riêng chưa xử lý.
3. Giữ .git, .env thật, node_modules, database và storage riêng của người nhận. Gói chỉ có backend/.env.example, không có credential/CV/logo riêng tư. Không reset/seed hay chạy lại migration cũ; không có migration mới trong D18.
4. Trong backend/.env và biến môi trường service Render, đặt DEMO_AUTO_APPROVE_JOBS=false. .env.example không tự thay .env hoặc biến môi trường Render. Khởi động lại backend/deploy để nạp cờ. Tin mới RECRUITING/PENDING, Admin duyệt trước khi công khai/gợi ý/nhận đơn nếu hợp lệ. Giữ trạng thái tin đã duyệt trước đó.
5. Dùng Node24.12.0/npm11.6.2 theo dự án. Chạy backend npm test trên fixture đúng cấu hình, frontend npm run build và các kiểm tra liên quan trước khi bàn giao. D18 không tự commit/push/merge/deploy cho người nhận.
6. Render Free đang lưu file ở /tmp/job-ranh-storage; redeploy/restart có thể làm mất CV/logo mẫu. Gói không chứa hay khôi phục các file này. Trong lượt deploy 02/12, Tài đã chọn triển khai ngay và chấp nhận mất file mẫu; không coi đó là giải pháp lưu file bền vững.

## Bằng chứng và giới hạn

Đã kiểm trước khi lập gói: backend244/244, browser fixture89 (gồm các lỗi mạng được chủ động tạo để kiểm retry), build92 module. Cloud thật c658c13: 7 kiểm tra trình duyệt tìm kiếm đạt, HTTP có/không dấu cùng kết quả và /health200. Render deploy dep-dc8372u8bjmc73dalet0 Live, DEMO_AUTO_APPROVE_JOBS=false đã lưu và nạp; migration áp dụng0/bỏ qua13 checksum khớp. Đây là kết quả đã chạy, không phải toàn bộ 198 dòng Excel đều được chạy lại ở c658c13.

Excel có 198 dòng kết quả duy nhất: giữ 183 dòng cũ, thêm 3 dòng cấp bộ test local và 12 dòng cloud (11 Pass, 1 Chưa chạy). Số dòng không đồng nghĩa số assertion hay số AC. Chưa thử lại luồng NTD tạo tin PENDING → Admin duyệt trên deploy c658c13; không kế thừa Pass của bản cloud trước cho ca này. Chưa chốt toàn bộ AC/NFR, độ bền file, phục hồi hoặc production. Không có ảnh mới cho 15 dòng c658c13; link dẫn đến commit/deploy, không gán ảnh cũ làm minh chứng mới.

Website: https://vieclam-sinhvien-preview.onrender.com/
Commit: https://github.com/TAINGO712/vieclam_nhom5/commit/c658c13493c9d9e49e273019fb47ac84ea88512c
Render: https://dashboard.render.com/web/srv-dc6f1l95efls738lbklg/deploys/dep-dc8372u8bjmc73dalet0

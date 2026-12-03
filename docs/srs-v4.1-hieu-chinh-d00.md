# Hiệu chỉnh SRS v2.1 / phạm vi v4.1 — D00

Đối chiếu ngày 24/11/2026 với bản Word SRS cùng tên trong docs/. Ba mục hiệu chỉnh D00 được giữ dưới đây; cập nhật 01/12 bổ sung diễn giải đã được duyệt. Đây không phải bản Markdown đầy đủ thay thế SRS.

## BR7

Bốn nhóm trạng thái độc lập: users.account_status={ACTIVE,LOCKED}; job_posts.moderation_status={PENDING,APPROVED,REJECTED}; job_posts.status={RECRUITING,FILLED,COMPLETED,EXPIRED,CANCELLED}; applications.status={PENDING,APPROVED,REJECTED,JOB_EXPIRED,JOB_CANCELLED}. Không có trạng thái Hoàn thành riêng từng SV; đơn được duyệt không tự thành COMPLETED. Không có trạng thái xác minh NTD.

## BR47

Admin chỉ khóa/mở SV/NTD. LOCKED chặn login/API bảo vệ; JWT trước khóa vô hiệu cả sau mở khóa. NTD bị khóa: ẩn tin, chặn đơn mới và thao tác thủ công; không duyệt mới SV LOCKED. Giữ lịch sử tin/đơn/ca, worker vẫn xử lý thời hạn. Mở khóa yêu cầu login mới; tin chỉ hiện nếu đủ điều kiện. JWT bắt buộc có token_version; tăng nguyên tử khi khóa, mở khóa giữ nguyên; token thiếu/sai version vô hiệu theo API Contract và Schema v4.1.

## Nguồn

Nguồn: SRS v2.1/phạm vi v4.1; Product Backlog v4.1; API Contract, Database Schema và Công nghệ v4.1; các quyết định phạm vi và BR đã duyệt. Không yêu cầu file quyết định D00 riêng. Sprint Plan v4.0 là bản lịch sử, tạm hoãn cập nhật; Roadmap Dxx trong Backlog v4.1 là nguồn thứ tự triển khai hiện hành.

Không thay đổi nghiệp vụ đã duyệt; không triển khai D15A/xác minh NTD và không cập nhật Sprint Plan.

## Hiệu chỉnh 01/12/2026 giữ phạm vi v4.1

Giữ 49 US, 35 MUST/1 SHOULD/13 WON’T, 119 mã AC (115 áp dụng), 38 API, 13 bảng/107 trường và 24 Dxx; không thêm mã US/FR/BR/AC. CV tùy chọn đã có trong SRS/Backlog từ 25/11 và triển khai D08/D09 với V013.

AC3.7 bổ sung diễn giải bộ lọc đã duyệt 30/11: Mỗi tin trả về thỏa cả từ khóa lẫn toàn bộ điều kiện lọc. Bộ chọn ngành ở Trang chủ và Gợi ý công việc chỉ hiển thị danh mục đang hoạt động. Khi URL chọn một ID ngành hợp lệ nhưng không còn khả dụng, bỏ riêng category_id, về trang 1 và giữ các bộ lọc khác; nếu tải danh mục lỗi thì giữ query đến khi tải lại thành công. API lọc lịch sử vẫn hỗ trợ ngành ngừng sử dụng.

Bổ sung theo yêu cầu Tài ngày 02/12/2026 cho tìm kiếm FR3: từ khóa vẫn tìm trong tiêu đề hoặc mô tả, bổ sung không phân biệt dấu tiếng Việt/đ/Đ và Unicode tổ hợp. Ô tìm kiếm đợi 400 ms sau lần nhập cuối (không gửi phần đang gõ qua IME); nút kính lúp hoặc Enter tìm ngay, thu gọn bộ lọc và cuộn đến kết quả. Xóa từ khóa áp dụng ngay, giữ lọc khác và về trang 1. Đã đồng bộ diễn giải FR3, AC3.6/AC3.9 trong SRS Word và Backlog ngày 02/12; không thêm mã US/AC/endpoint/DTO. Gói D18 là gói cập nhật sau D17 theo yêu cầu, không thêm đợt vào Roadmap v4.1.

Cấu hình hiện hành 02/12/2026: DEMO_AUTO_APPROVE_JOBS=false ở local và Render; tin mới chờ Admin duyệt, giữ nguyên trạng thái các tin cũ. Bản c658c13 đã deploy Live và kiểm tìm kiếm cloud; chưa thử lại luồng tạo tin mới PENDING → Admin duyệt trên bản deploy này. Kết quả và phạm vi chưa chạy được ghi riêng trong Excel kiểm thử.

BR48 làm rõ selector active và API lọc lịch sử. BR49 ghi đích login mặc định và return_to đúng role: Sau đăng nhập: STUDENT mặc định /; EMPLOYER /employer/jobs; ADMIN /admin/dashboard. Ưu tiên return_to nội bộ hợp lệ đúng role, tải lại tin/ca; không tự nộp đơn hoặc gửi CV. Đăng ký không tự login.

Các diễn giải đã được đồng bộ trong SRS Word và Backlog ngày 01/12/2026, không tạo AC mới. Đã đối chiếu 49 User Story/mức ưu tiên và toàn bộ 119 bộ Given/When/Then giữa hai nguồn; đây là kiểm tính nhất quán tài liệu, không phải kết quả nghiệm thu ứng dụng. JobRảnh và tinh chỉnh UI là kết quả D16. Demo tự duyệt tin mới là ngoại lệ 27/11, mặc định tắt; nghiệm thu chuẩn giữ duyệt thủ công. Tiến độ/checkpoint xem Roadmap Dxx/README/Công nghệ; chưa chốt từng AC/NFR hoặc E2E cloud.

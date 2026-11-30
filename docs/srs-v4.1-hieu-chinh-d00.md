# Hiệu chỉnh SRS v2.1 / phạm vi v4.1 — D00

Đối chiếu ngày 24/11/2026 với bản Word SRS cùng tên trong docs/. Chỉ ba mục dưới đây; đây không phải bản Markdown đầy đủ thay thế SRS.

## BR7

Bốn nhóm trạng thái độc lập: users.account_status={ACTIVE,LOCKED}; job_posts.moderation_status={PENDING,APPROVED,REJECTED}; job_posts.status={RECRUITING,FILLED,COMPLETED,EXPIRED,CANCELLED}; applications.status={PENDING,APPROVED,REJECTED,JOB_EXPIRED,JOB_CANCELLED}. Không có trạng thái Hoàn thành riêng từng SV; đơn được duyệt không tự thành COMPLETED. Không có trạng thái xác minh NTD.

## BR47

Admin chỉ khóa/mở SV/NTD. LOCKED chặn login/API bảo vệ; JWT trước khóa vô hiệu cả sau mở khóa. NTD bị khóa: ẩn tin, chặn đơn mới và thao tác thủ công; không duyệt mới SV LOCKED. Giữ lịch sử tin/đơn/ca, worker vẫn xử lý thời hạn. Mở khóa yêu cầu login mới; tin chỉ hiện nếu đủ điều kiện. JWT bắt buộc có token_version; tăng nguyên tử khi khóa, mở khóa giữ nguyên; token thiếu/sai version vô hiệu theo API Contract và Schema v4.1.

## Nguồn

Nguồn: SRS v2.1/phạm vi v4.1; Product Backlog v4.1; API Contract, Database Schema và Công nghệ v4.1; các quyết định phạm vi và BR đã duyệt. Không yêu cầu file quyết định D00 riêng. Sprint Plan v4.0 là bản lịch sử, tạm hoãn cập nhật; Roadmap Dxx trong Backlog v4.1 là nguồn thứ tự triển khai hiện hành.

Không thay đổi nghiệp vụ đã duyệt; không triển khai D15A/xác minh NTD và không cập nhật Sprint Plan.

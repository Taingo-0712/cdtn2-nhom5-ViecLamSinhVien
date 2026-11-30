# D00 — Ma trận API tham chiếu v4.1

Nguồn đích: API Contract v4.1 mục 4. Kiểm kê static route/import của old HEAD f80a11e và working tree Copy (bẩn, có file untracked). Không phải chứng nhận HTTP/AC. Repo v4.1 hiện chưa có API nghiệp vụ.

Old = checkout cũ; Copy = bản thử bổ sung. Có route chỉ nghĩa là tìm thấy khai báo và mount, chưa đảm bảo hợp đồng.

| API | Method/URL đích | Old | Copy | Xử lý trước sử dụng v4.1 |
|---|---|---|---|---|
| API-01 | POST /api/auth/register | Có route | Có route | Bổ sung hồ sơ NTD, địa bàn, ngành, logo theo v4.1; giữ đăng ký ADMIN bị cấm. |
| API-02 | POST /api/auth/login | Có route | Có route | Thêm account_status/token_version ở login và middleware; token cũ vô hiệu sau mở khóa. |
| API-03 | GET /api/student/profile | Có route | Có route | Giữ quyền chính chủ, bổ sung kiểm khóa. |
| API-04 | PATCH /api/student/profile | Có route | Có route | Kiểm khóa lại trong transaction, validation/DTO v4.1. |
| API-05 | GET /api/employer/profile | Có route | Có route | Mở rộng DTO hồ sơ thường, logo API-42, không xác minh NTD. |
| API-06 | PATCH /api/employer/profile | Có route | Có route | JSON/multipart theo hợp đồng, file rollback/commit, FK địa bàn/ngành. |
| API-07 | GET /api/job-categories | Chưa có | Có route | Lọc is_active; mã BIGINT dạng chuỗi. |
| API-08 | POST /api/jobs | Chưa có | Có route | ACTIVE + role DB, category active, địa bàn, lịch; RECRUITING/PENDING; lock đúng thứ tự. |
| API-09 | GET /api/jobs | Có route | Có route | Predicate công khai chung, lọc locations/keyword/ca, bỏ public status filter. |
| API-10 | GET /api/jobs/{job_id} | Có route | Có route | Ẩn tin chưa duyệt/chủ khóa; phân biệt quyền đọc lịch sử và quyền ứng tuyển. |
| API-11 | PATCH /api/jobs/{job_id} | Chưa có | Có route | BR46: bất kỳ đơn khóa toàn bộ sửa; reset PENDING/metadata, hợp nhất hai route PATCH. |
| API-12 | GET /api/employer/jobs | Có route | Có route | Giữ lọc status cho quản lý, bổ sung moderation/DTO, kiểm khóa. |
| API-13 | POST /api/jobs/{job_id}/applications | Chưa có | Có route | Predicate công khai, lock users→job→đơn; bù trừ file cả khi COMMIT thất bại. |
| API-14 | GET /api/student/applications | Chưa có | Có route | Quyền/DTO kết quả, job.status tách application.status; hồi quy vòng đời. |
| API-15 | GET /api/jobs/{job_id}/applications | Chưa có | Có route | Chính chủ tin, lịch ca/DTO; account_status kiểm server. |
| API-16 | GET /api/applications/{application_id} | Chưa có | Có route | Chủ đơn/chủ tin; không cấp Admin quyền CV/lịch riêng. |
| API-17 | GET /api/applications/{application_id}/cv | Chưa có | Có route | Giữ storage private/ownership; test khóa, missing file, rollback; không lộ key. |
| API-18 | PATCH /api/applications/{application_id}/status | Chưa có | Có route | Chặn SV LOCKED, recheck dưới lock; duyệt muộn/notification nguyên tử. |
| API-19 | PATCH /api/jobs/{job_id}/status | Chưa có | Có route | Rà mốc ngày hủy, trạng thái trước hủy/decided_at, notification nguyên tử. |
| API-20 | POST /api/applications/{application_id}/reviews | Chưa có | Có route | COMPLETED + APPROVED + đúng chiều, unique/race. |
| API-21 | GET /api/applications/{application_id}/reviews | Chưa có | Có route | Quyền hai bên; DTO không lộ riêng tư. |
| API-22 | GET /api/notifications | Chưa có | Có route | Giữ website-only, phân trang/quyền, idempotency notification. |
| API-23 | GET /api/admin/users | Chưa có | Có route | Thêm lọc account_status và DTO không token_version. |
| API-24 | GET /api/student/availability | Chưa có | Có route | Giữ lịch riêng, kiểm token_version/account_status. |
| API-25 | PUT /api/student/availability | Chưa có | Có route | Lock users trước profile, 0–21 khoảng; rollback/overlap. |
| API-26 | GET /api/student/job-recommendations | Chưa có | Có route | Predicate công khai, địa bàn, ANY/ALL và ca tương lai; không chặn ứng tuyển. |
| API-27 | GET /api/locations/provinces | Chưa có | Chưa có | Thêm đúng hợp đồng tại Dxx phụ trách; API-41 SHOULD, API-42 logo tùy chọn. |
| API-28 | GET /api/locations/wards | Chưa có | Chưa có | Thêm đúng hợp đồng tại Dxx phụ trách; API-41 SHOULD, API-42 logo tùy chọn. |
| API-29 | GET /api/business-industries | Chưa có | Chưa có | Thêm đúng hợp đồng tại Dxx phụ trách; API-41 SHOULD, API-42 logo tùy chọn. |
| API-30 (WON’T) | GET /api/admin/employers | Chưa có | Chưa có | WON’T: không triển khai, không tạo module/schema xác minh. |
| API-31 (WON’T) | GET /api/admin/employers/{user_id} | Chưa có | Chưa có | WON’T: không triển khai, không tạo module/schema xác minh. |
| API-32 (WON’T) | GET /api/employers/{user_id}/verification-document | Chưa có | Chưa có | WON’T: không triển khai, không tạo module/schema xác minh. |
| API-33 (WON’T) | PATCH /api/admin/employers/{user_id}/verification | Chưa có | Chưa có | WON’T: không triển khai, không tạo module/schema xác minh. |
| API-34 | GET /api/admin/jobs | Chưa có | Chưa có | Thêm đúng hợp đồng tại Dxx phụ trách; API-41 SHOULD, API-42 logo tùy chọn. |
| API-35 | GET /api/admin/jobs/{job_id} | Chưa có | Chưa có | Thêm đúng hợp đồng tại Dxx phụ trách; API-41 SHOULD, API-42 logo tùy chọn. |
| API-36 | PATCH /api/admin/jobs/{job_id}/moderation | Chưa có | Chưa có | Thêm đúng hợp đồng tại Dxx phụ trách; API-41 SHOULD, API-42 logo tùy chọn. |
| API-37 | PATCH /api/admin/users/{user_id}/status | Chưa có | Chưa có | Thêm đúng hợp đồng tại Dxx phụ trách; API-41 SHOULD, API-42 logo tùy chọn. |
| API-38 | GET /api/admin/job-categories | Chưa có | Chưa có | Thêm đúng hợp đồng tại Dxx phụ trách; API-41 SHOULD, API-42 logo tùy chọn. |
| API-39 | POST /api/admin/job-categories | Chưa có | Chưa có | Thêm đúng hợp đồng tại Dxx phụ trách; API-41 SHOULD, API-42 logo tùy chọn. |
| API-40 | PATCH /api/admin/job-categories/{category_id} | Chưa có | Chưa có | Thêm đúng hợp đồng tại Dxx phụ trách; API-41 SHOULD, API-42 logo tùy chọn. |
| API-41 | GET /api/admin/dashboard | Chưa có | Chưa có | Thêm đúng hợp đồng tại Dxx phụ trách; API-41 SHOULD, API-42 logo tùy chọn. |
| API-42 | GET /api/employers/{user_id}/logo | Chưa có | Chưa có | Thêm đúng hợp đồng tại Dxx phụ trách; API-41 SHOULD, API-42 logo tùy chọn. |

# D01 Checkpoint nền đã được duyệt commit

Ngày 24/11/2026. Người lập trình Tài; người nhận **CHƯA CHỈ ĐỊNH**. BASE_SHA `26cd647570b05300303fd2a527c75bea596e6727`, branch `main`. **Tài đã phê duyệt commit “D01: Hoàn thiện nền trang chủ và chi tiết tin tuyển dụng”.** Checkpoint là commit chứa bản báo cáo này, tra bằng `git log -1 --format=%H -- docs/planning/d01-checkpoint.md`; SHA đầy đủ và kết quả ZIP được ghi sau commit trong nhật ký local/báo cáo đóng gói bên ngoài repository để tránh tự tham chiếu SHA.

Tài đã yêu cầu tạo bốn ZIP D07C/D01 và ZIP tổng hợp có lịch sử Git sau khi kiểm thông tin nhạy cảm; đây là quyền đóng gói mới, thay hướng dẫn tạm hoãn ở các báo cáo trước. Không push/merge/D02. Bản sửa mới ngoài D01 tại `docs/planning/d00-kiem-ke.md` được giữ nguyên để Tài xử lý riêng, không stage/commit cùng D01; vì vậy working tree có thể còn đúng thay đổi đó sau commit. Archive checkpoint luôn lấy byte từ Git tree, không lấy bản D00 đang sửa.

Đã xây và kiểm thử nền HomePage hợp nhất/JobDetailPage, API-09/10 nội bộ và tái dùng địa bàn D07C. [Báo cáo và ranh giới AC](../testing/d01-trang-chu-chi-tiet-tin.md). Backend14/14, frontend build, Edge28 tương tác +10 responsive +27 hồi quy địa bàn PASS. Chưa nghiệm thu đầy đủ US08/US09/public hoặc xác thực/quyền lịch sử.

## Địa chỉ đang chạy để Tài xem

| Mục đích | Địa chỉ |
|---|---|
| Trang chủ có dữ liệu minh họa, nhãn vàng bản kiểm thử | http://localhost:5181/ |
| Chi tiết lịch WEEKLY, Chủ nhật qua đêm | http://localhost:5181/jobs/301 |
| Chi tiết ONE_TIME, ca cũ + tương lai | http://localhost:5181/jobs/302 |
| Tin legacy không lịch cấu trúc | http://localhost:5181/jobs/303 |
| Tin đóng tuyển vẫn đọc chi tiết | http://localhost:5181/jobs/309 |
| Ví dụ 404 | http://localhost:5181/jobs/999 |
| Runtime thật, API tin chưa mở | http://localhost:5180/ |
| Hồi quy địa bàn D07C trên DB đích thật | http://localhost:5180/dev/locations |

Hai bản dùng cùng source giao diện. Chỉ backend kiểm thử riêng mount API tin; bản thật không có công tắc bỏ kiểm duyệt. Địa bàn của bản thật đọc `student_jobs_nhom5_v4`, bản fixture dùng seed cùng phiên bản trong cluster riêng. Chọn địa bàn chưa lọc kết quả trong D01; UI có thông báo rõ. Chưa có đăng nhập hoặc gửi đơn. Các tiến trình D00 cũ cổng5173/8080 được giữ nguyên; chúng có thể chưa nạp backend D07C mới nên dùng đúng các URL trên cho D01.

## Chạy lại từ gốc repository bằng PowerShell

Môi trường hiện tại đã cài dependency theo lockfile. Giữ `.env` backend trỏ đúng DB đích `student_jobs_nhom5_v4`; không in secret hoặc dùng DB nguồn. Nếu thiếu dependency, dùng `npm ci` ở từng app.

Terminal1 dựng môi trường test riêng và chạy backend fixture:

```powershell
Set-Location .\backend
$env:NODE_ENV = 'test'
node tests/setupJobDatabase.cjs
node tests/serveJobPreview.cjs
```

Setup chỉ kết nối loopback port55437 với user test cố định. Nếu chưa có server, script tạo cluster PostgreSQL16 tạm và ghi đường dẫn trong `ai-context/d01/test-cluster.json`; nếu có server thì xác minh user/port/version. Chỉ dùng V001–V008 hiện có trong cluster riêng rồi tạo `d01_fixture`; không thay schema DB thật. Đã chạy nhánh tái dùng cluster hiện có, 0 migration mới/8 skipped; nhánh tạo cluster mới của script D01 chưa chạy lại trong lượt cuối. `PG_BIN` có thể chỉ đến thư mục bin PostgreSQL16 nếu khác mặc định Windows.

Terminal2 chạy frontend fixture:

```powershell
Set-Location .\frontend
$env:VITE_API_BASE_URL = 'http://localhost:8091'
npm run dev -- --mode test --host localhost --port 5181 --strictPort
```

Terminal3 chạy backend thật với API tin vẫn đóng:

```powershell
Set-Location .\backend
$env:PORT = '8090'
$env:CORS_ORIGIN = 'http://localhost:5180'
node --env-file-if-exists=.env src/server.js
```

Terminal4 chạy frontend thật:

```powershell
Set-Location .\frontend
$env:VITE_API_BASE_URL = 'http://localhost:8090'
npm run dev -- --host localhost --port 5180 --strictPort
```

Dùng Ctrl+C ở đúng terminal vừa mở để dừng service đó. TEMP fixture rollback khi backend test ngắt kết nối, không có dữ liệu cần xóa thủ công. Cluster test giữ hoạt động cho việc xem; chỉ dừng đúng cluster test đã xác minh sau khi không còn cần preview. Không dừng PostgreSQL thật/các server cũ không liên quan.

## Chạy kiểm thử

Sau bước setup DB test, ở gốc repo:

```powershell
npm test --prefix backend
npm run build --prefix frontend
```

Edge Playwright MCP chạy file `frontend/tests/job.playwright.js` cho tương tác. Chạy riêng `frontend/tests/job-responsive.playwright.js` để đo CSS viewport và lấy screenshot qua CDP. File responsive trả ảnh base64 để lưu đúng tên trong `docs/testing/`; không in base64 vào báo cáo. Nếu Edge có zoom native cũ, mở lại đúng profile MCP trước bài click; không dùng force click để che lệch tọa độ. Bài địa bàn D07C đã chạy lại với URL5180/8090 và bỏ riêng assertion nội dung trang nền D00 đã được thay theo D01. Mã gốc `frontend/tests/location.playwright.js` được giữ nguyên; các test API/DB D00/D07C vẫn nằm trong npm test.

## File thay đổi so BASE_SHA

<!-- D01_FILES_START -->
### ADD (38)

- `backend/src/controllers/jobController.js`
- `backend/src/repositories/jobRepository.js`
- `backend/src/routes/jobRoutes.js`
- `backend/src/services/jobService.js`
- `backend/src/services/jobVisibility.js`
- `backend/src/validators/jobQueryValidator.js`
- `backend/tests/helpers/jobFixture.js`
- `backend/tests/helpers/jobTestApp.js`
- `backend/tests/job.test.js`
- `backend/tests/serveJobPreview.cjs`
- `backend/tests/setupJobDatabase.cjs`
- `docs/planning/d01-checkpoint.md`
- `docs/testing/d01-browser-verification.json`
- `docs/testing/d01-command-results.json`
- `docs/testing/d01-d07c-desktop.png`
- `docs/testing/d01-d07c-mobile.png`
- `docs/testing/d01-detail-mobile.png`
- `docs/testing/d01-detail-onetime-desktop.png`
- `docs/testing/d01-detail-weekly-desktop.png`
- `docs/testing/d01-file-changes.json`
- `docs/testing/d01-final-verification.json`
- `docs/testing/d01-home-desktop.png`
- `docs/testing/d01-home-mobile.png`
- `docs/testing/d01-location-regression.json`
- `docs/testing/d01-responsive-verification.json`
- `docs/testing/d01-trang-chu-chi-tiet-tin.md`
- `frontend/public/favicon.svg`
- `frontend/src/api/jobApi.js`
- `frontend/src/api/jobSearchParams.js`
- `frontend/src/components/JobCard.jsx`
- `frontend/src/components/JobFilters.jsx`
- `frontend/src/components/JobLayout.jsx`
- `frontend/src/components/JobSchedule.jsx`
- `frontend/src/pages/jobs/HomePage.jsx`
- `frontend/src/pages/jobs/JobDetailPage.jsx`
- `frontend/src/styles/jobs.css`
- `frontend/tests/job-responsive.playwright.js`
- `frontend/tests/job.playwright.js`

### MODIFY (5)

- `backend/src/app.js`
- `backend/tests/foundation.test.js`
- `frontend/index.html`
- `frontend/src/api/httpClient.js`
- `frontend/src/App.jsx`

### DELETE (0)

Không có.
<!-- D01_FILES_END -->

`AGENTS.md` và `ai-context/` vẫn ignored, không trong danh sách commit. Không thay migration, dependency/lockfile, dữ liệu thật, storage hoặc đặc tả v4.1. Danh sách trên là diff đang chờ review, không phải manifest ZIP hay checkpoint đã commit.

## Cổng còn lại

Tài đã xem và phê duyệt commit riêng D01; chốt và đóng gói theo phạm vi được cấp. Chờ D02/D15 về JWT/quyền lịch sử/khóa; D03/D05 về hồ sơ/logo/địa bàn tin; D07A lịch; D15B kiểm duyệt; D07 lọc và public; D08 ứng tuyển; D12 vòng đời. Không tự triển khai các đợt sau trong D01.

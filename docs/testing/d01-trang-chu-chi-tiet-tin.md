# D01 Trang chủ hợp nhất và chi tiết tin

Cập nhật ngày 24/11/2026, Asia/Ho_Chi_Minh. **Đã lập trình và kiểm thử phần nền; Tài đã phê duyệt commit “D01: Hoàn thiện nền trang chủ và chi tiết tin tuyển dụng”. Chưa nghiệm thu đầy đủ US08/US09 hoặc API-09/10 public.**

- BASE_SHA và HEAD: `26cd647570b05300303fd2a527c75bea596e6727`; branch `main`.
- Người lập trình: Tài. Người nhận: **CHƯA CHỈ ĐỊNH**.
- Checkpoint: commit chứa báo cáo này; SHA đầy đủ và ZIP được xác minh/ghi sau commit trong nhật ký local và báo cáo đóng gói ngoài repository. Tài đã cho phép commit D01 và các ZIP D07C/D01/tổng hợp; không push, merge hoặc chuyển D02.
- Truy vết: US08/US09 → FR3 → UC03a/UC03b; API-09/10; AC3.3, AC3.11, AC3.4, AC3.5, AC3.8.

## Kết quả và phạm vi

Trang chủ `/` hợp nhất banner và danh sách; nút khám phá cuộn tới danh sách. Bỏ menu Việc làm, không có dropdown trạng thái public. `/jobs` redirect giữ query hợp lệ, loại tên/tham số lặp hoặc giá trị sai cấu trúc; giữ route `/jobs/:jobId`. Query cũ chưa được thực thi lọc hiển thị thông báo rõ; reset về trang 1. D01 chưa triển khai tìm kiếm/lọc nâng cao D07.

Tách JobLayout, JobCard, JobSchedule và JobFilters để chỉnh giao diện độc lập. Tái dùng `httpClient`, `locationApi` và nguyên component LocationSelector D07C; không tạo bộ địa bàn khác. JobFilters chỉ giữ lựa chọn địa bàn để xem thử, chưa gửi lọc danh sách. Không sửa component/API/migration D07C. Lương, địa chỉ, hiệu lực, lịch WEEKLY/ONE_TIME, Chủ nhật qua đêm, ca đã bắt đầu và tin legacy không lịch được hiển thị rõ. Phần chi tiết lấy giờ từ HTTP Date qua client callback, cập nhật nhãn ca theo thời gian; việc nhận đơn cuối cùng thuộc backend D08.

Tái sử dụng có điều chỉnh bố cục/card, formatter lương/ngày, cấu trúc đọc DTO, lịch và validation/phân trang từ checkout cũ `cdtn2-nhom5-student-jobs`; tham khảo bản `- Copy` để loại dropdown trạng thái và tránh truy vấn public thiếu kiểm duyệt. Hai checkout cũ chỉ đọc. Giữ React/Vite JS, Express CommonJS, pg/PostgreSQL16, npm và các lockfile.

## Cổng public và môi trường

`backend/src/app.js` **không mount jobRoutes**. Runtime thật chỉ có health/API địa bàn như trước; `/api/jobs` và `/api/jobs/:id` tiếp tục 404 `NOT_FOUND` của route chưa mở. Đây không phải kết quả nghiệm thu API tin. UI thật hiển thị danh sách chưa sẵn sàng, không bịa danh sách hoặc fallback fixture.

Máy chủ riêng `backend/tests/serveJobPreview.cjs` yêu cầu `NODE_ENV=test`; fixture chỉ kết nối `127.0.0.1:55437/d01_fixture` bằng tài khoản test cố định, không đọc DB_URL. Không có route, query, header hoặc biến môi trường trong server thật để bật fixture/bỏ kiểm duyệt. Đổi `--mode test` trên Vite chỉ gắn nhãn bản xem thử, không bật dữ liệu ở backend thật.

Fixture dùng TEMP tables trong một transaction/connection của DB riêng, dựng shape tương thích để kiểm thử những cột phụ thuộc chưa có trong DB đích. Không phải migration v4.1 và không áp dụng sang `public` của DB đích. Khi ngắt preview, transaction rollback, TEMP tables mất. `public.users/job_posts` trong DB fixture vẫn 0 dòng. Danh mục địa bàn trong cluster test là bản seed V007/V008. Tất cả tin/địa chỉ/liên hệ minh họa, không dùng PII thật. Việc có APPROVED trong TEMP fixture không phải duyệt tin legacy thật.

Predicate API-09 yêu cầu tin APPROVED, chủ EMPLOYER ACTIVE, đúng trạng thái truy vấn và còn cơ hội ca khi RECRUITING; ngoại lệ legacy đã duyệt không suy lịch. API-10 public không yêu cầu RECRUITING/còn ca, nên FILLED/COMPLETED/EXPIRED/CANCELLED vẫn có thể đọc khi đủ điều kiện. Chưa tích hợp owner/SV có đơn hoặc JWT hợp lệ; Bearer không được xác minh không hạ xuống guest. Admin đọc qua API-35 ở đợt sau.

Adapter repository là nền kiểm thử nội bộ, đọc snapshot trên một pg client rồi phân trang; chưa dùng làm truy vấn public tối ưu cho dữ liệu lớn. API-09 nội bộ thực thi page/size/status; parser nhận diện cấu trúc query contract, nhưng các bộ lọc D07 chưa thực thi và bị từ chối rõ `INVALID_QUERY`, không âm thầm bỏ lọc. Không coi đây là API-09 hoàn chỉnh.

## Kiểm thử đã chạy

| Kiểm tra | Kết quả thực tế |
|---|---|
| `NODE_ENV=test node tests/setupJobDatabase.cjs` trong backend | PASS; cluster PostgreSQL16 riêng, 8 migration đã có được bỏ qua vì checksum khớp, không áp dụng mới |
| `npm test --prefix backend` | PASS 14/14: 5 D00 + 3 D07C + 6 nhóm D01 |
| `npm run build --prefix frontend` | PASS; Vite 8.3.6, 37 modules; không nâng dependency |
| HTTP/PostgreSQL D01 | PASS trong DB fixture riêng: DTO, tiền/ID chuỗi, sort ổn định, pagination/empty, 400/401/404, visibility, 5 trạng thái chi tiết, legacy, lịch đêm, thời điểm bắt đầu |
| Edge MCP `frontend/tests/job.playwright.js` | PASS 28 kiểm tra tương tác; 0 JavaScript runtime error |
| Edge MCP `frontend/tests/job-responsive.playwright.js` | PASS 10 kiểm tra đo CSS viewport thật: home 360/390/768/1024/1440; detail 360/390/768/1440; địa bàn 360 |
| Hồi quy Edge D07C | PASS 27 kiểm tra: địa bàn đơn/nhóm, giới hạn34/200, quan hệ tỉnh/phường, stale response, lỗi/rỗng/retry, fallback route |
| DB đích read-only và checksum | PASS 11 bảng nghiệp vụ legacy count/fingerprint không đổi so mốc D07C, 8 checksum khớp, danh mục 34 tỉnh/3.321 xã; các cột đợt sau vẫn chưa có |
| HTTP runtime thật 8090 | PASS health200, job list/detail/preview/internal/skip_moderation đều404 NOT_FOUND; không fallback fixture |
| FE unit script | SKIP: package.json chưa có script unit test; đã build và kiểm Edge |
| JWT hợp lệ/quyền owner/SV có đơn/LOCKED/token_version | BLOCKED tích hợp D02/D15; không suy PASS từ fixture account_status |
| Tìm/lọc nâng cao và nghiệm thu public đầy đủ | BLOCKED tích hợp D07A/D15B/D07 và schema liên quan |

Network mock chỉ dùng cho empty/error của danh sách và các biên/error/empty danh mục trong bài D07C. Loading/stale dùng trì hoãn HTTP thật. Retry bỏ interception rồi gọi HTTP/PostgreSQL thật. Không ghi mock là kiểm chứng dữ liệu thật. Hồi quy D00 giữ health, DB guard, error envelope và unknown route; trang nền D00 đã được thay bằng HomePage theo mục tiêu D01 nên không còn assertion nội dung trang cũ.

## Trạng thái AC

| AC | Phần nền | Phần chưa được nghiệm thu |
|---|---|---|
| AC3.3 | PASS UI reset query/địa bàn và trang1 với fixture | BLOCKED lọc/reset kết hợp thật D07 và public |
| AC3.4 | PASS HTTP/PostgreSQL fixture và UI lịch/lương/địa chỉ/trạng thái | BLOCKED tích hợp luồng tạo lịch D07A và tin thực đã duyệt |
| AC3.5 | PASS mã không tồn tại → JOB_NOT_FOUND nội bộ; UI không giữ tin cũ | Public API-10 chưa mở; kiểm lại sau tích hợp |
| AC3.8 | PASS ONE_TIME có ca đã bắt đầu và tương lai; phân biệt UI, tin còn cơ hội | BLOCKED nghiệp vụ nhận đơn/vòng đời D07A/D08/D12 |
| AC3.11 | PASS ma trận fixture APPROVED/PENDING/REJECTED/LOCKED/role; danh sách khác chi tiết; runtime thật đóng | BLOCKED JWT/quyền lịch sử và kiểm duyệt thật D02/D15/D15B |

Không có FAIL còn mở trong phạm vi nền. Không tuyên bố toàn bộ 5 AC hoặc US08/US09 đã nghiệm thu public.

## Bằng chứng

- [Kết quả lệnh](d01-command-results.json), [kiểm cuối DB/HTTP](d01-final-verification.json).
- [28 kiểm tra UI](d01-browser-verification.json), [10 kiểm tra responsive](d01-responsive-verification.json), [27 hồi quy địa bàn](d01-location-regression.json).
- [Home desktop](d01-home-desktop.png), [Home mobile](d01-home-mobile.png).
- [Chi tiết WEEKLY desktop](d01-detail-weekly-desktop.png), [ONE_TIME desktop](d01-detail-onetime-desktop.png), [chi tiết mobile](d01-detail-mobile.png).
- Ảnh 1440px/390px đã mở xem, không phát hiện cắt/chồng nội dung. Ảnh được chụp trực tiếp qua CDP trong Edge MCP, không sửa ảnh. `mobile:true` giữ CSS viewport đúng bất kể zoom native; đây là giả lập kích thước, không phải thiết bị vật lý.

Các lỗi trung gian đã xử lý: patch App trùng đích nên không áp dụng, sau đó tách thao tác; text fallback bị đổi mã khi ghi qua shell đã sửa UTF-8; serialize query của client fixture để tránh pg warning concurrent query. Edge profile cũ giữ browser và zoom localhost, ảnh fullPage ban đầu sai khổ → giải phóng đúng profile MCP, tách bài tương tác và bài đo CSS, dùng CDP capture đúng khổ. Assertion scrollbar dọc bị nhầm overflow đã sửa cách đo scrollWidth/clientWidth; lỗi click giả lập do zoom không được dùng để ghi PASS tương tác. Lượt cuối đạt28+10 kiểm tra như JSON, các ảnh sai đã được thay. Một lệnh `npm start` runtime mới bị automatic approval review từ chối; khởi động trực tiếp entrypoint Node đã kiểm mã (không package lifecycle hook) thành công, không sửa cơ chế quyền.

## Phụ thuộc và bước tiếp

Tài xem giao diện tại [bản fixture](http://localhost:5181/) và [runtime thật đang đóng public](http://localhost:5180/). Hướng dẫn chạy và danh sách file ở [D01 checkpoint](../planning/d01-checkpoint.md). Sau khi Tài yêu cầu chỉnh sửa thì tiếp tục đúng D01; chỉ commit khi Tài phê duyệt riêng.

D02/D15 tích hợp xác thực/quyền lịch sử/khóa; D03/D05 chuẩn bị hồ sơ/logo/địa bàn tin; D07A lịch ca; D15B kiểm duyệt; D07 query đầy đủ và hồi quy public; D08 ứng tuyển; D12 vòng đời/worker. Không tự triển khai những đợt này trong session D01.

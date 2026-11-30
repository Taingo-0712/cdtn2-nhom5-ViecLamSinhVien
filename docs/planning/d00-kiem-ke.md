# D00 — Kết quả backup, restore và dựng nền v4.1

Cập nhật 2026-11-24 17:54:34, Asia/Ho_Chi_Minh. **CHƯA HOÀN THÀNH D00**: backup/restore, storage, bộ khung, kiểm DB/HTTP/build và sửa tài liệu đã thực hiện; kiểm giao diện trực tiếp đã PASS qua Playwright MCP edge-browser ngày 24/11/2026; còn chờ duyệt checkpoint. Chưa commit, push, merge, tạo ZIP hoàn thành hoặc chuyển D07C.

## Phạm vi và mốc thực tế

- Tài triển khai; người nhận dự kiến Phương, chưa bàn giao. D00 không cấp US/FR/UC/AC sản phẩm mới; không đổi hợp đồng nghiệp vụ/API/schema. Không triển khai API-27/28 hoặc Dxx sau.
- Repo: C:\HỌC ĐẠI HỌC\CDTN2\CDTN2_NHOM5_V4\cdtn2-nhom5-ViecLamSinhVien. Nhánh main, base và HEAD e8ade65ed57c6929846498c95510352cfb61ce05; origin/main local cùng SHA, không fetch lại. Các thay đổi local kiểm kê trước được kế thừa.
- Tài đã xác nhận restore/dựng nền và sửa ba điểm SRS trong lượt tiếp tục. Việc chờ xác nhận của báo cáo trước đã kết thúc; quyền commit vẫn chưa được cấp.
- AGENTS.md và ai-context/ được ignore, không tracked; .env/storage/node_modules/dist/DB dump bị loại khỏi danh sách chốt.

## Nguồn tham khảo được chọn

1. Old: C:\HỌC ĐẠI HỌC\CDTN2\CDTN2_NHOM 5\cdtn2-nhom5-student-jobs
2. Copy: C:\HỌC ĐẠI HỌC\CDTN2\CDTN2_NHOM 5\cdtn2-nhom5-student-jobs - Copy

Cả hai có HEAD f80a11e3efffb183bd3b174f466769b9e277a340; Copy chứa sửa/untracked nên không mặc định tốt hơn. Hash các file ứng viên không đổi sau thao tác này. Không chỉnh sửa file hai checkout; chỉ dừng Vite frontend Copy PID 10424 đã xác minh để giải phóng cổng 5173 theo cổng được yêu cầu. Không dừng worker/backend cũ hoặc tiến trình không liên quan.

Tái sử dụng từ old: package/lockfile hai app, V001–V005, engine migration, error handler, HTTP client. V006 lấy riêng từ Copy vì hash khớp schema_migrations nguồn. Engine được thêm guard DB đích và chế độ db:check READ ONLY. Không chép/mount auth/job/workflow/worker cũ. [Ma trận 42 mã API](d00-ma-tran-api.md) vẫn là khảo sát static, không nghiệm thu API sản phẩm.

## Backup và restore đã thực hiện

- Nguồn student_jobs_nhom5 chỉ SELECT/READ ONLY và pg_dump: BEGIN REPEATABLE READ READ ONLY, export snapshot để dump và số liệu cùng mốc. Không reset/ghi nguồn, không chạy seed/migration/worker trên nguồn.
- Đã kiểm đích không tồn tại trước dump và ngay trước CREATE DATABASE; tạo student_jobs_nhom5_v4 từ template0 đúng encoding/collation nguồn; restore --single-transaction --exit-on-error --no-owner --no-privileges. Không --clean/drop/overwrite.
- Backup thật: C:\HỌC ĐẠI HỌC\CDTN2\CDTN2_NHOM5_V4\CDTN2_DatabaseBackups\D00_20261124173736
- Dump: student_jobs_nhom5.dump, 40927 byte; SHA256 0f14a605d0cf4085f40b16a5f05c6d73a744552c587c98490b55d56f4b5322e4. pg_restore --list đã đọc; storage-cv/ và verification.json lưu riêng cùng thư mục. Không nằm trong Git/ZIP code.
- Đã đối chiếu 12 bảng (11 nghiệp vụ + schema_migrations): số dòng và SHA256 toàn bộ row JSON có sắp xếp, bao gồm ID/dữ liệu/lịch sử. Cột/default/nullable, 32 index, sáu migration (kể cả applied_at), tám sequence (last_value/is_called/tham số) khớp. Không gọi nextval để kiểm sequence.
- 67 constraint cùng tên/type/validated; FK/UNIQUE/PK khớp. Một số CHECK được PostgreSQL deparse khác cách ép varchar[] sang text[] sau restore. Đã xác minh chỉ khác biểu diễn cast mảng enum, canonical tương đương; raw mismatch được giữ trong evidence, không ALTER constraint hoặc đổi nghiệp vụ để che khác biệt.
- Đích kiểm lại READ ONLY: 15 FK không orphan; 0 quyết định trước applied_at, 0 tin/đơn sai role. Không áp dụng migration mở rộng v4.1 và không tự gán dữ liệu nghiệp vụ. Target vẫn sáu migration, không V007.
- Storage nguồn thực tế: C:\HỌC ĐẠI HỌC\CDTN2\CDTN2_NHOM 5\cdtn2-nhom5-student-jobs - Copy\backend\storage\cv. Copy một CV sang C:\HỌC ĐẠI HỌC\CDTN2\CDTN2_NHOM5_V4\cdtn2-nhom5-ViecLamSinhVien\storage\v4\cv; giữ nguồn, kiểm hash bản sao + backup và 1/1 tham chiếu DB đích tồn tại. Không đưa key/tên/nội dung CV vào log tracked.

| Bảng | Nguồn = đích |
|---|---:|
| application_selected_slots | 0 |
| applications | 1 |
| employer_profiles | 3 |
| job_categories | 3 |
| job_posts | 4 |
| job_time_slots | 2 |
| notifications | 1 |
| reviews | 0 |
| schema_migrations | 6 |
| student_availability_slots | 2 |
| student_profiles | 4 |
| users | 8 |

Bằng chứng: [restore](../testing/d00-restore-verification.json), [schema/FK/storage đích](../testing/d00-db-target.json), [kiểm nguồn trước restore](../testing/d00-db-source.json). Các query đối chiếu chỉ đọc; file secret chỉ được tạo trong backend/.env ignored.

## Bộ khung FE–BE hiện có

- Node 24.12.0/npm 11.6.2; React/DOM 19.3.1, Router 7.18.5, Vite 8.3.6/plugin 6.2.1; Express 5.3.0, pg 8.23.1, JWT 9.0.3, bcrypt 3.0.3, multer 2.5.0, cors 2.8.6. Giữ lockfile/baseline, không nâng công nghệ.
- Backend CommonJS: config chỉ chấp nhận DB student_jobs_nhom5_v4, timezone Asia/Ho_Chi_Minh; startup kiểm PostgreSQL thật; /health 200 khi DB sẵn sàng, 503 khi lỗi; 404/error envelope; shutdown pool. Không có route nghiệp vụ/worker cũ được mount.
- Frontend React/Vite: màn nền D00, trạng thái kết nối/loading/lỗi/thử lại, HTTP client dùng chung, Router, CSS responsive; không triển khai tìm việc/auth/địa bàn.
- Backend http://localhost:8080 và frontend http://localhost:5173 đang chạy qua npm scripts. Listener v4 ở ::1; môi trường còn listener khác trên 8080, không tự dừng. Kiểm HTTP v4 phân biệt bằng database=connected và DB guard. Không suy rằng URL 127.0.0.1 thuộc cùng tiến trình.
- .env.example không secret; .env local trỏ DB đích và APP_STORAGE_DIR=../storage/v4. CV dưới storage/v4/cv. Backend/FE start bằng npm scripts với cwd tương ứng.

## Kiểm thử và tài liệu

| Lệnh/kiểm tra | Thực tế |
|---|---|
| npm ci --prefix backend | PASS: 104 packages installed; exact baseline lockfile |
| npm ci --prefix frontend | PASS: 23 packages installed; exact baseline lockfile |
| npm ls --depth=0 --prefix backend; frontend | PASS: No missing or invalid dependencies; no version upgrade |
| npm test --prefix backend | PASS: 5 tests: config guard, migration source guard (mock), 503 health (mock), 404 business routes, real PostgreSQL/checksums/timezone/HTTP health |
| npm run db:check --prefix backend | PASS: 6/6 checksum match; READ ONLY; no migration applied |
| npm run build --prefix frontend | PASS: Vite 8.3.6; 24 modules; production build |
| npm start backend; npm run dev frontend | PASS: localhost:8080 and localhost:5173 running |
| node ai-context/d00-live-connection.cjs | PASS: Actual Vite-transformed frontend httpClient -> real backend /health -> target PostgreSQL; HTTP 200, CORS; not a browser test |
| Direct browser visual test | PASS: Playwright MCP edge-browser; desktop1280/mobile360, loading/error giả lập/retry200, route không tồn tại/quay lại; console bình thường 0 lỗi/0 warning. |
| Frontend unit tests | SKIP: No test script in baseline package; build and live client verified |
| pg_dump snapshot + pg_restore single transaction | PASS: Target absent checked twice; 12 table fingerprints/IDs/history/indexes/8 sequence states match; CHECK arrays deparse differently but exact canonical equivalence verified |
| Target FK/storage checks READ ONLY | PASS: 15 FKs, zero orphans; copied CV 1/1 exists and hashes match |
| render_docx.py SRS and context | PASS: 23 SRS pages; only pages 1/15/18 changed. Context 29 pages. Contact sheets reviewed; affected pages inspected full size; namespace-preserving patch. |
| Backup script runtime (previous D00 phase) | PASS: 14 fixture checks including Unicode paths/extraction/hash; script unchanged this phase |
| D00 checkpoint and two project ZIPs | SKIP: No commit authorization; browser gate now passed via Playwright MCP. Fixture ZIPs are not project handoff. |

Npm test hiện có 5 test nền, không phải 113 AC MUST. Test giả lập được ghi rõ; test PostgreSQL, health HTTP, CORS và frontend HTTP client dùng thật. Frontend client được thực thi từ module Vite trong Node ESM, không phải test trình duyệt/DOM. Lượt trước browser bridge không khả dụng và native Edge bị từ chối quyền. Sau khi Tài cập nhật Playwright MCP edge-browser, đã kết nối và kiểm trực tiếp đạt; không vượt chặn quyền cũ.

Đã sửa đúng SRS BR7 (bốn nhóm, bỏ verification_status), BR47 (token_version bắt buộc/tăng khi khóa/giữ khi mở) và đoạn Nguồn (bỏ file quyết định D00 đã bỏ; Sprint Plan v4.0 lịch sử). [Markdown ba hiệu chỉnh](../srs-v4.1-hieu-chinh-d00.md) khớp nội dung Word, không phải bản SRS đầy đủ thay thế. Word SRS 23 trang; chỉ trang 1/15/18 đổi pixel. Đã xem contact sheets và ảnh full-size các trang sửa; không thấy cắt/chồng nội dung. Word/Markdown Bối cảnh local đồng bộ hai tên ZIP D03, render 29 trang. Không sửa API/Schema/Công nghệ hoặc Word tương ứng vì không đổi nội dung chúng; không cập nhật Sprint Plan.

Lỗi đã gặp và xử lý: hai lần pg_dump không mở được đường dẫn có dấu → dùng cwd Unicode + tên file tương đối; chưa tạo DB ở hai lần lỗi. So constraint raw mismatch → xác minh cast tương đương, không restore đè. Helper sửa migrate.js ban đầu cắt sai do CRLF → khôi phục từ old, sửa helper, test lại 5 PASS. Renderer lần đầu đã tạo PNG nhưng lỗi in đường dẫn cp1252 → chạy lại PYTHONUTF8=1 thành công. Cổng 5173 bận → kiểm PID, dừng đúng Vite frontend Copy, không sửa checkout. Các lỗi trung gian không được ghi PASS trước khi test lại.

## Danh sách file và checkpoint

ADD: 42 file; MODIFY: 2 file; DELETE: 0. Danh sách từng file, lệnh chạy lại và trình tự chốt ở [d00-checkpoint.md](d00-checkpoint.md). Script backup local đã kiểm 14 case ở giai đoạn trước, không thay đổi trong lần restore/dựng nền này.

Còn mở: Tài xem diff và cho phép commit. Kiểm giao diện Playwright MCP đã PASS; sau khi duyệt và không có blocker mới: chốt commit tiếng Việt “D00: Sao lưu dữ liệu và dựng nền dự án v4.1”; sau commit sạch mới chạy script hai ZIP với BaseSha e8ade65ed57c6929846498c95510352cfb61ce05, kiểm manifest/hash/giải nén, không đưa DB/storage/local hướng dẫn vào ZIP. Không tự push/merge hoặc chuyển D07C. Hiện chưa có checkpoint mới hoặc hai ZIP hoàn thành dự án.
Tiếp tục và chốt D00 trong session hiện tại.

Tôi xác nhận riêng D00 không cần tạo FullBackup và ChangedFiles, không cần bàn giao ZIP cho thành viên. Từ D07C trở đi vẫn áp dụng quy trình hai ZIP theo AGENTS.md.

Hãy thực hiện:

1. Rà soát toàn bộ điều kiện nghiệm thu D00 dựa trên kết quả và bằng chứng hiện có.
2. Không đọc lại tài liệu hoặc chạy lại các kiểm thử đã PASS nếu không có thay đổi liên quan.
3. Kiểm chứng database đích, migration, checksum, backend test, frontend build và kết quả kiểm thử trình duyệt.
4. Rà soát Git diff, bảo đảm không commit secret, dữ liệu cá nhân, AGENTS.md và ai-context/.
5. Nếu đủ điều kiện, tôi cho phép commit với nội dung: "D00: Hoàn thiện kiểm kê và chốt nền triển khai".
6. Ghi nhận ngoại lệ không tạo hai ZIP cho D00 trong AGENTS.md và tiến độ local. Không bỏ quy định backup cho các đợt sau.
7. Cập nhật báo cáo D00, BASE_SHA, checkpoint SHA, danh sách file thay đổi, kết quả test và blocker còn lại.
8. Nếu chưa đủ điều kiện nghiệm thu thì báo BLOCKED, không tạo commit hoàn thành.

Không tạo ZIP D00. Không tự push, merge hoặc chuyển sang D07C.

Kết thúc bằng báo cáo ngắn gọn và đề xuất bước tiếp theo.

## Bổ sung kiểm trình duyệt Playwright MCP ngày 24/11/2026

Đã khởi động lại FE/BE D00 vì lượt đầu localhost:5173 chưa chạy. MCP kết nối thành công, các lệnh được thực hiện mà không bị từ chối quyền. Kiểm desktop 1280×800 và mobile 360×800 không tràn ngang; đã xem ảnh. Màn loading/lỗi/nút Thử lại kiểm bằng interception HTTP503 riêng trong trình duyệt; sau bỏ interception, retry nhận health200 thực và kết nối DB. Route lạ hiển thị đúng và link quay lại hoạt động. Console normal cuối 0 lỗi/0 warning; lỗi resource503 ở ca giả lập là expected. ERR_ABORTED ban đầu do cleanup StrictMode, request sau trả200. Không sửa DB/code ứng dụng. [Bằng chứng](../testing/d00-browser-verification.json), [desktop](../testing/d00-ui-desktop.png), [mobile](../testing/d00-ui-mobile.png). Chưa commit/ZIP hoặc chuyển D07C.

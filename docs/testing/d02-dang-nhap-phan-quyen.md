# D02 — Bằng chứng đăng nhập, JWT, phân quyền và điều hướng

Ngày kiểm thử: 25/11/2026, Asia/Ho_Chi_Minh. Người lập trình: Tài. Branch `main`; BASE_SHA/HEAD trước sửa `61d153a6a382f72004a46a34204c1fa75d8282cc`. **Phần nền D02 đã lập trình và kiểm thử; Tài đã cho phép commit khi đủ điều kiện.** Checkpoint là commit chứa báo cáo này; SHA thật được ghi vào tiến độ local sau commit, không nhúng SHA tự tham chiếu vào báo cáo.

US03–US05 / FR1 / UC01b / API-02. Chuẩn đối chiếu: AGENTS local, Bối cảnh D02 v4.1, API Contract v4.1 mục 2/3.1/4.2, Schema v4.1 users/quyền/migration, Công nghệ v4.1; SRS v2.1 phạm vi v4.1 và các hàng tương ứng của Backlog v4.1, sheet Roadmap Dxx/AC chi tiết. D00/D07C/D01 kiểm lại bằng Git thật: `2aaa84e` → `26cd647` → `61d153a`; D01 là nền, chưa mở jobRoutes public. File D00 bẩn từ trước được giữ ngoài D02.

## Môi trường và dữ liệu

Node 24.12.0, npm 11.6.2; package thực khớp lockfile, không nâng dependency. PostgreSQL 16.15, timezone Asia/Ho_Chi_Minh. DB đích thật `student_jobs_nhom5_v4:5432`; cluster kiểm thử riêng `127.0.0.1:55437`, d02_fixture và TEMP tables của d01_fixture. Auth fixture có STUDENT/EMPLOYER/ADMIN ID chuỗi 92001/92002/92003, email miền `.invalid`, bcrypt hash từ password thử; không dùng mật khẩu/PII thật.

HTTP production-runtime kiểm ở 8082 dùng DB đích; browser fixture ở 5182/8092 dùng DB riêng. Không kết nối hoặc ghi DB nguồn trong các lệnh D02. Không sửa storage/CV/logo. Cấu hình JWT secret local riêng đã tạo, không in secret; `.env.example` chỉ placeholder. Login thành công của ba role dùng fixture, không đoán/đổi mật khẩu tài khoản thật.

## Kết quả thực tế

| Kiểm tra / lệnh | Expected và actual | Kết quả |
|---|---|---|
| `NODE_ENV=test node tests/setupJobDatabase.cjs`, `setupAuthDatabase.cjs` | Cluster sạch áp dụng đủ V001–V009; tạo fixture riêng đúng danh tính | PASS |
| V009 trên schema sạch và dữ liệu legacy giả lập | Giữ ID/email/hash/role/created_at; mặc định ACTIVE/version0; metadata/FK/check/rollback đúng | PASS |
| Backup trước V009 trên DB đích | Dump custom tồn tại 75.165 byte, SHA256 trong JSON, `pg_restore --list` đọc được users; không tuyên bố đã restore dump này | PASS archive validation |
| Áp dụng V009 và chạy lại engine | Chỉ áp dụng V009, 8 checksum cũ giữ nguyên; rerun bỏ qua cả 9; 8/8 users ACTIVE/version0/metadata null | PASS |
| Đối chiếu13 bảng trước/sau | Count và digest tất cả cột cũ không đổi, gồm dữ liệu tuyển dụng/hồ sơ/đơn và danh mục địa bàn | PASS |
| `npm test` tại backend | 24/24 nhóm PASS: 8 auth, 2 utility FE chạy Node, 14 hồi quy D00/D07C/D01 | PASS |
| API-02 HTTP/PostgreSQL thật | Login 3 role 200; DTO đúng 5 field user, không hash/version; JWT sub/role/iat/exp/token_version, thời hạn 3600; Cache-Control no-store | PASS |
| Credentials/validation | Email trim/lower, password không trim; email không có/sai mật khẩu cùng 401; thiếu/sai field 400, field lạ/role 400, JSON 400, media 415, query lạ 400; Admin register vẫn 404 | PASS |
| Middleware thật + route probe chỉ trong test | Thiếu token 401 AUTH_REQUIRED; chữ ký/thuật toán/hạn/claims/version/ID sai 401 INVALID_TOKEN; sai role 403 ROLE_FORBIDDEN; DBrole đổi vô hiệu token | PASS |
| Khóa/mở SQL fixture | LOCKED login/API 403, sai password vẫn 401; sau mở token trước khóa 401; login mới version 1 dùng được | PASS nền BR47 |
| Transaction/đồng thời fixture | Cùng client, rollback phục hồi version; writer chờ khóa user và kiểm version mới sau commit | PASS |
| `npm run build` tại frontend | Vite 8.3.6 build 45 modules, bundle production thành công | PASS |
| Edge main suite | 37 check: login 3 role, hard reload, logout, sai role, return-to, exact tin/re-fetch, không POST đơn, session 401/403, responsive 360/390/768/1440, zero JS runtime errors | PASS |
| Edge UI bổ sung | 8 check: tương phản nút, khoảng trắng mobile, pending/chống submit lặp, lỗi retry, ROLE_FORBIDDEN giữ session, tự hết hạn | PASS |
| Xem ảnh desktop/mobile | Đã mở xem ảnh cuối; không tràn, input/nút/nhãn rõ, nút Hiện và Đăng xuất có tương phản | PASS |
| HTTP runtime DB đích | health 200; login validation 400/credentials 401/query lạ 400/no-store; jobs/register/admin và test-only probes 404 | PASS 9 check |
| FE unit script trong package.json | Chưa có script FE riêng;2 utility test qua backend node:test và45 browser check được ghi riêng | SKIP script FE |
| API-37 D15, đăng ký D03, nộp CV D08 và tích hợp D16 | Các đợt này chưa triển khai; cần hồi quy sau | DEFERRED, không chặn checkpoint nền D02 |
| Checkpoint D02 | Tài đã cho phép commit; kiểm lại 35 hash file code/test/cấu hình khớp bằng chứng PASS, index rỗng, D00 giữ riêng; không chạy lại test không đổi code | READY |
| FullBackup, ChangedFiles, bàn giao | Tài yêu cầu chưa tạo ZIP; không dùng thiếu ZIP làm blocker checkpoint; người nhận CHƯA CHỈ ĐỊNH | DEFERRED |

## Truy vết nghiệm thu

| AC | Phạm vi đã kiểm | Phần cần hồi quy |
|---|---|---|
| AC1.3 | Sai thông tin không cấp token/session; HTTP và browser thật | Hồi quy tích hợp khi đổi auth |
| AC1.4 | Không nhận role ở login, không mount đăng ký Admin | API-01 đăng ký D03 |
| AC1.5 | Ba role từ DB, định tuyến đúng; guard BE không chỉ ẩn menu | D15 khóa/mở bằng API-37 |
| AC1.7 | Guest link → login SV → đúng tin → API-10/ca được tải lại; sai role về màn tương ứng; không tự nộp | Đăng ký SV D03, form/CV D08, public eligibility/tin đổi trạng thái thật D07A/D15B/D07/D16 |

## Phân biệt fixture, mock và các lỗi đã sửa

Thành công login/JWT/role, khóa/mở bằng SQL, transaction và concurrency dùng PostgreSQL/HTTP thật trong DB riêng. Những endpoint `/__d02/*` chỉ tồn tại ở helper test, không đăng ký trong production. Test D01 vẫn dùng TEMP jobs có trạng thái minh họa; không duyệt legacy thật. Phần optional JWT của jobRoutes xác minh token nếu cấu hình, giữ nguyên predicate public; chưa triển khai quyền lịch sử/chủ tin/Admin của đợt sau.

Browser mô phỏng HTTP 404 sau login để kiểm tin hết công khai, HTTP 403 ACCOUNT_LOCKED để kiểm xóa session và HTTP 503 để kiểm retry/pending. Các ca này đánh dấu NETWORK_MOCK trong JSON, không thay nghiệm thu nghiệp vụ phía server. Hai ca hết hạn client sửa claim fixture để kiểm reload/timer; token đã sửa không dùng cấp quyền server. Kiểm chữ ký sai 401 và ROLE_FORBIDDEN 403 dùng server/DB thật.

Các lần lệnh trong sandbox bị EACCES được chạy lại sau cấp quyền, không coi là FAIL nghiệp vụ. Lần đầu test token thiếu exp thất bại ở cách tạo fixture do jsonwebtoken từ chối exp undefined; đã tạo token không có claim đúng cách, chạy lại PASS. Browser đầu thất bại vì CORS của createApp trong fixture ghi đè origin 5182; đã cho factory nhận corsOrigin, production mặc định không đổi, chạy lại PASS. Xem ảnh phát hiện màu nút Hiện bị CSS chung ghi đè và khoảng trắng tiêu đề mobile; đã sửa specificity/space, kiểm lại 8 check và xem ảnh mới. FAIL hiện tại: **0**; blocker kỹ thuật nền D02: **không**. Tài đã cấp quyền commit; bàn giao chưa thực hiện.

## Bằng chứng và chạy lại

- [Lệnh cuối và output](d02-command-results.json), [DB/schema/checksum/preservation](d02-database-verification.json), [runtime](d02-runtime-verification.json), [rà cuối](d02-final-verification.json).
- [Browser 37 check](d02-browser-verification.json), [UI 8 check](d02-ui-verification.json), [desktop](d02-login-desktop.png), [mobile](d02-login-mobile.png).
- [Danh sách ADD/MODIFY/DELETE](d02-file-changes.json), [hướng dẫn bàn giao/cấu hình/test](../planning/d02-ban-giao.md).

Dump và audit có dữ liệu riêng chỉ nằm trong ai-context/d02 bị ignore; không đưa vào commit/ZIP. Không stage AGENTS/ai-context, `.env`, node_modules/dist hoặc bản sửa D00. Sau commit chỉ cập nhật SHA thật và đối chiếu trong tiến độ local. Không push/merge, không tạo ZIP dự án, không thực hiện D03.

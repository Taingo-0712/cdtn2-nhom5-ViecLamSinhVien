# D02 — Đăng nhập, JWT, phân quyền và điều hướng

Tài triển khai trên nhánh `main`, BASE_SHA `61d153a6a382f72004a46a34204c1fa75d8282cc`. Người nhận: **CHƯA CHỈ ĐỊNH** (Bối cảnh ghi Khang dự kiến, chưa xác nhận bàn giao). Chỉ D02; không triển khai D03/D15 hoặc mở API public của D01.

Phạm vi: US03–US05, FR1, UC01b, AC1.3/AC1.5 và phần D02 của AC1.4/AC1.7; API-02 `POST /api/auth/login`; bảng `users`, migration V009. Đã tra SRS v2.1/phạm vi v4.1 và các hàng US03–05, AC1.3/1.4/1.5/1.7, D02 trong Backlog v4.1. AC1.4 đăng ký phải hồi quy ở D03; AC1.7 luồng đăng ký/nộp CV phải hồi quy D03/D08/D16.

## Kết quả và checkpoint

DB/BE/FE và kiểm thử nền D02 đạt; Tài đã cho phép commit `D02: Hoàn thiện đăng nhập JWT và phân quyền` nếu đủ điều kiện. Kiểm trước checkpoint xác nhận mã nguồn vẫn đúng hash đã PASS, không còn blocker kỹ thuật. Checkpoint là commit chứa tài liệu này; tra SHA thật bằng `git log -1 --format=%H -- docs/planning/d02-ban-giao.md`. SHA được ghi vào tiến độ local sau commit để tránh tự tham chiếu. Xem [báo cáo kiểm thử](../testing/d02-dang-nhap-phan-quyen.md) và [danh sách file](../testing/d02-file-changes.json).

Không stage/commit `docs/planning/d00-kiem-ke.md`: bản sửa local có từ trước D02, SHA256 `311922b09c963e2388deac193d88140cb90edffd8b372627387fac57c2cf8665`, giữ nguyên. Không reset/stash/chuyển nhánh hoặc dùng file này để đóng gói checkpoint.

FullBackup/ChangedFiles: **CHƯA TẠO theo yêu cầu mới nhất của Tài**. Nếu được yêu cầu sau này, dùng đúng BASE_SHA→checkpoint D02. Workspace còn thay đổi D00 riêng; không vượt guard của script hoặc trộn D00. Có thể xuất đúng checkpoint qua checkout tạm sạch theo cơ chế đã kiểm ở D01, khi được phép. Không push/merge.

## Cấu hình và chạy lại

Giữ Node 24.12.0/npm 11.6.2, React/Vite JavaScript, Express CommonJS/pg và PostgreSQL 16. Không đổi dependency/lockfile. Backend chỉ kết nối `student_jobs_nhom5_v4`; không sửa DB nguồn `student_jobs_nhom5`.

1. Đối chiếu Git SHA, local changes và các file ADD/MODIFY/DELETE trước khi chép. Đặt đúng đường dẫn; không chép `.env`, dump, storage, AGENTS hoặc ai-context của máy khác.
2. Tại `backend`, cấu hình `.env` theo `.env.example`. `JWT_SECRET` là bí mật riêng tối thiểu 32 byte, giữ ổn định qua lần khởi động; tạo ngẫu nhiên bằng trình quản lý bí mật/lệnh local, không đưa vào Git. Backend từ chối khởi động nếu thiếu/yếu. DB_URL phải trỏ đúng đích v4. Backend local máy Tài đã có secret riêng, không ghi giá trị vào bằng chứng.
3. Sao lưu DB đích theo quy trình local, chạy `npm run db:migrate`, rồi `npm run db:check`. V009 bổ sung users.account_status/token_version/metadata; V001–V008 giữ nguyên. Không chạy migration trên DB nguồn. Khi rollout, dùng đồng bộ code và schema mới; token legacy thiếu token_version phải đăng nhập lại.
4. Chạy `npm test` tại backend và `npm run build` tại frontend. Bộ backend gồm test thật với DB đích và cluster fixture riêng; cần chuẩn bị fixture trước như phần dưới. Không xem build/health là nghiệm thu nghiệp vụ.
5. Chạy backend `npm start` và frontend `npm run dev` với CORS/VITE_API_BASE_URL cùng cấu hình (mặc định 8080/5173). Tài khoản Admin hiện có được giữ nguyên; không tạo Admin/mật khẩu mới hoặc thay mật khẩu dữ liệu demo.

## Môi trường kiểm thử riêng

Trong PowerShell tại `backend`:

```powershell
$env:NODE_ENV='test'
node tests/setupJobDatabase.cjs
node tests/setupAuthDatabase.cjs
npm test
node tests/serveAuthPreview.cjs
```

Script ghim cluster PostgreSQL 16 riêng `127.0.0.1:55437`, user fixture `d07c_test_admin`; không lấy DB_URL để tạo fixture. Nếu cổng bị ứng dụng khác chiếm/sai danh tính thì dừng, không thay thế server. `setupJobDatabase.cjs` áp dụng V001–V009 lên DB đích cùng tên trong cluster **riêng**, tạo d01_fixture; `setupAuthDatabase.cjs` tạo d02_fixture. Script preview chỉ chạy khi NODE_ENV=test, không được import từ production server. Những tài khoản `*@d02.example.invalid` và password trong helper là dữ liệu kiểm thử công khai, chỉ nằm trong d02_fixture.

Ở PowerShell khác tại `frontend`:

```powershell
$env:VITE_API_BASE_URL='http://localhost:8092'
npm run dev -- --port 5182 --mode test
```

Chạy `frontend/tests/auth.playwright.js` và `auth-ui.playwright.js` bằng Edge Playwright MCP `browser_run_code_unsafe(filename)`. Test tạo tab riêng và chỉ tương tác tài khoản fixture. Main suite 37 check; UI bổ sung 8 check. Ca HTTP 404/403/503 được đánh dấu network mock; token hết hạn phía client dùng fixture; các ca login, JWT/role và re-fetch dùng HTTP/PostgreSQL thật. Hai ảnh desktop/mobile đã mở xem sau khi sửa tương phản nút mật khẩu và khoảng trắng tiêu đề.

## Quy tắc để các đợt sau tái sử dụng

- Middleware `requireAuth({db,secret})` kiểm HS256/hạn/claims, tải lại users; `requireRole(...roles)` dùng role đã kiểm. ID người dùng lấy từ `req.auth.user_id`, không lấy từ body. `req.authClaims` giữ claim cho service kiểm lại khi ghi; không đưa vào DTO.
- Trong transaction ghi, khóa users theo ID tăng rồi mới profile/category/job/application. Dùng `recheckAuthAfterLock(client, req.authClaims)` trên **cùng client trong transaction**, kiểm ownership tài nguyên trong service của đợt tương ứng. D02 không có API ghi tài nguyên bảo vệ nên chưa thể nghiệm thu ownership của các đợt sau.
- D15 dùng lại V009; khóa tăng token_version nguyên tử cùng metadata, mở giữ version, chỉ SV/NTD và actor Admin. V009 giữ ràng buộc metadata/FK; role actor và chuyển trạng thái là trách nhiệm service D15. Không tạo migration trùng. Nền thu hồi token đã test bằng SQL fixture thật, chưa phải nghiệm thu API-37.
- FE dùng AuthContext/RequireRole và httpClient chung; session trong bộ nhớ + sessionStorage theo tab, tự hết hạn/đăng xuất. FE không xác minh chữ ký để cấp quyền BE. Lỗi INVALID_TOKEN/AUTH_REQUIRED/ACCOUNT_LOCKED xóa đúng session của request, không xóa session mới do response cũ; ROLE_FORBIDDEN không đăng xuất.
- Return-to allowlist nội bộ theo role; sinh viên quay đúng `/jobs/:jobId`, re-fetch chi tiết/ca, không tự gửi CV. Home/ba màn tài khoản là các route được phép còn lại. Không đưa return_url vào API/token. Đăng ký thực hiện D03, ứng tuyển thực hiện D08, nghiệm thu public theo cổng D01/D07A/D15B/D07.

Sau commit D02, ghi checkpoint SHA và kết quả đối chiếu vào tiến độ local rồi kết thúc session; không chuyển D03. Việc bàn giao và PR/push/merge chưa thực hiện. Người nhận vẫn CHƯA CHỈ ĐỊNH.

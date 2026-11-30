# D07C — Danh mục địa bàn chuẩn

Ngày kiểm thử: 24/11/2026, máy Tài. Người nhận: CHƯA CHỈ ĐỊNH. Đã lập trình và kiểm thử phần D07C; Tài phê duyệt chốt checkpoint ngày 24/11/2026. Commit chứa báo cáo này là checkpoint D07C; SHA thực tế ghi trong tiến độ local sau commit. Theo điều chỉnh mới nhất, hoãn FullBackup/ChangedFiles đến sau D01, chỉ tạo khi được yêu cầu; không coi việc hoãn ZIP là blocker checkpoint. Không push/merge/chuyển D01.

Base/HEAD trước sửa: `2aaa84eb28aa549c967e5d7948cb2bbd478bf9a1`, nhánh `main`, cây làm việc sạch lúc bắt đầu. D00 đúng checkpoint local; `git ls-remote origin refs/heads/main` trả `e8ade65ed57c6929846498c95510352cfb61ce05`, chưa chứa D00. Không thay branch hoặc cập nhật remote.

## Phạm vi nghiệm thu

API-27/28 công khai, hai bảng danh mục, seed có nguồn/version, repository/service chung và LocationSelector dùng lại. Truy vết: US02/FR1/UC01a; US06/FR2,21,25/UC02a,16; US07/FR9,21,25/UC02b,16; US11/FR3/UC03d; US38/FR18/UC13b; BR43/50. Chỉ nghiệm thu phần danh mục/selector hỗ trợ các US này, không công nhận trọn US.

AC liên quan trong Bối cảnh/SRS: AC1.1/1.2/1.4/1.6/1.8; AC2.1–2.6; AC9.1–9.3; AC3.1–3.3/3.7/3.10–3.12; AC18.1–18.3; AC21.1–21.5; AC25.1–25.3. Phần tạo/sửa hồ sơ/tin, public filter và lịch/kiểm duyệt chưa thuộc nghiệm thu D07C. Đọc mục liên quan trực tiếp trong SRS Word và hàng D07C/US liên quan của Backlog, không đọc lại các Word trùng Markdown.

Nguồn seed: [Cục Thống kê, danh mục đến 24/11/2026](https://danhmuchanhchinh.nso.gov.vn/Default.aspx), tải bằng Edge Playwright MCP. Bản XLS gốc, JSON chuẩn hóa và [hồ sơ nguồn](../../backend/data/administrative-catalog-source.md) được lưu để đối chiếu. Nền 19/2025/QĐ-TTg hiệu lực 01/07/2025, có các cập nhật 2026 hiệu lực đến 20/09/2026 theo [bảng văn bản chính thức](https://danhmuchanhchinh.nso.gov.vn/NghiDinh.aspx). Version nội bộ `NSO-2026-11-24` định danh snapshot, không mạo nhận phiên bản văn bản chính thức.

## Môi trường và lệnh

Windows, Node 24.12.0, npm 11.6.2; PostgreSQL 16.15 thật. `npm ls --depth=0` cả hai app khớp package/lockfile, không đổi dependency. DB đích `student_jobs_nhom5_v4`, không kết nối ghi DB nguồn. Backend kiểm thử UI cổng 8087, frontend cổng 5177; CORS cấu hình tương ứng. Các process D00 tại cổng mặc định được giữ nguyên.

| Lệnh / công cụ | Expected | Actual |
| --- | --- | --- |
| `npm run db:check --prefix backend` trước sửa | V001–V006 đúng checksum | PASS, 6 migration. |
| `npm run db:migrate --prefix backend` lần đầu | Chỉ thêm V007/V008 | PASS, áp dụng 2, bỏ qua 6. |
| Cùng lệnh chạy lại | Không trùng seed/migration | PASS, áp dụng 0, bỏ qua 8. |
| `npm run db:check --prefix backend` sau sửa | 8 checksum đúng | PASS. |
| `node backend/scripts/build-location-seed.js --check` | Hash XLS, mã duy nhất, cha–con và SQL đúng JSON | PASS, 34 tỉnh/3.321 xã. |
| `npm test --prefix backend` | Test D07C và hồi quy nền | PASS 8/8, 0 FAIL/SKIP; 5 test nền và 3 test tích hợp D07C. |
| `npm run build --prefix frontend` | Build production | PASS; trang thử/component chưa tích hợp được tree-shake khỏi production. |
| Test unit FE | Theo package.json | SKIP: chưa có script; kiểm thử component bằng browser thật bên dưới. |
| Playwright MCP edge-browser: `frontend/tests/location.playwright.js` | UI + HTTP/DB thật, fixture ghi rõ | PASS 28 kiểm tra; JSON và hai ảnh minh chứng kèm theo. |
| PostgreSQL sạch riêng, port 55437 | Chạy V001–V008 từ đầu/rerun | PASS 8 áp dụng, sau đó 8 bỏ qua; process cluster đã dừng. |
| `pg_restore --single-transaction` trên cluster riêng | Restore dump sau D07C, bảo toàn lịch sử | PASS 3.321 xã và fingerprint 11 bảng nghiệp vụ cũ. |
| Kiểm cuối READ ONLY / Git | Không sửa legacy, SQL cũ, index trùng | PASS 11 bảng giữ nguyên số dòng/fingerprint; V001–V006 byte hash khớp base; 3 index danh mục, tất cả constraint validated, 0 orphan. |
| `git diff --check` | Không lỗi whitespace | PASS; cảnh báo CRLF của Git cho JS không phải lỗi diff. |

## Ca nghiệp vụ đã kiểm chứng

| Ca / truy vết | Kỳ vọng và thực tế |
| --- | --- |
| API-27, BR43 | 200 `{data:Province[]}`, đủ 34 đơn vị active, đúng field và source_version, sort theo `name,province_code` của PostgreSQL, không phân trang. PASS đối chiếu từng dòng với nguồn. |
| API-28, BR43 | 200 đúng ward_code/province_code/name/source_version; kiểm đủ 34 tỉnh, tổng 3.321 đơn vị, đúng cha và sort. `01`, `00004` giữ chuỗi. PASS. |
| Query không hợp lệ | Thiếu/rỗng/không tồn tại/quá 16 ký tự, lạ/lặp/bracket, injection, ký tự NUL/control và GET body → 400 INVALID_QUERY với details và trace_id, không lỗi 500. PASS HTTP thật. Trim theo quy ước chung. |
| DB24, FK ghép | Phường `00004` gán tỉnh `04` bị 23503; ward không có province bị CHECK 23514; cặp hợp lệ và NULL legacy được giữ. PASS với bảng consumer thử trong transaction; FK của hồ sơ/tin thực sẽ bổ sung D03/D05 theo roadmap. |
| DB24, chọn nhiều nhóm | Toàn tỉnh A + hai phường tỉnh B giữ đúng hai nhóm và URL JSON encoding. PASS UI. Chưa nghiệm thu truy vấn lọc tin API-09/26; tích hợp D07/D07B. |
| DB27 / BR50 | 11 bảng legacy không đổi số dòng/fingerprint; không thêm mã địa bàn vào legacy, không đoán từ city; không sửa vòng đời, đơn, lịch hay metadata. PASS. |
| Seed lặp / ngừng dùng | INSERT seed chạy lại không tăng số dòng hoặc bật lại is_active=false. Địa bàn ngừng dùng không được API trả để chọn mới; lịch sử vẫn JOIN đọc được; DELETE mã tham chiếu bị FK. PASS PostgreSQL/HTTP thật trong transaction rollback. |
| Selector đơn | Chọn tỉnh/phường, đổi tỉnh xóa ward ngay; phường bị khóa khi chưa có tỉnh/loading/error; response cũ không ghi đè tỉnh mới. PASS browser. |
| Selector nhóm | Thêm/sửa/xóa nhóm, chặn tỉnh trùng, không lưu nhóm phường chưa hoàn chỉnh, reset; chấp nhận 34 nhóm, 200 mã và chặn 201 trên tổng các nhóm. PASS; ca biên phường dùng network fixture ghi FIXTURE, không ghi DB. |
| Loading/empty/error/retry | Empty/error giả lập ở network của browser; retry phục hồi qua API thật. PASS; không ghi là lỗi PostgreSQL thật. |
| Hồi quy D00 | Guard DB nguồn/DB khác; checksum nền; health 503 che lỗi với probe mock; health/CORS 200 với DB thật; route các D sau vẫn 404; home và trang không tồn tại đúng; không JS runtime error. PASS. |
| Responsive | Desktop 1280px, mobile 390px không tràn ngang; ảnh đã mở kiểm trực quan. PASS. |

## Lỗi đã gặp và xử lý

- PDF ký số nền là ảnh scan, không có lớp text danh mục; đã xem trang phụ lục và dùng XLS xuất trực tiếp từ Cục Thống kê để đối chiếu đủ dữ liệu. Không dùng dữ liệu GitHub/fixture làm seed thật.
- Nguồn XLS có Unicode tổ hợp và xuống dòng; chuẩn hóa NFC/whitespace, ghi đủ 42 dòng trước/sau. Giữ nguyên chữ hoa/thường của tên nguồn.
- Lần thử dump bổ sung trước migration thất bại ở đường dẫn Unicode; chuỗi lệnh vẫn chạy migration. Không ghi nhận lần dump đó thành công. Backup D00 đã có được giữ nguyên; dump bổ sung thành công **sau** migration qua đường dẫn tạm ASCII, đổi tên `target-after-d07c.dump`, SHA256 kiểm lại và restore trên cluster riêng PASS. Không gọi đây là backup trước D07C. Không sửa DB nguồn hoặc storage.
- Browser test đầu tiên timeout vì label chứa cả select; đã tách label liên kết bằng htmlFor, chạy lại suite và PASS. Không bỏ assertion để che lỗi.
- Một lần shell từ chối cách truyền biến môi trường cho process thử; dùng file env local chứa riêng cổng/CORS và tham số `--env-file`, không đổi quyền hoặc ghi secret vào báo cáo.

## Bằng chứng và cổng còn mở

- `d07c-source-verification.json`: SHA256 XLS, số lượng, mã cha, chuẩn hóa và các phường cập nhật 2026.
- `d07c-browser-verification.json`: 28 check, phân biệt network mock.
- `d07c-clean-db-verification.json`: DB sạch, rerun, restore và lịch sử.
- `d07c-final-verification.json`: checksum/byte SQL cũ, dữ liệu legacy, index/constraint, dump và server thật.
- `d07c-ui-desktop.png`, `d07c-ui-mobile.png`: ảnh đã kiểm trực quan, chỉ dữ liệu địa bàn công khai.

Không còn blocker kỹ thuật trong phần D07C đã giao. Đăng ký/hồ sơ, tạo/sửa tin và lọc việc chưa có luồng để tích hợp, đúng điểm dừng D07C; kiểm tiếp ở D03/D04/D05/D06/D07. Không thêm endpoint hoặc đổi contract. Quyền commit đã được cấp; chỉ thị mới nhất tạm hoãn hai ZIP và chưa phân công người nhận. D00 trên local main chưa push; phương án đồng bộ đúng lịch sử cho người nhận sau khi được chỉ định ở hướng dẫn bàn giao, không tự push trong session này.

Rà soát trước checkpoint: tái sử dụng kết quả test đã chạy và bằng chứng JSON/ảnh; chỉ tài liệu bàn giao được cập nhật khi chốt, không sửa mã nguồn sau lượt test cuối. Không chạy lặp toàn bộ bộ test. Phân biệt các test mock như trong bảng, FE unit vẫn SKIP. Kiểm diff/nội dung nhạy cảm và hash là kiểm checkpoint bổ sung, không phải chạy lại nghiệp vụ.

## Danh sách file checkpoint

24 ADD / 4 MODIFY / 0 DELETE, ngoài cập nhật tiến độ local bị ignore. Đây là danh sách được rà soát trước checkpoint; diff BASE_SHA→checkpoint và manifest đóng gói sau này phải khớp danh sách này.

| Loại | File |
| --- | --- |
| MODIFY | `.gitignore` |
| MODIFY | `backend/src/app.js` |
| MODIFY | `backend/tests/foundation.test.js` |
| MODIFY | `frontend/src/App.jsx` |
| ADD | `backend/data/administrative-catalog-20261124.json` |
| ADD | `backend/data/administrative-catalog-source.md` |
| ADD | `backend/data/sources/nso-20261124.xls` |
| ADD | `backend/migrations/V007__create_administrative_catalogs.sql` |
| ADD | `backend/migrations/V008__seed_administrative_catalogs_20261124.sql` |
| ADD | `backend/scripts/build-location-seed.js` |
| ADD | `backend/src/controllers/locationController.js` |
| ADD | `backend/src/repositories/locationRepository.js` |
| ADD | `backend/src/routes/locationRoutes.js` |
| ADD | `backend/src/services/locationService.js` |
| ADD | `backend/tests/location.test.js` |
| ADD | `frontend/src/api/locationApi.js` |
| ADD | `frontend/src/components/LocationSelector.jsx` |
| ADD | `frontend/src/pages/dev/LocationPreviewPage.jsx` |
| ADD | `frontend/src/styles/location-selector.css` |
| ADD | `frontend/tests/location.playwright.js` |
| ADD | `docs/planning/d07c-ban-giao.md` |
| ADD | `docs/testing/d07c-danh-muc-dia-ban.md` |
| ADD | `docs/testing/d07c-source-verification.json` |
| ADD | `docs/testing/d07c-browser-verification.json` |
| ADD | `docs/testing/d07c-clean-db-verification.json` |
| ADD | `docs/testing/d07c-final-verification.json` |
| ADD | `docs/testing/d07c-ui-desktop.png` |
| ADD | `docs/testing/d07c-ui-mobile.png` |

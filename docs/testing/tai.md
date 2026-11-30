# D00 — Bằng chứng tại máy Tài

Cập nhật 2026-11-24 17:54:34 (Asia/Ho_Chi_Minh). main, base/HEAD e8ade65ed57c6929846498c95510352cfb61ce05; chưa commit. Không cấp AC sản phẩm mới. **ĐỦ ĐIỀU KIỆN NGHIỆM THU D00**; browser visual PASS, Tài đã cho phép commit. Hai ZIP được miễn riêng D00.

| Lệnh/kiểm tra | Expected → Actual | Kết quả |
|---|---|---|
| npm ci --prefix backend | 104 packages installed; exact baseline lockfile | PASS |
| npm ci --prefix frontend | 23 packages installed; exact baseline lockfile | PASS |
| npm ls --depth=0 --prefix backend; frontend | No missing or invalid dependencies; no version upgrade | PASS |
| npm test --prefix backend | 5 tests: config guard, migration source guard (mock), 503 health (mock), 404 business routes, real PostgreSQL/checksums/timezone/HTTP health | PASS |
| npm run db:check --prefix backend | 6/6 checksum match; READ ONLY; no migration applied | PASS |
| npm run build --prefix frontend | Vite 8.3.6; 24 modules; production build | PASS |
| npm start backend; npm run dev frontend | localhost:8080 and localhost:5173 running | PASS |
| node ai-context/d00-live-connection.cjs | Actual Vite-transformed frontend httpClient -> real backend /health -> target PostgreSQL; HTTP 200, CORS; not a browser test | PASS |
| Direct browser visual test | Playwright MCP edge-browser: 9 kiểm tra PASS; desktop/mobile/loading/mock503/retry200/route/console | PASS |
| Frontend unit tests | No test script in baseline package; build and live client verified | SKIP |
| pg_dump snapshot + pg_restore single transaction | Target absent checked twice; 12 table fingerprints/IDs/history/indexes/8 sequence states match; CHECK arrays deparse differently but exact canonical equivalence verified | PASS |
| Target FK/storage checks READ ONLY | 15 FKs, zero orphans; copied CV 1/1 exists and hashes match | PASS |
| render_docx.py SRS and context | 23 SRS pages; only pages 1/15/18 changed. Context 29 pages. Contact sheets reviewed; affected pages inspected full size; namespace-preserving patch. | PASS |
| Backup script runtime (previous D00 phase) | 14 fixture checks including Unicode paths/extraction/hash; script unchanged this phase | PASS |
| D00 FullBackup/ChangedFiles/bàn giao ZIP | Tài miễn riêng D00 ngày24/11/2026; từD07C vẫn bắt buộc2ZIP; DB/storage backup giữ nguyên | NOT_REQUIRED |

Backup/restore dùng PostgreSQL 16.15, nguồn trong READ ONLY/export snapshot; không SQL ghi/seed/migrate/worker nguồn. Đích không tồn tại trước CREATE, restore một transaction. 12 bảng có row count và fingerprint dữ liệu/ID khớp; 67 constraint tương đương, 32 index, 15 FK không orphan, 8 sequence đầy đủ trạng thái, 6/6 migration checksum/applied_at khớp. CV 1/1 khớp hash bản sao/storage backup và tham chiếu đích.

Raw constraint deparse có khác cách ép varchar[]→text[]; verifier chỉ chuẩn hóa đúng biểu thức cast tương đương. Không ALTER constraint hay sửa migration để làm test đạt. Raw false và semantic true cùng được lưu minh bạch.

Các FAIL trung gian đã khắc phục: pg_dump path Unicode hai lần trước CREATE; helper migrate.js lỗi CRLF; renderer lỗi stdout cp1252 sau khi tạo PNG; cổng 5173 bận. Sau sửa, test/build/check/render nêu trên đã chạy đạt. Browser từng BLOCKED ở lượt trước; lượt bổ sung đã kiểm trực tiếp bằng Playwright MCP và PASS, không dùng HTTP/Node để thay browser.

Kiểm SRS: đúng ba mục sửa; Word 23 trang, chỉ trang 1/15/18 đổi; các trang khác so pixel giống bản trước. Bối cảnh local Word/Markdown: hai mẫu ZIP D03 đồng bộ, render 29 trang. File render/backup DOCX gốc giữ local, không đưa Git. Không sửa Sprint Plan.

Nguồn code old và Copy chỉ đọc; kiểm lại hash ứng viên vẫn khớp kiểm kê trước. Chỉ dừng frontend Vite Copy để giải phóng 5173; không chỉnh sửa file repo cũ/Copy. Giữ stack/lockfile, không thêm dependency.

Bằng chứng: [DB nguồn](d00-db-source.json), [DB đích](d00-db-target.json), [restore](d00-restore-verification.json), [code ứng viên](d00-code-audit.json), [backup fixture](d00-backup-verification.json), [FE–BE–DB](d00-live-connection.json), [Word](d00-docx-verification.json), [check cuối](d00-final-checks.json). [Báo cáo](../planning/d00-kiem-ke.md) và [file/checkpoint](../planning/d00-checkpoint.md).

Các log tracked không chứa token/mật khẩu/email/CV key/tên/nội dung riêng. DB dump và storage thực chỉ ngoài Git/ignored. Kiểm browser trực tiếp đã PASS qua Playwright MCP edge-browser; chưa có E2E sản phẩm ở D00.


Kiểm tra cuối: node ai-context/d00-final-verify.cjs PASS (41 file = 39 ADD + 2 MODIFY; manifest đủ; 6 SQL hash đúng; HEAD không đổi; chưa stage). d00-verify-docx.py PASS: SRS chỉ 3 paragraph đổi, Bối cảnh chỉ 1 paragraph chứa 2 ZIP đổi; mọi ZIP part khác giữ nguyên. git diff --check PASS; Git chỉ cảnh báo chuyển LF sang CRLF ở README theo cấu hình máy.

Bổ sung 2026-11-24T11:15:02.279Z: MCP server kết nối thành công. 9 kiểm trình duyệt PASS, có ca503 giả lập được ghi rõ, không sửa backend/DB. Normal console0errors/0warnings. Xem [evidence](d00-browser-verification.json), [desktop](d00-ui-desktop.png), [mobile](d00-ui-mobile.png). Các ảnh đã mở kiểm trực quan. Chưa commit hoặc tạo ZIP hoàn thành.

Rà soát chốt 2026-11-24 18:26:04: không chạy lại test PASS khi không đổi code. Hash6SQL so historyđích và Git filter PASS; Wordhash so render PASS; dumpthật so SHA256 PASS; evidencebackend5/frontendbuild/browser9/backup14 đầy đủ. Blocker: không. Đã cho phép commit “D00: Hoàn thiện kiểm kê và chốt nền triển khai”; checkpoint là commit chứa báo cáo này, SHAthật lưu nhật ký local sau commit. Không tạo/bàn giao ZIPD00 theo ngoại lệ; D07C trở đi vẫn2ZIP.

Cấu hình Git mới: .gitattributes backend/migrations/*.sql -text bảo toàn byte/checksum khi checkout Windows, kể cả core.autocrlf=true. Có kiểm checkout-index vào TEMP cho6SQL, tách biệt test ứng dụng đãPASS.

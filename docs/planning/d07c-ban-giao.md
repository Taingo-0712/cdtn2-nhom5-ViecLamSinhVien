# D07C — Hướng dẫn bàn giao danh mục địa bàn

Tài lập trình; người nhận: CHƯA CHỈ ĐỊNH. Nhánh `main`, BASE_SHA `2aaa84eb28aa549c967e5d7948cb2bbd478bf9a1`. Tài đã phê duyệt commit `D07C: Hoàn thiện danh mục địa bàn` ngày 24/11/2026. Checkpoint là commit chứa tài liệu này; đọc SHA thực tế từ `git log -1` và tiến độ local. Theo điều chỉnh mới nhất được Tài duyệt, hoãn FullBackup/ChangedFiles đến sau D01, chỉ tạo khi được yêu cầu; không coi việc hoãn ZIP là blocker checkpoint. Phân công cho Phương/Khang sẽ quyết định sau.

Phạm vi: API-27/28; BR43/50; hỗ trợ US02/06/07/11/38 và FR1/2/3/9/18/21/25. DB thêm administrative_provinces/administrative_wards; không thay dữ liệu hồ sơ/tin cũ. Chi tiết AC và bằng chứng trong [báo cáo kiểm thử](../testing/d07c-danh-muc-dia-ban.md); nguồn/version/ngày hiệu lực trong [hồ sơ seed](../../backend/data/administrative-catalog-source.md).

## Kiểm và chạy

1. Kiểm local changes, đúng repo/nhánh và SHA của gói trước khi chép. Không chép `.env`, storage hoặc dump từ gói code. Không checkout/reset/clean để ép cây sạch.
2. Dùng Node/npm đúng engines; cấu hình DB đích `student_jobs_nhom5_v4`, không dùng `student_jobs_nhom5`. Khi nhận D07C, giữ nguyên V001–V006 và sao lưu DB/storage riêng trước rollout.
3. `node backend/scripts/build-location-seed.js --check`: kiểm seed với nguồn, không dùng `--write` để sửa V008 đã áp dụng.
4. `npm run db:migrate --prefix backend`: thêm V007/V008 hoặc bỏ qua khi đã có, kiểm checksum đầy đủ. `npm run db:check --prefix backend` phải PASS 8 migration.
5. `npm test --prefix backend` phải PASS 8 test; `npm run build --prefix frontend` phải build thành công. Không có unit test script FE ở checkpoint nền.
6. Chạy backend/frontend với `.env` riêng và CORS đúng origin. Kiểm `GET /api/locations/provinces`, `GET /api/locations/wards?province_code=01`; query thiếu/sai phải 400 INVALID_QUERY.
7. Trong Vite dev, mở `/dev/locations` để thử selector. Trang này được loại khỏi build production và không mở chức năng D01. Script `frontend/tests/location.playwright.js` dùng Playwright MCP edge-browser, mặc định origin thử 5177/8087 như evidence; điều chỉnh origin test nếu dùng cổng khác. Error/empty/limit fixture chỉ intercept network test, không sửa catalog DB.

## Tích hợp component ở các đợt sau

```jsx
<LocationSelector value={location} onChange={setLocation} required />
// location = { province_code: '', ward_code: '' }

<LocationSelector mode="multiple" value={locations} onChange={setLocations} />
// locations = [{ province_code: '01', ward_codes: [] }]
```

Chế độ đơn đổi tỉnh luôn phát ward_code rỗng. Form cha và API ghi phải kiểm đủ cặp active khi submit; `required` hỗ trợ trình duyệt, không thay validation server. Mã lưu cũ không còn trong danh mục được đánh dấu không khả dụng và không tự chuyển sang mã khác. Selector nhóm chỉ phát nhóm khi bấm Thêm/Cập nhật; `ward_codes=[]` là toàn tỉnh, không phải chưa chọn phường. Không flatten các nhóm thành hai mảng riêng. Khi gửi API-09/26: `params.set('locations', JSON.stringify(locations))`; mảng rỗng thì bỏ tham số. API-09/26 chưa triển khai trong D07C.

Theo roadmap schema, FK tỉnh và FK ghép thực trên employer_profiles/job_posts được thêm tại migration D03/D05; mã legacy vẫn NULL khi không có đối soát. D07C đã test FK ghép bằng consumer tạm, không tuyên bố đã tích hợp FK trên hai bảng nghiệp vụ đó.

## Checkpoint và ZIP

Chốt commit được phép sau khi kiểm diff, bằng chứng test và nội dung nhạy cảm. Ghi BASE_SHA, checkpoint SHA thật, ADD/MODIFY/DELETE và kết quả test vào tiến độ local. Không tạo ZIP trong session này. Khi được yêu cầu đóng gói sau này, dùng đúng khoảng BASE_SHA→checkpoint D07C, không lấy HEAD của D01 thay checkpoint D07C. Không tự push/merge.

## Đồng bộ nền D00 cho người nhận

Remote main đã kiểm ở `e8ade65ed57c6929846498c95510352cfb61ce05`; D00 `2aaa84eb28aa549c967e5d7948cb2bbd478bf9a1` chưa có trên GitHub ở thời điểm chuẩn bị checkpoint. **Không chép ChangedFiles D07C trực tiếp lên nền remote cũ.** FullBackup chứa đủ cây file nhưng không có `.git`, nên giải nén không tạo được đúng lịch sử hoặc commit D00/D07C.

Phương án đề xuất, chỉ thực hiện khi Tài cấp quyền push ở bước sau: công bố một nhánh bàn giao trỏ checkpoint D07C thật. Git sẽ chuyển cả commit cha D00 cùng các tổ tiên còn thiếu, không cần merge remote main trước. Ví dụ, thay CHECKPOINT_SHA_THAT bằng SHA checkpoint đã ghi local:

```powershell
# Tài: chỉ chạy sau khi được cấp quyền push riêng.
git push origin CHECKPOINT_SHA_THAT:refs/heads/ban-giao/d07c

# người nhận: kiểm git status sạch và sao lưu local trước khi tạo nhánh.
git fetch origin ban-giao/d07c
git show --no-patch --oneline 2aaa84eb28aa549c967e5d7948cb2bbd478bf9a1
git merge-base --is-ancestor 2aaa84eb28aa549c967e5d7948cb2bbd478bf9a1 FETCH_HEAD
git rev-parse FETCH_HEAD
git switch -c nguoi-nhan/d07c CHECKPOINT_SHA_THAT
```

người nhận phải so `FETCH_HEAD` với checkpoint đã ghi local trước lệnh switch; nếu khác thì dừng. Nhánh đã tồn tại hoặc cây bẩn thì dừng xử lý local, không ép ghi đè. Nhận theo cách này giữ **đúng commit** D07C và có D00 trong lịch sử; không giải nén ChangedFiles đè lại và không tạo commit trùng chỉ để bàn giao. Sau đó cấu hình DB/storage riêng và chạy lại các bước kiểm ở trên. PR/push nhánh người nhận là bước cần quyền riêng, chưa được thực hiện tại máy Tài.

Nếu nhóm muốn người nhận tự chép file rồi commit, trước hết cung cấp ref Git chứa đúng D00 và cho người nhận tạo nhánh từ D00; sau đó mới áp ChangedFiles, test và commit. Commit người nhận sẽ có SHA khác checkpoint nguồn dù cây nội dung có thể giống. Khi cần nhận đúng commit mà chưa dùng GitHub, có thể chuyển Git bundle chứa D00/D07C qua kênh nội bộ và fetch từ bundle; hai ZIP code không thay thế bundle. Session này chỉ đề xuất các phương án đồng bộ, không tự push, tạo PR hoặc merge.

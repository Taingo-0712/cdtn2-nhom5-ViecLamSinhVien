# Nguồn danh mục địa bàn D07C

Chụp ngày 24/11/2026 từ [Danh mục hành chính của Cục Thống kê](https://danhmuchanhchinh.nso.gov.vn/Default.aspx). Trên giao diện chọn **Cấp: Xã**, **Đến ngày: 24/11/2026**, **Thực Hiện → Xuất Excel**. Tên tải xuống: `Danh sách cấp xã ___24_11_2026.xls`. Giữ nguyên byte tại `sources/nso-20261124.xls`; đây là dữ liệu công khai về đơn vị hành chính, không phải dữ liệu người dùng.

`source_version=NSO-2026-11-24` là định danh snapshot nội bộ theo cơ quan và mốc tra cứu, không phải số văn bản do Cục Thống kê cấp. JSON ghi riêng ngày tra cứu, hiệu lực nền và hiệu lực cập nhật gần nhất. Runtime dùng seed trong PostgreSQL, không gọi website bên ngoài.

Nguồn pháp lý và ngày hiệu lực đã tra cứu:

| Căn cứ | Hiệu lực | Phạm vi |
| --- | --- | --- |
| [19/2025/QĐ-TTg, ban hành 30/06/2025](https://chinhphu.vn/?classid=0&docid=214409&pageid=27160) | 01/07/2025 | Nền danh mục hai cấp, 34 tỉnh và 3.321 xã; mã tỉnh 2 chữ số, mã xã 5 chữ số. |
| [30/2026/QH16](https://xaydungchinhsach.chinhphu.vn/nghi-quyet-so-30-2026-qh16-thanh-lap-thanh-pho-dong-nai-119260430102336551.htm) và 237/NQ-UBTVQH16 | 30/04/2026 | Thành phố Đồng Nai và 10 phường. |
| [36/2026/QH16](https://xaydungchinhsach.chinhphu.vn/toan-van-nghi-quyet-so-36-2026-qh16-thanh-lap-thanh-pho-quang-ninh-tu-1-9-2026-119260903082603583.htm) | 01/09/2026 | Thành phố Quảng Ninh. |
| 39/2026/QH16 và [388/NQ-UBTVQH16](https://vanban.chinhphu.vn/?docid=219223&pageid=27160) | 20/09/2026 | Thành phố Bắc Ninh và 12 phường. |

Ngày ban hành/hiệu lực của các cập nhật trên được đối chiếu với [bảng văn bản của chính Cục Thống kê](https://danhmuchanhchinh.nso.gov.vn/NghiDinh.aspx). Không dùng bản 2025 làm tên hiện hành cho ba tỉnh đã đổi loại hình năm 2026. Mốc 20/09/2026 là hiệu lực cập nhật gần nhất được liệt kê trong snapshot này, không phải ngày hiệu lực của toàn bộ đơn vị.

Đối chiếu toàn bộ 3.321 dòng XLS với JSON: `Mã` → ward_code, `Mã TP` → province_code, `Tên` → name; `Tỉnh / Thành Phố` phải khớp tên cha. 34 tên tỉnh lấy từ bảng tỉnh trên cùng trang, kiểm tra lại với tên cha trong XLS. Mã được giữ nguyên chuỗi, không ép số. 42 tên chỉ chuẩn hóa khoảng trắng liên tiếp/xuống dòng và Unicode NFC, không đổi từ/ngữ nghĩa/hoa thường; danh sách trước/sau ở `docs/testing/d07c-source-verification.json`.

Kết quả: 34 mã tỉnh, 3.321 mã xã duy nhất toàn quốc, không orphan; 2.599 xã, 709 phường, 13 đặc khu. SHA256 XLS gốc ghi trong JSON, đầu V008 và bằng chứng nguồn. Bản XLS có cảnh báo của xlrd về số byte không tròn sector; đọc được đủ 3.322 dòng gồm header, không sửa hoặc cắt byte gốc.

Sinh seed offline bằng `node backend/scripts/build-location-seed.js --write` chỉ khi chưa có file V008. Khi đã áp dụng, chỉ dùng `--check`; không ghi đè SQL hoặc cập nhật địa bàn qua seed cũ. Thay đổi danh mục sau snapshot phải được xác minh nguồn/ngày hiệu lực và thực hiện bằng migration mới. `ON CONFLICT DO NOTHING` giúp phần INSERT chạy lại không trùng và không tự bật lại mã đã ngừng dùng.

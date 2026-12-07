# Quy tắc nghiệp vụ của mock Order Book

Các quy tắc áp dụng cho fixture tổng hợp `order-book-v1` của dự án mẫu.

| ID | Kỳ vọng |
| --- | --- |
| OB-AC-01 | Tài khoản giả lập có quyền đọc sổ lệnh. Mặc định sắp xếp theo mã lệnh tăng dần và hiển thị hai dòng mỗi trang. |
| OB-AC-02 | Bộ lọc mã so khớp chính xác. Kết hợp mã và trạng thái theo AND. Xóa bộ lọc khôi phục trang đầu. |
| OB-AC-03 | Bộ lọc hợp lệ không có kết quả hiển thị thông báo trống. API trả danh sách rỗng với mã nghiệp vụ OK. |
| OB-AC-04 | UI và API cùng mẫu dữ liệu, cùng bộ lọc và trang phải trả đúng thứ tự ID, mã, khối lượng và trạng thái. |
| OB-API-01 | GET /api/orders trả HTTP 200 và mã nghiệp vụ OK cho đầu vào hợp lệ. Metadata trang khớp tập kết quả. |
| OB-API-02 | Mã chứng khoán sai định dạng trả HTTP 400 và mã INVALID_SYMBOL. |

| ID | Mã | Khối lượng | Trạng thái |
| --- | --- | --- | --- |
| O-001 | AAA | 100 | OPEN |
| O-002 | BBB | 200 | FILLED |
| O-003 | AAA | 400 | FILLED |
| O-004 | CCC | 300 | OPEN |
| O-005 | AAA | 150 | OPEN |

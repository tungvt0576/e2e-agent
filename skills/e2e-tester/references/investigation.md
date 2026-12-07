# Điều tra kết quả

PASS cần đủ assertion có nguồn. FAIL cần ít nhất một assertion đã chạy và sai. BLOCKED chỉ điều kiện môi trường, xác thực hoặc fixture. NEEDS_REVIEW ghi điều cần làm rõ. NOT_RUN chỉ case chưa chạy. ERROR ghi lỗi runner, bản test hoặc locator.

1. Đọc metadata để xác định môi trường, build, fixture và phạm vi.
2. So actual và expected bằng nguồn kèm theo assertion. Kiểm tra bộ lọc, trang, thứ tự và snapshot trước khi gán lỗi UI/API.
3. Ghi triệu chứng, bằng chứng và số lần thực sự tái hiện. Ghi phần frontend, backend, dữ liệu, yêu cầu hoặc harness dưới dạng giả thuyết cho tới khi xác minh.
4. Khi xử lý locator, ưu tiên role hoặc label ổn định. Giữ assertion, oracle và verdict ban đầu. Chỉ chạy lại flow đọc trong phạm vi đã cấp.
5. Bằng chứng ảnh/trace của repo chỉ dùng dữ liệu tổng hợp. Khi bàn giao SIT, chính sách truy cập, che dữ liệu và lưu giữ phải được xác nhận trước khi bật những dạng evidence này.

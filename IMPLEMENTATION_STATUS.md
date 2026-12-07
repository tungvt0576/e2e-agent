# Trạng thái triển khai MVP

Phạm vi bàn giao là Order Book chỉ đọc trên mock tổng hợp. Worktree được khởi tạo tại workspace trống. Regression được thực thi bởi Playwright, với YAML mô tả phạm vi và baseline được đối chiếu trước khi thực thi.

| Task | Artifact | Nghiệm thu | Trạng thái |
| --- | --- | --- | --- |
| D1-01 | `config/environments/sit.yaml`, `README.md` | `npm run preflight -- sit` trả BLOCKED, không kết nối SIT | Mock xong, SIT BLOCKED |
| D1-02 | `package.json`, lockfile, TS và Playwright config | `npm run typecheck` và `npm test` | Xong |
| D1-03 | Skill workspace, `config/playwright-mcp.toml.example` | `npm run benchmark:mcp` lấy snapshot có heading vùng lọc và bảng | Xong trên mock |
| D1-04 | `src/policy.ts`, `tests/setup.ts` | Unit gate từ chối ghi và đích ngoài scope. Preflight xác minh build, fixture, session | Xong |
| D1-05 | `config/mock-storage-state.json`, OB-01 và OB-07 | Smoke kiểm tra UI và HTTP/schema qua synthetic session | Mock xong, auth thật BLOCKED |
| D1-06 | `playwright.config.ts`, `runs/` | Mở HTML, raw JSON và trace từ run có FAIL | Xong |
| D2-01 | `skills/e2e-tester/SKILL.md` | Skill hợp lệ và mô tả đủ năm mode | Xong |
| D2-02 | `knowledge/` | Catalog trỏ đến quy tắc có ID và OpenAPI Order Book | Xong |
| D2-03 | `src/plan.ts`, template YAML | Validator chấp nhận baseline và template | Xong |
| D2-04 | `tests/unit/` | Từ chối thiếu oracle, ID trùng, URL thô, thao tác ghi, ref sai | Xong |
| D2-05 | `specs/order-book.yaml` | 13 case có nguồn và expected. Plan mẫu chọn đúng một case khi chạy | Xong |
| D3-01 | `tests/ui/order-book.ts`, smoke MCP | Locator sử dụng role, label và bảng có tên | Xong |
| D3-02 | `tests/ui/order-book.spec.ts` | Sáu case UI chạy trên Chromium | Xong |
| D3-03 | UI helper | Chờ trạng thái tải kết thúc, giới hạn timeout từ Playwright | Xong |
| D3-04 | Playwright reporter | Có ảnh và trace khi UI FAIL trong benchmark | Xong |
| D3-05 | Benchmark lỗi locator và replay | Locator đổi trả ERROR. Suite có thể chạy lại bằng CLI | Xong |
| D4-01 | API fixture và policy | `searchOrders` trỏ đến loopback GET với redirect/retry bị tắt | Xong |
| D4-02 | Synthetic session và API evidence | JSON evidence chỉ giữ trường được định nghĩa cho fixture | Xong |
| D4-03 | `tests/api/order-book.spec.ts` | Năm case kiểm tra status, schema, mã nghiệp vụ và dữ liệu | Xong |
| D4-04 | `tests/e2e/order-book.spec.ts` | Hai case đối chiếu cùng trang và bộ lọc với oracle riêng | Xong |
| D4-05 | Preflight và cleanup result | Fixture thiếu bị BLOCKED. Cleanup ghi `not_required` | Xong |
| D5-01 | `src/report.ts` | Markdown và JSON có verdict, build, assertion và evidence | Xong |
| D5-02 | Bug report tự sinh, skill investigate | Báo cáo liên kết bước tái hiện, actual, expected và evidence | Xong |
| D5-03 | Baseline và CLI | Replay không cần AI. Định nghĩa case khác baseline cần review | Xong |
| D5-04 | `benchmark/run.ts` và unit policy | So sánh verdict đã đặt trước, ba lượt replay và kiểm tra scope | Xong |
| D5-05 | `README.md` và kế hoạch đo | Chạy được demo một case và báo cáo tổng. Đo thao tác thực cần người tham gia | Demo xong, thời gian người BLOCKED |

Rà soát bàn giao được thực hiện trên mã và kết quả chạy tại workspace. Profile thật, VPN/SSO, dữ liệu SIT, policy evidence và giới hạn mạng cần đầu vào từ dự án trước khi tích hợp. Review formal và commit có thể theo quy trình Git của dự án.

## Kết quả đo tại workspace

- Lượt xác minh với Chromium mặc định đạt 13/13 case. Chạy `npm test` để tạo báo cáo mới tại đường dẫn `RUN_DIR`.
- Ba lượt replay trên Edge đạt 13/13 case ổn định. Chín kịch bản benchmark khớp verdict kỳ vọng, với 0 false PASS và 0 case FAIL thiếu evidence. Chạy `npm run benchmark` để tạo lại kết quả tại `BENCHMARK_DIR`.
- Thời gian thao tác và review của người dùng chưa được đo.

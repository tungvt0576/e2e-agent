# AI E2E Tester Agent

MVP cho chức năng tìm kiếm, lọc và phân trang sổ lệnh. Kiro dùng nguồn của task để lập test plan YAML. Playwright chạy bộ regression chỉ đọc, gồm 6 case UI, 5 case API và 2 case đối chiếu UI/API. Dữ liệu, session và rules đều là mẫu tổng hợp trên localhost.

## Website Verify

```powershell
npm ci
npx playwright install chromium
npm run check
npm run web
```

Mở [Verify trên localhost](http://127.0.0.1:4300). Bắt đầu bằng mã hoặc URL Jira, tài liệu, PR hay mô tả ngắn chức năng. Mục **Thêm tiêu chí sẵn có** dùng khi bạn muốn cung cấp thêm tiêu chí đã duyệt. Nút **Điền dữ liệu mẫu** giúp chạy thử với Order Book. Chọn case đã có automation rồi bấm **Chạy**. Báo cáo xem được từng assertion, ảnh chụp UI, API response đã che dữ liệu, và trace của case lỗi khi runner thu được. Nút **Chạy lại plan** tạo lượt chạy mới từ đúng danh sách case và plan đã lưu. Nếu định nghĩa test đã thay đổi, runner ghi NEEDS_REVIEW cho case đó.

**Tạo plan trên Verify** đối chiếu nội dung đã dán với automation trong thư viện. Verify chỉ ghép case Order Book khi chức năng này được nêu trong nội dung hoặc tiêu đề của mục tài liệu. Nếu chỉ có mã hoặc URL, gửi yêu cầu cho Kiro để đọc nguồn và xác định phạm vi. Chọn **Tải YAML để chạy** để xuất các case đã chọn, sau đó chạy `npm test -- <đường-dẫn-YAML>`. Bản JSON gồm cả đề xuất cần review. Dashboard lưu lịch sử cục bộ trong `runs/web-jobs/` và lưu artifact trong `runs/RUN-.../`. Có thể đổi cổng qua `E2E_WEB_PORT` và dùng `E2E_BROWSER_CHANNEL` như CLI.

Để sinh tiêu chí và test mới từ yêu cầu, bấm **Sao chép cho Kiro**, rồi dán vào chat của Kiro khi đang mở cùng workspace. Hướng dẫn `#e2e-tester` giúp Kiro xác định chức năng, phạm vi và các luồng bị ảnh hưởng từ Jira, tài liệu và PR. Kiro tạo `criteria.md` có tham chiếu, YAML cho các case phù hợp đã duyệt và tệp Playwright `.spec.ts` ứng viên khi có đủ locator, fixture và kỳ vọng đã xác nhận. Tiêu chí còn thiếu nguồn được ghi là đề xuất cần review. Prompt bổ sung có thể gợi ý “Dùng Jira khi thiếu tiêu chí, dùng DB chỉ đọc nếu cần xác nhận fixture”. Kiro chọn công cụ đã cấu hình khi cần.

Trên máy Windows có Edge được phép chạy headless, có thể dùng trình duyệt sẵn có thay cho bước cài Chromium. Đặt biến trong cùng cửa sổ PowerShell trước khi mở dashboard.

```powershell
$env:E2E_BROWSER_CHANNEL = 'msedge'
npm run web
```

Profile SIT đang BLOCKED. Trước khi nối chức năng đầu tiên, cần xác nhận URL SIT, cách lấy phiên đăng nhập trên máy, case đọc được phép và chính sách lưu evidence. Giữ thông tin đăng nhập ngoài Git và nội dung ticket nhập vào dashboard. Repo chỉ chứa session tổng hợp của mock.

## Cài đặt và chạy

Yêu cầu Node.js 22.18 trở lên. Chạy từ thư mục này.

```powershell
npm ci
npx playwright install chromium
npm run typecheck
npm run test:unit
npm run validate
npm test
```

Nếu đã có Edge hoặc Chrome, đặt `$env:E2E_BROWSER_CHANNEL = 'msedge'` hoặc `'chrome'` trước khi chạy để dùng trình duyệt đó. Runner khởi động và dừng mock riêng trên một cổng loopback trống. Có thể đặt `$env:E2E_PORT = '4176'` để dùng cổng cố định.

## Làm việc với Kiro

Mở thư mục repo trong Kiro IDE. Dùng `#e2e-tester` trong chat để nạp [hướng dẫn dự án](.kiro/steering/e2e-tester.md). Nếu phiên chat cần chọn hướng dẫn thủ công, nhập `#e2e-tester` và chọn mục E2E Tester. Ví dụ “#e2e-tester Lập plan cho ORD-142. Kiểm tra tất cả luồng bị ảnh hưởng và ghi nguồn kỳ vọng.” [Hướng dẫn Steering của Kiro](https://kiro.dev/docs/steering/).

| Mode | Thao tác |
| --- | --- |
| PLAN | Đọc [catalog](knowledge/feature-catalog/order-book.yaml), tạo YAML từ [mẫu](skills/e2e-tester/templates/test-plan.yaml) và chạy `npm run validate -- <plan>`. Schema Zod nằm trong `src/plan.ts`. |
| EXPLORE | Chạy `npm run mock` và mở [trang sổ lệnh](http://127.0.0.1:4175/order-book) với synthetic cookie trong session trình duyệt. Dùng Playwright MCP nếu đã cấu hình trong Kiro. |
| EXECUTE | Chạy `npm test -- <plan>`. Case khớp baseline chạy bằng test đã review. Case khác baseline nhận NEEDS_REVIEW. |
| REGRESSION | Chạy `npm test` để replay [baseline](specs/order-book.yaml). |
| INVESTIGATE | Mở `result.json`, `bugs/` và evidence trong run tương ứng. |

Để demo một case qua toàn bộ quy trình, chạy `npm run validate -- skills/e2e-tester/templates/test-plan.yaml` rồi `npm test -- skills/e2e-tester/templates/test-plan.yaml`. Với một test mới, review rule, fixture, oracle và TypeScript test trước khi bổ sung vào baseline.

Kiro IDE đọc cấu hình MCP từ `.kiro/settings/mcp.json` của workspace và `~/.kiro/settings/mcp.json` của người dùng. Đăng ký Jira hoặc DB MCP được công ty cấp trong một trong hai cấu hình này. Giữ thông tin kết nối và token ngoài Git. [Hướng dẫn cấu hình MCP của Kiro](https://kiro.dev/docs/mcp/configuration/).

Để dùng Playwright MCP với mock Order Book, mở [mẫu cấu hình Kiro](config/kiro-mcp.json.example), thay `<ABSOLUTE_WORKSPACE_PATH>` bằng đường dẫn repo và thêm mục `order-book-mock` vào `mcpServers`. Trên Windows có thể dùng dấu `/` trong đường dẫn JSON. Chạy `npm run mock` trên cổng 4175, mở trang bằng `browser_navigate` rồi đọc DOM bằng `browser_snapshot`. Storage state trong mẫu chỉ chứa session tổng hợp của mock. [Tài liệu Playwright MCP](https://github.com/microsoft/playwright-mcp).

## Báo cáo và benchmark

CLI in đường dẫn `RUN_DIR`. Thư mục này có bản plan, metadata, JSON kết quả chuẩn hóa, Markdown, cleanup, Playwright JSON thô và HTML khi runner khởi động. Case UI lỗi có trace và ảnh khi trình duyệt ghi được. API evidence xuất riêng với các trường fixture được phép. Exit code 0 khi toàn bộ case PASS, 1 khi có lỗi run hoặc assertion, 2 khi trạng thái là BLOCKED hoặc còn case cần review mà không có lỗi.

```powershell
npm run benchmark
npm run benchmark:mcp
npm run preflight -- sit
```

Benchmark ghi kỳ vọng trước mỗi lượt đánh giá, chạy ba lượt baseline và đối chiếu các lỗi nghiệp vụ/harness được cài có chủ đích. Benchmark dùng fixture tổng hợp. Để đo mức giảm 50% thời gian thao tác, cần đo cùng bộ 13 case và cùng dữ liệu với một người kiểm thử. Ghi riêng thời gian thao tác thủ công, thời gian giao việc và review với agent, và thời gian máy chạy. Mức giảm được tính bằng `1 - (thời gian thao tác + review với agent) / thời gian thao tác thủ công`.

## Phạm vi triển khai

Policy hiện tại chỉ cho mock loopback, thao tác GET, danh sách route cố định và tài khoản fixture. Runner dùng một worker, giới hạn request và thời gian, tắt retry và service worker, chặn WebSocket trong test UI. Đây là giới hạn của bộ runner trong workspace. Với SIT thật, cần quy tắc đã duyệt, OpenAPI, tài khoản, phiên xác thực, fixture, network isolation và chính sách evidence. SIT được đánh dấu BLOCKED. Cleanup hiện là `not_required` vì dữ liệu chỉ đọc.

Nếu gặp BLOCKED do môi trường, kiểm tra cổng, trình duyệt và kết quả preflight. Trường hợp không có raw Playwright JSON, xem stdout/stderr và JSON chuẩn hóa. Với lỗi locator, chạy lại trên mock và đối chiếu với rule trước khi cập nhật selector. Xem [tài liệu Playwright về xác thực](https://playwright.dev/docs/auth) và [Trace Viewer](https://playwright.dev/docs/trace-viewer).

Theo dõi từng hạng mục trong [trạng thái triển khai](IMPLEMENTATION_STATUS.md).

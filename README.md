# AI E2E Tester Agent

MVP cho chức năng tìm kiếm, lọc và phân trang sổ lệnh. Codex chuyển yêu cầu bằng tiếng Việt thành test plan YAML. Playwright chạy bộ regression chỉ đọc, gồm 6 case UI, 5 case API và 2 case đối chiếu UI/API. Dữ liệu, session và rules đều là mẫu tổng hợp trên localhost.

## Website Verify

```powershell
npm ci
npx playwright install chromium
npm run check
npm run web
```

Mở [Verify trên localhost](http://127.0.0.1:4300). Nhập mã hoặc URL Jira, URL tài liệu, URL pull request và các tiêu chí nghiệm thu. Dán nội dung cần dùng để tạo test case, mỗi tiêu chí một dòng. Nút **Điền dữ liệu mẫu** giúp chạy thử với Order Book. Chọn case đã có automation rồi bấm **Chạy**. Báo cáo xem được từng assertion, ảnh chụp UI, API response đã che dữ liệu, và trace của case lỗi khi runner thu được. Nút **Chạy lại plan** tạo lượt chạy mới từ đúng danh sách case và plan đã lưu. Nếu định nghĩa test đã thay đổi, runner ghi NEEDS_REVIEW cho case đó.

Website lưu các tham chiếu để truy vết. Khi chỉ nhập liên kết, plan Order Book lấy case từ thư viện. Khi dán nội dung, website ánh xạ tiêu chí phù hợp vào thư viện và tạo bản nháp cho tiêu chí còn lại. Với bản nháp, mẫu Given/When/Then hoặc Khi/Thì giúp tách điều kiện, hành động và kết quả mong đợi. Có thể tải plan dưới dạng JSON để review và bổ sung automation. Dashboard lưu lịch sử cục bộ trong `runs/web-jobs/` và lưu artifact trong `runs/RUN-.../`. Có thể đổi cổng qua `E2E_WEB_PORT` và dùng `E2E_BROWSER_CHANNEL` như CLI.

Ô **Prompt bổ sung** nhận mục tiêu, ưu tiên và gợi ý MCP/tool trong một chỗ. Ví dụ “Ưu tiên phân trang. Đọc Jira nếu chưa đủ tiêu chí. Dùng DB MCP chỉ đọc nếu cần xác nhận fixture.” Chọn **Sao chép cho Codex**, mở cùng workspace trong Codex và dán yêu cầu. Skill `$e2e-tester` chọn trong số công cụ đã cấu hình và chỉ gọi công cụ khi cần. Nút **Tạo test case** trên dashboard tiếp tục dùng thư viện và tiêu chí đã nhập. Prompt bổ sung được lưu trong đầu vào lượt chạy và không được coi là một assertion nghiệp vụ.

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

## Làm việc với Codex

Mở workspace này trong Codex và gọi `$e2e-tester`. Có thể tham chiếu trực tiếp [SKILL.md](skills/e2e-tester/SKILL.md). Ví dụ “Dùng skill e2e-tester để lập plan và kiểm tra lọc AAA, dữ liệu trống, phân trang và đối chiếu UI/API trên mock. Lưu báo cáo và bằng chứng.”

| Mode | Thao tác |
| --- | --- |
| PLAN | Đọc [catalog](knowledge/feature-catalog/order-book.yaml), tạo YAML từ [mẫu](skills/e2e-tester/templates/test-plan.yaml) và chạy `npm run validate -- <plan>`. Schema Zod nằm trong `src/plan.ts`. |
| EXPLORE | Chạy `npm run mock` và mở [trang sổ lệnh](http://127.0.0.1:4175/order-book) với synthetic cookie trong session trình duyệt. Dùng cấu hình MCP nếu đã đăng ký trong Codex. |
| EXECUTE | Chạy `npm test -- <plan>`. Case khớp baseline chạy bằng test đã review. Case khác baseline nhận NEEDS_REVIEW. |
| REGRESSION | Chạy `npm test` để replay [baseline](specs/order-book.yaml). |
| INVESTIGATE | Mở `result.json`, `bugs/` và evidence trong run tương ứng. |

Để demo một case qua toàn bộ quy trình, chạy `npm run validate -- skills/e2e-tester/templates/test-plan.yaml` rồi `npm test -- skills/e2e-tester/templates/test-plan.yaml`. Với một test mới, review rule, fixture, oracle và TypeScript test trước khi bổ sung vào baseline.

Để dùng EXPLORE qua MCP, mở [mẫu cấu hình Codex](config/playwright-mcp.toml.example), cập nhật đường dẫn tuyệt đối và thêm cấu hình vào Codex. Chạy `npm run mock` trên cổng 4175, mở trang sổ lệnh bằng `browser_navigate` và đọc DOM bằng `browser_snapshot`. Storage state trong mẫu chỉ chứa session tổng hợp của mock. Dùng một phiên mock riêng trong lúc khám phá. [Tài liệu Playwright MCP](https://github.com/microsoft/playwright-mcp).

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

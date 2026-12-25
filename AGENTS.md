# AGENTS.md — hướng dẫn cho AI agent làm việc trên repo này

## Dự án là gì
QA Maker là web **tĩnh** (GitHub Pages, nhánh `main`, thư mục gốc) để luyện đề thi.
Người dùng copy prompt → gửi cho AI kèm file PDF đề → AI trả JSON → dán vào web → web lưu `localStorage` và dựng các chế độ ôn tập.
Ngôn ngữ giao diện, prompt, comment: **tiếng Việt**.

## Nguyên tắc
- Không có bước build, không npm, không framework. Chỉ HTML/CSS/JS thuần, mở `index.html` qua HTTP là chạy.
- Thư viện ngoài chỉ qua CDN có ghim phiên bản trong `index.html`: KaTeX 0.16.11, marked 12.0.2, DOMPurify 3.1.6, font `@fontsource/be-vietnam-pro` 5.3.1 và `@fontsource-variable/source-serif-4` 5.3.2. Code phải chạy được (xuống cấp nhẹ) nếu CDN lỗi — xem `rich()` trong `app.js`.
- Mọi nội dung lấy từ JSON người dùng đều đi qua `rich()` (Markdown → DOMPurify) hoặc `esc()`. Không chèn HTML thô.
- Người dùng mặc định push thẳng lên `main` (đã đồng ý). Commit message rõ ràng.

## Giao diện
- **Tone sur tone**: mọi nền, viền, chữ pha từ một tông xanh bảng phấn. Chỉ hai màu lệch tông: `--bad` (sai, xoá) và `--warn` (cần chú ý). Luôn dùng biến màu, không viết mã màu mới trong JS; thêm biến thì khai báo cho cả nền sáng và nền tối.
- **Không dùng emoji** trong giao diện; dùng `I('ten')` (từ `icons.js`). Không dùng đổ bóng cho thẻ, không gradient. `.tag` chỉ dành cho trạng thái cần chú ý, thông tin phụ viết thành dòng chữ ngăn bằng ` · `.
- **Hai kiểu chữ**: `--ui` (Be Vietnam Pro) cho phần điều khiển, `--read` (Source Serif 4) cho nội dung đề.
- **Ô tròn phiếu trả lời** là điểm nhận diện: chữ cái phương án, `.bubbles`, `.dots`, logo.
- Phiên ôn tập chạy ở **chế độ tập trung** (`body.focus`, ẩn thanh bên) qua `frame(deck, { name, sub, right, bar, body, dock, hint })`; kết quả cuối phiên dùng `resultHtml()`.
- Hỏi người dùng bằng `await ask({ title, body, ok, danger, input })`, không dùng `confirm()`/`prompt()`.
- Kiểm tra cả nền sáng, nền tối và bề ngang 375px trước khi commit.

## Bản đồ code
| File | Nội dung |
|---|---|
| `index.html` | Khung trang (thanh bên `.rail`, `#app`, `#toast`, `<dialog id="dlg">`), nạp CDN + `prompt.js`, `icons.js`, `app.js`. Tăng số `?v=` khi sửa CSS/JS để trình duyệt không dùng bản cũ |
| `assets/prompt.js` | `window.buildPrompt(extra)` — prompt chuẩn gửi AI (viết bằng `String.raw`, đừng làm hỏng dấu `\`) |
| `samples/index.json` | Danh sách đề mẫu: `{ "samples": ["file.json" \| { "file", "title"?, "subject"?, "description"? }] }` |
| `samples/*.json` | Mỗi file là một bộ đề đúng định dạng qa-maker (giống JSON AI trả về) |
| `assets/app.js` | Toàn bộ logic, một IIFE, chia mục bằng comment `// ===` |
| `assets/icons.js` | `window.icon(tên)` → SVG nét, màu theo `currentColor` |
| `assets/style.css` | Hệ thống giao diện: biến màu ở `:root`, nền tối ở `:root[data-theme="dark"]` (JS luôn quy theme về `light`/`dark`) |

Các mục trong `app.js`:
1. Tiện ích (`esc`, `toast`, `onKey`/`every` tự dọn khi đổi route qua `onCleanup`)
2. Lưu trữ: khóa `qam:index`, `qam:deck:<id>`, `qam:prog:<id>`, `qam:meta:<id>`, `qam:exam:<id>`, `qam:settings`
3. Đọc JSON: `extractJsonBlocks` → `parseJsonLoose`/`repairJson` → `deepFix` (khôi phục LaTeX bị JSON nuốt `\b \f \t \n \r`) → `normalizeQuestion` → `parseImport`; `mergeInto` để gộp phần
4. Hiển thị: `rich`, `questionHtml`, `optsHtml`, `answerHtml`, `explainHtml`, `segHtml`
5. Chấm: `grade`, `matchText` (bỏ dấu, so số theo số chữ số thập phân), `similarity` (Levenshtein)
6. `makeInput(q, opts)` — ô trả lời dùng chung cho mọi loại câu
7. Phạm vi ôn tập: `filterQs(deck, scope, eligible)`
8. Các chế độ: đăng ký trong object `MODES` (`group`, `run(deck, query)`, `eligible`, `noScope`). Thêm chế độ mới = thêm 1 mục vào `MODES` + 1 hàm `runXxx` + 1 icon trùng tên khóa trong `icons.js`. `nextAction(deck)` gợi ý việc nên làm tiếp.
9. Trang: `viewHome`, `viewSamples`, `viewImport`, `viewDeck`; router hash `#/`, `#/samples`, `#/import?deck=`, `#/deck/<id>/<mode>` (`practice?st=new` chỉ câu chưa làm, `browse?q=<id câu>` nhảy tới câu)
   - Đề mẫu: `loadSamples()` fetch `samples/index.json` rồi từng file, qua `parseImport`. Bộ đề thêm từ mẫu có `sampleFile` + `sampleHash` (hash nội dung file) để hiện nút "Mở" / "Cập nhật" (giữ tiến độ vì tiến độ gắn theo `id` câu).
10. `window.QAM` lộ một số hàm để kiểm thử từ console.

## Định dạng dữ liệu
Định nghĩa chuẩn nằm trong prompt (`assets/prompt.js`) và README. Câu hỏi sau khi chuẩn hóa luôn có:
`id, number, section, type, question, options[{key,text}], answer, context, passage, figure, explanation, note, answerSource ('document'|'ai'|''), fixedOrder, tags[], difficulty`.
`type` ∈ `single | multiple | true_false | fill_blank | short_answer | essay`.
Nếu đổi định dạng: cập nhật **cùng lúc** prompt, `normalizeQuestion`, các file trong `samples/`, README.

Thêm đề mẫu: thả file JSON vào `samples/` và thêm tên file vào `samples/index.json`. Không đổi `id` câu của đề mẫu đã phát hành (tiến độ người dùng gắn theo `id`).

Đề mẫu hiện có: 8 đề Kinh tế lượng (`kinh-te-luong-de-*.json`) tách từ file PDF “ĐỀ ÔN THI KINH TẾ LƯỢNG CUỐI KỲ” (studocu, ĐH Ngoại thương), mỗi tiêu đề đề trong file là một bộ đề, tên đề giữ như trong file, thứ tự trong `index.json` theo thứ tự trong file. `id` = `number` = số câu in trong file (file đánh số tiếp từ Đề 4198: 41–80, 4199: 81–120, 4200: 121–160) để dễ đối chiếu. Đáp án lấy theo đánh dấu của file (tô vàng/xanh, in đậm nghiêng); câu file đánh dấu sai/thiếu vẫn giữ đáp án của file và ghi lý do vào `note`.

Đề mẫu Tài chính tiền tệ: 8 bộ (`tai-chinh-tien-te-chuong-<số chương>.json`, 565 câu) tách từ file PDF “AAA Class – Đề trắc nghiệm Tài chính Tiền tệ” (studocu, ĐH Ngoại thương), **mỗi chương một bộ đề**, thứ tự trong `index.json` theo thứ tự trong file (file để Chương VIII trước Chương VII). `section` = mục La Mã trong chương (viết thường lại, giữ NHTM/NHTW/NSNN), riêng mục “BỔ SUNG” cuối Chương II có `id` `bs-1`…`bs-4`. `id` = `number` = số câu in trong file (đánh số lại từ 1 mỗi chương); câu bị file đánh số trùng có `id` `<số>-2`, câu không đánh số có `number`/`id` `<số câu trước>b`; ghi chú trong `note`. Đáp án = phương án in chữ đỏ (2 câu file tô đỏ 2 phương án → `multiple`); câu chỉ có “Đúng/Sai” → `true_false`. `explanation` mới chỉ viết cho câu tính toán (đã kiểm tra lại phép tính); câu nghi file đánh dấu sai vẫn giữ đáp án của file và ghi lý do vào `note`.

`tien-te-ngan-hang-qt4201.json`: 183 câu Tiền tệ ngân hàng tách từ file PDF “Câu hỏi Trắc nghiệm Tiền tệ Ngân hàng – Môn học QT4201” (studocu). `id` = `number` = số câu in trong file (file đánh số đến 200 nhưng nhảy cóc 17 số, không phải thiếu sót khi tách). Đáp án lấy theo phương án in đậm; câu 133 file không đánh dấu nên `answerSource: "ai"`. File không có lời giải nên mọi `explanation` do AI viết (ghi một lần ở `description`, không ghi vào `note` từng câu). Đáp án đã được giải lại để đối chiếu: nghi sai ở câu 118, 200; gây tranh cãi, nhiều đáp án hoặc diễn đạt lỗi ở câu 7, 67, 72, 94, 100, 153 — giữ đáp án của file, lý do ở `note`.

Tiến độ mỗi câu (`qam:prog:<deckId>` → `{ [qid]: {...} }`): `a` số lần làm, `c` đúng, `w` sai, `last` (1/0), `t` thời điểm, `known` (flashcard), `star`, `srs {reps,int,ef,due}`.

## Kiểm thử
Không có test runner. Cách đã dùng:
```bash
python3 -m http.server 8765 &
# Playwright (đã cài sẵn trong môi trường cloud): mở http://localhost:8765/#/samples, thêm một đề mẫu,
# đi qua từng #/deck/<id>/<mode>, bắt sự kiện pageerror/console error; gọi window.QAM.parseImport(...) để test bộ đọc JSON.
```
Luôn chạy `node --check assets/*.js` và kiểm tra JSON các file `samples/*.json` parse được trước khi commit.
Lưu ý: đừng dùng `pkill -f "http.server ..."` trong cùng lệnh shell có chuỗi đó — nó sẽ tự kill shell; dùng `kill <pid>`.

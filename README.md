# Phòng thi trực tuyến — Kiểm tra & Chấm tự luận AI

Hệ thống kiểm tra trực tuyến cho giáo viên Toán, làm theo mẫu
[hethongthitructuyen.vercel.app](https://hethongthitructuyen.vercel.app/)
("Phòng thi trực tuyến — thầy Thuấn Phan"):

- Số hóa đề thi từ PDF / Ảnh / Word bằng Gemini AI (bóc tách đúng 4 phần
  theo cấu trúc Bộ GD&ĐT + đáp án + rubric tự luận).
- Tổ chức phòng thi trực tuyến cho học sinh (không cần tài khoản, vào bằng
  mã phòng), đồng hồ đếm ngược, tự lưu bài làm, hết giờ tự nộp.
- Chấm tự động Phần I–III, chấm tự luận bằng AI theo rubric (hoặc chấm tay),
  sửa điểm tay, xuất Excel.
- Quản lý lớp & học sinh (nhập từ Excel/Word hoặc dán danh sách), kho đề thi,
  giao đề & phòng thi (đảo câu hỏi/đáp án), quản lý tài khoản giáo viên
  (chỉ admin).

Công nghệ: Next.js 15 (App Router) + TypeScript, Neon Postgres (Drizzle ORM),
Vercel Blob (lưu file tải lên — tùy chọn), Google Gemini API
(`gemini-2.0-flash`), KaTeX (công thức toán).

## Cấu trúc thư mục

```
app/
  page.tsx                    Trang chủ (landing + dashboard giáo viên)
  login/  register/           Đăng nhập khu vực giáo viên / tạo admin đầu tiên
  thi/[code]/                 Trang làm bài cho học sinh (mở bằng mã phòng)
  admin/
    classes/                  Lớp & Học sinh
    exams/                    Kho đề thi
    exams/create/  exams/[id]/edit/   Soạn đề (3 chế độ: thủ công / tải file / sinh theo mô tả)
    exams/assign/             Giao đề & Phòng thi
    results/  results/[id]/   Kết quả & Chấm điểm (chi tiết từng bài nộp)
    accounts/                 Quản lý tài khoản giáo viên (admin)
  api/
    auth/                     Đăng nhập / đăng xuất / đăng ký admin đầu tiên
    admin/accounts/           CRUD tài khoản giáo viên
    teacher/gemini-key/       Cấu hình Gemini API Key cá nhân
    classes/  exams/  rooms/  CRUD lớp, đề thi, phòng thi
    rooms/[code]/exam|submit/ Phát đề (đã xáo) / nộp bài + chấm tự động
    results/                  Xem bảng điểm, sửa điểm tự luận, xuất Excel
    ai/extract|generate|grade Bóc tách đề / sinh đề / chấm tự luận bằng Gemini
    upload/                   Tải file lên Vercel Blob
components/                   Header, KaTeX, ExamEditor, ClassesManager,
                              ExamsManager, AssignManager, StudentExam, ...
lib/
  db/schema.ts  db/index.ts   Schema Drizzle + kết nối Neon
  auth.ts                     Cookie phiên ký HMAC + bcrypt
  exam-types.ts               Kiểu đề thi 4 phần (dùng chung toàn app)
  scoring.ts                  Chấm tự động Phần I–III + quy về thang 10
  shuffle.ts                  Xáo đề theo seed (phát đề ↔ chấm khớp nhau)
  gemini.ts  ai-prompts.ts    Gọi Gemini API + prompt tiếng Việt
  files.ts                    Đọc text từ PDF (.docx/.pdf/.txt/ảnh)
  excel.ts                    Xuất bảng điểm .xlsx
drizzle/0000_late_kylun.sql   Migration SQL tạo 6 bảng (sinh bởi drizzle-kit)
```

## Chạy trên máy local

```bash
npm install
cp .env.example .env.local   # rồi điền các biến bên dưới
npm run db:push              # tạo 6 bảng trên Neon (cần DATABASE_URL)
npm run dev                  # mở http://localhost:3000
```

Biến môi trường (xem `.env.example`):

| Biến | Bắt buộc | Lấy ở đâu |
|---|---|---|
| `DATABASE_URL` | Có | Neon Console → connection string |
| `SESSION_SECRET` | Có (production) | Tự tạo chuỗi ngẫu nhiên dài (`openssl rand -base64 32`) |
| `GEMINI_API_KEY` | Không | [Google AI Studio](https://aistudio.google.com/apikey) (miễn phí). Mỗi giáo viên cũng có thể nhập key riêng trên trang chủ. |
| `BLOB_READ_WRITE_TOKEN` | Không | Vercel Dashboard → Storage → Blob. Không có vẫn chạy (file chỉ xử lý trong bộ nhớ). |

Lần đầu mở app: vào `/register` tạo **tài khoản quản trị đầu tiên**
(tài khoản này tự thành admin). Sau đó đăng nhập và vào
**Quản lý tài khoản** để tạo tài khoản cho giáo viên khác, đổi mật khẩu
hoặc khóa tài khoản.

## Triển khai lên Vercel

1. **Đưa code lên GitHub:** trong thư mục này chạy
   `git init && git add . && git commit -m "Phong thi truc tuyen"`,
   tạo repo mới trên github.com rồi `git push`.
2. **Tạo database Neon (miễn phí):** vào [neon.tech](https://neon.tech)
   đăng ký → New Project → đặt tên (vd `phong-thi`) → chọn region gần nhất
   (Singapore) → Create → copy **connection string** (dạng
   `postgresql://...@....neon.tech/neondb?sslmode=require`).
3. **Tạo bảng:** trên máy local, chạy
   `DATABASE_URL="<connection string vừa copy>" npm run db:push`
   (hoặc mở Neon SQL Editor, dán nội dung file
   `drizzle/0000_late_kylun.sql` rồi chạy).
4. **Deploy trên Vercel:** vào [vercel.com](https://vercel.com) đăng nhập
   → Add New → Project → Import repo GitHub vừa push → mục
   **Environment Variables** thêm: `DATABASE_URL` (connection string Neon),
   `SESSION_SECRET` (chuỗi ngẫu nhiên dài), `GEMINI_API_KEY` (tùy chọn),
   `BLOB_READ_WRITE_TOKEN` (tùy chọn — tạo trong Vercel Dashboard →
   Storage → Blob) → Deploy.
5. **Mở link Vercel vừa deploy** → `/register` tạo tài khoản admin đầu
   tiên → đăng nhập → tạo tài khoản cho giáo viên khác trong
   **Quản lý tài khoản**.

## Luồng dùng chính

1. Giáo viên đăng nhập → **Lớp & Học sinh**: tạo lớp, thêm học sinh
   (hoặc dán danh sách / tải Excel/Word).
2. **Tạo đề AI**: soạn thủ công, hoặc tải file đề để Gemini bóc tách,
   hoặc sinh đề theo mô tả → **Lưu đề thi** → **Xuất bản**.
3. **Giao đề & Phòng thi**: chọn đề → chọn lớp → đặt tên phòng, thời lượng,
   giờ mở/đóng, mã phòng → **Tạo phòng thi & Giao đề** → sao chép link
   `/thi/[mã]` gửi học sinh (Zalo, nhóm lớp...).
4. Học sinh mở link, nhập họ tên + lớp, làm bài (đồng hồ đếm ngược,
   tự lưu bài), nộp bài → thấy điểm trắc nghiệm ngay.
5. **Kết quả & Chấm điểm**: chọn đề thi → xem bảng điểm, chấm tự luận
   bằng AI hoặc tay, sửa điểm, xuất Excel.

## Đã kiểm chứng / chưa kiểm chứng

Đã kiểm chứng (không cần database, ngày 02/12/2026):

- `npm run build` pass (Next 15.5.29, typecheck + lint sạch).
- `npm run lint` sạch, `npx tsc --noEmit` sạch.
- Chạy thử server production: trang chủ (200), `/login` (200, đủ form),
  `/register` (200), trang admin chưa đăng nhập chuyển về `/login` (307),
  API chưa đăng nhập trả 401, API chưa có DB trả 503 kèm hướng dẫn rõ ràng,
  trang thi với mã sai hiện thông báo thân thiện thay vì crash.
- Migration SQL sinh đủ 6 bảng (`teachers`, `classes`, `students`,
  `exams`, `rooms`, `submissions`).
- Logic xáo đề theo seed đã test round-trip (cùng seed → giống hệt;
  gỡ xáo về đúng đáp án gốc); xuất Excel đã test đọc lại được.

Chưa kiểm chứng (cần database Neon thật + key Gemini thật):

- Chạy end-to-end với dữ liệu thật: đăng ký admin → tạo lớp/đề/phòng →
  học sinh làm bài → nộp → xem bảng điểm → chấm tự luận → xuất Excel.
- Gọi thật Gemini: bóc tách đề từ PDF/Word/ảnh, sinh đề theo mô tả,
  chấm tự luận (cần key, có thể tốn quota free tier).
- Upload file lên Vercel Blob thật.

## Giới hạn đã biết

- Khi phát đề, phần trắc nghiệm/Đ-S/trả lời ngắn trong dữ liệu gửi cho
  trình duyệt học sinh vẫn kèm trường đáp án (theo thiết kế hiện tại);
  việc chấm điểm chính thức luôn thực hiện ở server khi nộp bài, nên
  học sinh không tự sửa được điểm.
- Nộp lại cùng tên trong cùng phòng sẽ **cập nhật bài cũ** thay vì tạo
  dòng mới (điểm tự luận đã chấm sẽ bị reset vì bài làm đã đổi).
- Chấm tự luận bằng AI hiện chỉ đưa URL ảnh bài viết tay vào prompt dạng
  text, chưa gửi ảnh trực tiếp cho Gemini xem.
- Bóc tách đề cắt text ở 150.000 ký tự (đề rất dài có thể mất phần cuối).
- Học sinh làm bài xong, điểm tự luận chỉ có sau khi giáo viên chấm.

## Bảo mật

- Không bao giờ commit file `.env.local` hay bất kỳ mật khẩu/key nào vào git.
- Đổi `SESSION_SECRET` thành chuỗi ngẫu nhiên dài trước khi triển khai.
- Khóa Gemini của từng giáo viên chỉ lưu trong database Neon của chính hệ
  thống (không gửi đi đâu khác ngoài API Google khi gọi chấm/bóc tách).

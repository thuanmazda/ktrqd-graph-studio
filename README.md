# KTRQĐ Graph Studio — Shortest Path, Max Flow & Hand-Drawn Graph Recognition

[![Build Portable Windows EXE](https://github.com/OWNER/REPO/actions/workflows/build-portable-exe.yml/badge.svg)](https://github.com/OWNER/REPO/actions/workflows/build-portable-exe.yml)

**KTRQĐ Graph Studio** là ứng dụng mô phỏng thuật toán đồ thị trực quan cho môn **Kiến trúc & Quy hoạch Đường / Đồ thị (KTRQĐ)** — hỗ trợ cả **ứng dụng Windows Portable (`.exe`) chạy offline 100%** và **Web App + API Proxy triển khai 1-click lên Render / Docker**.

**KTRQĐ Graph Studio** is an interactive graph algorithm studio & simulator featuring **step-by-step visualization**, **offline & AI hand-drawn graph recognition**, a **Windows Portable `.exe`**, and a **Render / Docker-ready Express web server**.

---

## 1. Tính năng nổi bật / Key Features

### So sánh với bài giảng mẫu / Comparison vs. Reference Examples
| Khả năng / Capability | Ví dụ tĩnh / Static Reference | KTRQĐ Graph Studio |
|---|---|---|
| **Bài toán Đường đi ngắn nhất** | Tĩnh, ví dụ **Bài mẫu 1** (`1 → 4 = 10`) | **Dijkstra**, **Bellman-Ford** (trọng số âm + phát hiện chu trình âm), **Floyd-Warshall** (ma trận mọi cặp), **K-Shortest Paths** (Yen's algorithm), playback từng bước, **Bảng định tuyến** & **Bảng lặp KTRQĐ** trong ngăn dưới mở rộng (**Wide Routing Dock**) |
| **Luồng cực đại / Max Flow** | Tĩnh, ví dụ **Bài mẫu 2** (`1 → 6 = 23`) | **Edmonds-Karp** từng đường tăng luồng, hiển thị đồ thị thặng dư (residual graph), **Min-Cut (S, T)** & danh sách cạnh bão hòa |
| **Cây khung nhỏ nhất / MST** | — | **Kruskal** (Union-Find) & **Prim** cho đồ thị vô hướng |
| **Phân tích What-If** | — | Tạm khóa cạnh trên canvas/bảng để so sánh đường đi & chi phí thay thế tức thì |
| **Nhập liệu linh hoạt & Hướng dẫn** | — | Nhập nhanh qua **Danh sách cung** (hỗ trợ tên đỉnh nhiều từ như `Hà Nội -> Cát Lái 12`), **Ma trận kề**, tab dữ liệu **JSON**, cùng hộp thoại **Hướng dẫn** (`Hướng dẫn` / `? Hướng dẫn nhập text`) hỗ trợ nạp thử 1-click |
| **Nhập đồ thị vẽ tay** | — | **Vẽ tự do trên Canvas** + **Upload/Paste ảnh đồ thị** (Offline CV + Tesseract.js OCR hoặc Gemini/OpenAI/Ollama Vision) |
| **Xuất báo cáo & chia sẻ** | — | **PNG, SVG, JSON, CSV, Markdown, HTML Report, In PDF**, kèm Song ngữ **Tiếng Việt / English** & Dark/Light Mode |

### Bộ dữ liệu mẫu tích hợp / Built-in Presets (`Bài mẫu 1..5 / Sample 1..5`)
1. **Bài mẫu 1 / Sample 1 — Đường đi ngắn nhất (Dijkstra)**: Đồ thị có hướng 5 đỉnh (`1 → 2 → 5 → 4`, chi phí ngắn nhất = `10`).
2. **Bài mẫu 2 / Sample 2 — Luồng cực đại (Max Flow & Min-Cut)**: Mạng luồng có hướng 6 đỉnh (`1 → 6`, luồng cực đại = `23`, Min-Cut = `23`).
3. **Bài mẫu 3 / Sample 3 — Chuỗi cung ứng (8 đỉnh)**: Hà Nội → Cảng Cát Lái với nhãn đỉnh dạng pill rõ ràng (phù hợp Dijkstra, K-Shortest Paths, Max Flow, What-If).
4. **Bài mẫu 4 / Sample 4 — Trọng số âm (Bellman-Ford)**: Đồ thị 6 đỉnh có cạnh trọng số âm, không chu trình âm.
5. **Bài mẫu 5 / Sample 5 — Cây khung nhỏ nhất (MST)**: Đồ thị vô hướng 7 đỉnh dùng cho Kruskal & Prim.

---

## 2. Cài đặt & Chạy Local / Local Development

### Yêu cầu / Prerequisites
- **Node.js 20+** (khuyến nghị **Node.js 22 LTS**)
- **npm** (trên Windows PowerShell, nếu gặp chính sách chặn `npm.ps1`, dùng `npm.cmd`)

### Các lệnh phát triển / Development Commands
```bash
# 1. Cài đặt dependencies / Install dependencies
npm install

# 2. Chạy song song Vite (frontend) + Express API (backend)
npm run dev

# Hoặc chạy riêng lẻ / Or run separately:
npm run dev:web      # http://localhost:5173
npm run dev:server   # http://localhost:3000

# 3. Kiểm tra TypeScript & Unit Tests
npm run typecheck
npm test

# 4. Build production (Web + Express server)
npm run build
npm start            # http://localhost:3000
```

> **Windows PowerShell note**: If PowerShell blocks `npm.ps1` due to ExecutionPolicy, run `npm.cmd install`, `npm.cmd run dev`, `npm.cmd test`, etc.

---

## 3. Hướng dẫn nhận diện đồ thị vẽ tay / Hand-Drawn Graph Recognition Guide

Ứng dụng hỗ trợ 2 chế độ nhận diện ảnh đồ thị (`Import -> Image` hoặc nút nhận diện ảnh):

### A. Chế độ Offline 100% (Local CV + Tesseract.js OCR)
Không cần Internet hay API key:
1. Tiền xử lý nhị phân hóa ảnh (ngưỡng thích nghi & đóng hình thái).
2. Phát hiện khoang tròn kín làm đỉnh (node) và mask vùng đỉnh.
3. Truy vết thành phần liên thông làm cạnh (edge) và phát hiện đầu mũi tên cho đồ thị có hướng.
4. Dùng **Tesseract.js** (`public/ocr/` đóng gói sẵn cục bộ) để đọc nhãn đỉnh và trọng số cạnh.

**Mẹo vẽ tay để nhận diện Offline chính xác nhất:**
- Vẽ trên nền sáng (giấy trắng hoặc bảng trắng), nét bút đậm rõ ràng.
- Khép kín vòng tròn của từng đỉnh; viết số/chữ cái gọn bên trong vòng tròn.
- Viết trọng số cạnh tách khỏi đường thẳng nối đỉnh một chút.
- Sau khi nhận diện, bạn có thể chỉnh sửa trực tiếp nhãn/trọng số trong hộp thoại xem trước trước khi đưa vào Canvas.

### B. Chế độ AI Vision (Tùy chọn độ chính xác cao / Optional High-Accuracy Mode)
Trong **Cài đặt (Settings)**, bạn có thể chọn:
- **Server Proxy (`/api/recognize`)**: Dùng `GEMINI_API_KEY` hoặc `OPENAI_API_KEY` cấu hình trên máy chủ (an toàn cho bản web công khai).
- **Gemini Direct / OpenAI / Ollama Local**: Nhập trực tiếp API key cá nhân (chỉ lưu trong trình duyệt của bạn) hoặc kết nối `http://localhost:11434` với `llama3.2-vision`.

---

## 4. Đóng gói Windows Portable (`.exe`) / Build Portable Windows `.exe`

```bash
# Build giao diện Vite + Electron main/preload + đóng gói portable .exe
npm run build:exe
```

Kết quả được xuất ra tại:
- `release/KTRQD-Graph-Studio-Portable.exe`

**Ghi chú khi build trên Windows:**
- Nếu máy chưa bật Windows Developer Mode và gặp lỗi giải nén symlink từ `winCodeSign`, hãy chạy kèm biến môi trường:
  ```powershell
  $env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
  npm.cmd run build:exe
  ```
- Bản Portable `.exe` tự động lưu dữ liệu người dùng vào thư mục `ktrqd-data/` cạnh file `.exe` nếu có quyền ghi, hoặc tự động fallback về thư mục dữ liệu chuẩn của Windows nếu đặt ở ổ đĩa chỉ đọc.

---

## 5. Triển khai Web lên Render / 1-Click Render Deployment

Repo đã cấu hình sẵn [`render.yaml`](./render.yaml) (Render Blueprint) và [`server/index.ts`](./server/index.ts):

1. Push repo lên GitHub (lưu ý file video tham chiếu `*.mp4`, `node_modules/`, `release/`, `dist*` đã được loại trừ trong `.gitignore`).
2. Trên [Render Dashboard](https://dashboard.render.com/), chọn **New + -> Blueprint** và kết nối repository.
3. Render tự đọc `render.yaml`:
   - **Build Command**: `npm ci && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/health`
4. *(Tùy chọn)* Thêm biến môi trường `GEMINI_API_KEY` (hoặc `OPENAI_API_KEY` + `OPENAI_BASE_URL` + `VISION_MODEL`) trong Render Environment để kích hoạt tính năng AI Vision qua `/api/recognize`. Nếu bỏ trống, ứng dụng vẫn hoạt động đầy đủ với chế độ **Offline CV + Tesseract.js**.

### Các biến môi trường Server / Server Environment Variables
| Biến / Variable | Mặc định / Default | Mô tả / Description |
|---|---|---|
| `PORT` | `3000` | Cổng HTTP của Express server |
| `GEMINI_API_KEY` | — | API key Google Gemini cho `POST /api/recognize` |
| `OPENAI_API_KEY` | — | API key OpenAI-compatible (dùng nếu không có Gemini key) |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | Endpoint OpenAI-compatible tùy chỉnh |
| `VISION_MODEL` | `gemini-2.5-flash` | Tên model Vision mặc định trên server |

---

## 6. Triển khai bằng Docker / Docker Deployment

```bash
# Build multi-stage image (Node 22 Alpine)
docker build -t ktrqd-graph-studio .

# Chạy container (offline mode)
docker run -p 3000:3000 ktrqd-graph-studio

# Chạy kèm Gemini Vision proxy
docker run -p 3000:3000 -e GEMINI_API_KEY=your_api_key ktrqd-graph-studio
```

Kiểm tra trạng thái server:
```bash
curl http://localhost:3000/health
```

---

## 7. Cấu trúc thư mục / Project Structure

```text
├── electron/               # Electron main & preload (Windows Portable app)
├── server/                 # Express static SPA + /health + /api/recognize proxy
├── build/                  # App icon (256x256 PNG) cho electron-builder
├── public/ocr/             # Tesseract.js worker, WASM core & eng.traineddata.gz (offline)
├── src/
│   ├── engine/             # Thuật toán Dijkstra, Bellman-Ford, Floyd-Warshall, Yen K-SP, Max Flow, MST
│   ├── vision/             # Local CV + Tesseract OCR, Freehand stroke, AI Vision client
│   ├── components/         # Canvas SVG tương tác, Bảng dữ liệu, Playback, Export, Settings
│   ├── store/              # Zustand state management
│   └── i18n/               # Song ngữ Việt / Anh
├── tests/                  # Vitest unit tests cho engine, parsers & CV recognizer
├── electron-builder.yml    # Cấu hình đóng gói KTRQD-Graph-Studio-Portable.exe
├── render.yaml             # Render Blueprint 1-click deploy
├── Dockerfile              # Multi-stage Node 22 Alpine container
└── .github/workflows/      # CI build tự động Windows Portable .exe
```

---

## 8. Giấy phép / License

Phát hành theo giấy phép **MIT License** phục vụ học tập, giảng dạy và nghiên cứu các bài toán tối ưu trên đồ thị (KTRQĐ).

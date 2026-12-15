# Cloud Document Manager

Aplikasi web manajemen dokumen berbasis Cloud Computing menggunakan **Node.js (Express)**, **Supabase Auth**, **Supabase Storage (Private Bucket)**, **PostgreSQL**, dan **Data Virtualization**.

## Fitur Utama
- **Cloud Security (Supabase Auth & RBAC)**: Register, Login, Logout, serta pembagian hak akses:
  - `user`: hanya dapat melihat, mengupload, mendownload (Signed URL), dan menghapus dokumen miliknya sendiri.
  - `admin`: dapat melihat dan mengelola semua dokumen (ditentukan via `user_metadata.role = "admin"`, `app_metadata.role = "admin"`, atau daftar email pada `ADMIN_EMAILS` di `.env`).
- **Cloud Storage**: Upload file menggunakan `multer` (`memoryStorage`) langsung ke Supabase Storage private bucket bernama **`document`** (tanpa huruf `s`), dan menyimpan metadata ke tabel PostgreSQL **`documents`**. Download/preview menggunakan **Signed URL** sementara (60 detik).
- **Data Virtualization (`/api/documents/virtualized`)**: Menggabungkan metadata dari tabel PostgreSQL `documents` dengan status dan ukuran file real-time dari Supabase Storage bucket `document` dalam satu tampilan terpadu tanpa menduplikasi file fisik ke database.
- **Containerization**: Siap dijalankan menggunakan Docker (`node:20-alpine`).

---

## 1. Persiapan Supabase
1. Buat project baru di [Supabase](https://supabase.com).
2. Buka **SQL Editor** dan jalankan isi file [`schema.sql`](./schema.sql) untuk membuat tabel `documents`.
3. Buka **Storage** -> buat bucket baru bernama **`document`** (pastikan **Public bucket** dalam keadaan **OFF / Private**).
4. Ambil kredensial dari **Project Settings -> API**:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`

---

## 2. Menjalankan Secara Lokal
1. Salin `.env.example` menjadi `.env`:
   ```bash
   cp .env.example .env
   ```
   Lalu isi kredensial Supabase Anda di `.env`.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Jalankan server:
   ```bash
   npm start
   ```
4. Buka browser ke `http://localhost:3000`.

### Menjalankan dengan Docker
```bash
docker build -t cloud-document-manager .
docker run -p 3000:3000 --env-file .env cloud-document-manager
```

---

## 3. Deploy ke Render
1. Push repository ini ke GitHub (pastikan `.env` dan `node_modules` tidak ikut ter-push karena sudah ada di `.gitignore`).
2. Masuk ke dashboard [Render](https://render.com) -> **New +** -> **Web Service**.
3. Hubungkan repository GitHub Anda.
4. Pilih Runtime **Docker** (otomatis membaca `Dockerfile`) atau **Node**:
   - Jika memilih **Node**:
     - Build Command: `npm install`
     - Start Command: `npm start`
5. Pada bagian **Environment Variables**, tambahkan:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `PORT` = `3000`
   - `ADMIN_EMAILS` (opsional, contoh: `admin@example.com`)
6. Klik **Create Web Service** dan tunggu hingga status menjadi **Live**.

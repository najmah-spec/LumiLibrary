CREATE DATABASE IF NOT EXISTS lumilibrary_integrasi CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE lumilibrary_integrasi;
SET FOREIGN_KEY_CHECKS=0;
DROP TABLE IF EXISTS loans;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS book_types;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS activities;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS books;
DROP TABLE IF EXISTS members;
DROP TABLE IF EXISTS settings;
SET FOREIGN_KEY_CHECKS=1;

CREATE TABLE categories (
  name VARCHAR(100) PRIMARY KEY,
  code_prefix VARCHAR(10) NOT NULL DEFAULT 'BK'
) ENGINE=InnoDB;

CREATE TABLE book_types (
  name VARCHAR(100) PRIMARY KEY
) ENGINE=InnoDB;

CREATE TABLE books (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code VARCHAR(30) NOT NULL UNIQUE,
  publisher VARCHAR(150) NOT NULL DEFAULT '',
  description TEXT NULL,
  stock INT UNSIGNED NOT NULL DEFAULT 1,
  title VARCHAR(180) NOT NULL,
  author VARCHAR(150) NOT NULL,
  category VARCHAR(100) NOT NULL,
  book_type VARCHAR(100) NOT NULL DEFAULT 'Buku Teks',
  year SMALLINT UNSIGNED NOT NULL,
  isbn VARCHAR(30) NOT NULL DEFAULT '',
  pages SMALLINT UNSIGNED NULL,
  shelf_location VARCHAR(60) NOT NULL DEFAULT '',
  ebook_url VARCHAR(255) NOT NULL DEFAULT '',
  is_promoted TINYINT(1) NOT NULL DEFAULT 0,
  cover MEDIUMTEXT NOT NULL,
  status ENUM('available','borrowed') NOT NULL DEFAULT 'available',
  CONSTRAINT fk_books_category_name FOREIGN KEY (category) REFERENCES categories(name) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_books_book_type FOREIGN KEY (book_type) REFERENCES book_types(name) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE members (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  class_name VARCHAR(120) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  member_type ENUM('mahasiswa','dosen','umum') NOT NULL DEFAULT 'mahasiswa'
) ENGINE=InnoDB;

CREATE TABLE users (
  id INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  username VARCHAR(60) NOT NULL UNIQUE,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  role ENUM('admin','librarian','member') NOT NULL DEFAULT 'member',
  member_id BIGINT UNSIGNED NULL UNIQUE,
  avatar MEDIUMTEXT NULL,
  card_created DATE NULL,
  email_verified TINYINT(1) NOT NULL DEFAULT 0,
  verification_code VARCHAR(20) NULL,
  reset_code VARCHAR(20) NULL,
  reset_expires DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE loans (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  book_id BIGINT UNSIGNED NOT NULL,
  member_id BIGINT UNSIGNED NOT NULL,
  borrow_date DATE NOT NULL,
  due_date DATE NOT NULL,
  return_date DATE NULL,
  fine_amount INT UNSIGNED NOT NULL DEFAULT 0,
  fine_paid TINYINT(1) NOT NULL DEFAULT 0,
  status ENUM('pending','borrowed','returned','rejected') NOT NULL DEFAULT 'borrowed',
  KEY idx_loan_stock (book_id,status),
  KEY idx_loan_member (member_id,status),
  CONSTRAINT fk_loans_book FOREIGN KEY (book_id) REFERENCES books(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_loans_member FOREIGN KEY (member_id) REFERENCES members(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE notifications (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id INT UNSIGNED NULL,
  loan_id BIGINT UNSIGNED NULL,
  notif_type VARCHAR(30) NOT NULL DEFAULT 'info',
  notif_date DATE NULL,
  title VARCHAR(180) NOT NULL,
  text TEXT NOT NULL,
  time VARCHAR(80) NOT NULL,
  read_flag TINYINT(1) NOT NULL DEFAULT 0,
  KEY idx_notif_user (user_id,read_flag),
  KEY idx_notif_loan_date (loan_id,notif_date)
) ENGINE=InnoDB;

CREATE TABLE activities (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  icon VARCHAR(10) NOT NULL,
  text VARCHAR(255) NOT NULL,
  time VARCHAR(80) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE settings (
  id TINYINT UNSIGNED PRIMARY KEY,
  library_name VARCHAR(150) NOT NULL,
  address VARCHAR(255) NOT NULL,
  phone VARCHAR(50) NOT NULL,
  logo MEDIUMTEXT NULL,
  dark TINYINT(1) NOT NULL DEFAULT 0,
  loan_days_mahasiswa TINYINT UNSIGNED NOT NULL DEFAULT 3,
  loan_days_dosen TINYINT UNSIGNED NOT NULL DEFAULT 7,
  loan_days_umum TINYINT UNSIGNED NOT NULL DEFAULT 0,
  max_books_mahasiswa TINYINT UNSIGNED NOT NULL DEFAULT 3,
  max_books_dosen TINYINT UNSIGNED NOT NULL DEFAULT 5,
  fine_per_day INT UNSIGNED NOT NULL DEFAULT 2000
) ENGINE=InnoDB;

INSERT INTO categories (name, code_prefix) VALUES
('Algoritma & Pemrograman', 'AP'),
('Struktur Data', 'SD'),
('Basis Data', 'BD'),
('Pemrograman Web', 'PW'),
('Sistem Operasi', 'SO'),
('Jaringan Komputer', 'JK'),
('RPL', 'RPL'),
('Analisis Sistem', 'AS'),
('PBO', 'PBO'),
('Kecerdasan Buatan', 'KB'),
('Matematika Diskrit', 'MD'),
('Sistem Digital', 'SDG'),
('IMK', 'IMK'),
('Keamanan', 'KMN'),
('Cloud Computing', 'CC'),
('Fiksi', 'FKS'),
('Non-Fiksi', 'NFK'),
('Pelajaran', 'PLJ'),
('Sejarah', 'SJR'),
('Bahasa Indonesia', 'BIN'),
('Agama', 'AGM'),
('Romance', 'ROM');

INSERT INTO book_types (name) VALUES
('Buku Teks'),
('Buku Referensi'),
('Monograf'),
('Fiksi'),
('Komik'),
('Skripsi / Tugas Akhir'),
('Artikel / Jurnal'),
('E-Book');

INSERT INTO books (code,title,author,category,book_type,year,cover,status,is_promoted,shelf_location) VALUES
('AP001','Dasar Algoritma dan Pemrograman','Abdul Kadir','Algoritma & Pemrograman','Buku Teks',2022,'assets/cover-1.svg','available',1,'Rak A-01'),
('SD001','Struktur Data dan Algoritma','Rosa A.S. & M. Shalahuddin','Struktur Data','Buku Teks',2021,'assets/cover-2.svg','available',0,'Rak A-02'),
('BD001','Sistem Basis Data','Fathansyah','Basis Data','Buku Teks',2022,'assets/cover-3.svg','available',0,'Rak A-03'),
('PW001','Pemrograman Web Modern','Budi Raharjo','Pemrograman Web','Buku Teks',2023,'assets/cover-4.svg','available',1,'Rak A-04'),
('SO001','Sistem Operasi','Abdul Kadir','Sistem Operasi','Buku Teks',2021,'assets/cover-5.svg','available',0,'Rak B-01'),
('JK001','Jaringan Komputer','Melwin Syafrizal','Jaringan Komputer','Buku Teks',2022,'assets/cover-6.svg','available',0,'Rak B-02'),
('RPL001','Rekayasa Perangkat Lunak','Ian Sommerville','RPL','Buku Referensi',2020,'assets/cover-7.svg','available',0,'Rak B-03'),
('AS001','Analisis dan Perancangan Sistem','Hanif Al Fatta','Analisis Sistem','Buku Teks',2021,'assets/cover-8.svg','available',0,'Rak B-04'),
('PBO001','Pemrograman Berorientasi Objek','Rosa A.S. & M. Shalahuddin','PBO','Buku Teks',2022,'assets/cover-9.svg','available',0,'Rak C-01'),
('KB001','Kecerdasan Buatan','Suyanto','Kecerdasan Buatan','Buku Referensi',2021,'assets/cover-10.svg','available',0,'Rak C-02'),
('MD001','Matematika Diskrit untuk Informatika','Rinaldi Munir','Matematika Diskrit','Buku Teks',2023,'assets/cover-11.svg','available',0,'Rak C-03'),
('SDG001','Sistem Digital','Floyd','Sistem Digital','Buku Referensi',2020,'assets/cover-12.svg','available',0,'Rak C-04'),
('IMK001','Interaksi Manusia dan Komputer','Jenny Preece','IMK','Buku Referensi',2021,'assets/cover-13.svg','available',0,'Rak D-01'),
('KMN001','Keamanan Komputer dan Jaringan','William Stallings','Keamanan','Buku Referensi',2022,'assets/cover-14.svg','available',0,'Rak D-02'),
('CC001','Cloud Computing dan Teknologi Internet','Thomas Erl','Cloud Computing','Monograf',2023,'assets/cover-15.svg','available',0,'Rak D-03');

INSERT INTO books(code,title,author,category,book_type,year,cover,status,publisher,stock,description,is_promoted,shelf_location) VALUES
('FKS001','Laskar Pelangi','Andrea Hirata','Fiksi','Fiksi',2005,'assets/perpsta/Laskar-Pelangi.jpg','available','Bentang Pustaka',5,'Kisah perjuangan pendidikan anak-anak Belitung.',1,'Rak E-01'),
('FKS002','Bumi Manusia','Pramoedya Ananta Toer','Fiksi','Fiksi',2005,'assets/perpsta/Bumi-Manusia.jpg','available','Lentera Dipantara',4,'Roman sejarah Tetralogi Buru.',0,'Rak E-02'),
('NFK001','Filosofi Teras','Henry Manampiring','Non-Fiksi','Buku Referensi',2018,'assets/perpsta/Filosofi-Teras.jpg','available','Kompas Penerbit Buku',4,'Pengantar filsafat Stoisisme.',1,'Rak E-03'),
('NFK002','Atomic Habits','James Clear','Non-Fiksi','Buku Referensi',2019,'assets/perpsta/Atomic-Habits.jpg','available','Gramedia Pustaka Utama',3,'Membangun kebiasaan baik melalui perubahan kecil.',0,'Rak E-04'),
('PLJ001','Pemrograman Web Dinamis dengan PHP dan MySQL','Budi Raharjo','Pelajaran','Buku Teks',2022,'assets/perpsta/web.jpg','available','Informatika Bandung',5,'Buku ajar pengembangan web PHP dan MySQL.',0,'Rak A-05');

INSERT INTO users (username,email,password_hash,full_name,role,member_id,email_verified) VALUES
('admin','admin@lumilibrary_integrasi.local','$2y$12$NDK8XcinPO4ShfqPEZmmVuMRid8yVF8QFNhMplpOzmruGyp7g7dHa','Administrator LumiLibrary','admin',NULL,1);

INSERT INTO settings (id,library_name,address,phone,dark,loan_days_mahasiswa,loan_days_dosen,loan_days_umum,max_books_mahasiswa,max_books_dosen,fine_per_day)
VALUES (1,'LumiLibrary','Perpustakaan Teknik Informatika','08xx-xxxx-xxxx',0,3,7,0,3,5,2000);

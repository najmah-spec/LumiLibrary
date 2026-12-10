<?php
declare(strict_types=1);
session_set_cookie_params(['httponly'=>true,'samesite'=>'Strict','secure'=>!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS']!=='off']);
session_start();
date_default_timezone_set('Asia/Jakarta');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
$config = require __DIR__ . '/config.php';

function out(bool $success, $data = null, string $message = ''): never {
    http_response_code($success ? 200 : 400);
    echo json_encode(['success'=>$success,'data'=>$data,'message'=>$message], JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

try {
    $dsn = "mysql:host={$config['host']};dbname={$config['db']};charset={$config['charset']}";
    $pdo = new PDO($dsn, $config['user'], $config['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success'=>false,'message'=>'Database belum terhubung. Import database.sql lalu cek api/config.php.'], JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function stmt(PDO $p, string $sql, array $args = []): PDOStatement {
    $s = $p->prepare($sql);
    $s->execute($args);
    return $s;
}

function generateCodePrefix(string $name): string {
    $clean = strtoupper(preg_replace('/[^A-Za-z0-9\s]/', '', $name));
    $words = array_values(array_filter(preg_split('/\s+/', trim($clean))));
    if (count($words) >= 2) {
        $p = '';
        foreach ($words as $w) { $p .= $w[0]; }
        return substr($p, 0, 4);
    }
    $single = $words[0] ?? 'BK';
    return substr($single, 0, 3) ?: 'BK';
}

function ensureSchema(PDO $p): void {
    static $checked = false;
    if ($checked) return;
    $checked = true;
    try {
        $hasBookTypes = (bool)$p->query("SHOW TABLES LIKE 'book_types'")->fetchColumn();
        if (!$hasBookTypes) {
            $p->exec("CREATE TABLE IF NOT EXISTS book_types (name VARCHAR(100) PRIMARY KEY) ENGINE=InnoDB");
            $p->exec("INSERT IGNORE INTO book_types (name) VALUES ('Buku Teks'),('Buku Referensi'),('Monograf'),('Fiksi'),('Komik'),('Skripsi / Tugas Akhir'),('Artikel / Jurnal'),('E-Book')");
        }
        $cols = $p->query("SHOW COLUMNS FROM categories")->fetchAll(PDO::FETCH_COLUMN);
        if (!in_array('code_prefix', $cols, true)) {
            $p->exec("ALTER TABLE categories ADD COLUMN code_prefix VARCHAR(10) NOT NULL DEFAULT 'BK'");
            $cats = $p->query("SELECT name FROM categories")->fetchAll(PDO::FETCH_COLUMN);
            foreach ($cats as $c) {
                stmt($p, "UPDATE categories SET code_prefix=? WHERE name=?", [generateCodePrefix($c), $c]);
            }
        }
        $bCols = $p->query("SHOW COLUMNS FROM books")->fetchAll(PDO::FETCH_COLUMN);
        if (!in_array('book_type', $bCols, true)) {
            $p->exec("ALTER TABLE books ADD COLUMN book_type VARCHAR(100) NOT NULL DEFAULT 'Buku Teks', ADD COLUMN isbn VARCHAR(30) NOT NULL DEFAULT '', ADD COLUMN pages SMALLINT UNSIGNED NULL, ADD COLUMN shelf_location VARCHAR(60) NOT NULL DEFAULT '', ADD COLUMN ebook_url VARCHAR(255) NOT NULL DEFAULT '', ADD COLUMN is_promoted TINYINT(1) NOT NULL DEFAULT 0");
        }
        $mCols = $p->query("SHOW COLUMNS FROM members")->fetchAll(PDO::FETCH_COLUMN);
        if (!in_array('member_type', $mCols, true)) {
            $p->exec("ALTER TABLE members ADD COLUMN member_type ENUM('mahasiswa','dosen','umum') NOT NULL DEFAULT 'mahasiswa'");
        }
        $uCols = $p->query("SHOW COLUMNS FROM users")->fetchAll(PDO::FETCH_COLUMN);
        if (!in_array('email_verified', $uCols, true)) {
            $p->exec("ALTER TABLE users ADD COLUMN email_verified TINYINT(1) NOT NULL DEFAULT 1, ADD COLUMN verification_code VARCHAR(20) NULL, ADD COLUMN reset_code VARCHAR(20) NULL, ADD COLUMN reset_expires DATETIME NULL");
        }
        $lCols = $p->query("SHOW COLUMNS FROM loans")->fetchAll(PDO::FETCH_COLUMN);
        if (!in_array('fine_amount', $lCols, true)) {
            $p->exec("ALTER TABLE loans ADD COLUMN fine_amount INT UNSIGNED NOT NULL DEFAULT 0");
            $p->exec("ALTER TABLE loans MODIFY COLUMN status ENUM('pending','borrowed','returned','rejected') NOT NULL DEFAULT 'borrowed'");
        }
        $nCols = $p->query("SHOW COLUMNS FROM notifications")->fetchAll(PDO::FETCH_COLUMN);
        if (!in_array('user_id', $nCols, true)) {
            $p->exec("ALTER TABLE notifications ADD COLUMN user_id INT UNSIGNED NULL, ADD COLUMN loan_id BIGINT UNSIGNED NULL, ADD COLUMN notif_type VARCHAR(30) NOT NULL DEFAULT 'info', ADD COLUMN notif_date DATE NULL");
        }
        $sCols = $p->query("SHOW COLUMNS FROM settings")->fetchAll(PDO::FETCH_COLUMN);
        if (!in_array('fine_per_day', $sCols, true)) {
            $p->exec("ALTER TABLE settings ADD COLUMN loan_days_mahasiswa TINYINT UNSIGNED NOT NULL DEFAULT 3, ADD COLUMN loan_days_dosen TINYINT UNSIGNED NOT NULL DEFAULT 7, ADD COLUMN loan_days_umum TINYINT UNSIGNED NOT NULL DEFAULT 0, ADD COLUMN max_books_mahasiswa TINYINT UNSIGNED NOT NULL DEFAULT 3, ADD COLUMN max_books_dosen TINYINT UNSIGNED NOT NULL DEFAULT 5, ADD COLUMN fine_per_day INT UNSIGNED NOT NULL DEFAULT 2000");
        }
    } catch (Throwable $e) {
        error_log('LumiLibrary schema check: ' . $e->getMessage());
    }
}
ensureSchema($pdo);

function user(): ?array {
    global $pdo;
    if (empty($_SESSION['user'])) return null;
    $r = stmt($pdo, 'SELECT id,username,email,full_name AS name,role,member_id,avatar,card_created AS cardCreated,email_verified AS emailVerified FROM users WHERE id=?', [$_SESSION['user']['id']])->fetch();
    if (!$r) {
        unset($_SESSION['user']);
        return null;
    }
    $r['id'] = (int)$r['id'];
    $r['member_id'] = $r['member_id'] ? (int)$r['member_id'] : null;
    $r['emailVerified'] = (bool)$r['emailVerified'];
    return $_SESSION['user'] = $r;
}

function requireLogin(): array { $u = user(); if (!$u) out(false, null, 'Silakan login terlebih dahulu.'); return $u; }
function requireStaff(): array { $u = requireLogin(); if (!in_array($u['role'], ['admin','librarian'], true)) out(false, null, 'Akses khusus admin/pustakawan.'); return $u; }
function requireAdmin(): array { $u = requireLogin(); if ($u['role'] !== 'admin') out(false, null, 'Akses khusus administrator.'); return $u; }

function getSettings(PDO $p): array {
    $s = $p->query('SELECT library_name AS libraryName,address,phone,dark,logo,loan_days_mahasiswa AS loanDaysMahasiswa,loan_days_dosen AS loanDaysDosen,loan_days_umum AS loanDaysUmum,max_books_mahasiswa AS maxBooksMahasiswa,max_books_dosen AS maxBooksDosen,fine_per_day AS finePerDay FROM settings WHERE id=1')->fetch();
    if (!$s) {
        return ['libraryName'=>'LumiLibrary','address'=>'','phone'=>'','dark'=>false,'logo'=>null,'loanDaysMahasiswa'=>3,'loanDaysDosen'=>7,'loanDaysUmum'=>0,'maxBooksMahasiswa'=>3,'maxBooksDosen'=>5,'finePerDay'=>2000];
    }
    $s['dark'] = (bool)$s['dark'];
    $s['loanDaysMahasiswa'] = (int)$s['loanDaysMahasiswa'];
    $s['loanDaysDosen'] = (int)$s['loanDaysDosen'];
    $s['loanDaysUmum'] = (int)$s['loanDaysUmum'];
    $s['maxBooksMahasiswa'] = (int)$s['maxBooksMahasiswa'];
    $s['maxBooksDosen'] = (int)$s['maxBooksDosen'];
    $s['finePerDay'] = (int)$s['finePerDay'];
    return $s;
}

function loanRulesForMember(array $settings, string $memberType): array {
    return match ($memberType) {
        'dosen' => ['days' => (int)$settings['loanDaysDosen'], 'maxBooks' => (int)$settings['maxBooksDosen']],
        'umum' => ['days' => (int)$settings['loanDaysUmum'], 'maxBooks' => (int)$settings['loanDaysUmum'] > 0 ? 1 : 0],
        default => ['days' => (int)$settings['loanDaysMahasiswa'], 'maxBooks' => (int)$settings['maxBooksMahasiswa']],
    };
}

function notifyUser(PDO $p, ?int $userId, ?int $loanId, string $type, string $title, string $message, ?string $notifDate = null): void {
    stmt($p, 'INSERT INTO notifications(user_id,loan_id,notif_type,notif_date,title,text,time) VALUES(?,?,?,?,?,?,?)', [
        $userId, $loanId, $type, $notifDate, $title, $message, date('d/m/Y H:i')
    ]);
}

function logAction(PDO $p, string $title, string $message): void {
    stmt($p, 'INSERT INTO activities(icon,text,time) VALUES(?,?,?)', ['•', preg_replace('/^(.{0,250}).*$/us', '$1', $message), date('d/m/Y H:i')]);
    notifyUser($p, null, null, 'activity', $title, $message);
}

function sendLibraryEmail(string $to, string $subject, string $message): bool {
    $cfg = require __DIR__ . '/email_config.php';
    if (empty($cfg['enabled']) || empty($cfg['host']) || empty($cfg['username']) || empty($cfg['password']) || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
        return false;
    }
    $host = $cfg['host'];
    $port = (int)$cfg['port'];
    $transport = ($cfg['encryption'] ?? 'tls') === 'ssl' ? 'ssl://' : 'tcp://';
    $fp = @stream_socket_client($transport . $host . ':' . $port, $errno, $errstr, 12, STREAM_CLIENT_CONNECT);
    if (!$fp) return false;
    stream_set_timeout($fp, 12);
    $read = function () use ($fp) {
        $out = '';
        do {
            $line = fgets($fp, 515);
            if ($line === false) break;
            $out .= $line;
        } while (isset($line[3]) && $line[3] === '-');
        return $out;
    };
    $cmd = function (string $line, array $ok) use ($fp, $read) {
        fwrite($fp, $line . "\r\n");
        $r = $read();
        $code = (int)substr($r, 0, 3);
        if (!in_array($code, $ok, true)) throw new RuntimeException('SMTP error ' . $code);
        return $r;
    };
    try {
        $greet = $read();
        if ((int)substr($greet, 0, 3) !== 220) throw new RuntimeException('SMTP greeting failed');
        $cmd('EHLO lumilibrary.local', [250]);
        if (($cfg['encryption'] ?? 'tls') === 'tls') {
            $cmd('STARTTLS', [220]);
            if (!stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) throw new RuntimeException('TLS failed');
            $cmd('EHLO lumilibrary.local', [250]);
        }
        $cmd('AUTH LOGIN', [334]);
        $cmd(base64_encode($cfg['username']), [334]);
        $cmd(base64_encode($cfg['password']), [235]);
        $from = $cfg['from_email'] ?: $cfg['username'];
        $cmd('MAIL FROM:<' . $from . '>', [250]);
        $cmd('RCPT TO:<' . $to . '>', [250, 251]);
        $cmd('DATA', [354]);
        $headers = 'From: ' . ($cfg['from_name'] ?? 'Perpustakaan') . ' <' . $from . ">\r\n" . 'To: ' . $to . "\r\n" . 'Subject: =?UTF-8?B?' . base64_encode($subject) . "?=\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\n";
        $body = $headers . "\r\n" . str_replace("\n.", "\n..", $message) . "\r\n.";
        $cmd($body, [250]);
        $cmd('QUIT', [221]);
        fclose($fp);
        return true;
    } catch (Throwable $e) {
        fclose($fp);
        error_log('LumiLibrary email: ' . $e->getMessage());
        return false;
    }
}

function emailLoanNotice(PDO $p, int $memberId, int $bookId, string $kind, string $date, string $due = '', int $fine = 0): void {
    $cfg = require __DIR__ . '/email_config.php';
    $r = stmt($p, 'SELECT u.email,m.name,b.title,b.code FROM members m JOIN users u ON u.member_id=m.id JOIN books b ON b.id=? WHERE m.id=?', [$bookId, $memberId])->fetch();
    if (!$r) return;
    $lib = $p->query('SELECT library_name FROM settings WHERE id=1')->fetchColumn() ?: 'Perpustakaan';
    $subject = match ($kind) {
        'borrow' => 'Konfirmasi Peminjaman Buku',
        'return' => 'Konfirmasi Pengembalian Buku',
        'overdue' => 'Peringatan Keterlambatan Buku',
        default => 'Informasi Sirkulasi Buku',
    };
    $activity = match ($kind) {
        'borrow' => 'Peminjaman',
        'return' => 'Pengembalian',
        'overdue' => 'Peringatan Keterlambatan',
        default => 'Transaksi',
    };
    $body = "Yth. {$r['name']},\n\n{$activity} buku Anda pada {$lib}:\nBuku: {$r['title']}\nKode buku: {$r['code']}\nTanggal: {$date}";
    if ($due !== '') $body .= "\nBatas pengembalian: {$due}";
    if ($fine > 0) $body .= "\nDenda keterlambatan: Rp " . number_format($fine, 0, ',', '.');
    $body .= "\n\nTerima kasih.\n{$lib}";
    sendLibraryEmail($r['email'], $subject, $body);
    if ($kind !== 'overdue' && !empty($cfg['admin_email']) && filter_var($cfg['admin_email'], FILTER_VALIDATE_EMAIL)) {
        sendLibraryEmail($cfg['admin_email'], 'Notifikasi ' . $subject, $body);
    }
}

function syncOverdueNotifications(PDO $p, array $settings): void {
    try {
        $today = date('Y-m-d');
        $finePerDay = (int)$settings['finePerDay'];
        $rows = stmt($p, "SELECT l.id AS loanId,l.book_id,l.member_id,l.due_date,b.title,b.code,m.name AS memberName,u.id AS userId,u.email FROM loans l JOIN books b ON b.id=l.book_id JOIN members m ON m.id=l.member_id LEFT JOIN users u ON u.member_id=m.id WHERE l.status='borrowed' AND l.due_date < ?", [$today])->fetchAll();
        foreach ($rows as $r) {
            $exists = stmt($p, "SELECT id FROM notifications WHERE loan_id=? AND notif_type='overdue' AND notif_date=? LIMIT 1", [(int)$r['loanId'], $today])->fetchColumn();
            if ($exists) continue;
            $days = max(1, (int)(new DateTime($r['due_date']))->diff(new DateTime($today))->format('%r%a'));
            $fine = $days * $finePerDay;
            $fineText = 'Rp ' . number_format($fine, 0, ',', '.');
            if (!empty($r['userId'])) {
                notifyUser(
                    $p,
                    (int)$r['userId'],
                    (int)$r['loanId'],
                    'overdue',
                    'Peringatan Keterlambatan Buku',
                    "Buku \"{$r['title']}\" ({$r['code']}) melewati jatuh tempo {$r['due_date']} ({$days} hari). Denda berjalan: {$fineText}. Segera kembalikan ke pustakawan.",
                    $today
                );
            }
            notifyUser(
                $p,
                null,
                (int)$r['loanId'],
                'overdue',
                'Pinjaman Terlambat',
                "{$r['memberName']} terlambat {$days} hari mengembalikan \"{$r['title']}\" ({$r['code']}). Denda berjalan: {$fineText}.",
                $today
            );
            emailLoanNotice($p, (int)$r['member_id'], (int)$r['book_id'], 'overdue', $today, $r['due_date'], $fine);
        }
    } catch (Throwable $e) {
        error_log('LumiLibrary overdue sync: ' . $e->getMessage());
    }
}

function fetchAllData(PDO $p, array $u): array {
    $staff = in_array($u['role'], ['admin', 'librarian'], true);
    $settings = getSettings($p);
    syncOverdueNotifications($p, $settings);

    $books = $p->query("SELECT b.id,b.code,b.title,b.author,b.category,b.book_type AS bookType,b.year,b.isbn,b.pages,b.shelf_location AS shelfLocation,b.ebook_url AS ebookUrl,b.is_promoted AS isPromoted,b.cover,b.publisher,b.description,b.stock, b.stock-COALESCE(l.n,0) AS availableStock FROM books b LEFT JOIN (SELECT book_id,COUNT(*) n FROM loans WHERE status='borrowed' GROUP BY book_id) l ON b.id=l.book_id ORDER BY b.is_promoted DESC, b.id ASC")->fetchAll();
    foreach ($books as &$b) {
        $b['id'] = (int)$b['id'];
        $b['year'] = (int)$b['year'];
        $b['stock'] = (int)$b['stock'];
        $b['availableStock'] = max(0, (int)$b['availableStock']);
        $b['isPromoted'] = (bool)$b['isPromoted'];
        $b['pages'] = $b['pages'] !== null ? (int)$b['pages'] : null;
        $b['status'] = $b['availableStock'] > 0 ? 'available' : 'borrowed';
    }
    unset($b);

    $categories = $p->query('SELECT name, code_prefix AS codePrefix FROM categories ORDER BY name')->fetchAll();
    $bookTypes = $p->query('SELECT name FROM book_types ORDER BY name')->fetchAll(PDO::FETCH_COLUMN);

    $ms = 'SELECT m.id,m.name,m.class_name AS className,m.phone,m.member_type AS memberType,u.username,u.email,u.card_created AS cardCreated,u.email_verified AS emailVerified FROM members m LEFT JOIN users u ON u.member_id=m.id';
    $members = $staff ? $p->query($ms . ' ORDER BY m.id')->fetchAll() : stmt($p, $ms . ' WHERE m.id=?', [$u['member_id']])->fetchAll();
    foreach ($members as &$m) {
        $m['id'] = (int)$m['id'];
        $m['emailVerified'] = (bool)($m['emailVerified'] ?? true);
    }
    unset($m);

    $loanSql = 'SELECT id,book_id AS bookId,member_id AS memberId,borrow_date AS borrowDate,due_date AS dueDate,return_date AS returnDate,fine_amount AS fineAmount,fine_paid AS finePaid,status FROM loans';
    $loans = $staff ? $p->query($loanSql . ' ORDER BY id DESC')->fetchAll() : stmt($p, $loanSql . ' WHERE member_id=? ORDER BY id DESC', [$u['member_id']])->fetchAll();
    foreach ($loans as &$l) {
        $l['id'] = (int)$l['id'];
        $l['bookId'] = (int)$l['bookId'];
        $l['memberId'] = (int)$l['memberId'];
        $l['fineAmount'] = (int)$l['fineAmount'];
        $l['finePaid'] = (int)$l['finePaid'];
    }
    unset($l);

    if ($staff) {
        $notifications = $p->query('SELECT id,title,text,time,notif_type AS type,read_flag AS `read` FROM notifications WHERE user_id IS NULL ORDER BY id DESC LIMIT 60')->fetchAll();
    } else {
        $notifications = stmt($p, 'SELECT id,title,text,time,notif_type AS type,read_flag AS `read` FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 60', [$u['id']])->fetchAll();
    }

    $activities = $staff ? $p->query('SELECT id,icon,text,time FROM activities ORDER BY id DESC LIMIT 50')->fetchAll() : [];
    $accounts = $u['role'] === 'admin' ? $p->query("SELECT id,username,email,full_name AS name,role FROM users WHERE role IN ('admin','librarian') ORDER BY id")->fetchAll() : [];
    return compact('books', 'categories', 'bookTypes', 'members', 'loans', 'notifications', 'activities', 'settings', 'accounts');
}

function imageValue(string $v): bool { return preg_match('#^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$#D', $v) === 1 && strlen($v) < 1500000; }
function coverValue(string $v): bool { return imageValue($v) || preg_match('#^assets/(?:cover-[0-9]+\.svg|perpsta/[A-Za-z0-9-]+\.jpg)$#D', $v) === 1; }
function done(PDO $p, string $message): never { out(true, fetchAllData($p, requireLogin()), $message); }

function resolveMemberId(PDO $p, string $code): int {
    $c = trim($code);
    if ($c === '') return 0;
    if (preg_match('/^LL-0*([0-9]+)$/i', $c, $m)) {
        $id = (int)$m[1];
        return (int)stmt($p, 'SELECT id FROM members WHERE id=?', [$id])->fetchColumn();
    }
    $id = stmt($p, 'SELECT member_id FROM users WHERE username=? AND member_id IS NOT NULL LIMIT 1', [$c])->fetchColumn();
    return $id ? (int)$id : 0;
}

function resolveBookId(PDO $p, string $code): int {
    $c = trim($code);
    if ($c === '') return 0;
    $id = stmt($p, 'SELECT id FROM books WHERE code=? LIMIT 1', [$c])->fetchColumn();
    return $id ? (int)$id : 0;
}

function computeDueDate(string $borrowDate, int $days): string {
    return date('Y-m-d', strtotime($borrowDate . ' +' . max(0, $days) . ' days'));
}

function computeFine(string $dueDate, string $endDate, int $finePerDay): int {
    $days = max(0, (int)(new DateTime($dueDate))->diff(new DateTime($endDate))->format('%r%a'));
    return $days * $finePerDay;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'GET') {
    $action = $_GET['action'] ?? 'all';
    if ($action === 'me') out(true, user());
    if ($action === 'brand') out(true, $pdo->query('SELECT library_name AS libraryName,logo FROM settings WHERE id=1')->fetch());
    if ($action === 'all') out(true, fetchAllData($pdo, requireLogin()));
    out(false, null, 'Aksi tidak dikenal.');
}

if ($method !== 'POST' || stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
    out(false, null, 'Metode tidak didukung.');
}
$body = json_decode(file_get_contents('php://input'), true);
if (!is_array($body)) out(false, null, 'Payload tidak valid.');
$action = $body['action'] ?? '';

if ($action === 'login') {
    $identity = trim((string)($body['identity'] ?? ''));
    $password = (string)($body['password'] ?? '');
    $st = $pdo->prepare('SELECT id,username,email,password_hash,full_name,role,member_id,avatar,card_created,email_verified FROM users WHERE username=? OR email=? LIMIT 1');
    $st->execute([$identity, $identity]);
    $u = $st->fetch();
    if (!$u || !password_verify($password, $u['password_hash'])) {
        out(false, null, 'Username/email atau password salah.');
    }
    if ($u['role'] === 'member' && !(int)$u['email_verified']) {
        $cfg = require __DIR__ . '/email_config.php';
        $code = $u['verification_code'] ?: (string)random_int(100000, 999999);
        if (!$u['verification_code']) {
            stmt($pdo, 'UPDATE users SET verification_code=? WHERE id=?', [$code, (int)$u['id']]);
        }
        $sent = sendLibraryEmail($u['email'], 'Kode Verifikasi Akun Perpustakaan', "Kode verifikasi email Anda adalah: {$code}");
        out(false, [
            'needsVerification' => true,
            'email' => $u['email'],
            'devCode' => ($sent || !empty($cfg['enabled'])) ? null : $code
        ], 'Akun belum diverifikasi. Silakan masukkan kode verifikasi email.');
    }
    session_regenerate_id(true);
    $_SESSION['user'] = [
        'cardCreated' => $u['card_created'],
        'id' => (int)$u['id'],
        'username' => $u['username'],
        'email' => $u['email'],
        'name' => $u['full_name'],
        'role' => $u['role'],
        'member_id' => $u['member_id'] ? (int)$u['member_id'] : null,
        'avatar' => $u['avatar'] ?? null,
        'emailVerified' => (bool)$u['email_verified']
    ];
    out(true, $_SESSION['user'], 'Login berhasil.');
}

if ($action === 'register') {
    $name = trim((string)($body['name'] ?? ''));
    $username = trim((string)($body['username'] ?? ''));
    $email = trim((string)($body['email'] ?? ''));
    $class = trim((string)($body['className'] ?? ''));
    $phone = trim((string)($body['phone'] ?? ''));
    $memberType = in_array($body['memberType'] ?? 'mahasiswa', ['mahasiswa','dosen','umum'], true) ? $body['memberType'] : 'mahasiswa';
    $password = (string)($body['password'] ?? '');
    if ($name === '' || $username === '' || $email === '' || $class === '' || $password === '') {
        out(false, null, 'Semua data wajib diisi.');
    }
    if (strlen($password) < 6) out(false, null, 'Password minimal 6 karakter.');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) out(false, null, 'Format email tidak valid.');
    try {
        $pdo->beginTransaction();
        $st = $pdo->prepare('SELECT COUNT(*) FROM users WHERE username=? OR email=?');
        $st->execute([$username, $email]);
        if ((int)$st->fetchColumn() > 0) throw new Exception('Username atau email sudah digunakan.');
        $st = $pdo->prepare('INSERT INTO members(name,class_name,phone,member_type) VALUES(?,?,?,?)');
        $st->execute([$name, $class, $phone, $memberType]);
        $memberId = (int)$pdo->lastInsertId();
        $code = (string)random_int(100000, 999999);
        $st = $pdo->prepare("INSERT INTO users(username,email,password_hash,full_name,role,member_id,email_verified,verification_code) VALUES(?,?,?,?,'member',?,0,?)");
        $st->execute([$username, $email, password_hash($password, PASSWORD_DEFAULT), $name, $memberId, $code]);
        $pdo->commit();
        $cfg = require __DIR__ . '/email_config.php';
        $lib = $pdo->query('SELECT library_name FROM settings WHERE id=1')->fetchColumn() ?: 'LumiLibrary';
        $sent = sendLibraryEmail($email, "Verifikasi Email Akun {$lib}", "Halo {$name},\n\nKode verifikasi email Anda adalah: {$code}\n\nMasukkan kode ini di halaman verifikasi untuk mengaktifkan akun.");
        $msg = $sent ? 'Pendaftaran berhasil. Kode verifikasi telah dikirim ke email Anda.' : 'Pendaftaran berhasil. Masukkan kode verifikasi untuk mengaktifkan akun.';
        out(true, [
            'needsVerification' => true,
            'email' => $email,
            'devCode' => ($sent || !empty($cfg['enabled'])) ? null : $code
        ], $msg);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        out(false, null, $e instanceof PDOException ? 'Data tidak dapat disimpan. Periksa username dan email.' : $e->getMessage());
    }
}

if ($action === 'verifyEmail') {
    $email = trim((string)($body['email'] ?? ''));
    $code = trim((string)($body['code'] ?? ''));
    if (!$email || !$code) out(false, null, 'Email dan kode verifikasi wajib diisi.');
    $u = stmt($pdo, 'SELECT id,username,email,full_name,role,member_id,avatar,card_created,verification_code,email_verified FROM users WHERE email=? LIMIT 1', [$email])->fetch();
    if (!$u) out(false, null, 'Akun tidak ditemukan.');
    if ((int)$u['email_verified']) out(false, null, 'Email sudah terverifikasi. Silakan login.');
    if ($u['verification_code'] !== $code) out(false, null, 'Kode verifikasi tidak cocok.');
    stmt($pdo, 'UPDATE users SET email_verified=1, verification_code=NULL WHERE id=?', [(int)$u['id']]);
    session_regenerate_id(true);
    $_SESSION['user'] = [
        'cardCreated' => $u['card_created'],
        'id' => (int)$u['id'],
        'username' => $u['username'],
        'email' => $u['email'],
        'name' => $u['full_name'],
        'role' => $u['role'],
        'member_id' => $u['member_id'] ? (int)$u['member_id'] : null,
        'avatar' => $u['avatar'] ?? null,
        'emailVerified' => true
    ];
    out(true, $_SESSION['user'], 'Email berhasil diverifikasi. Selamat datang!');
}

if ($action === 'resendVerification') {
    $email = trim((string)($body['email'] ?? ''));
    $u = stmt($pdo, 'SELECT id,full_name,email_verified FROM users WHERE email=? LIMIT 1', [$email])->fetch();
    if (!$u) out(false, null, 'Email tidak terdaftar.');
    if ((int)$u['email_verified']) out(false, null, 'Email sudah terverifikasi.');
    $code = (string)random_int(100000, 999999);
    stmt($pdo, 'UPDATE users SET verification_code=? WHERE id=?', [$code, (int)$u['id']]);
    $cfg = require __DIR__ . '/email_config.php';
    $sent = sendLibraryEmail($email, 'Kode Verifikasi Baru', "Halo {$u['full_name']},\n\nKode verifikasi email terbaru Anda adalah: {$code}");
    out(true, ['email' => $email, 'devCode' => ($sent || !empty($cfg['enabled'])) ? null : $code], $sent ? 'Kode verifikasi baru telah dikirim ke email.' : 'Kode verifikasi baru dibuat.');
}

if ($action === 'forgotPassword') {
    $email = trim((string)($body['email'] ?? ''));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) out(false, null, 'Masukkan format email yang valid.');
    $u = stmt($pdo, 'SELECT id,full_name,role FROM users WHERE email=? LIMIT 1', [$email])->fetch();
    if (!$u) out(false, null, 'Email tidak ditemukan dalam sistem.');
    if ($u['role'] === 'admin') {
        out(false, null, 'Password administrator super dikelola melalui konfigurasi sistem/database, bukan melalui form reset publik.');
    }
    $code = (string)random_int(100000, 999999);
    $expires = date('Y-m-d H:i:s', time() + 900);
    stmt($pdo, 'UPDATE users SET reset_code=?, reset_expires=? WHERE id=?', [$code, $expires, (int)$u['id']]);
    $cfg = require __DIR__ . '/email_config.php';
    $sent = sendLibraryEmail($email, 'Kode Reset Password Perpustakaan', "Halo {$u['full_name']},\n\nKode reset password Anda adalah: {$code}\nBerlaku selama 15 menit.");
    out(true, ['email' => $email, 'devCode' => ($sent || !empty($cfg['enabled'])) ? null : $code], $sent ? 'Kode reset password dikirim ke email Anda.' : 'Kode reset password telah dibuat.');
}

if ($action === 'resetPassword') {
    $email = trim((string)($body['email'] ?? ''));
    $code = trim((string)($body['code'] ?? ''));
    $new = (string)($body['newPassword'] ?? '');
    if (!$email || !$code || strlen($new) < 6) out(false, null, 'Lengkapi email, kode verifikasi, dan password baru (min. 6 karakter).');
    $u = stmt($pdo, 'SELECT id,reset_code,reset_expires,role FROM users WHERE email=? LIMIT 1', [$email])->fetch();
    if (!$u || $u['role'] === 'admin') out(false, null, 'Permintaan reset tidak valid.');
    if (!$u['reset_code'] || $u['reset_code'] !== $code) out(false, null, 'Kode reset tidak cocok.');
    if (!$u['reset_expires'] || strtotime($u['reset_expires']) < time()) out(false, null, 'Kode reset sudah kedaluwarsa. Minta kode baru.');
    stmt($pdo, 'UPDATE users SET password_hash=?, reset_code=NULL, reset_expires=NULL, email_verified=1 WHERE id=?', [password_hash($new, PASSWORD_DEFAULT), (int)$u['id']]);
    out(true, null, 'Password berhasil direset. Silakan login dengan password baru.');
}

if ($action === 'logout') { session_destroy(); out(true, null, 'Logout berhasil.'); }

if ($action === 'setAvatar') {
    $u = requireLogin();
    $avatar = (string)($body['avatar'] ?? '');
    if ($avatar === '') {
        $pdo->prepare('UPDATE users SET avatar=NULL WHERE id=?')->execute([$u['id']]);
        $_SESSION['user']['avatar'] = null;
        out(true, ['avatar' => null], 'Foto profil dihapus.');
    }
    if (!imageValue($avatar)) out(false, null, 'Format gambar tidak didukung.');
    if (strlen($avatar) > 700000) out(false, null, 'Ukuran gambar terlalu besar.');
    $pdo->prepare('UPDATE users SET avatar=? WHERE id=?')->execute([$avatar, $u['id']]);
    $_SESSION['user']['avatar'] = $avatar;
    out(true, ['avatar' => $avatar], 'Foto profil diperbarui.');
}

if ($action === 'updateProfile') {
    $u = requireLogin();
    $name = trim((string)($body['name'] ?? ''));
    $class = trim((string)($body['className'] ?? ''));
    $phone = trim((string)($body['phone'] ?? ''));
    if ($name === '') out(false, null, 'Nama wajib diisi.');
    if (strlen($name) > 480) out(false, null, 'Nama terlalu panjang.');
    try {
        $pdo->beginTransaction();
        $pdo->prepare('UPDATE users SET full_name=? WHERE id=?')->execute([$name, $u['id']]);
        if (($u['role'] ?? '') === 'member' && !empty($u['member_id'])) {
            $pdo->prepare('UPDATE members SET name=?,class_name=?,phone=? WHERE id=?')->execute([$name, $class, $phone, $u['member_id']]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        out(false, null, $e instanceof PDOException ? 'Data tidak dapat disimpan.' : $e->getMessage());
    }
    $_SESSION['user']['name'] = $name;
    out(true, ['name' => $name, 'className' => $class, 'phone' => $phone], 'Profil diperbarui.');
}

if ($action === 'requestPasswordChangeCode') {
    $u = requireLogin();
    if ($u['role'] === 'admin') out(true, ['skipCode' => true], 'Akun admin tidak memerlukan kode email.');
    $code = (string)random_int(100000, 999999);
    $expires = date('Y-m-d H:i:s', time() + 900);
    stmt($pdo, 'UPDATE users SET reset_code=?, reset_expires=? WHERE id=?', [$code, $expires, $u['id']]);
    $cfg = require __DIR__ . '/email_config.php';
    $sent = sendLibraryEmail($u['email'], 'Kode Verifikasi Ubah Password', "Halo {$u['name']},\n\nKode verifikasi ubah password Anda adalah: {$code}");
    out(true, ['email' => $u['email'], 'devCode' => ($sent || !empty($cfg['enabled'])) ? null : $code], $sent ? 'Kode verifikasi dikirim ke email Anda.' : 'Kode verifikasi telah dibuat.');
}

if ($action === 'changePassword') {
    $u = requireLogin();
    $old = (string)($body['old'] ?? '');
    $new = (string)($body['new'] ?? '');
    $code = trim((string)($body['code'] ?? ''));
    if (strlen($new) < 6) out(false, null, 'Password baru minimal 6 karakter.');
    $row = stmt($pdo, 'SELECT password_hash,reset_code,reset_expires FROM users WHERE id=?', [$u['id']])->fetch();
    if (!$row || !password_verify($old, $row['password_hash'])) out(false, null, 'Password lama salah.');
    if ($u['role'] !== 'admin') {
        if (!$code || $row['reset_code'] !== $code) out(false, null, 'Kode verifikasi email tidak cocok.');
        if (!$row['reset_expires'] || strtotime($row['reset_expires']) < time()) out(false, null, 'Kode verifikasi kedaluwarsa.');
    }
    stmt($pdo, 'UPDATE users SET password_hash=?, reset_code=NULL, reset_expires=NULL WHERE id=?', [password_hash($new, PASSWORD_DEFAULT), $u['id']]);
    out(true, null, 'Password berhasil diubah.');
}

if ($action === 'borrow') {
    $u = requireLogin();
    $isStaff = in_array($u['role'], ['admin', 'librarian'], true);
    $bookId = (int)($body['bookId'] ?? 0);
    if (!$bookId && !empty($body['bookCode'])) $bookId = resolveBookId($pdo, (string)$body['bookCode']);

    if ($isStaff) {
        $memberId = (int)($body['memberId'] ?? 0);
        if (!$memberId && !empty($body['memberCode'])) $memberId = resolveMemberId($pdo, (string)$body['memberCode']);
    } else {
        $memberId = (int)$u['member_id'];
    }
    if (!$memberId) out(false, null, 'Data anggota tidak ditemukan.');
    if (!$bookId) out(false, null, 'Data buku tidak ditemukan.');

    try {
        $pdo->beginTransaction();
        $settings = getSettings($pdo);
        $member = stmt($pdo, 'SELECT * FROM members WHERE id=? FOR UPDATE', [$memberId])->fetch();
        $book = stmt($pdo, 'SELECT * FROM books WHERE id=? FOR UPDATE', [$bookId])->fetch();
        if (!$book || !$member) throw new Exception('Buku atau anggota tidak ditemukan.');

        $rules = loanRulesForMember($settings, $member['member_type'] ?? 'mahasiswa');
        if ($rules['days'] <= 0 || $rules['maxBooks'] <= 0) {
            throw new Exception('Anggota kategori Umum hanya dapat membaca di perpustakaan dan tidak dapat meminjam bawa pulang.');
        }

        $borrowedCount = (int)stmt($pdo, "SELECT COUNT(*) FROM loans WHERE book_id=? AND status='borrowed'", [$bookId])->fetchColumn();
        if ($borrowedCount >= (int)$book['stock']) throw new Exception('Stok habis.');

        $memberActiveCount = (int)stmt($pdo, "SELECT COUNT(*) FROM loans WHERE member_id=? AND status IN ('borrowed','pending')", [$memberId])->fetchColumn();
        if ($memberActiveCount >= $rules['maxBooks']) throw new Exception("Maksimal {$rules['maxBooks']} buku aktif/diajukan untuk kategori anggota ini.");

        if (stmt($pdo, "SELECT id FROM loans WHERE member_id=? AND book_id=? AND status IN ('borrowed','pending')", [$memberId, $bookId])->fetchColumn()) {
            throw new Exception('Anggota masih meminjam atau mengajukan judul buku yang sama.');
        }

        $date = date('Y-m-d');
        $due = computeDueDate($date, $rules['days']);
        $status = $isStaff ? 'borrowed' : 'pending';
        stmt($pdo, 'INSERT INTO loans(book_id,member_id,borrow_date,due_date,status) VALUES(?,?,?,?,?)', [$bookId, $memberId, $date, $due, $status]);
        $loanId = (int)$pdo->lastInsertId();

        $memberUserId = stmt($pdo, 'SELECT id FROM users WHERE member_id=?', [$memberId])->fetchColumn();
        if ($isStaff) {
            logAction($pdo, 'Peminjaman baru', $member['name'] . ' meminjam ' . $book['title']);
            if ($memberUserId) {
                notifyUser($pdo, (int)$memberUserId, $loanId, 'borrow', 'Peminjaman Dicatat', "Anda meminjam \"{$book['title']}\" ({$book['code']}). Batas pengembalian: {$due} ({$rules['days']} hari).");
            }
            $pdo->commit();
            emailLoanNotice($pdo, $memberId, $bookId, 'borrow', $date, $due);
            done($pdo, "Peminjaman berhasil dicatat. Batas pengembalian {$rules['days']} hari kalender.");
        } else {
            logAction($pdo, 'Pengajuan peminjaman', $member['name'] . ' mengajukan peminjaman ' . $book['title']);
            if ($memberUserId) {
                notifyUser($pdo, (int)$memberUserId, $loanId, 'pending', 'Pengajuan Peminjaman', "Pengajuan pinjam \"{$book['title']}\" ({$book['code']}) menunggu konfirmasi pustakawan.");
            }
            $pdo->commit();
            done($pdo, 'Pengajuan peminjaman dikirim. Tunjukkan kartu anggota kepada pustakawan untuk konfirmasi.');
        }
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        out(false, null, $e instanceof PDOException ? 'Peminjaman tidak dapat disimpan.' : $e->getMessage());
    }
}

try {
    $u = requireLogin();
    if ($action === 'createCard') {
        if ($u['role'] !== 'member') out(false, null, 'Kartu khusus anggota.');
        stmt($pdo, 'UPDATE users SET card_created=COALESCE(card_created,CURDATE()) WHERE id=?', [$u['id']]);
        $_SESSION['user']['cardCreated'] = stmt($pdo, 'SELECT card_created FROM users WHERE id=?', [$u['id']])->fetchColumn();
        done($pdo, 'Kartu anggota berhasil dibuat.');
    }
    if ($action === 'notifRead') {
        $isStaff = in_array($u['role'], ['admin', 'librarian'], true);
        if (!empty($body['all'])) {
            if ($isStaff) $pdo->exec('UPDATE notifications SET read_flag=1 WHERE user_id IS NULL');
            else stmt($pdo, 'UPDATE notifications SET read_flag=1 WHERE user_id=?', [$u['id']]);
        } else {
            $nid = (int)($body['id'] ?? 0);
            if ($isStaff) stmt($pdo, 'UPDATE notifications SET read_flag=1 WHERE id=? AND user_id IS NULL', [$nid]);
            else stmt($pdo, 'UPDATE notifications SET read_flag=1 WHERE id=? AND user_id=?', [$nid, $u['id']]);
        }
        done($pdo, 'Notifikasi diperbarui.');
    }
    if ($action === 'theme') { out(true, null, 'Tema diperbarui.'); }

    requireStaff();
    $pdo->beginTransaction();
    switch ($action) {
        case 'bookSave':
            $id = (int)($body['id'] ?? 0);
            $code = trim((string)($body['code'] ?? ''));
            $title = trim((string)($body['title'] ?? ''));
            $author = trim((string)($body['author'] ?? ''));
            $cat = trim((string)($body['category'] ?? ''));
            $bookType = trim((string)($body['bookType'] ?? 'Buku Teks'));
            $year = (int)($body['year'] ?? 0);
            $stock = (int)($body['stock'] ?? 0);
            $cover = (string)($body['cover'] ?? 'assets/cover-1.svg');
            $publisher = trim((string)($body['publisher'] ?? ''));
            $description = trim((string)($body['description'] ?? ''));
            $isbn = trim((string)($body['isbn'] ?? ''));
            $pagesRaw = trim((string)($body['pages'] ?? ''));
            $pages = $pagesRaw !== '' ? max(1, (int)$pagesRaw) : null;
            $shelfLocation = trim((string)($body['shelfLocation'] ?? ''));
            $ebookUrl = trim((string)($body['ebookUrl'] ?? ''));
            if ($ebookUrl !== '' && !preg_match('#^https?://#i', $ebookUrl)) {
                throw new Exception('Tautan E-Book harus diawali http:// atau https://.');
            }
            $isPromoted = !empty($body['isPromoted']) ? 1 : 0;

            if (!$code || !$title || !$author || !$cat || !$bookType || $year < 1000 || $year > 2100 || $stock < 0 || !coverValue($cover)) {
                throw new Exception('Periksa kode, judul, penulis, kategori, jenis buku, tahun, stok, dan sampul.');
            }
            if (!stmt($pdo, 'SELECT name FROM categories WHERE name=? FOR UPDATE', [$cat])->fetchColumn()) {
                stmt($pdo, 'INSERT INTO categories(name,code_prefix) VALUES(?,?)', [$cat, generateCodePrefix($cat)]);
            }
            if (!stmt($pdo, 'SELECT name FROM book_types WHERE name=? FOR UPDATE', [$bookType])->fetchColumn()) {
                stmt($pdo, 'INSERT INTO book_types(name) VALUES(?)', [$bookType]);
            }
            $args = [$code, $title, $author, $cat, $bookType, $year, $isbn, $pages, $shelfLocation, $ebookUrl, $isPromoted, $stock, $cover, $publisher, $description];
            if ($id) {
                if (!stmt($pdo, 'SELECT id FROM books WHERE id=? FOR UPDATE', [$id])->fetchColumn()) throw new Exception('Buku tidak ditemukan.');
                if ($stock < (int)stmt($pdo, "SELECT COUNT(*) FROM loans WHERE book_id=? AND status='borrowed'", [$id])->fetchColumn()) {
                    throw new Exception('Stok tidak boleh kurang dari jumlah eksemplar dipinjam.');
                }
                stmt($pdo, 'UPDATE books SET code=?,title=?,author=?,category=?,book_type=?,year=?,isbn=?,pages=?,shelf_location=?,ebook_url=?,is_promoted=?,stock=?,cover=?,publisher=?,description=? WHERE id=?', [...$args, $id]);
            } else {
                stmt($pdo, 'INSERT INTO books(code,title,author,category,book_type,year,isbn,pages,shelf_location,ebook_url,is_promoted,stock,cover,publisher,description) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', $args);
            }
            logAction($pdo, 'Katalog', ($id ? 'Buku diperbarui: ' : 'Buku ditambahkan: ') . $title);
            break;

        case 'bookDelete':
            stmt($pdo, 'DELETE FROM books WHERE id=?', [(int)$body['id']]);
            break;

        case 'categorySave':
            $name = trim((string)($body['name'] ?? ''));
            $old = trim((string)($body['old'] ?? ''));
            $prefix = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', trim((string)($body['codePrefix'] ?? ''))));
            if ($prefix === '') $prefix = generateCodePrefix($name);
            $prefix = substr($prefix, 0, 10);
            if (!$name || strlen($name) > 100) throw new Exception('Nama kategori wajib diisi (maks. 100 karakter).');
            if ($old && $old !== $name) {
                stmt($pdo, 'UPDATE categories SET name=?,code_prefix=? WHERE name=?', [$name, $prefix, $old]);
            } elseif ($old) {
                stmt($pdo, 'UPDATE categories SET code_prefix=? WHERE name=?', [$prefix, $name]);
            } else {
                stmt($pdo, 'INSERT INTO categories(name,code_prefix) VALUES(?,?)', [$name, $prefix]);
            }
            break;

        case 'categoryDelete':
            $name = (string)($body['name'] ?? '');
            stmt($pdo, 'SELECT name FROM categories WHERE name=? FOR UPDATE', [$name]);
            if (stmt($pdo, 'SELECT id FROM books WHERE category=? LIMIT 1', [$name])->fetchColumn()) {
                throw new Exception('Kategori masih digunakan buku.');
            }
            stmt($pdo, 'DELETE FROM categories WHERE name=?', [$name]);
            break;

        case 'bookTypeSave':
            $name = trim((string)($body['name'] ?? ''));
            $old = trim((string)($body['old'] ?? ''));
            if (!$name || strlen($name) > 100) throw new Exception('Nama jenis buku wajib diisi (maks. 100 karakter).');
            if ($old && $old !== $name) {
                stmt($pdo, 'UPDATE book_types SET name=? WHERE name=?', [$name, $old]);
            } elseif (!$old) {
                stmt($pdo, 'INSERT INTO book_types(name) VALUES(?)', [$name]);
            }
            break;

        case 'bookTypeDelete':
            $name = (string)($body['name'] ?? '');
            stmt($pdo, 'SELECT name FROM book_types WHERE name=? FOR UPDATE', [$name]);
            if (stmt($pdo, 'SELECT id FROM books WHERE book_type=? LIMIT 1', [$name])->fetchColumn()) {
                throw new Exception('Jenis buku masih digunakan buku.');
            }
            stmt($pdo, 'DELETE FROM book_types WHERE name=?', [$name]);
            break;

        case 'memberSave':
            $id = (int)($body['id'] ?? 0);
            $name = trim((string)($body['name'] ?? ''));
            $class = trim((string)($body['className'] ?? ''));
            $phone = trim((string)($body['phone'] ?? ''));
            $memberType = in_array($body['memberType'] ?? 'mahasiswa', ['mahasiswa','dosen','umum'], true) ? $body['memberType'] : 'mahasiswa';
            $username = trim((string)($body['username'] ?? ''));
            $email = trim((string)($body['email'] ?? ''));
            $password = (string)($body['password'] ?? '');
            if (!$name || !$class || !$username || !filter_var($email, FILTER_VALIDATE_EMAIL) || (!$id && strlen($password) < 6) || ($password && strlen($password) < 6)) {
                throw new Exception('Lengkapi data dan password minimal 6 karakter.');
            }
            if ($id) {
                stmt($pdo, 'UPDATE members SET name=?,class_name=?,phone=?,member_type=? WHERE id=?', [$name, $class, $phone, $memberType, $id]);
                stmt($pdo, "UPDATE users SET username=?,email=?,full_name=? WHERE member_id=? AND role='member'", [$username, $email, $name, $id]);
                if ($password) stmt($pdo, "UPDATE users SET password_hash=? WHERE member_id=? AND role='member'", [password_hash($password, PASSWORD_DEFAULT), $id]);
            } else {
                stmt($pdo, 'INSERT INTO members(name,class_name,phone,member_type) VALUES(?,?,?,?)', [$name, $class, $phone, $memberType]);
                $id = (int)$pdo->lastInsertId();
                stmt($pdo, "INSERT INTO users(username,email,password_hash,full_name,role,member_id,email_verified) VALUES(?,?,?,?,'member',?,1)", [$username, $email, password_hash($password, PASSWORD_DEFAULT), $name, $id]);
            }
            break;

        case 'memberDelete':
            $id = (int)$body['id'];
            stmt($pdo, 'DELETE FROM members WHERE id=?', [$id]);
            stmt($pdo, "DELETE FROM users WHERE role='member' AND member_id=?", [$id]);
            break;

        case 'staffSave':
            requireAdmin();
            $name = trim((string)($body['name'] ?? ''));
            $username = trim((string)($body['username'] ?? ''));
            $email = trim((string)($body['email'] ?? ''));
            $password = (string)($body['password'] ?? '');
            if (!$name || !$username || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 6) {
                throw new Exception('Lengkapi akun pustakawan, password minimal 6 karakter.');
            }
            stmt($pdo, "INSERT INTO users(full_name,username,email,password_hash,role,email_verified) VALUES(?,?,?,?,'librarian',1)", [$name, $username, $email, password_hash($password, PASSWORD_DEFAULT)]);
            break;

        case 'staffDelete':
            requireAdmin();
            stmt($pdo, "DELETE FROM users WHERE id=? AND role='librarian'", [(int)$body['id']]);
            break;

        case 'approveLoan':
            $id = (int)($body['loanId'] ?? 0);
            $loan = stmt($pdo, 'SELECT * FROM loans WHERE id=? FOR UPDATE', [$id])->fetch();
            if (!$loan || $loan['status'] !== 'pending') throw new Exception('Pengajuan peminjaman tidak ditemukan atau sudah diproses.');
            $settings = getSettings($pdo);
            $member = stmt($pdo, 'SELECT * FROM members WHERE id=? FOR UPDATE', [(int)$loan['member_id']])->fetch();
            $book = stmt($pdo, 'SELECT * FROM books WHERE id=? FOR UPDATE', [(int)$loan['book_id']])->fetch();
            $rules = loanRulesForMember($settings, $member['member_type'] ?? 'mahasiswa');
            if ($rules['days'] <= 0 || $rules['maxBooks'] <= 0) throw new Exception('Kategori anggota ini tidak diperbolehkan meminjam bawa pulang.');
            if ((int)stmt($pdo, "SELECT COUNT(*) FROM loans WHERE member_id=? AND status='borrowed'", [(int)$loan['member_id']])->fetchColumn() >= $rules['maxBooks']) {
                throw new Exception("Anggota sudah mencapai batas maksimal {$rules['maxBooks']} buku aktif.");
            }
            if ((int)stmt($pdo, "SELECT COUNT(*) FROM loans WHERE book_id=? AND status='borrowed'", [(int)$loan['book_id']])->fetchColumn() >= (int)$book['stock']) {
                throw new Exception('Stok buku sedang habis.');
            }
            $date = date('Y-m-d');
            $due = computeDueDate($date, $rules['days']);
            stmt($pdo, "UPDATE loans SET status='borrowed', borrow_date=?, due_date=? WHERE id=?", [$date, $due, $id]);
            logAction($pdo, 'Peminjaman disetujui', $member['name'] . ' meminjam ' . $book['title']);
            $memberUserId = stmt($pdo, 'SELECT id FROM users WHERE member_id=?', [(int)$loan['member_id']])->fetchColumn();
            if ($memberUserId) {
                notifyUser($pdo, (int)$memberUserId, $id, 'borrow', 'Peminjaman Disetujui', "Pustakawan menyetujui peminjaman \"{$book['title']}\" ({$book['code']}). Batas kembali: {$due} ({$rules['days']} hari).");
            }
            $pdo->commit();
            emailLoanNotice($pdo, (int)$loan['member_id'], (int)$loan['book_id'], 'borrow', $date, $due);
            done($pdo, "Peminjaman disetujui. Jatuh tempo {$rules['days']} hari ({$due}).");

        case 'rejectLoan':
            $id = (int)($body['loanId'] ?? 0);
            $loan = stmt($pdo, 'SELECT * FROM loans WHERE id=? FOR UPDATE', [$id])->fetch();
            if (!$loan || $loan['status'] !== 'pending') throw new Exception('Pengajuan tidak ditemukan.');
            $book = stmt($pdo, 'SELECT title,code FROM books WHERE id=?', [(int)$loan['book_id']])->fetch();
            stmt($pdo, "UPDATE loans SET status='rejected' WHERE id=?", [$id]);
            $memberUserId = stmt($pdo, 'SELECT id FROM users WHERE member_id=?', [(int)$loan['member_id']])->fetchColumn();
            if ($memberUserId) {
                notifyUser($pdo, (int)$memberUserId, $id, 'rejected', 'Pengajuan Ditolak', "Pengajuan peminjaman \"{$book['title']}\" ({$book['code']}) ditolak oleh pustakawan.");
            }
            logAction($pdo, 'Pengajuan ditolak', 'Pengajuan peminjaman #' . $id . ' ditolak.');
            break;

        case 'return':
        case 'payFine':
            $id = (int)($body['loanId'] ?? 0);
            if (!$id && $action === 'return' && !empty($body['bookCode'])) {
                $bid = resolveBookId($pdo, (string)$body['bookCode']);
                if (!$bid) throw new Exception('Kode buku tidak ditemukan.');
                $mid = !empty($body['memberCode']) ? resolveMemberId($pdo, (string)$body['memberCode']) : 0;
                $matches = $mid
                    ? stmt($pdo, "SELECT id FROM loans WHERE book_id=? AND member_id=? AND status='borrowed'", [$bid, $mid])->fetchAll(PDO::FETCH_COLUMN)
                    : stmt($pdo, "SELECT id FROM loans WHERE book_id=? AND status='borrowed'", [$bid])->fetchAll(PDO::FETCH_COLUMN);
                if (count($matches) === 0) throw new Exception('Tidak ada peminjaman aktif untuk kode tersebut.');
                if (count($matches) > 1) throw new Exception('Terdapat beberapa peminjaman aktif untuk buku ini. Masukkan juga kode anggota atau proses lewat daftar.');
                $id = (int)$matches[0];
            }
            $loan = stmt($pdo, 'SELECT * FROM loans WHERE id=? FOR UPDATE', [$id])->fetch();
            if (!$loan) throw new Exception('Transaksi tidak ditemukan.');
            $settings = getSettings($pdo);
            if ($action === 'payFine') {
                $fine = (int)$loan['fine_amount'] ?: computeFine($loan['due_date'], $loan['return_date'] ?: date('Y-m-d'), (int)$settings['finePerDay']);
                if ($loan['status'] !== 'returned' || $fine <= 0) throw new Exception('Tidak ada denda pengembalian.');
                stmt($pdo, 'UPDATE loans SET fine_paid=1, fine_amount=? WHERE id=?', [$fine, $id]);
                $memberUserId = stmt($pdo, 'SELECT id FROM users WHERE member_id=?', [(int)$loan['member_id']])->fetchColumn();
                if ($memberUserId) {
                    notifyUser($pdo, (int)$memberUserId, $id, 'fine', 'Denda Dilunasi', 'Pembayaran denda transaksi #' . $id . ' sebesar Rp ' . number_format($fine, 0, ',', '.') . ' telah ditandai lunas.');
                }
                break;
            }
            if ($loan['status'] !== 'borrowed') throw new Exception('Buku tidak dalam status dipinjam.');
            $returnDate = date('Y-m-d');
            $fine = computeFine($loan['due_date'], $returnDate, (int)$settings['finePerDay']);
            stmt($pdo, "UPDATE loans SET status='returned',return_date=?,fine_amount=?,fine_paid=0 WHERE id=?", [$returnDate, $fine, $id]);
            $book = stmt($pdo, 'SELECT title,code FROM books WHERE id=?', [(int)$loan['book_id']])->fetch();
            logAction($pdo, 'Pengembalian', "Buku \"{$book['title']}\" pada transaksi #{$id} dikembalikan.");
            $memberUserId = stmt($pdo, 'SELECT id FROM users WHERE member_id=?', [(int)$loan['member_id']])->fetchColumn();
            if ($memberUserId) {
                $msgFine = $fine > 0 ? ' Denda keterlambatan: Rp ' . number_format($fine, 0, ',', '.') . '.' : ' Tepat waktu tanpa denda.';
                notifyUser($pdo, (int)$memberUserId, $id, 'return', 'Pengembalian Dikonfirmasi', "Buku \"{$book['title']}\" ({$book['code']}) telah dikembalikan pada {$returnDate}.{$msgFine}");
            }
            $pdo->commit();
            emailLoanNotice($pdo, (int)$loan['member_id'], (int)$loan['book_id'], 'return', $returnDate, '', $fine);
            done($pdo, $fine > 0 ? 'Pengembalian berhasil. Denda keterlambatan: Rp ' . number_format($fine, 0, ',', '.') : 'Pengembalian berhasil dicatat.');

        case 'settingsSave':
            requireAdmin();
            $logo = $body['logo'] ?? null;
            if ($logo && !imageValue($logo)) throw new Exception('Logo tidak valid.');
            $name = trim((string)($body['libraryName'] ?? ''));
            if (!$name) throw new Exception('Nama perpustakaan wajib diisi.');
            $loanMah = max(1, min(60, (int)($body['loanDaysMahasiswa'] ?? 3)));
            $loanDos = max(1, min(90, (int)($body['loanDaysDosen'] ?? 7)));
            $loanUmum = max(0, min(30, (int)($body['loanDaysUmum'] ?? 0)));
            $maxMah = max(1, min(20, (int)($body['maxBooksMahasiswa'] ?? 3)));
            $maxDos = max(1, min(30, (int)($body['maxBooksDosen'] ?? 5)));
            $fine = max(0, (int)($body['finePerDay'] ?? 2000));
            stmt($pdo, 'UPDATE settings SET library_name=?,address=?,phone=?,logo=?,loan_days_mahasiswa=?,loan_days_dosen=?,loan_days_umum=?,max_books_mahasiswa=?,max_books_dosen=?,fine_per_day=? WHERE id=1', [
                $name, trim((string)($body['address'] ?? '')), trim((string)($body['phone'] ?? '')), $logo,
                $loanMah, $loanDos, $loanUmum, $maxMah, $maxDos, $fine
            ]);
            break;

        default:
            throw new Exception('Aksi tidak dikenal.');
    }
    $pdo->commit();
    done($pdo, 'Data berhasil diperbarui.');
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    $msg = $e instanceof PDOException ? 'Data tidak dapat disimpan. Periksa duplikasi kode/akun atau riwayat transaksi yang terkait.' : $e->getMessage();
    out(false, null, $msg);
}

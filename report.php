<?php
declare(strict_types=1);
session_start();
date_default_timezone_set('Asia/Jakarta');
$config = require __DIR__ . '/config.php';
if (empty($_SESSION['user']['id'])) { http_response_code(403); exit('Silakan login.'); }
try {
    $pdo = new PDO(
        "mysql:host={$config['host']};dbname={$config['db']};charset={$config['charset']}",
        $config['user'],
        $config['pass'],
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
    );
    $st = $pdo->prepare('SELECT role FROM users WHERE id=?');
    $st->execute([$_SESSION['user']['id']]);
    if (!in_array($st->fetchColumn(), ['admin', 'librarian'], true)) {
        http_response_code(403);
        exit('Akses khusus petugas.');
    }
    $where = [];
    $args = [];
    foreach (['reportFrom' => '>=', 'reportTo' => '<='] as $key => $op) {
        $value = $_GET[$key] ?? '';
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/D', $value)) {
            $where[] = "l.borrow_date $op ?";
            $args[] = $value;
        }
    }
    $status = $_GET['reportStatus'] ?? '';
    if (in_array($status, ['pending', 'borrowed', 'returned', 'rejected'], true)) {
        $where[] = 'l.status=?';
        $args[] = $status;
    } else {
        $where[] = "l.status IN ('borrowed','returned')";
    }
    $st = $pdo->prepare('SELECT l.*,b.title,b.code,m.name FROM loans l JOIN books b ON b.id=l.book_id JOIN members m ON m.id=l.member_id' . ($where ? ' WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY l.borrow_date DESC,l.id DESC');
    $st->execute($args);
    $rows = $st->fetchAll();
    $settings = $pdo->query('SELECT library_name,fine_per_day FROM settings WHERE id=1')->fetch();
    $name = $settings['library_name'] ?: 'LumiLibrary';
    $finePerDay = isset($settings['fine_per_day']) ? (int)$settings['fine_per_day'] : 2000;

    require __DIR__ . '/../vendor/fpdf/fpdf.php';
    function txt($s) { return iconv('UTF-8', 'windows-1252//TRANSLIT', (string)$s) ?: ''; }
    $pdf = new FPDF('L', 'mm', 'A4');
    $pdf->SetAutoPageBreak(true, 15);
    $pdf->AddPage();
    $pdf->SetFont('Arial', 'B', 20);
    $pdf->SetTextColor(89, 55, 75);
    $pdf->Cell(0, 12, txt($name), 0, 1);
    $pdf->SetFont('Arial', 'B', 13);
    $pdf->Cell(0, 8, 'Laporan Peminjaman dan Pengembalian', 0, 1);
    $pdf->SetTextColor(70, 60, 65);
    $pdf->SetFont('Arial', '', 10);
    $pdf->Cell(0, 7, 'Tanggal cetak: ' . date('d/m/Y') . ' | Total transaksi: ' . count($rows) . ' | Denda/hari: Rp ' . number_format($finePerDay, 0, ',', '.'), 0, 1);
    $pdf->Ln(3);

    $widths = [14, 65, 48, 26, 26, 26, 25, 23, 23];
    $head = function () use ($pdf, $widths) {
        $pdf->SetFillColor(217, 108, 138);
        $pdf->SetTextColor(255);
        $pdf->SetFont('Arial', 'B', 9);
        foreach (['ID', 'Buku', 'Anggota', 'Pinjam', 'Jatuh Tempo', 'Kembali', 'Status', 'Denda (Rp)', 'Bayar'] as $i => $h) {
            $pdf->Cell($widths[$i], 9, $h, 1, 0, 'C', true);
        }
        $pdf->Ln();
        $pdf->SetTextColor(45);
        $pdf->SetFont('Arial', '', 9);
    };
    $head();
    $total = 0;
    foreach ($rows as $r) {
        if ($r['status'] === 'pending' || $r['status'] === 'rejected') {
            $fine = 0;
        } else {
            $end = $r['return_date'] ?: date('Y-m-d');
            $days = max(0, (int)(new DateTime($r['due_date']))->diff(new DateTime($end))->format('%r%a'));
            $fine = (!empty($r['fine_amount']) && $r['status'] === 'returned') ? (int)$r['fine_amount'] : ($days * $finePerDay);
            if (!$r['fine_paid']) $total += $fine;
        }
        if ($pdf->GetY() > 180) { $pdf->AddPage(); $head(); }
        $statusLabel = match ($r['status']) {
            'borrowed' => 'Dipinjam',
            'returned' => 'Kembali',
            'pending' => 'Menunggu',
            'rejected' => 'Ditolak',
            default => $r['status'],
        };
        $v = [
            $r['id'],
            $r['title'],
            $r['name'],
            $r['borrow_date'],
            $r['due_date'],
            $r['return_date'] ?: '-',
            $statusLabel,
            number_format($fine, 0, ',', '.'),
            $fine ? ($r['fine_paid'] ? 'Lunas' : 'Belum lunas') : '-'
        ];
        foreach ($v as $i => $x) {
            $x = txt($x);
            while (strlen($x) > 3 && $pdf->GetStringWidth($x) > $widths[$i] - 3) {
                $x = substr($x, 0, -4) . '...';
            }
            $pdf->Cell($widths[$i], 8, $x, 1, 0, $i < 3 ? 'L' : 'C');
        }
        $pdf->Ln();
    }
    $pdf->Ln(4);
    $pdf->SetFont('Arial', 'B', 11);
    $pdf->Cell(0, 8, 'Total denda belum lunas: Rp ' . number_format($total, 0, ',', '.'), 0, 1);
    $pdf->Output('D', 'laporan-perpustakaan-' . date('Y-m-d') . '.pdf');
} catch (Throwable $e) {
    http_response_code(500);
    exit('Laporan tidak dapat dibuat. Periksa koneksi dan database.');
}

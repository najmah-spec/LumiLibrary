<?php
// Isi menggunakan akun email perpustakaan. Untuk Gmail gunakan App Password,
// bukan password login Gmail biasa. Simpan file ini dan jangan dibagikan publik.
return [
    'enabled' => false, // ubah true setelah semua data SMTP diisi
    'host' => 'smtp.gmail.com',
    'port' => 587,
    'encryption' => 'tls', // tls untuk port 587, ssl untuk port 465
    'username' => 'emailperpustakaan@gmail.com',
    'password' => 'ISI_APP_PASSWORD_EMAIL',
    'from_email' => 'emailperpustakaan@gmail.com',
    'from_name' => 'LumiLibrary',
    'admin_email' => ''
];

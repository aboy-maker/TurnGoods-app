const express = require('express');
const mysql = require('mysql2');
const session = require('express-session');
const path = require('path');
const app = express();

// --- 1. KONFIGURASI DASAR ---
app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public')); 
app.use(session({
    secret: 'turngoods-ultimate-2026',
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 24 * 60 * 60 * 1000 } // Session berlaku 24 jam
}));

// --- 2. KONEKSI DATABASE ---
const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'turngoods_db'
});

db.connect((err) => {
    if (err) console.error('Gagal koneksi database:', err);
    else console.log('Database TurnGoods Terhubung!');
});

// --- 3. MIDDLEWARE KEAMANAN ---
const isAuth = (req, res, next) => {
    if (req.session.user) return next();
    res.redirect('/login');
};

// --- 4. ROUTES: AUTHENTICATION ---

// Root Route: Pengatur Lalu Lintas Otomatis
app.get('/', (req, res) => {
    if (req.session.user) {
        return res.redirect('/' + req.session.user.role);
    }
    res.redirect('/login');
});

app.get('/login', (req, res) => {
    if (req.session.user) return res.redirect('/' + req.session.user.role);
    res.render('customer/login');
});

app.post('/login', (req, res) => {
    const { username, password, role } = req.body;
    const query = 'SELECT * FROM users WHERE username = ? AND password = ? AND role = ?';
    
    db.query(query, [username, password, role], (err, results) => {
        if (err) return res.status(500).send("Error Database");
        
        if (results.length > 0) {
            req.session.user = results[0];
            console.log(`Login Sukses: ${username} sebagai ${role}`);
            res.redirect('/' + results[0].role);
        } else {
            res.send('Login Gagal! Username/Role tidak cocok. <a href="/login">Kembali</a>');
        }
    });
});

// --- 5. ROUTE: ADMIN (MONITORING KINERJA) ---
app.get('/admin', isAuth, (req, res) => {
    if (req.session.user.role !== 'admin') return res.redirect('/');
    
    const query = `
        SELECT r.*, u.full_name as courier_name, 
        TIMEDIFF(r.arrived_at, r.pickup_start_at) as duration 
        FROM returns r LEFT JOIN users u ON r.user_id = u.user_id 
        ORDER BY r.updated_at DESC`;

    db.query(query, (err, results) => {
        res.render('admin/dashboard', { 
            returns: results || [], 
            user: req.session.user 
        });
    });
});

// --- 6. ROUTE: STAFF (VERIFIKASI FOTO) ---
app.get('/staff', isAuth, (req, res) => {
    if (req.session.user.role !== 'staff') return res.redirect('/');
    
    db.query("SELECT * FROM returns WHERE status = 'PENDING'", (err, results) => {
        res.render('staff/dashboard', { 
            returns: results || [], 
            user: req.session.user 
        });
    });
});

// --- 7. ROUTE: KURIR (MODE SIAGA) ---
app.get('/kurir', isAuth, (req, res) => {
    if (req.session.user.role !== 'kurir') return res.redirect('/');
    
    const query = `
        SELECT r.*, u.full_name, u.phone 
        FROM returns r JOIN users u ON r.user_id = u.user_id 
        WHERE r.status IN ('APPROVED', 'PICKING_UP', 'IN_TRANSIT') 
        ORDER BY r.updated_at DESC`;

    db.query(query, (err, results) => {
        res.render('kurir/dashboard', { 
            returns: results || [], 
            user: req.session.user 
        });
    });
});

// --- 8. ROUTE: CUSTOMER (STATUS TRACKING) ---
app.get('/customer', isAuth, (req, res) => {
    if (req.session.user.role !== 'customer') return res.redirect('/');

    const query = "SELECT * FROM returns WHERE user_id = ? ORDER BY created_at DESC";
    db.query(query, [req.session.user.user_id], (err, results) => {
        res.render('customer/dashboard', { 
            returns: results || [], 
            user: req.session.user 
        });
    });
});

// --- 9. LOGIKA UPDATE STATUS (UNIVERSAL) ---
app.post('/admin/update-status', isAuth, (req, res) => {
    const { rma_id, status } = req.body;
    let timeSql = "";
    
    if (status === 'PICKING_UP') timeSql = ", pickup_start_at = NOW()";
    if (status === 'ARRIVED') timeSql = ", arrived_at = NOW()";

    const query = `UPDATE returns SET status = ?, updated_at = NOW() ${timeSql} WHERE rma_id = ?`;
    
    db.query(query, [status, rma_id], (err) => {
        if (err) console.error(err);
        res.redirect('/' + req.session.user.role);
    });
});

// API Polling untuk Mode Siaga Kurir
app.get('/api/check-tasks', (req, res) => {
    db.query("SELECT COUNT(*) as count FROM returns WHERE status = 'APPROVED'", (err, results) => {
        res.json({ count: results[0] ? results[0].count : 0 });
    });
});

app.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/login');
});

// --- 10. JALANKAN SERVER ---
const PORT = 3000;
app.listen(PORT, () => {
    console.log(`==========================================`);
    console.log(`TurnGoods Logistics System ONLINE`);
    console.log(`URL: http://localhost:${PORT}`);
    console.log(`==========================================`);
});
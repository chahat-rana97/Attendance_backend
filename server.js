const express = require("express");
const bodyParser = require("body-parser");
const mysql = require("mysql2");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const cors = require("cors");

const app = express();
app.use(bodyParser.json());
app.use(cors());

const SECRET_KEY = "mysecretkey"; // 🔒 Change this in production!

// ================= MYSQL CONNECTION ================= //
const db = mysql.createConnection({
  host: process.env.DB_HOST,         // e.g., sql8.freesqldatabase.com
  user: process.env.DB_USER,         // your MySQL username
  password: process.env.DB_PASSWORD, // your MySQL password
  database: process.env.DB_NAME,     // your database name
  port: process.env.DB_PORT || 3306
});

db.connect(err => {
  if (err) {
    console.error("❌ MySQL connection failed:", err.message);
    process.exit(1); // exit if DB connection fails
  }
  console.log("✅ MySQL Connected...");
});

// ================= ROOT ROUTE ================= //
app.get("/", (req, res) => {
  res.send("✅ Attendance backend is live!");
});

// ================= AUTH ================= //

// Register employee
app.post("/register", async (req, res) => {
  const { name, email, password, department } = req.body;

  db.query("SELECT * FROM employees WHERE email = ?", [email], async (err, result) => {
    if (err) return res.status(500).send(err);
    if (result.length > 0) {
      return res.status(400).json({ success: false, message: "Email already registered" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    db.query(
      "INSERT INTO employees (name, email, password, department) VALUES (?,?,?,?)",
      [name, email, hashedPassword, department],
      (err, result) => {
        if (err) return res.status(500).send(err);
        res.json({ success: true, message: "Employee registered!" });
      }
    );
  });
});

// Login employee
app.post("/login", (req, res) => {
  const { email, password } = req.body;

  db.query("SELECT * FROM employees WHERE email = ?", [email], async (err, result) => {
    if (err) return res.status(500).send(err);
    if (result.length === 0) {
      return res.status(400).json({ success: false, message: "User not found" });
    }

    const user = result[0];
    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(401).json({ success: false, message: "Invalid credentials" });
    }

    const token = jwt.sign({ id: user.id, email: user.email }, SECRET_KEY, { expiresIn: "1d" });

    res.json({
      success: true,
      message: "Login successful",
      token,
      user: { id: user.id, name: user.name, email: user.email, department: user.department }
    });
  });
});

// ================= ATTENDANCE ================= //

// Check-In
app.post("/checkin", (req, res) => {
  const { employee_id } = req.body;
  const today = new Date().toISOString().slice(0, 10);

  db.query("SELECT name, department FROM employees WHERE id = ?", [employee_id], (err, result) => {
    if (err) return res.status(500).send(err);
    if (result.length === 0) {
      return res.status(400).json({ success: false, message: "Employee not found" });
    }

    const { name: employee_name, department } = result[0];

    db.query(
      "INSERT INTO attendance (employee_id, employee_name, department, date, check_in, status) VALUES (?,?,?,?,?, 'Present')",
      [employee_id, employee_name, department, today, new Date()],
      (err, result) => {
        if (err) return res.status(500).send(err);
        res.json({ success: true, message: "Checked In!", employee_name, department });
      }
    );
  });
});

// Check-Out
app.post("/checkout", (req, res) => {
  const { employee_id } = req.body;
  const today = new Date().toISOString().slice(0, 10);

  db.query(
    "UPDATE attendance SET check_out = NOW() WHERE employee_id = ? AND date = ?",
    [employee_id, today],
    (err, result) => {
      if (err) return res.status(500).send(err);
      res.json({ success: true, message: "Checked Out!" });
    }
  );
});

// Get Attendance History
app.get("/history/:id", (req, res) => {
  const { id } = req.params;

  const sql = ` 
    SELECT 
      id,
      employee_id,
      employee_name,
      department,
      DATE_FORMAT(\`date\`, '%Y-%m-%d') AS date, 
      status,
      IFNULL(DATE_FORMAT(\`check_in\`, '%h:%i %p'), '-') AS checkIn,
      IFNULL(DATE_FORMAT(\`check_out\`, '%h:%i %p'), '-') AS checkOut
    FROM attendance
    WHERE employee_id = ?
    ORDER BY \`date\` DESC, id DESC
  `;

  db.query(sql, [id], (err, rows) => {
    if (err) return res.status(500).send(err);
    res.json(rows);
  });
});

// ================= SERVER ================= //
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});

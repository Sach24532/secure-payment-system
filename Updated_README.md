# 🔐 Secure Payment System with Encryption

This is a full stack secure payment application built using **React.js** for the user interface, **Node.js + Express.js** for the backend API, and **SQLite** for data storage (via better-sqlite3).  
The project is designed to simulate secure financial transactions by implementing PIN & OTP encryption, brute-force protection, and client-server communication with data confidentiality.

---

## 🚀 Key Features

- PIN and OTP encryption for secure input handling
- Lockout mechanism to prevent brute-force attempts
- AES encryption on the client side using CryptoJS
- Secure password hashing on the server using bcrypt
- Simple database management using SQLite
- End-to-end encrypted transaction flow

---

## 🧰 Technology Stack

| Part        | Tools & Libraries         |
|-------------|---------------------------|
| Frontend    | React.js, CryptoJS, forge |
| Backend     | Node.js, Express.js       |
| Database    | SQLite (better-sqlite3)   |
| Security    | bcrypt, OTP generation    |

---

## 📁 Project Layout

```
secure-payment-system1/
├── backend/
│   ├── server.js
│   └── db.sqlite
├── frontend/
│   └── src/
│       └── App.js
├── README.md
```

---

## ⚙️ Getting Started

### Backend Setup

1. Navigate to the backend folder:
   ```bash
   cd backend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the backend server:
   ```bash
   node server.js
   ```

### Frontend Setup

1. Navigate to the frontend folder:
   ```bash
   cd frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the React application:
   ```bash
   npm start
   ```

_Note: The frontend and backend are configured to communicate locally for development._

---

## 👤 Author

Project developed by [Sachin R.](https://github.com/Sach24532)

---

## 📌 Note

This project was created for academic purposes to demonstrate secure transaction handling in web applications. It focuses on encryption principles and user protection against unauthorized access.

import React, { useState, useEffect } from 'react';
import CryptoJS from 'crypto-js';
import forge from 'node-forge';
import './App.css';

function App() {
  const [pin, setPin] = useState('');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [showOTP, setShowOTP] = useState(false);
  const [otp, setOtp] = useState('');
  const [receiver, setReceiver] = useState('');
  const [amount, setAmount] = useState('');
  const [publicKey, setPublicKey] = useState('');
  const [showPinPopup, setShowPinPopup] = useState(false);
  const [confirmPin, setConfirmPin] = useState('');
  const [lockoutMessage, setLockoutMessage] = useState('');

  // Bank account picker state
  const [accounts, setAccounts] = useState([]);
  const [selectedAccount, setSelectedAccount] = useState(null);

  // For Google Pay style balance check
  const [showBalance, setShowBalance] = useState(false);
  const [showBalancePinPopup, setShowBalancePinPopup] = useState(false);
  const [balancePin, setBalancePin] = useState('');
  const [balanceError, setBalanceError] = useState('');

  useEffect(() => {
    fetch('http://localhost:5000/api/get-public-key')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setPublicKey(data.publicKey);
      })
      .catch((err) => console.error('Error fetching public key:', err));
  }, []);

  useEffect(() => {
    if (isLoggedIn) {
      fetch('http://localhost:5000/api/accounts')
        .then(res => res.json())
        .then(data => {
          setAccounts(data.accounts);
          setSelectedAccount(data.accounts[0] || null);
          setShowBalance(false);
        });
    }
  }, [isLoggedIn]);

  const encryptData = async (text) => {
    const aesKey = CryptoJS.lib.WordArray.random(32);
    const iv = CryptoJS.lib.WordArray.random(16);
    const encryptedText = CryptoJS.AES.encrypt(text, aesKey, {
      iv,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    }).toString();
    const forgePublicKey = forge.pki.publicKeyFromPem(publicKey);
    const encryptedAESKey = window.btoa(
      forgePublicKey.encrypt(aesKey.toString(CryptoJS.enc.Hex), 'RSA-OAEP', {
        md: forge.md.sha256.create(),
      })
    );
    const encryptedIV = window.btoa(
      forgePublicKey.encrypt(iv.toString(CryptoJS.enc.Hex), 'RSA-OAEP', {
        md: forge.md.sha256.create(),
      })
    );
    return { encryptedText, encryptedAESKey, encryptedIV };
  };

  const handleLogin = async () => {
    const { encryptedText, encryptedAESKey, encryptedIV } = await encryptData(pin);
    setPin('');
    fetch('http://localhost:5000/api/verify-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ encryptedPin: encryptedText, encryptedAESKey, encryptedIV }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setShowOTP(true);
          setLockoutMessage('');
          alert('PIN verified. OTP sent!');
        } else if (data.locked) {
          setLockoutMessage(data.message || 'Account locked for 10 minutes due to multiple failed attempts.');
          setPin('');
          setShowOTP(false);
        } else {
          setLockoutMessage(data.message || 'Invalid PIN');
          setPin('');
          setShowOTP(false);
        }
      })
      .catch(() => {
        alert('Server error');
        setPin('');
      });
  };

  const handleOTPSubmit = async () => {
    const { encryptedText, encryptedAESKey, encryptedIV } = await encryptData(otp);
    setOtp('');
    fetch('http://localhost:5000/api/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ encryptedOtp: encryptedText, encryptedAESKey, encryptedIV }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setIsLoggedIn(true);
          setLockoutMessage('');
          alert('OTP Verified');
        } else if (data.locked) {
          setLockoutMessage('Account locked for 10 minutes due to multiple failed OTP attempts.');
        } else {
          setLockoutMessage('Invalid OTP');
        }
      })
      .catch(() => alert('OTP server error'));
  };

  const handleSendMoney = () => {
    setShowPinPopup(true);
  };

  const handlePinConfirm = async () => {
    const { encryptedText, encryptedAESKey, encryptedIV } = await encryptData(confirmPin);

    fetch('http://localhost:5000/api/verify-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ encryptedPin: encryptedText, encryptedAESKey, encryptedIV }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          sendEncryptedTransaction(); // PIN correct → send money
        } else {
          alert('Invalid PIN. Transaction aborted.');
          setShowPinPopup(false);
          setConfirmPin('');
        }
      })
      .catch(() => {
        alert('Server error. Transaction aborted.');
        setShowPinPopup(false);
        setConfirmPin('');
      });
  };

  const sendEncryptedTransaction = async () => {
    const aesKey = CryptoJS.lib.WordArray.random(32);
    const iv = CryptoJS.lib.WordArray.random(16);

    const encryptedReceiver = CryptoJS.AES.encrypt(receiver, aesKey, {
      iv,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    }).toString();
    const encryptedAmount = CryptoJS.AES.encrypt(amount, aesKey, {
      iv,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    }).toString();
    const encryptedPin = CryptoJS.AES.encrypt(confirmPin, aesKey, {
      iv,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    }).toString();
    const forgePublicKey = forge.pki.publicKeyFromPem(publicKey);
    const encryptedAESKey = window.btoa(
      forgePublicKey.encrypt(aesKey.toString(CryptoJS.enc.Hex), 'RSA-OAEP', {
        md: forge.md.sha256.create(),
      })
    );
    const encryptedIV = window.btoa(
      forgePublicKey.encrypt(iv.toString(CryptoJS.enc.Hex), 'RSA-OAEP', {
        md: forge.md.sha256.create(),
      })
    );

    fetch('http://localhost:5000/api/send-money', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        encryptedReceiver,
        encryptedAmount,
        encryptedPin,
        encryptedAESKey,
        encryptedIV,
        sourceAccountId: selectedAccount?.id
      }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          alert('Transaction Successful!');
          setReceiver('');
          setAmount('');
          setShowBalance(false);
          // Refresh account balances
          fetch('http://localhost:5000/api/accounts')
            .then(res => res.json())
            .then(data => {
              setAccounts(data.accounts);
              if (selectedAccount) {
                const updated = data.accounts.find(a => a.id === selectedAccount.id);
                setSelectedAccount(updated || data.accounts[0] || null);
              }
            });
        } else {
          alert(data.message || 'Transaction Failed');
        }
        setShowPinPopup(false);
      })
      .catch(() => {
        alert('Transaction Error');
        setShowPinPopup(false);
      });
  };

  // Balance PIN popup confirm
  const handleBalancePinConfirm = async () => {
    const { encryptedText, encryptedAESKey, encryptedIV } = await encryptData(balancePin);
    fetch('http://localhost:5000/api/verify-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ encryptedPin: encryptedText, encryptedAESKey, encryptedIV }),
    })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setShowBalance(true);
          setShowBalancePinPopup(false);
          setBalancePin('');
          setBalanceError('');
        } else {
          setBalanceError('Invalid PIN');
        }
      })
      .catch(() => setBalanceError('Server error'));
  };

  return (
    <div className="app-container">
      <div className="bg-animated-shapes">
        <span className="shape1"></span>
        <span className="shape2"></span>
        <span className="shape3"></span>
      </div>
      {!isLoggedIn && !showOTP ? (
        <div className="form-box">
          <h2>Secure Login</h2>
          <input
            type="password"
            placeholder="Enter 4-digit PIN"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
          <button onClick={handleLogin}>Submit</button>
          {lockoutMessage && <p className="error-msg">{lockoutMessage}</p>}
        </div>
      ) : !isLoggedIn && showOTP ? (
        <div className="form-box">
          <h2>Enter OTP</h2>
          <input
            type="text"
            placeholder="Enter OTP"
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
          />
          <button onClick={handleOTPSubmit}>Verify OTP</button>
          {lockoutMessage && <p className="error-msg">{lockoutMessage}</p>}
        </div>
      ) : (
        <div className="form-box">
          <div className="card-graphic">
            <div className="bank-chip"></div>
            <div className="card-logo">₹ FinBank</div>
          </div>
          <h2>Send Money</h2>
          <input
            type="text"
            placeholder="Receiver"
            value={receiver}
            onChange={(e) => setReceiver(e.target.value)}
          />
          <input
            type="number"
            placeholder="Amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          {/* --- Bank Account Picker --- */}
          {accounts.length > 0 && (
            <>
              <label className="bank-label">Choose account to pay with</label>
              <select
                className="bank-dropdown"
                value={selectedAccount ? selectedAccount.id : ''}
                onChange={e => {
                  const acc = accounts.find(a => a.id === parseInt(e.target.value));
                  setSelectedAccount(acc);
                  setShowBalance(false); // Hide balance on account change
                }}
              >
                {accounts.map(acc => (
                  <option key={acc.id} value={acc.id}>
                    {acc.bank_name} • ...{acc.account_number.slice(-4)}
                  </option>
                ))}
              </select>
              <div style={{margin: "10px 0"}}>
                <span>Balance: </span>
                {showBalance ? (
                  <span style={{color: "#fff", fontWeight: 700}}>₹{selectedAccount?.balance}</span>
                ) : (
                  <button
                    className="check-balance-btn"
                    onClick={() => setShowBalancePinPopup(true)}
                    type="button"
                  >
                    Check now
                  </button>
                )}
              </div>
            </>
          )}
          <button onClick={handleSendMoney}>Send</button>
        </div>
      )}

      {/* Send Money PIN Popup */}
      {showPinPopup && (
        <div className="popup-overlay">
          <div className="popup-box">
            <h3>Re-enter PIN to Confirm</h3>
            <input
              type="password"
              placeholder="Enter PIN"
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value)}
            />
            <button onClick={handlePinConfirm}>Confirm</button>
            <button className="cancel-btn" onClick={() => setShowPinPopup(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Balance Check PIN Popup */}
      {showBalancePinPopup && (
        <div className="popup-overlay">
          <div className="popup-box">
            <h3>Enter PIN to View Balance</h3>
            <input
              type="password"
              placeholder="Enter PIN"
              value={balancePin}
              onChange={e => setBalancePin(e.target.value)}
            />
            <button onClick={handleBalancePinConfirm}>Confirm</button>
            <button className="cancel-btn" onClick={() => {
              setShowBalancePinPopup(false);
              setBalancePin('');
              setBalanceError('');
            }}>
              Cancel
            </button>
            {balanceError && <div style={{ color: 'red', marginTop: 8 }}>{balanceError}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;

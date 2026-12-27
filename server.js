const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const crypto = require('crypto');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'shrinkr.db');

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, 'public')));

const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('Database connection error:', err.message);
  } else {
    db.run(`
      CREATE TABLE IF NOT EXISTS links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT UNIQUE NOT NULL,
        original_url TEXT NOT NULL,
        clicks INTEGER DEFAULT 0,
        expires_at DATETIME DEFAULT NULL,
        password_hash TEXT DEFAULT NULL,
        password_salt TEXT DEFAULT NULL,
        last_clicked_at DATETIME DEFAULT NULL,
        last_referrer TEXT DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
  }
});

const RESERVED_CODES = new Set(['api', 'index.html', 'style.css', 'app.js', 'favicon.ico']);

const EXPIRY_DURATIONS_MS = {
  never: null,
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000
};

function isValidHttpUrl(input) {
  try {
    const parsed = new URL(input);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function generateCode(length = 6) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = crypto.randomBytes(length);
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars[bytes[i] % chars.length];
  }
  return result;
}

function hashPin(pin, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(pin, salt, 32).toString('hex');
  return { hash, salt };
}

function verifyPin(pin, salt, expectedHash) {
  const derived = crypto.scryptSync(pin, salt, 32);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderStatusPage({ badge, title, message, code = '', showPinForm = false, errorMsg = '' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} — Shrinkr</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1.5rem;
      background: linear-gradient(135deg, #4c1d95 0%, #6d28d9 55%, #db2777 100%);
      color: #1e1035;
    }
    .box {
      background: #ffffff;
      border-radius: 20px;
      padding: 2.2rem 1.8rem;
      width: 100%;
      max-width: 420px;
      text-align: center;
      box-shadow: 0 22px 48px rgba(30, 16, 53, 0.35);
    }
    .badge {
      display: inline-block;
      background: #fdf2f8;
      color: #db2777;
      border: 1px solid #f9a8d4;
      font-size: 0.75rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      padding: 0.28rem 0.8rem;
      border-radius: 999px;
      margin-bottom: 0.85rem;
    }
    h1 { font-size: 1.55rem; font-weight: 800; margin-bottom: 0.55rem; }
    p { color: #6b5a8e; font-size: 0.95rem; margin-bottom: 1.35rem; }
    form { display: flex; flex-direction: column; gap: 0.75rem; }
    input {
      width: 100%;
      padding: 0.82rem 1rem;
      border: 1.5px solid #e9d8fd;
      border-radius: 10px;
      background: #f5f3ff;
      font-size: 1rem;
      text-align: center;
      letter-spacing: 0.12em;
      outline: none;
    }
    input:focus { border-color: #ec4899; background: #ffffff; }
    .err {
      background: #fff1f2;
      color: #e11d48;
      border: 1px solid #fecdd3;
      border-radius: 8px;
      padding: 0.55rem 0.75rem;
      font-size: 0.85rem;
      font-weight: 600;
    }
    button, a.btn {
      display: inline-block;
      width: 100%;
      background: linear-gradient(135deg, #ec4899, #db2777);
      color: #ffffff;
      font-weight: 700;
      font-size: 0.98rem;
      border: none;
      border-radius: 10px;
      padding: 0.85rem 1.2rem;
      text-decoration: none;
      cursor: pointer;
    }
    button:hover, a.btn:hover { filter: brightness(0.95); }
  </style>
</head>
<body>
  <div class="box">
    <span class="badge">${escapeHtml(badge)}</span>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    ${
      showPinForm
        ? `<form method="POST" action="/${encodeURIComponent(code)}/unlock">
            ${errorMsg ? `<div class="err">${escapeHtml(errorMsg)}</div>` : ''}
            <input type="password" name="pin" placeholder="Enter PIN / Password" required autofocus />
            <button type="submit">Unlock &amp; Continue</button>
          </form>`
        : `<a class="btn" href="/">Create a New Short Link</a>`
    }
  </div>
</body>
</html>`;
}

// GET /api/links - List all shortened links with metadata
app.get('/api/links', (req, res) => {
  db.all(
    `SELECT
      id,
      code,
      original_url,
      clicks,
      expires_at,
      CASE WHEN password_hash IS NOT NULL THEN 1 ELSE 0 END AS is_protected,
      last_clicked_at,
      last_referrer,
      created_at
     FROM links
     ORDER BY created_at DESC, id DESC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Failed to retrieve links.' });
      res.json(rows);
    }
  );
});

// POST /api/links - Create short link with optional alias, expiration, and PIN
app.post('/api/links', (req, res) => {
  const rawUrl = (req.body.url || '').trim();
  const rawCustomCode = (req.body.customCode || '').trim();
  const expiryKey = (req.body.expiresIn || 'never').trim();
  const rawPin = (req.body.pin || '').trim();

  if (!rawUrl || !isValidHttpUrl(rawUrl)) {
    return res.status(400).json({
      error: 'Please enter a valid URL starting with http:// or https://'
    });
  }

  if (rawCustomCode) {
    if (!/^[a-zA-Z0-9-_]{3,20}$/.test(rawCustomCode)) {
      return res.status(400).json({
        error: 'Custom alias must be 3–20 characters (letters, numbers, hyphens, or underscores).'
      });
    }
    if (RESERVED_CODES.has(rawCustomCode.toLowerCase())) {
      return res.status(400).json({ error: 'That custom alias is reserved. Choose another.' });
    }
  }

  if (!Object.prototype.hasOwnProperty.call(EXPIRY_DURATIONS_MS, expiryKey)) {
    return res.status(400).json({ error: 'Invalid expiration selection.' });
  }

  if (rawPin && (rawPin.length < 4 || rawPin.length > 32)) {
    return res.status(400).json({ error: 'PIN / password must be 4–32 characters.' });
  }

  const duration = EXPIRY_DURATIONS_MS[expiryKey];
  const expiresAt = duration ? new Date(Date.now() + duration).toISOString() : null;
  const pinCreds = rawPin ? hashPin(rawPin) : { hash: null, salt: null };

  const insertLink = (codeToUse, attemptsLeft = 5) => {
    db.run(
      `INSERT INTO links (code, original_url, expires_at, password_hash, password_salt)
       VALUES (?, ?, ?, ?, ?)`,
      [codeToUse, rawUrl, expiresAt, pinCreds.hash, pinCreds.salt],
      function (err) {
        if (err) {
          if (err.code === 'SQLITE_CONSTRAINT') {
            if (rawCustomCode) {
              return res.status(409).json({
                error: `Alias "${rawCustomCode}" is already taken. Try another.`
              });
            }
            if (attemptsLeft > 0) {
              return insertLink(generateCode(), attemptsLeft - 1);
            }
          }
          return res.status(500).json({ error: 'Could not save link.' });
        }

        db.get(
          `SELECT
            id, code, original_url, clicks, expires_at,
            CASE WHEN password_hash IS NOT NULL THEN 1 ELSE 0 END AS is_protected,
            last_clicked_at, last_referrer, created_at
           FROM links WHERE id = ?`,
          [this.lastID],
          (selectErr, row) => {
            if (selectErr) {
              return res.status(500).json({ error: 'Link created, but failed to fetch record.' });
            }
            res.status(201).json(row);
          }
        );
      }
    );
  };

  insertLink(rawCustomCode || generateCode());
});

// DELETE /api/links/:id - Delete a link
app.delete('/api/links/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'Invalid link ID.' });
  }
  db.run('DELETE FROM links WHERE id = ?', [id], function (err) {
    if (err) return res.status(500).json({ error: 'Failed to delete link.' });
    if (this.changes === 0) return res.status(404).json({ error: 'Link not found.' });
    res.json({ deleted: true });
  });
});

function recordClickAndRedirect(req, res, row) {
  const nowIso = new Date().toISOString();
  const rawRef = req.get('referer') || req.get('referrer') || '';
  let referrerLabel = 'Direct / QR';
  if (rawRef) {
    try {
      referrerLabel = new URL(rawRef).host;
    } catch {
      referrerLabel = rawRef.slice(0, 60);
    }
  }

  db.run(
    'UPDATE links SET clicks = clicks + 1, last_clicked_at = ?, last_referrer = ? WHERE id = ?',
    [nowIso, referrerLabel, row.id],
    (updateErr) => {
      if (updateErr) console.error('Click update failed:', updateErr.message);
      return res.redirect(302, row.original_url);
    }
  );
}

// POST /:code/unlock - Verify PIN for password-protected short links
app.post('/:code/unlock', (req, res) => {
  const { code } = req.params;
  const submittedPin = (req.body.pin || '').trim();

  db.get('SELECT * FROM links WHERE code = ?', [code], (err, row) => {
    if (err) return res.status(500).send('Server error.');
    if (!row) {
      return res.status(404).send(
        renderStatusPage({
          badge: '404 Not Found',
          title: 'Link Not Found',
          message: 'This short link does not exist or has been deleted.'
        })
      );
    }

    if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
      return res.status(410).send(
        renderStatusPage({
          badge: 'Link Expired',
          title: 'This link has expired',
          message: 'The creator set a self-destruct timer on this URL, and it is no longer active.'
        })
      );
    }

    if (!row.password_hash || verifyPin(submittedPin, row.password_salt, row.password_hash)) {
      return recordClickAndRedirect(req, res, row);
    }

    return res.status(401).send(
      renderStatusPage({
        badge: 'Protected Link',
        title: 'PIN Required',
        message: 'Enter the PIN or password to unlock the destination URL.',
        code,
        showPinForm: true,
        errorMsg: 'Incorrect PIN. Please try again.'
      })
    );
  });
});

// GET /:code - Resolve short URL, check expiration & PIN protection
app.get('/:code', (req, res) => {
  const { code } = req.params;

  db.get('SELECT * FROM links WHERE code = ?', [code], (err, row) => {
    if (err) return res.status(500).send('Server error while resolving link.');
    if (!row) {
      return res.status(404).send(
        renderStatusPage({
          badge: '404 Not Found',
          title: 'Link Not Found',
          message: 'This short link does not exist or may have been removed.'
        })
      );
    }

    // Check if link has expired
    if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
      return res.status(410).send(
        renderStatusPage({
          badge: 'Link Expired',
          title: 'This link has expired',
          message: 'The creator set an expiration timer on this short link, so it no longer redirects.'
        })
      );
    }

    // Check if link is PIN-protected
    if (row.password_hash) {
      return res.status(200).send(
        renderStatusPage({
          badge: 'Protected Link',
          title: 'PIN Required',
          message: 'This short link is locked. Enter its PIN or password to continue.',
          code,
          showPinForm: true
        })
      );
    }

    return recordClickAndRedirect(req, res, row);
  });
});

app.listen(PORT, () => {
  console.log(`Shrinkr running at http://localhost:${PORT}`);
});
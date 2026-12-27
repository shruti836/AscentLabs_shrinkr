# Shrinkr — Full-Stack URL Shortener

A full-stack URL shortener built with **Node.js**, **Express**, and **SQLite**. Paste any long `http://` or `https://` URL to snip it into a compact link with custom aliases, self-destruct timers, PIN protection, QR codes, and real-time click analytics.

## Features
- **Custom Aliases & Auto-Generation:** Generates collision-safe 6-character short codes or validates custom aliases (`3–20` characters).
- **Self-Destructing Links:** Optional expiration timers (`1 Hour`, `24 Hours`, `7 Days`) that return an HTTP `410 Gone` expired notice once elapsed.
- **PIN / Password Protection:** Optional salted `scrypt` PIN protection on any short link, prompting visitors to unlock before redirecting.
- **Instant QR Codes & PNG Download:** Generates scannable QR codes for every link with one-click PNG export.
- **Live Search & Click Analytics:** Tracks total clicks, last-clicked relative timestamps, and referrer hosts with instant client-side filtering.

## Tech Stack
- **Backend:** Node.js, Express.js, SQLite (`sqlite3`), Node `crypto` (`scrypt` + timing-safe comparison)
- **Frontend:** HTML5, CSS3, Vanilla JavaScript

## Running Locally
1. Clone the repository:
   ```bash
   git clone [https://github.com/shruti836/AscentLabs_Shrinkr.git](https://github.com/shruti836/AscentLabs_Shrinkr.git)
   cd AscentLabs_Shrinkr
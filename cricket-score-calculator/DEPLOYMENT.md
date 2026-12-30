# PitchCalc — InfinityFree Free Hosting Deployment Guide

This guide deploys the complete **PHP 8.x + MySQL + Vanilla JS + Bootstrap 5** Cricket Score Calculator directly onto **InfinityFree** (`https://www.infinityfree.com/`) with **zero Node.js, npm, Composer, Docker, or WebSockets required**.

---

## 1. Create Your Free InfinityFree Hosting Account

1. Go to https://www.infinityfree.com/ and register using your email (`mahendraexinentqa1@gmail.com`).
2. Confirm your email address.
3. Click **Create Account** inside the InfinityFree Client Area.
4. Pick a **Free Subdomain** (for example: `pitchcalc.infinityfreeapp.com` or `mycricket.rf.gd`).
5. Wait a few minutes for the hosting account status to show **Active**.

---

## 2. Create the MySQL Database & Import Schema

1. Open your hosting account in InfinityFree Client Area and click **Control Panel**.
2. Click **MySQL Databases**.
3. Create a new database named `cricket` (InfinityFree automatically prefixes it, e.g. `if0_12345678_cricket`).
4. Note down the 4 values shown on that page:
   - **MySQL Hostname** (e.g. `sql123.infinityfree.com`)
   - **MySQL Database Name** (e.g. `if0_12345678_cricket`)
   - **MySQL Username** (e.g. `if0_12345678`)
   - **MySQL Password** (your vPanel password — click *Show* in the Client Area under Account Details)
5. Click **phpMyAdmin** next to your newly created database.
6. Select your database in the left sidebar → click the **Import** tab.
7. Upload `database/cricket_database.sql` and click **Go / Import**.
8. Verify all **11 tables** appear:
   `users`, `teams`, `players`, `matches`, `innings`, `deliveries`, `wickets`, `extras`, `batting_scorecards`, `bowling_scorecards`, `match_history`.

---

## 3. Configure Database Credentials

Edit `includes/config.php` and replace the placeholder constants with your real InfinityFree values:

```php
define('DB_HOST', 'sql123.infinityfree.com');
define('DB_PORT', '3306');
define('DB_NAME', 'if0_12345678_cricket');
define('DB_USER', 'if0_12345678');
define('DB_PASS', 'YOUR_ACTUAL_VPANEL_PASSWORD');
```

Save the file.

---

## 4. Upload Project Files to `htdocs/`

You can upload using **Online File Manager** or **FTP (FileZilla)**:

### Option A: FileZilla (Recommended for full folder trees)
1. In InfinityFree Client Area → **FTP Details**, copy:
   - Hostname (`ftpupload.net`)
   - Username (`if0_12345678`)
   - Password (your vPanel password)
   - Port (`21`)
2. Connect in FileZilla.
3. Open the remote **`htdocs/`** folder (delete the default `index2.html` if present).
4. Upload all **contents** of `cricket-score-calculator/` directly into `htdocs/`:
   ```
   htdocs/
     index.php
     register.php
     login.php
     logout.php
     dashboard.php
     profile.php
     .htaccess
     matches/
     includes/
     actions/
     assets/
   ```
   *(Do **not** leave `database/cricket_database.sql` publicly accessible — `.htaccess` blocks `.sql` files, and you can skip uploading the `database/` folder after importing via phpMyAdmin.)*

### Option B: InfinityFree Online File Manager
1. Open **File Manager** in the Control Panel.
2. Navigate into `htdocs/`.
3. Upload the files and folders matching the exact structure above.

---

## 5. Enable Free SSL (HTTPS)

1. In the InfinityFree Client Area, click **Free SSL Certificates**.
2. Click **New SSL Certificate** and enter your domain/subdomain (e.g. `pitchcalc.infinityfreeapp.com`).
3. Choose the **Let's Encrypt** / **ZeroSSL** provider and click **Create Order**.
4. Click **Setup CNAME Records Automatically** (for InfinityFree free subdomains) and wait ~15–60 minutes for validation.
5. Once issued, click **Install SSL Certificate Automatically** (or copy the Private Key & Certificate into Control Panel → **SSL/TLS**).
6. Open `.htaccess` inside `htdocs/` and uncomment these two lines to force HTTPS:
   ```apache
   RewriteCond %{HTTPS} off
   RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
   ```
7. Open `https://<your-subdomain>/` and confirm the padlock icon appears.

---

## 6. PHP Version Check

1. Control Panel → **Select PHP Version** (or **Alter PHP Config**).
2. Confirm PHP **8.0+** (8.2 or 8.3 recommended) is selected with `pdo_mysql` and `mbstring` enabled.

---

## 7. InfinityFree Verification Checklist

After uploading, test each item in a normal browser:
1. Website loads over HTTPS (`https://<your-subdomain>/`).
2. Registration creates a row in `users` (`password_hash()`).
3. Login & Logout create/destroy PHP sessions correctly.
4. Profile update and Change Password work (no `mail()` required).
5. Create Match inserts into `matches`, `teams`, `players`, `match_history`.
6. Select Players saves edited names and Playing XI and creates Innings 1.
7. Ball-by-ball scoring (`0–6`) updates score, overs, CRR, strike rotation, and `deliveries`.
8. Wide & No-Ball do not increment legal balls; Free Hit triggers and carries forward.
9. Free-hit wicket restrictions block Bowled/Caught/LBW/Stumped/Hit Wicket and allow Run Out.
10. Over completes after 6 legal balls and rotates strike.
11. Scorecards (`matches/scorecard.php`) show Batting, Bowling, Extras, Fall of Wickets, and Over-by-Over summaries.
12. Undo (`actions/undo-ball.php`) and Edit ball (`actions/update-ball.php`) recalculate all scorecards cleanly.
13. Match History (`matches/history.php`) shows ongoing and completed matches, lets you resume or delete.

---

## 8. Troubleshooting

| Symptom | Fix |
| --- | --- |
| **Database Connection Error** | Verify `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS` in `includes/config.php` match InfinityFree Control Panel → MySQL Databases exactly. Never use `localhost` as `DB_HOST` on InfinityFree! |
| **Blank page / HTTP 500** | Temporarily set `define('APP_DEBUG', true);` in `includes/config.php` to view the exact error, fix it, then switch back to `false`. Confirm PHP 8.x is active. |
| **Infinite redirect loop after enabling SSL** | Wait until the SSL certificate is fully installed before uncommenting the HTTPS redirect in `.htaccess`. |
| **403 Forbidden on CSS/JS** | Verify `assets/` folder was uploaded inside `htdocs/` and `.htaccess` is not blocking static files. |
| **Password reset email** | InfinityFree free hosting disables PHP `mail()`. Users change passwords directly inside **Profile → Change Password**. |
| **Duplicate ball clicks** | Every ball carries a unique `client_event_id` (`UNIQUE` in MySQL) and `scoring.js` locks submissions while a request is in flight. |

# MarmikTask (Flask API)
    pip install -r requirements.txt
    export SECRET_KEY="$(python -c 'import secrets;print(secrets.token_hex(32))')" DEV=1
    flask --app app create-admin
    flask --app app run
Open http://127.0.0.1:5000. On Windows PowerShell use $env:SECRET_KEY="..." and $env:DEV="1".

MySQL: DATABASE_URL="mysql+pymysql://user:password@localhost/marmik?charset=utf8mb4"
Production: HTTPS, no DEV=1, a fixed SECRET_KEY, `gunicorn app:app`. The login limit is per process and per IP.
Staff and clients register, then the admin approves them under People.

## Editing the frontend
Edit files in src/, never static/index.html (the build overwrites it).

    python build.py          # once
    python build.py --watch  # rebuild on save

- src/index.html: markup and include order
- src/app.js, app-render.js: screens
- src/etl.js, etl-batch.js: import, mapping, sign-off
- src/auth.js, api.js: login screens and server calls
- src/styles/: CSS, in cascade order. tailwind.css is precompiled: new Tailwind classes need a Tailwind rebuild, so put new rules in your own CSS.

## Passwords and backup
    python -m flask --app app reset-password     # forgotten admin password
    python -m flask --app app restore FILE.json  # bring back a backup
Both need SECRET_KEY set, as when running the app.

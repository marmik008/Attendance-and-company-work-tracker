import os, re, time, json, click, hashlib, hmac
from urllib.request import Request, urlopen
from datetime import date
from functools import wraps
from flask import Flask, request, session, jsonify, abort
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import func
from werkzeug.security import generate_password_hash, check_password_hash

def db_url():
    url = os.getenv("DATABASE_URL", "sqlite:///marmik.db")
    for old in ("postgres://", "postgresql://"):        # Neon gives this form; use the psycopg 3 driver
        if url.startswith(old): return "postgresql+psycopg://" + url[len(old):]
    return url

app = Flask(__name__, static_folder="static", static_url_path="")
DEV = os.getenv("DEV") == "1"
app.config.update(SECRET_KEY=os.environ["SECRET_KEY"], SQLALCHEMY_DATABASE_URI=db_url(), SQLALCHEMY_ENGINE_OPTIONS={"pool_pre_ping": True},
    SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax", SESSION_COOKIE_SECURE=not DEV,
    PERMANENT_SESSION_LIFETIME=8 * 3600, MAX_CONTENT_LENGTH=2_000_000)
db = SQLAlchemy(app)
STATUSES, CODES, TENANTS = {"Pending", "In Progress", "Review", "Completed"}, {"P", "H", "A", "L"}, {"marmik", "apex"}
S, C = db.String, db.Column

class User(db.Model):
    id = C(db.Integer, primary_key=True); email = C(S(190), unique=True, nullable=False); name = C(S(80), nullable=False)
    pw = C(S(255), nullable=False); role = C(S(10), nullable=False); tenant = C(S(40), nullable=False)
    approved = C(db.Boolean, default=False); link = C(S(500), default="")
    def public(self): return {k: getattr(self, k) for k in ("name", "email", "role", "tenant", "approved", "link")} | {"id": str(self.id)}

class Task(db.Model):
    id = C(db.BigInteger, primary_key=True, autoincrement=False); tenant = C(S(40), index=True); date = C(S(10))
    assignee = C(S(80)); project = C(S(120)); task = C(S(1000)); hours = C(db.Float); status = C(S(20)); note = C(S(500), default="")
    def public(self): return {k: getattr(self, k) for k in ("id", "date", "assignee", "project", "task", "hours", "status", "note")}

class Attendance(db.Model):
    tenant = C(S(40), primary_key=True); staff = C(S(80), primary_key=True); date = C(S(10), primary_key=True); code = C(S(1))

class Batch(db.Model):
    id = C(S(80), primary_key=True); tenant = C(S(40), primary_key=True)

class SheetTask(db.Model):
    """Remembers which tasks came from the sheet, so a re-sync never touches hand-entered work."""
    task_id = C(db.BigInteger, primary_key=True, autoincrement=False)

class Brand(db.Model):
    tenant = C(S(40), primary_key=True); name = C(S(80)); theme = C(S(20))

def fail(msg, status=400): abort(app.response_class(app.json.dumps({"error": msg}), status, mimetype="application/json"))

@app.before_request
def csrf():
    # a cross-site page cannot set a custom header without passing CORS, which this app never grants
    if request.method not in ("GET", "HEAD") and request.headers.get("X-App") != "1": fail("Bad request", 403)

def auth(*roles):
    def deco(f):
        @wraps(f)
        def inner(*a, **k):
            u = db.session.get(User, session.get("uid", 0))   # re-read each time, so blocking is immediate
            if not u or not u.approved or session.get("v") != u.pw[-16:]: fail("Please log in", 401)
            if roles and u.role not in roles: fail("Not allowed", 403)
            return f(u, *a, **k)
        return inner
    return deco

same = lambda a, b: a.strip().lower() == b.strip().lower()
def projects(u): return [p.strip().lower() for p in u.link.split(",") if p.strip()]

def visible(u):
    q = Task.query.filter_by(tenant=u.tenant)
    if u.role == "staff": q = q.filter(func.lower(Task.assignee) == u.link.lower())
    if u.role == "client": q = q.filter(func.lower(Task.project).in_(projects(u)))
    return q

def text(d, key, limit):
    v = str(d.get(key, "")).strip()
    if not v or len(v) > limit: fail(f"{key} is required (max {limit} characters)")
    return v

def clean(u, d):
    try: day = date.fromisoformat(str(d.get("date"))).isoformat(); hours = float(d.get("hours"))
    except (ValueError, TypeError): fail("Invalid date or hours")
    if not 0 <= hours <= 24: fail("Hours must be 0 to 24")
    status = d.get("status", "Pending")
    if status not in STATUSES: fail("Unknown status")
    if u.role == "staff" and status == "Completed": fail("Staff cannot complete work", 403)
    who = u.link if u.role == "staff" else text(d, "assignee", 80)   # staff cannot spoof assignee
    return dict(tenant=u.tenant, date=day, hours=hours, status=status, assignee=who,
                project=text(d, "project", 120), task=text(d, "task", 1000))

def mark(tenant, staff, day):
    db.session.flush()
    h = db.session.query(func.sum(Task.hours)).filter(Task.tenant == tenant, Task.date == day, func.lower(Task.assignee) == staff.lower()).scalar() or 0
    row = db.session.get(Attendance, (tenant, staff, day))
    if h: db.session.merge(Attendance(tenant=tenant, staff=staff, date=day, code="P" if h >= 8.5 else "H" if h >= 5 else "A"))
    elif row and row.code != "L": db.session.delete(row)

def editable(u, tid):
    t = visible(u).filter(Task.id == tid).first() or fail("Task not found", 404)
    if u.role == "staff" and t.status == "Completed": fail("Completed work is locked", 403)
    return t

@app.get("/")
def home(): return app.send_static_file("index.html")

@app.post("/api/register")
def register():
    d = request.get_json()
    email, pw = text(d, "email", 190).lower(), str(d.get("pass", ""))
    if not re.fullmatch(r"[^@\s]+@gmail\.com", email)or not 8 <= len(pw) <= 128: fail("Enter a valid email and a password of 8+ characters")
    if d.get("role") not in ("staff", "client") or d.get("tenant") not in TENANTS: fail("Invalid role or workspace")
    if User.query.filter_by(email=email).first(): fail("That email is already registered")
    db.session.add(User(email=email, name=text(d, "name", 80), pw=generate_password_hash(pw), role=d["role"], tenant=d["tenant"])); db.session.commit()
    return jsonify(ok=True)

tries = {}
@app.post("/api/login")
def login():
    d, key, now = request.get_json(), request.remote_addr, time.time()
    tries[key] = [t for t in tries.get(key, []) if now - t < 900]
    if len(tries[key]) >= 10: fail("Too many attempts. Try again in 15 minutes.", 429)
    u = User.query.filter_by(email=str(d.get("email", "")).strip().lower()).first()
    if not u or not check_password_hash(u.pw, str(d.get("pass", ""))):
        tries[key].append(now); fail("Email or password is wrong", 401)
    if not u.approved: fail("Your account is waiting for admin approval", 403)
    session.clear(); session["uid"] = u.id; session["v"] = u.pw[-16:]; session.permanent = True
    return jsonify(ok=True)

@app.post("/api/logout")
def logout(): session.clear(); return jsonify(ok=True)

@app.get("/api/data")
@auth()
def data(u):
    att = Attendance.query.filter_by(tenant=u.tenant)
    if u.role == "staff": att = att.filter(func.lower(Attendance.staff) == u.link.lower())
    b = db.session.get(Brand, u.tenant)
    return jsonify(brand=b and dict(name=b.name, theme=b.theme), me=u.public(), tasks=[t.public() for t in visible(u).order_by(Task.id.desc())],
        attendance=[] if u.role == "client" else [dict(staff=a.staff, date=a.date, code=a.code) for a in att],
        users=[x.public() for x in User.query.filter_by(tenant=u.tenant)] if u.role == "admin" else [])

@app.put("/api/branding")
@auth("admin")
def branding(u):
    d = request.get_json()
    db.session.merge(Brand(tenant=u.tenant, name=text(d, "name", 80), theme=text(d, "theme", 20))); db.session.commit()
    return jsonify(ok=True)

@app.get("/api/summary")
@auth("admin", "client")
def summary(u):
    p, a, b = (request.args.get(k, "") for k in ("project", "from", "to"))
    tasks = visible(u).filter(func.lower(Task.project) == p.lower(), Task.date >= a, Task.date <= b).order_by(Task.date).all()
    team = {t.assignee.lower() for t in tasks}
    codes = dict.fromkeys("PHAL", 0)
    for r in Attendance.query.filter(Attendance.tenant == u.tenant, Attendance.date >= a, Attendance.date <= b):
        if r.staff.lower() in team: codes[r.code] += 1
    return jsonify(hours=round(sum(t.hours for t in tasks), 2), codes=codes, tasks=[t.public() for t in tasks])

@app.post("/api/tasks")
@auth("admin", "staff")
def add(u):
    d = request.get_json(); v = clean(u, d); tid = d.get("id")
    if not isinstance(tid, int) or not 0 < tid < 2**53 or db.session.get(Task, tid): fail("Invalid or duplicate id", 409)
    db.session.add(Task(id=tid, **v)); mark(u.tenant, v["assignee"], v["date"]); db.session.commit()
    return jsonify(ok=True)

@app.route("/api/tasks/<int:tid>", methods=["PATCH", "DELETE"])
@auth("admin", "staff")
def change(u, tid):
    t = editable(u, tid); old = (t.assignee, t.date)
    if request.method == "DELETE": db.session.delete(t)
    else:
        for k, v in clean(u, t.public() | request.get_json()).items(): setattr(t, k, v)
        mark(u.tenant, t.assignee, t.date)
    mark(u.tenant, *old); db.session.commit()
    return jsonify(ok=True)

@app.post("/api/tasks/<int:tid>/review")
@auth("admin", "client")
def review(u, tid):
    d = request.get_json(); t = visible(u).filter(Task.id == tid).with_for_update().first() or fail("Task not found", 404)
    good, why = d.get("ok") is True, str(d.get("why", "")).strip()[:500]
    if t.status != "Review": fail("This task is not waiting for review", 409)
    if not good and not why: fail("Write what should change")
    t.status, t.note = ("Completed", "") if good else ("In Progress", why); db.session.commit()
    return jsonify(ok=True)

@app.put("/api/attendance")
@auth("admin", "staff")
def attend(u):
    d = request.get_json(); code = d.get("code")
    if code not in CODES or (u.role == "staff" and code != "L"): fail("Not allowed", 403)
    try: day = date.fromisoformat(str(d.get("date"))).isoformat()
    except ValueError: fail("Invalid date")
    db.session.merge(Attendance(tenant=u.tenant, staff=u.link if u.role == "staff" else text(d, "staff", 80), date=day, code=code)); db.session.commit()
    return jsonify(ok=True)

@app.post("/api/import")
@auth("admin", "staff")
def import_batch(u):
    """All rows are saved, or none. Sending the same batch_id again changes nothing."""
    d = request.get_json(); rows, bid = d.get("rows"), text(d, "batch_id", 80)
    if not isinstance(rows, list) or not 0 < len(rows) <= 2000: fail("Send 1 to 2000 rows")
    if db.session.get(Batch, (bid, u.tenant)): return jsonify(added=0, skipped=len(rows), repeated=True)
    db.session.add(Batch(id=bid, tenant=u.tenant))
    added = skipped = 0; base = time.time_ns() // 1000; days = set()
    for n, r in enumerate(rows, 1):
        try:
            if r.get("off"):
                v = clean(u, r | {"hours": 0, "status": "Pending", "project": "-", "task": "-"})
                db.session.merge(Attendance(tenant=u.tenant, staff=v["assignee"], date=v["date"], code="L")); continue
            v = clean(u, r)
        except Exception as e:
            db.session.rollback()
            if hasattr(e, "response") and e.response: fail(f"Row {n}: {e.response.get_json()['error']}. Nothing was imported.")
            raise
        if Task.query.filter_by(tenant=u.tenant, date=v["date"], assignee=v["assignee"], task=v["task"]).first(): skipped += 1; continue
        db.session.add(Task(id=base + n, **v)); added += 1; days.add((v["assignee"], v["date"]))
    for who, day in days: mark(u.tenant, who, day)
    db.session.flush()
    for x in d.get("days", [])[:5000]:     # attendance column of a tasksheet
        code, day = x.get("code"), str(x.get("date", ""))
        who = u.link if u.role == "staff" else str(x.get("assignee", "")).strip()[:80]
        if u.role == "staff" and code != "L": continue    # staff cannot mark themselves present
        if who and code in CODES and re.fullmatch(r"\d{4}-\d{2}-\d{2}", day):
            db.session.merge(Attendance(tenant=u.tenant, staff=who, date=day, code=code))
    db.session.commit()
    return jsonify(added=added, skipped=skipped)

def make_sheet(x):
    """Ask the Google script to create and share a sheet. A failure never blocks the account; the 8 p.m. run retries."""
    url, token = os.getenv("SHEET_URL", ""), sync_token()
    if not url or len(token) < 24 or x.role != "staff" or not x.approved or x.tenant != "marmik": return
    try:
        body = json.dumps({"token": token, "name": x.link, "email": x.email}).encode()
        with urlopen(Request(url, body, {"Content-Type": "application/json"}), timeout=25) as r:
            if not json.load(r).get("ok"): app.logger.warning("Sheet not created for user %s", x.id)
    except Exception: app.logger.exception("Sheet not created for user %s", x.id)

@app.get("/api/sheets/staff")
def sheet_staff():
    token = sync_token()
    if len(token) < 24 or not hmac.compare_digest(request.headers.get("X-Sync-Token", "").encode(), token.encode()): fail("Not allowed", 403)
    return jsonify(staff=[{"name": x.link, "email": x.email} for x in User.query.filter_by(tenant="marmik", role="staff", approved=True)])

@app.post("/api/users")
@auth("admin")
def create_user(u):
    d = request.get_json()
    email, pw, role = text(d, "email", 190).lower(), str(d.get("pass", "")), d.get("role")
    if not re.fullmatch(r"[^@\s]+@gmail\.com", email) or not 8 <= len(pw) <= 128: fail("Enter a valid email and a password of 8+ characters")
    if role not in ("staff", "client"): fail("Invalid role")
    if User.query.filter_by(email=email).first(): fail("That email already has an account")
    db.session.add(User(email=email, name=text(d, "name", 80), pw=generate_password_hash(pw), role=role, tenant=u.tenant, approved=True, link=text(d, "link", 500)))
    db.session.commit(); make_sheet(User.query.filter_by(email=email).one()); return jsonify(ok=True)

@app.delete("/api/users/<int:uid>")
@auth("admin")
def delete_user(u, uid):
    x = User.query.filter_by(id=uid, tenant=u.tenant).first() or fail("User not found", 404)
    if x.role == "admin": fail("Not allowed", 403)
    db.session.delete(x); db.session.commit()      # tasks and attendance are kept
    return jsonify(ok=True)

@app.patch("/api/users/<int:uid>")
@auth("admin")
def set_user(u, uid):
    x = User.query.filter_by(id=uid, tenant=u.tenant).first() or fail("User not found", 404)
    if x.role == "admin": fail("Not allowed", 403)
    d = request.get_json(); x.approved = d.get("approved") is True; x.link = str(d.get("link", "")).strip()[:500]
    if x.approved and not x.link: fail("Fill in the name or projects first")
    db.session.commit(); make_sheet(x); return jsonify(ok=True)

def set_password(x, pw):
    if not 8 <= len(pw) <= 128: fail("Use 8 to 128 characters")
    x.pw = generate_password_hash(pw)

@app.post("/api/password")
@auth()
def own_password(u):
    d = request.get_json()
    if not check_password_hash(u.pw, str(d.get("old", ""))): fail("Current password is wrong")
    set_password(u, str(d.get("new", ""))); db.session.commit(); session["v"] = u.pw[-16:]
    return jsonify(ok=True)

@app.post("/api/users/<int:uid>/password")
@auth("admin")
def reset_user(u, uid):
    x = User.query.filter_by(id=uid, tenant=u.tenant).first() or fail("User not found", 404)
    if x.role == "admin": fail("Not allowed", 403)
    set_password(x, str(request.get_json().get("new", ""))); db.session.commit()
    return jsonify(ok=True)

TABLES = {"users": User, "tasks": Task, "attendance": Attendance, "batches": Batch, "brand": Brand}

@app.get("/api/backup")
@auth("admin")
def backup(u):
    return jsonify({k: [{c.name: getattr(r, c.name) for c in m.__table__.columns} for r in m.query.filter_by(tenant=u.tenant)] for k, m in TABLES.items()})

def sync_token():
    path = os.path.join(app.root_path, ".synctoken")
    if os.getenv("SYNC_TOKEN"): return os.environ["SYNC_TOKEN"]
    return open(path).read().strip() if os.path.exists(path) else ""

@app.post("/api/sync")
def sheet_sync():
    token = sync_token()
    if len(token) < 24 or not hmac.compare_digest(request.headers.get("X-Sync-Token", "").encode(), token.encode()): fail("Not allowed", 403)
    d = request.get_json(); tenant = d.get("tenant")
    if tenant not in TENANTS: fail("Unknown workspace")
    bot = User(role="admin", tenant=tenant)
    keep, days, errors, added, updated = set(), set(), [], 0, 0
    for r in d.get("rows", [])[:5000]:
        try:
            if r.get("off"):
                v = clean(bot, r | {"hours": 0, "project": "-", "task": "-", "status": "Pending"})
                db.session.merge(Attendance(tenant=tenant, staff=v["assignee"], date=v["date"], code="L")); continue
            v = clean(bot, r)
        except Exception as e:
            if not getattr(e, "response", None): raise
            errors.append(f"Row {r.get('row')}: {e.response.get_json()['error']}"); continue
        key = "|".join((tenant, v["date"], v["assignee"].lower(), v["project"].lower(), v["task"].lower()))
        tid = int(hashlib.sha256(key.encode()).hexdigest()[:13], 16)
        t = db.session.get(Task, tid)
        if not t:
            db.session.add(Task(id=tid, **v)); db.session.merge(SheetTask(task_id=tid)); added += 1
        elif t.status != "Completed":
            status = t.status if t.note or t.status == "Review" else v["status"]   # keep client decisions
            if (t.hours, t.status) != (v["hours"], status): t.hours, t.status = v["hours"], status; updated += 1
        keep.add(tid); days.add((v["assignee"], v["date"])); db.session.flush()
    removed = 0
    if not errors:   # rows deleted or reworded in the sheet
        for who, day in days:
            for t in Task.query.filter_by(tenant=tenant, assignee=who, date=day):
                mine = db.session.get(SheetTask, t.id)
                if mine and t.id not in keep and t.status != "Completed":
                    db.session.delete(t); db.session.delete(mine); removed += 1
    for who, day in days: mark(tenant, who, day)
    db.session.flush()
    for x in d.get("days", [])[:5000]:     # the sheet's own attendance column wins
        who, day, code = str(x.get("assignee", ""))[:80], str(x.get("date", "")), x.get("code")
        if who and code in CODES and re.fullmatch(r"\d{4}-\d{2}-\d{2}", day):
            db.session.merge(Attendance(tenant=tenant, staff=who, date=day, code=code))
    db.session.commit()
    return jsonify(added=added, updated=updated, removed=removed, errors=errors[:20])

@app.cli.command("restore")
@click.argument("path", type=click.Path(exists=True))
def restore(path):
    """Adds or updates everything in a backup file. Nothing is deleted."""
    with open(path, encoding="utf-8") as f: d = app.json.load(f)
    for k, m in TABLES.items():
        for row in d.get(k, []): db.session.merge(m(**row))
    db.session.commit(); click.echo("Restored.")

@app.cli.command("reset-password")
@click.option("--email", prompt=True)
@click.option("--password", prompt=True, hide_input=True, confirmation_prompt=True)
def reset_password(email, password):
    x = User.query.filter_by(email=email.strip().lower()).first()
    if not x: raise click.ClickException("No account with that email")
    if len(password) < 8: raise click.ClickException("Use 8+ characters")
    x.pw = generate_password_hash(password); db.session.commit(); click.echo("Password changed.")

@app.cli.command("create-admin")
@click.option("--email", prompt=True)
@click.option("--password", prompt=True, hide_input=True, confirmation_prompt=True)
@click.option("--tenant", default="marmik")
def create_admin(email, password, tenant):
    if len(password) < 8: raise click.ClickException("Use 8+ characters")
    db.session.add(User(email=email.lower(), name="Admin", pw=generate_password_hash(password), role="admin", tenant=tenant, approved=True)); db.session.commit()

def sync_admin():
    """ADMIN_EMAIL and ADMIN_PASSWORD (set on Render) define the only admin of the marmik workspace."""
    email, pw = os.getenv("ADMIN_EMAIL", "").strip().lower(), os.getenv("ADMIN_PASSWORD", "").strip()
    if not email or not pw: return
    if "@" not in email or not 8 <= len(pw) <= 128:
        return app.logger.warning("Admin not set: use a valid email and a password of 8+ characters")
    x = User.query.filter_by(email=email).first()
    if x and x.role != "admin": return app.logger.warning("Admin not set: ADMIN_EMAIL belongs to a non-admin account")
    if not x:
        x = User(email=email, name="Admin", role="admin", tenant="marmik", approved=True); db.session.add(x)
    if not x.pw or not check_password_hash(x.pw, pw): x.pw = generate_password_hash(pw)
    for old in User.query.filter(User.role == "admin", User.tenant == "marmik", User.email != email): db.session.delete(old)
    db.session.commit()

with app.app_context():
    db.create_all()
    sync_admin()

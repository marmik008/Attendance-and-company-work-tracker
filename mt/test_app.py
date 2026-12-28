import os; os.environ.update(SECRET_KEY="t", DEV="1", DATABASE_URL="sqlite://")
from app import *
H={"X-App":"1"}
def client(email):
    c=app.test_client(); assert c.post("/api/login",json={"email":email,"pass":"password1"},headers=H).status_code==200; return c
def test_rules():
    app.test_cli_runner().invoke(args=["create-admin","--email","a@x","--password","password1"])
    a=client("a@x"); n=app.test_client()
    for e,r,link in (("s@x","staff","Hirak"),("c@x","client","Web")):
        assert n.post("/api/register",json={"email":e,"pass":"password1","name":e,"role":r,"tenant":"marmik"},headers=H).status_code==200
        uid=[u for u in a.get("/api/data").json["users"] if u["email"]==e][0]["id"]
        assert a.patch(f"/api/users/{uid}",json={"approved":True,"link":link},headers=H).status_code==200
    s,c=client("s@x"),client("c@x")
    row={"id":1,"date":"2026-12-28","assignee":"SomeoneElse","project":"Web","task":"x","hours":9,"status":"Review"}
    assert s.post("/api/tasks",json=row,headers=H).status_code==200
    d=s.get("/api/data").json; assert d["tasks"][0]["assignee"]=="Hirak" and d["attendance"][0]["code"]=="P"
    assert s.patch("/api/tasks/1",json={"status":"Completed"},headers=H).status_code==403
    assert s.post("/api/tasks/1/review",json={"ok":True},headers=H).status_code==403
    a.post("/api/tasks",json=row|{"id":2,"project":"Secret"},headers=H)
    assert [t["id"] for t in c.get("/api/data").json["tasks"]]==[1]
    assert c.post("/api/tasks/2/review",json={"ok":True},headers=H).status_code==404
    assert c.delete("/api/tasks/1",headers=H).status_code==403
    assert c.post("/api/tasks/1/review",json={"ok":True},headers=H).status_code==200
    good={"date":"2026-12-29","project":"Web","task":"y","hours":5}
    bad=s.post("/api/import",json={"batch_id":"b","rows":[good,good|{"task":"z","hours":99}]},headers=H)
    assert bad.status_code==400 and len(s.get("/api/data").json["tasks"])==1
    assert s.post("/api/import",json={"batch_id":"b","rows":[good]},headers=H).json["added"]==1
    assert s.post("/api/import",json={"batch_id":"b","rows":[good]},headers=H).json["added"]==0
    assert s.post("/api/tasks",json=row|{"id":9}).status_code==403
    q="/api/summary?project=Web&from=2026-12-01&to=2026-12-31"
    r=c.get(q).json; assert r["hours"]==14 and r["codes"]["P"]==1 and len(r["tasks"])==2
    assert c.get(q.replace("Web","Secret")).json["tasks"]==[] and s.get(q).status_code==403
    new={"email":"n@x","pass":"password1","name":"N","role":"staff","link":"N"}
    assert s.post("/api/users",json=new,headers=H).status_code==403
    assert a.post("/api/users",json=new|{"role":"admin"},headers=H).status_code==400
    assert a.post("/api/users",json=new,headers=H).status_code==200
    client("n@x")
    n2 = client("n@x")
    nid = [u for u in a.get("/api/data").json["users"] if u["email"] == "n@x"][0]["id"]
    assert s.get("/api/backup").status_code == 403
    bk = a.get("/api/backup").json; assert len(bk["users"]) == 4 and bk["tasks"]
    assert a.post(f"/api/users/{nid}/password", json={"new": "password2"}, headers=H).status_code == 200
    assert n2.get("/api/data").status_code == 401
    assert s.post("/api/password", json={"old": "bad", "new": "password3"}, headers=H).status_code == 400
    assert s.post("/api/password", json={"old": "password1", "new": "password3"}, headers=H).status_code == 200
    assert s.get("/api/data").status_code == 200
    import json, tempfile
    f = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False); json.dump(bk, f); f.close()
    with app.app_context(): Task.query.delete(); db.session.commit()
    assert app.test_cli_runner().invoke(args=["restore", f.name]).exit_code == 0
    assert len(a.get("/api/data").json["tasks"]) == len(bk["tasks"])

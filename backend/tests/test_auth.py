from concurrent.futures import ThreadPoolExecutor
import hashlib
import secrets
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from app.api.auth import Account, LoginSession


def test_account_lifecycle(app):
    with TestClient(app) as client:
        data = {"email": "editor@example.test", "password": secrets.token_urlsafe(24)}
        assert client.get("/api/analyses").status_code == 401
        assert client.get("/api/analyses").status_code == 401
        registered = client.post("/api/auth/register", json=data).json()
        assert registered["email"] == data["email"] and registered["demo"] is False
        with Session(app.state.engine) as db:
            account = db.get(Account, data["email"])
            assert account.digest != data["password"] and len(account.salt) == 32
        assert client.post("/api/auth/login", json={**data, "password":"incorrect"}).status_code == 401
        token = client.post("/api/auth/login", json=data).json()["token"]
        client.headers["Authorization"] = "Bearer " + token
        assert client.get("/api/analyses").json() == []
        assert client.post("/api/auth/logout").is_success
        assert client.get("/api/auth/me", headers={"Authorization": "Bearer " + token}).status_code == 401
        assert client.get("/api/analyses").status_code == 401
        token = client.post("/api/auth/login", json=data).json()["token"]
        assert client.get("/api/auth/me", headers={"Authorization": "Bearer " + token}).json() == {
            "owner": registered["owner"], "email": data["email"], "demo": False,
        }
        with Session(app.state.engine) as db:
            db.get(LoginSession, hashlib.sha256(token.encode()).hexdigest()).expires = 1
            db.commit()
        assert client.get("/api/analyses", headers={"Authorization":"Bearer "+token}).status_code == 401
        app.state.auth_limiter.limit = 1
        assert client.post("/api/auth/login", json=data).status_code == 429


def test_judges_have_restored_private_workspaces(app):
    from pydantic import SecretStr
    app.state.settings.demo_password = SecretStr(secrets.token_urlsafe(24))
    with TestClient(app) as client:
        def enter(_):
            result = client.post("/api/auth/demo")
            assert result.is_success, result.text
            return result.json()
        with ThreadPoolExecutor(2) as pool:
            first, second = pool.map(enter, range(2))
        def headers(login):
            return {"Authorization":"Bearer "+login["token"]}
        path = "/api/analyses/" + first["project"]
        assert first["demo"] is True and first["email"] == app.state.settings.demo_email
        assert client.get("/api/auth/me", headers={"Authorization": "Bearer " + first["token"]}).json() == {
            "owner": first["owner"], "email": app.state.settings.demo_email, "demo": True,
        }
        data = client.get(path, headers=headers(first)).json()
        assert data["project_name"] == "NOIR e-commerce"
        assert {i["status"] for i in data["items"]} == {"confirmed","unclear","missing","suggested"}
        assert data["checklist"] and data["vague_terms"]
        assert client.get(path+"/export.pdf", headers=headers(first)).content.startswith(b"%PDF-")
        for login in [second, client.post("/api/auth/register", json={"email":"real@example.test","password":secrets.token_urlsafe(24)}).json()]:
            assert client.get(path+"/export.pdf", headers=headers(login)).status_code == 404
            assert client.delete(path, headers=headers(login)).status_code == 404
            assert client.patch("/api/items/"+data["items"][0]["id"], json={"user_status":"accepted"},headers=headers(login)).status_code == 404
            for suffix in ("/scope/versions", "/simulations", "/definition-of-done/criteria"):
                assert client.get(path + suffix, headers=headers(login)).status_code == 404
        for suffix in ("/scope/versions", "/simulations", "/definition-of-done/criteria"):
            assert client.get(path + suffix).status_code == 401
            own = client.get(path + suffix, headers=headers(first))
            assert own.status_code == 200 and own.headers["cache-control"] == "no-store"
        candidate_id = data["questions"][0]["id"]
        requirement_id = data["items"][0]["id"]
        for suffix, payload in (
            ("/scope/submissions", {"source_text": "Add a project gallery."}),
            (f"/simulations/{candidate_id}/generate", {}),
            ("/definition-of-done/criteria/generate", {"requirement_id": requirement_id, "expected_scope_version": 1}),
        ):
            assert client.post(path + suffix, headers=headers(first), json=payload).status_code == 403
        assert client.delete(path, headers=headers(first)).is_success
        restored = enter(None)
        assert client.get("/api/analyses/"+restored["project"],headers=headers(restored)).json()["project_name"] == data["project_name"]

        credentials = {"email": app.state.settings.demo_email,
                       "password": app.state.settings.demo_password.get_secret_value()}
        named = client.post("/api/auth/login", json=credentials).json()
        assert named["project"] and named["project"] != restored["project"]
        assert client.post("/api/analyse", headers=headers(named),
                           json={"project_name":"Private","source_text":"Create a new store."}).status_code == 403


def test_identical_projects_belong_to_their_respective_accounts(client):
    data = {"project_name": "Store", "source_text": "Build a project gallery and a contact form."}
    first = client.post("/api/analyse", json=data)
    assert first.status_code == 201
    first_id = first.json()["analysis_id"]
    from .conftest import authenticate
    authenticate(client)
    assert client.get("/api/analyses").json() == []
    second = client.post("/api/analyse", json=data)
    assert second.status_code == 201
    assert second.json()["analysis_id"] != first_id
    assert client.get("/api/analyses/"+first_id).status_code == 404
    assert client.get("/api/analyses/"+first_id+"/export.pdf").status_code == 404

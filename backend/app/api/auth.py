import hashlib
import hmac
import re
import secrets
import time
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, Session, mapped_column

from ..database import get_session
from ..models import Analysis, Base, ExtractedItem, ClarificationQuestion
from ..services.rate_limit import client_identifier
from ..services.demo import seed

router = APIRouter()


class Account(Base):
    __tablename__ = "accounts"
    email: Mapped[str] = mapped_column(primary_key=True)
    owner: Mapped[str] = mapped_column(unique=True)
    salt: Mapped[str]
    digest: Mapped[str]


class LoginSession(Base):
    __tablename__ = "login_sessions"
    digest: Mapped[str] = mapped_column(primary_key=True)
    owner: Mapped[str]
    expires: Mapped[int]
    demo: Mapped[bool]


class Credentials(BaseModel):
    email: str = Field(max_length=254)
    password: SecretStr = Field(min_length=1, max_length=256)


def password_hash(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 600000).hex()


def limit(request: Request):
    retry = request.app.state.auth_limiter.retry_after(client_identifier(request))
    if retry:
        raise HTTPException(429, "Too many sign-in attempts. Try again shortly.", headers={"Retry-After": str(retry)})


def issue(request, db, owner, demo=False, email=None):
    now = int(time.time())
    expired = select(LoginSession.owner).where(LoginSession.demo.is_(True), LoginSession.expires <= now)
    db.execute(delete(Analysis).where(Analysis.owner.in_(expired)))
    db.execute(delete(LoginSession).where(LoginSession.expires <= now))
    token = secrets.token_urlsafe(32)
    db.add(LoginSession(digest=hashlib.sha256(token.encode()).hexdigest(), owner=owner,
                        expires=now + request.app.state.settings.session_seconds, demo=demo))
    project = seed(db, owner) if demo else None
    if email is None:
        if demo:
            email = request.app.state.settings.demo_email
        else:
            email = db.scalar(select(Account.email).where(Account.owner == owner))
    db.commit()
    return {"owner": owner, "email": email, "demo": bool(demo), "token": token,
            "project": str(project) if project else None}


@router.post("/register", dependencies=[Depends(limit)])
def register(payload: Credentials, request: Request, db: Session = Depends(get_session)):
    email = payload.email.strip().lower()
    password = payload.password.get_secret_value()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or len(password) < 12:
        raise HTTPException(422, "Enter a valid email and a password of at least 12 characters.")
    if email == request.app.state.settings.demo_email.lower():
        raise HTTPException(409, "This email is reserved for demo access.")
    salt = secrets.token_hex(16)
    owner = str(uuid4())
    db.add(Account(email=email, owner=owner, salt=salt, digest=password_hash(password, salt)))
    try:
        return issue(request, db, owner, email=email)
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "An account already exists. Sign in to continue.") from None


@router.post("/login", dependencies=[Depends(limit)])
def login(payload: Credentials, request: Request, db: Session = Depends(get_session)):
    email = payload.email.strip().lower()
    settings = request.app.state.settings
    if email == settings.demo_email.lower() and settings.demo_password and hmac.compare_digest(
        payload.password.get_secret_value().encode(), settings.demo_password.get_secret_value().encode()
    ):
        return issue(request, db, str(uuid4()), True, email=settings.demo_email)
    account = db.get(Account, email)
    digest = password_hash(payload.password.get_secret_value(), account.salt if account else "00"*16)
    if not account or not hmac.compare_digest(account.digest, digest):
        raise HTTPException(401, "Email or password is incorrect.")
    return issue(request, db, account.owner, email=account.email)


@router.get("/demo")
def demo_info(request: Request, response: Response):
    settings = request.app.state.settings
    response.headers["Cache-Control"] = "no-store"
    return {
        "email": settings.demo_email,
        "password": settings.demo_password.get_secret_value() if settings.demo_password else None,
    }


@router.post("/demo", dependencies=[Depends(limit)])
def demo(request: Request, db: Session = Depends(get_session)):
    if not request.app.state.settings.demo_password:
        raise HTTPException(503, "Demo access has not been configured.")
    return issue(request, db, str(uuid4()), True, email=request.app.state.settings.demo_email)


def current(request, db):
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    record = db.get(LoginSession, hashlib.sha256(token.encode()).hexdigest()) if scheme.lower() == "bearer" else None
    if not record or record.expires <= time.time():
        raise HTTPException(401, "Please sign in to continue.")
    return record


@router.get("/me")
def me(request: Request, response: Response, db: Session = Depends(get_session)):
    record = current(request, db)
    email = request.app.state.settings.demo_email if record.demo else db.scalar(
        select(Account.email).where(Account.owner == record.owner)
    )
    response.headers["Cache-Control"] = "no-store"
    return {"owner": record.owner, "email": email, "demo": bool(record.demo)}


@router.post("/logout")
def logout(request: Request, db: Session = Depends(get_session)):
    record = current(request, db)
    if record.demo:
        db.execute(delete(Analysis).where(Analysis.owner == record.owner))
    db.delete(record)
    db.commit()
    return Response(status_code=204)


def authorize(request: Request, db: Session = Depends(get_session)):
    record = current(request, db)
    owner = record.owner
    db.info["demo"] = record.demo
    for key, model in (("analysis_id", Analysis), ("item_id", ExtractedItem), ("question_id", ClarificationQuestion)):
        if key in request.path_params:
            try:
                identifier = UUID(request.path_params[key])
            except ValueError:
                raise HTTPException(422, "Invalid record identifier.") from None
            query = select(Analysis.owner)
            if model is Analysis:
                query = query.where(Analysis.analysis_id == identifier)
            else:
                query = query.join(model).where(model.id == identifier)
            if db.scalar(query) != owner:
                raise HTTPException(404, "Analysis not found." if model is Analysis else "Record not found.")
    db.rollback()
    db.info["owner"] = owner

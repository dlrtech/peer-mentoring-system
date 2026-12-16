"""Kayıt ve giriş API'leri (UC-1). Sorumlu: Dilara.

POST /auth/register -> 201  yeni hesap, is_verified=false
POST /auth/login    -> 200  { access_token, token_type }
POST /auth/verify-email        -> 200  e-postadaki token ile hesabı doğrular (Faz 4)
POST /auth/resend-verification -> 200  giriş yapmış kullanıcıya yeni doğrulama e-postası (Faz 4)
PATCH /auth/me                 -> 200  ad soyad güncelleme (Faz 5)
POST /auth/change-password     -> 200  mevcut parola ile yeni parola (Faz 5)
POST /auth/delete-account      -> 200  hesabı kapatır ve anonimleştirir (Faz 5)

Parola hash'leme ve token üretimi Mert'in app.security modüllerinden gelir.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.schemas.auth import (
    ChangePasswordRequest,
    DeleteAccountRequest,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    TokenResponse,
    UpdateProfileRequest,
    UserResponse,
    VerifyEmailRequest,
)
from app.services.account import close_account, lock_active_user
from app.services.email_verification import (
    seconds_until_resend,
    send_verification,
    verify_token,
)
from app.security.dependencies import get_current_user
from app.security.password import hash_password, verify_password
from app.security.rate_limit import (
    LOGIN_PER_ACCOUNT,
    LOGIN_PER_IP,
    PASSWORD_CHECK_PER_USER,
    REGISTER_PER_IP,
    client_ip,
    enforce,
)
from app.security.token import create_access_token

router = APIRouter(prefix="/auth", tags=["auth"])

# Kayıtlı olmayan e-postayla girişte de bir Argon2 doğrulaması yapılır; böylece
# yanıt süresinden hesabın var olup olmadığı anlaşılmaz.
_DUMMY_HASH = hash_password("dummy-password-for-timing")

DUPLICATE_EMAIL = "Bu e-posta adresi zaten kayıtlı."
INVALID_CREDENTIALS = "E-posta veya parola hatalı."
INVALID_VERIFICATION_TOKEN = "Doğrulama bağlantısı geçersiz veya süresi dolmuş."
ALREADY_VERIFIED = "E-posta adresi zaten doğrulanmış."
TOO_MANY_RESENDS = "Yeni doğrulama e-postası istemeden önce lütfen bekleyin."
WRONG_PASSWORD = "Mevcut parola hatalı."
SAME_PASSWORD = "Yeni parola mevcut paroladan farklı olmalıdır."


def _require_password(user: User, password: str) -> None:
    """Hassas işlemden önce parolayı yeniden doğrular. Yanlışsa 400 döner;
    401 dönmez çünkü oturum geçerlidir ve istemci çıkış yaptırmamalıdır."""
    key = f"user:{user.id}"
    enforce(PASSWORD_CHECK_PER_USER, key)

    if not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=WRONG_PASSWORD,
        )

    PASSWORD_CHECK_PER_USER.clear(key)


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
)
def register_user(
    payload: RegisterRequest, request: Request, db: Session = Depends(get_db)
):
    enforce(REGISTER_PER_IP, f"ip:{client_ip(request)}")

    existing = db.scalar(select(User).where(User.email == payload.email))

    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=DUPLICATE_EMAIL,
        )

    # is_verified ve is_admin bilerek verilmez; modeldeki varsayılan false kullanılır.
    user = User(
        full_name=payload.full_name,
        email=payload.email,
        password_hash=hash_password(payload.password),
    )

    db.add(user)

    try:
        db.commit()
    except IntegrityError:
        # Aynı e-posta ile eşzamanlı iki kayıt: unique index ikincisini reddeder.
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=DUPLICATE_EMAIL,
        )

    db.refresh(user)

    send_verification(db, user)

    return user


@router.post("/login", response_model=TokenResponse)
def login_user(
    payload: LoginRequest, request: Request, db: Session = Depends(get_db)
):
    # Argon2'den önce kontrol: sınırı aşan istek CPU harcatmaz (QR-10, T16).
    ip = client_ip(request)
    account_key = f"ip:{ip}|email:{payload.email}"
    enforce(LOGIN_PER_IP, f"ip:{ip}")
    enforce(LOGIN_PER_ACCOUNT, account_key)

    user = db.scalar(select(User).where(User.email == payload.email))

    if user is None:
        verify_password(payload.password, _DUMMY_HASH)
        password_ok = False
    else:
        password_ok = verify_password(payload.password, user.password_hash)

    if not password_ok:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=INVALID_CREDENTIALS,
            headers={"WWW-Authenticate": "Bearer"},
        )

    LOGIN_PER_ACCOUNT.clear(account_key)  # başarılı giriş hesap sayacını sıfırlar

    # Doğrulanmamış hesap giriş yapabilir; korumalı işlemlerde 403'ü
    # Mert'in get_verified_user() bağımlılığı verir.
    return TokenResponse(access_token=create_access_token(user.id))


@router.get("/me", response_model=UserResponse)
def read_current_user(user: User = Depends(get_current_user)):
    # get_verified_user değil get_current_user: doğrulanmamış hesap da kendi
    # bilgisini görebilmeli, frontend "hesap doğrulanmadı" uyarısını bundan gösterir.
    return user


@router.patch("/me", response_model=UserResponse)
def update_current_user(
    payload: UpdateProfileRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lock_active_user(db, user)
    user.full_name = payload.full_name
    db.commit()
    db.refresh(user)
    return user


@router.post("/change-password", response_model=MessageResponse)
def change_password(
    payload: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Kilit parola doğrulamasından önce alınır: aynı eski parolayla gelen iki eşzamanlı
    # değişiklikten ikincisi, birincinin yazdığı güncel özetle doğrulanır ve 400 alır.
    lock_active_user(db, user)
    _require_password(user, payload.current_password)

    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=SAME_PASSWORD,
        )

    # Bu andan önce verilmiş token'lar (bu oturum dahil) get_current_user'da 401 alır;
    # kullanıcı yeni parolayla tekrar giriş yapar.
    user.password_hash = hash_password(payload.new_password)
    user.password_changed_at = datetime.now(timezone.utc)
    db.commit()

    return MessageResponse(detail="Parolanız değiştirildi.")


@router.post("/delete-account", response_model=MessageResponse)
def delete_account(
    payload: DeleteAccountRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_password(user, payload.password)

    def recheck_password() -> None:
        # Kilit beklerken parola değişmiş olabilir; sayaç tekrar artırılmaz.
        if not verify_password(payload.password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=WRONG_PASSWORD,
            )

    close_account(db, user, recheck=recheck_password)
    return MessageResponse(detail="Hesabınız kapatıldı.")


@router.post("/verify-email", response_model=UserResponse)
def verify_email(payload: VerifyEmailRequest, db: Session = Depends(get_db)):
    user = verify_token(db, payload.token)

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=INVALID_VERIFICATION_TOKEN,
        )

    return user


@router.post("/resend-verification", response_model=MessageResponse)
def resend_verification(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.is_verified:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=ALREADY_VERIFIED,
        )

    wait = seconds_until_resend(db, user)
    if wait > 0:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=TOO_MANY_RESENDS,
            headers={"Retry-After": str(wait)},
        )

    send_verification(db, user)

    return MessageResponse(detail="Doğrulama e-postası gönderildi.")

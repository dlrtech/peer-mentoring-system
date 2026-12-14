"""Kimlik bağımlılıkları (QR-02, T02, F3-03). Sorumlu: Mert.

Kullanım (router'larda):
    @router.post("/mentors/profile")
    def create_mentor_profile(..., user: User = Depends(get_verified_user)): ...

Token yalnız kullanıcı ID'si taşır; kullanıcı ve is_verified/is_admin her istekte DB'den okunur.
"""

from datetime import timezone
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.security.token import decode_access_token

# auto_error=False: eksik başlıkta da FastAPI'nin varsayılanı yerine bizim 401 yanıtımız dönsün.
_bearer = HTTPBearer(auto_error=False)


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Geçersiz veya eksik kimlik bilgisi.",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    """Token yok/geçersiz, kullanıcı yok, hesap kapatılmış veya token parola değişiminden eskiyse 401."""
    if credentials is None:
        raise _unauthorized()
    decoded = decode_access_token(credentials.credentials)
    if decoded is None:
        raise _unauthorized()
    user_id, issued_at = decoded
    user = db.get(User, user_id)
    # Kapatılmış hesabın ve parola değişmeden önce verilmiş token'ın süresi dolmamış olsa da geçersizdir.
    if user is None or user.deleted_at is not None or _issued_before_password_change(user, issued_at):
        raise _unauthorized()
    return user


def _issued_before_password_change(user: User, issued_at: int) -> bool:
    # shortcut: iat saniyeye yuvarlıdır; değişiklikle aynı saniyede verilmiş eski token geçerli kalır
    # (en fazla 1 sn). Daha sıkı iptal gerekirse token'a sürüm sayacı (token_version) eklenmeli.
    changed = user.password_changed_at
    if changed is None:
        return False
    if changed.tzinfo is None:  # SQLite saat dilimini saklamaz; değer UTC yazılır
        changed = changed.replace(tzinfo=timezone.utc)
    return issued_at < int(changed.timestamp())


def get_verified_user(user: User = Depends(get_current_user)) -> User:
    """E-postası doğrulanmamış kullanıcıya 403 (T02)."""
    if not user.is_verified:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="E-posta adresi doğrulanmamış.")
    return user


def get_admin_user(user: User = Depends(get_verified_user)) -> User:
    """Admin olmayan kullanıcıya 403 (UC-7, QR-02). is_admin istemciden alınmaz; DB'de elle verilir."""
    if not user.is_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Bu işlem için yönetici yetkisi gerekir.")
    return user

"""Var olan bir hesaba admin yetkisi verir (Faz 5, UC-7). Sorumlu: Mert.

is_admin API'den hiçbir zaman atanmaz; yetki yalnızca sunucuya erişimi olan kişi tarafından verilir.

Kullanım (backend/ klasöründe):

    python -m scripts.make_admin dogrulanmis@ornek.edu.tr
"""

import sys

from dotenv import load_dotenv
from sqlalchemy import select

from app.database import SessionLocal
from app.models import User


def make_admin(db, email: str) -> User:
    user = db.scalar(select(User).where(User.email == email.strip().lower()))
    if user is None:
        raise SystemExit(f"Kullanıcı bulunamadı: {email}")
    if user.deleted_at is not None:
        raise SystemExit("Kapatılmış hesap admin yapılamaz.")
    if not user.is_verified:
        raise SystemExit("Admin yapılacak hesabın e-postası doğrulanmış olmalı.")
    user.is_admin = True
    db.commit()
    return user


if __name__ == "__main__":
    load_dotenv()
    if len(sys.argv) != 2:
        raise SystemExit("Kullanım: python -m scripts.make_admin <e-posta>")
    with SessionLocal() as session:
        print(f"Admin yapıldı: {make_admin(session, sys.argv[1]).email}")

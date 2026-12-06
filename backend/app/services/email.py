"""E-posta gönderimi (Faz 4, UC-1). Sorumlu: Dilara.

EMAIL_BACKEND=console (varsayılan): e-posta gönderilmez, içerik sunucu günlüğüne yazılır.
EMAIL_BACKEND=smtp: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD ve EMAIL_FROM kullanılır.
Gerçek SMTP bilgileri yalnızca yerel .env dosyasında tutulur, repoya konmaz.
"""

import os
import smtplib
import ssl
from email.message import EmailMessage


def send_email(to: str, subject: str, body: str) -> None:
    backend = os.getenv("EMAIL_BACKEND", "console").lower()

    if backend == "smtp":
        message = EmailMessage()
        message["From"] = os.getenv("EMAIL_FROM", "no-reply@localhost")
        message["To"] = to
        message["Subject"] = subject
        message.set_content(body)

        with smtplib.SMTP(
            os.environ["SMTP_HOST"], int(os.getenv("SMTP_PORT", "587")), timeout=10
        ) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            user = os.getenv("SMTP_USER")
            if user:
                smtp.login(user, os.getenv("SMTP_PASSWORD", ""))
            smtp.send_message(message)
        return

    # Uygulamada logging ayarı yok; INFO seviyesi basılmadığı için doğrudan stdout'a yazılır.
    print(f"E-posta (console) -> {to} | {subject}\n{body}", flush=True)


def send_verification_email(to: str, full_name: str, token: str) -> None:
    frontend = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    link = f"{frontend}/verify-email?token={token}"
    hours = os.getenv("EMAIL_VERIFICATION_EXPIRE_HOURS", "24")
    send_email(
        to,
        "Akran Mentörlük: e-posta adresini doğrula",
        f"Merhaba {full_name},\n\n"
        f"Hesabını etkinleştirmek için bağlantıya tıkla ({hours} saat geçerli):\n{link}\n\n"
        "Bu isteği sen yapmadıysan bu e-postayı yok sayabilirsin.\n",
    )

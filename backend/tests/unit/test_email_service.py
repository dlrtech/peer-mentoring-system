"""E-posta servisi testleri (Faz 4, UC-1): console çıktısı ve SMTP TLS doğrulaması."""

import ssl

from app.services import email as email_service


def test_console_backend_prints_link_to_stdout(monkeypatch, capsys):
    monkeypatch.setenv("EMAIL_BACKEND", "console")
    monkeypatch.setenv("FRONTEND_URL", "http://localhost:5173")

    email_service.send_verification_email("ayse@ornek.edu.tr", "Ayşe", "tok123")

    out = capsys.readouterr().out
    assert "ayse@ornek.edu.tr" in out
    assert "http://localhost:5173/verify-email?token=tok123" in out


def test_smtp_starttls_verifies_certificates(monkeypatch):
    captured = {}

    class FakeSMTP:
        def __init__(self, host, port, timeout=None):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def starttls(self, context=None):
            captured["context"] = context

        def login(self, user, password):
            pass

        def send_message(self, message):
            pass

    monkeypatch.setenv("EMAIL_BACKEND", "smtp")
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setattr(email_service.smtplib, "SMTP", FakeSMTP)

    email_service.send_email("a@b.c", "konu", "gövde")

    ctx = captured["context"]
    assert ctx is not None
    assert ctx.verify_mode == ssl.CERT_REQUIRED
    assert ctx.check_hostname is True

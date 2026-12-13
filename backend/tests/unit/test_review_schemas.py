"""Faz 5 Puanlama ve Yorum Pydantic şema doğrulama testleri."""

import pytest
from pydantic import ValidationError

from app.schemas.review import ReviewCreate


@pytest.mark.parametrize("valid_rating", [1, 2, 3, 4, 5])
def test_review_create_accepts_valid_integer_ratings(valid_rating: int) -> None:
    payload = ReviewCreate(rating=valid_rating, comment="  Çok verimli bir dersti.  ")
    assert payload.rating == valid_rating
    assert payload.comment == "Çok verimli bir dersti."


def test_review_create_accepts_null_or_omitted_comment() -> None:
    omitted = ReviewCreate(rating=4)
    explicit_none = ReviewCreate(rating=5, comment=None)
    assert omitted.comment is None
    assert explicit_none.comment is None


def test_review_create_accepts_exact_1000_char_comment() -> None:
    text = "a" * 1000
    payload = ReviewCreate(rating=5, comment=text)
    assert len(payload.comment) == 1000


@pytest.mark.parametrize("invalid_rating", [0, -1, 6, 4.5, "5", True, False])
def test_review_create_rejects_invalid_ratings(invalid_rating) -> None:
    with pytest.raises(ValidationError):
        ReviewCreate(rating=invalid_rating)


@pytest.mark.parametrize("invalid_comment", ["", "   ", "\n\t  ", "a" * 1001])
def test_review_create_rejects_blank_or_too_long_comment(invalid_comment: str) -> None:
    with pytest.raises(ValidationError):
        ReviewCreate(rating=4, comment=invalid_comment)


def test_review_create_forbids_extra_fields() -> None:
    with pytest.raises(ValidationError):
        ReviewCreate(rating=5, mentor_id=99)

"""Engelleme uç noktaları (Faz 4, docs/api-contract.md §21). Sorumlu: Mert."""

from fastapi import APIRouter, Depends, Path, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.block import BlockCreate, BlockListResponse, BlockResponse
from app.security.dependencies import get_verified_user
from app.services.block import block_user, list_blocks, unblock_user

router = APIRouter(prefix="/blocks", tags=["Blocks"])


@router.post("", response_model=BlockResponse, status_code=status.HTTP_201_CREATED)
def create_block(
    data: BlockCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return block_user(db, current_user, data.appointment_id)


@router.get("", response_model=BlockListResponse, status_code=status.HTTP_200_OK)
def get_blocks(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return list_blocks(db, current_user)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_block(
    user_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    unblock_user(db, current_user, user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

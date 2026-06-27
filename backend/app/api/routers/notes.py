"""
Personal notes API — each admin manages their own notes only.

GET    /notes/           — list own notes, newest first
POST   /notes/           — create a note (max 500 chars)
DELETE /notes/{note_id}  — delete own note (403 if owned by another admin)
"""
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db
from app.db.models.note import AdminNote
from app.db.models.system import AdminUser

router = APIRouter(tags=["notes"])


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class NoteOut(BaseModel):
    id:        int
    text:      str
    createdAt: datetime

    @classmethod
    def from_orm(cls, note: AdminNote) -> "NoteOut":
        return cls(id=note.note_id, text=note.note_text, createdAt=note.created_at)


class NoteCreate(BaseModel):
    text: str = Field(..., min_length=1, max_length=500)


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("/", response_model=list[NoteOut])
def list_notes(
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
) -> list[NoteOut]:
    """Return all notes belonging to the authenticated user, newest first."""
    rows = db.scalars(
        select(AdminNote)
        .where(AdminNote.admin_id == admin.user_id)
        .order_by(AdminNote.created_at.desc())
    ).all()
    return [NoteOut.from_orm(n) for n in rows]


@router.post("/", response_model=NoteOut, status_code=status.HTTP_201_CREATED)
def create_note(
    body: NoteCreate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
) -> NoteOut:
    note = AdminNote(admin_id=admin.user_id, note_text=body.text.strip())
    db.add(note)
    db.commit()
    db.refresh(note)
    return NoteOut.from_orm(note)


@router.delete("/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_note(
    note_id: int,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
) -> None:
    note: AdminNote | None = db.get(AdminNote, note_id)
    if note is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail=f"Note {note_id} not found")
    if note.admin_id != admin.user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                            detail="You do not own this note")
    db.delete(note)
    db.commit()

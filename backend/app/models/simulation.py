from uuid import UUID

from sqlalchemy import ForeignKey, JSON
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base


class AmbiguitySimulation(Base):
    __tablename__ = "ambiguity_simulations"

    question_id: Mapped[UUID] = mapped_column(
        ForeignKey("clarification_questions.id", ondelete="CASCADE"), primary_key=True
    )
    context: Mapped[dict] = mapped_column(JSON)
    interpretations: Mapped[list] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(default="open")
    selected_interpretation_id: Mapped[UUID | None]
    revision: Mapped[int] = mapped_column(default=1)
    history: Mapped[list] = mapped_column(JSON, default=list)

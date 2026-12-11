from enum import Enum


class ItemStatus(str, Enum):
    confirmed = "confirmed"
    unclear = "unclear"
    missing = "missing"
    suggested = "suggested"


class UserStatus(str, Enum):
    pending = "pending"
    accepted = "accepted"
    rejected = "rejected"


class QuestionPriority(str, Enum):
    P1 = "P1"
    P2 = "P2"
    P3 = "P3"
    P4 = "P4"

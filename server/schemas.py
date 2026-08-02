from datetime import datetime, time
from pydantic import BaseModel, Field


class TeacherCreate(BaseModel):
    name: str
    username: str
    password: str
    phone: str | None = None
    color: str = "#4A90D9"


class TeacherOut(BaseModel):
    id: int
    name: str
    username: str
    phone: str | None
    color: str
    total_hours: float = 0
    created_at: datetime

    model_config = {"from_attributes": True}


class CourseCreate(BaseModel):
    name: str
    duration_minutes: int = 60
    description: str | None = None


class CourseOut(BaseModel):
    id: int
    name: str
    duration_minutes: int
    description: str | None
    created_at: datetime

    model_config = {"from_attributes": True}


class ScheduleCreate(BaseModel):
    teacher_id: int
    course_id: int
    day_of_week: int = Field(ge=0, le=6)
    start_time: str  # "HH:MM"
    student_name: str | None = None
    notes: str | None = None


class ScheduleUpdate(BaseModel):
    course_id: int | None = None
    teacher_id: int | None = None
    student_name: str | None = None
    notes: str | None = None


class ScheduleOut(BaseModel):
    id: int
    teacher_id: int
    course_id: int
    day_of_week: int
    start_time: str
    end_time: str
    student_name: str | None
    notes: str | None
    teacher_name: str
    course_name: str
    teacher_color: str
    duration_minutes: int
    created_at: datetime

    model_config = {"from_attributes": True}


class ChangeLogOut(BaseModel):
    id: int
    teacher_id: int
    schedule_id: int | None
    change_type: str
    description: str
    created_by: str
    created_at: datetime

    model_config = {"from_attributes": True}


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    teacher_id: int | None = None
    name: str

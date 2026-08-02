"""資料庫模型"""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import generate_password_hash, check_password_hash

db = SQLAlchemy()

teacher_branches = db.Table(
    "teacher_branches",
    db.Column("teacher_id", db.Integer, db.ForeignKey("teachers.id"), primary_key=True),
    db.Column("branch_id", db.Integer, db.ForeignKey("branches.id"), primary_key=True),
)

student_branches = db.Table(
    "student_branches",
    db.Column("student_id", db.Integer, db.ForeignKey("students.id"), primary_key=True),
    db.Column("branch_id", db.Integer, db.ForeignKey("branches.id"), primary_key=True),
)


class Branch(db.Model):
    __tablename__ = "branches"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(50), unique=True, nullable=False)

    teachers = db.relationship("Teacher", secondary=teacher_branches, back_populates="branches")
    students = db.relationship("Student", secondary=student_branches, back_populates="branches")

    def to_dict(self) -> dict:
        return {"id": self.id, "name": self.name}


class Teacher(db.Model):
    __tablename__ = "teachers"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    username = db.Column(db.String(50), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    phone = db.Column(db.String(20))
    color = db.Column(db.String(7), default="#6F2DA8")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    branches = db.relationship("Branch", secondary=teacher_branches, back_populates="teachers")
    schedules = db.relationship("Schedule", back_populates="teacher", cascade="all, delete-orphan")
    change_logs = db.relationship("ChangeLog", back_populates="teacher", cascade="all, delete-orphan")
    adjustments = db.relationship("Adjustment", back_populates="teacher", cascade="all, delete-orphan")

    def set_password(self, password: str) -> None:
        # pbkdf2：相容 macOS CLT Python（無 hashlib.scrypt）
        self.password_hash = generate_password_hash(password, method="pbkdf2:sha256")

    def check_password(self, password: str) -> bool:
        return check_password_hash(self.password_hash, password)

    def total_hours(self, branch_id: int | None = None) -> float:
        total = 0.0
        for s in self.schedules:
            if branch_id and s.branch_id != branch_id:
                continue
            start = datetime.strptime(s.start_time, "%H:%M")
            end = datetime.strptime(s.end_time, "%H:%M")
            total += (end - start).total_seconds() / 3600
        return round(total, 1)

    def to_dict(self, branch_id: int | None = None) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "username": self.username,
            "phone": self.phone,
            "color": self.color,
            "branch_ids": [b.id for b in self.branches],
            "branch_names": [b.name for b in self.branches],
            "total_hours": self.total_hours(branch_id),
        }


class Course(db.Model):
    __tablename__ = "courses"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    duration_minutes = db.Column(db.Integer, default=60)
    description = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    schedules = db.relationship("Schedule", back_populates="course")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "duration_minutes": self.duration_minutes,
            "description": self.description,
        }


# 樂器課程級數（可依需要再加）
GRADE_LEVELS = [
    "預備級",
    "Grade 1", "Grade 2", "Grade 3", "Grade 4",
    "Grade 5", "Grade 6", "Grade 7", "Grade 8",
    "文憑級", "演奏級",
]


class Student(db.Model):
    __tablename__ = "students"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    phone = db.Column(db.String(20))
    hourly_rate = db.Column(db.Float, default=0.0)  # 預設單價（無專科設定時用）
    notes = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    branches = db.relationship("Branch", secondary=student_branches, back_populates="students")
    schedules = db.relationship("Schedule", back_populates="student")
    lesson_records = db.relationship("LessonRecord", back_populates="student", cascade="all, delete-orphan")
    enrollments = db.relationship(
        "StudentEnrollment", back_populates="student", cascade="all, delete-orphan"
    )

    def total_hours(self) -> float:
        return round(sum(r.duration_minutes for r in self.lesson_records) / 60, 1)

    def total_tuition(self) -> float:
        return round(sum(r.amount for r in self.lesson_records), 1)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "phone": self.phone,
            "hourly_rate": self.hourly_rate,
            "notes": self.notes,
            "branch_ids": [b.id for b in self.branches],
            "branch_names": [b.name for b in self.branches],
            "total_hours": self.total_hours(),
            "total_tuition": self.total_tuition(),
            "lesson_count": len(self.lesson_records),
            "enrollments": [e.to_dict() for e in self.enrollments],
        }


class StudentEnrollment(db.Model):
    """學生的樂器／課程級數與學費（可快速修改）"""
    __tablename__ = "student_enrollments"
    __table_args__ = (
        db.UniqueConstraint("student_id", "course_id", name="uq_student_course"),
    )

    id = db.Column(db.Integer, primary_key=True)
    student_id = db.Column(db.Integer, db.ForeignKey("students.id"), nullable=False)
    course_id = db.Column(db.Integer, db.ForeignKey("courses.id"), nullable=False)
    teacher_id = db.Column(db.Integer, db.ForeignKey("teachers.id"))  # 主要任教老師
    grade_level = db.Column(db.String(50), nullable=False, default="預備級")
    hourly_rate = db.Column(db.Float, default=0.0)  # 此科單價
    notes = db.Column(db.Text)

    student = db.relationship("Student", back_populates="enrollments")
    course = db.relationship("Course")
    teacher = db.relationship("Teacher")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "student_id": self.student_id,
            "course_id": self.course_id,
            "course_name": self.course.name if self.course else "",
            "teacher_id": self.teacher_id,
            "teacher_name": self.teacher.name if self.teacher else None,
            "grade_level": self.grade_level,
            "hourly_rate": self.hourly_rate,
            "notes": self.notes,
        }


class TeacherRate(db.Model):
    """老師 × 樂器課程 × 級數 的標準時薪"""
    __tablename__ = "teacher_rates"
    __table_args__ = (
        db.UniqueConstraint(
            "teacher_id", "course_id", "grade_level", name="uq_teacher_course_grade"
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    teacher_id = db.Column(db.Integer, db.ForeignKey("teachers.id"), nullable=False)
    course_id = db.Column(db.Integer, db.ForeignKey("courses.id"), nullable=False)
    grade_level = db.Column(db.String(50), nullable=False)
    hourly_rate = db.Column(db.Float, nullable=False, default=0.0)

    teacher = db.relationship("Teacher")
    course = db.relationship("Course")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "teacher_id": self.teacher_id,
            "teacher_name": self.teacher.name if self.teacher else "",
            "course_id": self.course_id,
            "course_name": self.course.name if self.course else "",
            "grade_level": self.grade_level,
            "hourly_rate": self.hourly_rate,
        }


class Schedule(db.Model):
    __tablename__ = "schedules"

    id = db.Column(db.Integer, primary_key=True)
    branch_id = db.Column(db.Integer, db.ForeignKey("branches.id"), nullable=False)
    teacher_id = db.Column(db.Integer, db.ForeignKey("teachers.id"), nullable=False)
    course_id = db.Column(db.Integer, db.ForeignKey("courses.id"), nullable=False)
    student_id = db.Column(db.Integer, db.ForeignKey("students.id"))
    day_of_week = db.Column(db.Integer, nullable=False)  # 0=週一 ... 6=週日
    start_time = db.Column(db.String(5), nullable=False)
    end_time = db.Column(db.String(5), nullable=False)
    notes = db.Column(db.Text)
    is_active = db.Column(db.Boolean, default=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    branch = db.relationship("Branch")
    teacher = db.relationship("Teacher", back_populates="schedules")
    course = db.relationship("Course", back_populates="schedules")
    student = db.relationship("Student", back_populates="schedules")
    adjustments = db.relationship("Adjustment", back_populates="schedule")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "branch_id": self.branch_id,
            "branch_name": self.branch.name if self.branch else "",
            "teacher_id": self.teacher_id,
            "course_id": self.course_id,
            "student_id": self.student_id,
            "day_of_week": self.day_of_week,
            "start_time": self.start_time,
            "end_time": self.end_time,
            "notes": self.notes,
            "is_active": self.is_active,
            "teacher_name": self.teacher.name,
            "course_name": self.course.name,
            "teacher_color": self.teacher.color,
            "student_name": self.student.name if self.student else None,
            "duration_minutes": self.course.duration_minutes,
            "kind": "normal",
        }


class Adjustment(db.Model):
    """單次臨時調動（改期／改時間／代課）"""
    __tablename__ = "adjustments"

    id = db.Column(db.Integer, primary_key=True)
    schedule_id = db.Column(db.Integer, db.ForeignKey("schedules.id"))
    branch_id = db.Column(db.Integer, db.ForeignKey("branches.id"), nullable=False)
    teacher_id = db.Column(db.Integer, db.ForeignKey("teachers.id"), nullable=False)
    course_id = db.Column(db.Integer, db.ForeignKey("courses.id"), nullable=False)
    student_id = db.Column(db.Integer, db.ForeignKey("students.id"))
    adj_type = db.Column(db.String(20), nullable=False)  # 順延課堂 / 缺席 / 代課 / 請假取消
    original_day = db.Column(db.Integer)
    original_time = db.Column(db.String(5))
    new_day = db.Column(db.Integer, nullable=False)
    new_time = db.Column(db.String(5), nullable=False)
    end_time = db.Column(db.String(5), nullable=False)
    adjust_date = db.Column(db.String(10))  # YYYY-MM-DD 可選
    status = db.Column(db.String(20), default="生效中")
    notes = db.Column(db.Text)
    created_by = db.Column(db.String(100), default="管理員")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    schedule = db.relationship("Schedule", back_populates="adjustments")
    branch = db.relationship("Branch")
    teacher = db.relationship("Teacher", back_populates="adjustments")
    course = db.relationship("Course")
    student = db.relationship("Student")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "schedule_id": self.schedule_id,
            "branch_id": self.branch_id,
            "branch_name": self.branch.name if self.branch else "",
            "teacher_id": self.teacher_id,
            "course_id": self.course_id,
            "student_id": self.student_id,
            "adj_type": self.adj_type,
            "original_day": self.original_day,
            "original_time": self.original_time,
            "new_day": self.new_day,
            "new_time": self.new_time,
            "end_time": self.end_time,
            "adjust_date": self.adjust_date,
            "status": self.status,
            "notes": self.notes,
            "created_by": self.created_by,
            "created_at": self.created_at.strftime("%Y-%m-%d %H:%M"),
            "teacher_name": self.teacher.name,
            "course_name": self.course.name,
            "teacher_color": self.teacher.color,
            "student_name": self.student.name if self.student else None,
            "duration_minutes": self.course.duration_minutes,
            "kind": "adjustment",
        }


class LessonRecord(db.Model):
    """實際上課紀錄（用於時數與學費）"""
    __tablename__ = "lesson_records"

    id = db.Column(db.Integer, primary_key=True)
    student_id = db.Column(db.Integer, db.ForeignKey("students.id"), nullable=False)
    teacher_id = db.Column(db.Integer, db.ForeignKey("teachers.id"), nullable=False)
    course_id = db.Column(db.Integer, db.ForeignKey("courses.id"), nullable=False)
    branch_id = db.Column(db.Integer, db.ForeignKey("branches.id"), nullable=False)
    schedule_id = db.Column(db.Integer, db.ForeignKey("schedules.id"))
    adjustment_id = db.Column(db.Integer, db.ForeignKey("adjustments.id"))
    lesson_date = db.Column(db.String(10), nullable=False)
    duration_minutes = db.Column(db.Integer, nullable=False)
    hourly_rate = db.Column(db.Float, nullable=False)
    amount = db.Column(db.Float, nullable=False)
    notes = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    student = db.relationship("Student", back_populates="lesson_records")
    teacher = db.relationship("Teacher")
    course = db.relationship("Course")
    branch = db.relationship("Branch")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "student_id": self.student_id,
            "teacher_id": self.teacher_id,
            "course_id": self.course_id,
            "branch_id": self.branch_id,
            "schedule_id": self.schedule_id,
            "adjustment_id": self.adjustment_id,
            "lesson_date": self.lesson_date,
            "duration_minutes": self.duration_minutes,
            "hourly_rate": self.hourly_rate,
            "amount": self.amount,
            "notes": self.notes,
            "student_name": self.student.name,
            "teacher_name": self.teacher.name,
            "course_name": self.course.name,
            "branch_name": self.branch.name,
            "hours": round(self.duration_minutes / 60, 2),
        }


class ChangeLog(db.Model):
    __tablename__ = "change_logs"

    id = db.Column(db.Integer, primary_key=True)
    branch_id = db.Column(db.Integer, db.ForeignKey("branches.id"))
    teacher_id = db.Column(db.Integer, db.ForeignKey("teachers.id"), nullable=False)
    schedule_id = db.Column(db.Integer)
    adjustment_id = db.Column(db.Integer)
    change_type = db.Column(db.String(50), nullable=False)
    description = db.Column(db.Text, nullable=False)
    created_by = db.Column(db.String(100), default="管理員")
    is_announcement = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    teacher = db.relationship("Teacher", back_populates="change_logs")
    branch = db.relationship("Branch")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "branch_id": self.branch_id,
            "branch_name": self.branch.name if self.branch else "",
            "teacher_id": self.teacher_id,
            "teacher_name": self.teacher.name if self.teacher else "",
            "schedule_id": self.schedule_id,
            "adjustment_id": self.adjustment_id,
            "change_type": self.change_type,
            "description": self.description,
            "created_by": self.created_by,
            "is_announcement": self.is_announcement,
            "created_at": self.created_at.strftime("%Y-%m-%d %H:%M"),
        }

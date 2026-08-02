from datetime import datetime, time, timedelta
from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from database import engine, get_db, Base
from models import Teacher, Course, Schedule, ChangeLog
from schemas import (
    TeacherCreate, TeacherOut, CourseCreate, CourseOut,
    ScheduleCreate, ScheduleUpdate, ScheduleOut, ChangeLogOut,
    LoginRequest, TokenResponse,
)
from auth import (
    hash_password, verify_password, create_access_token,
    get_current_user, require_admin,
)

Base.metadata.create_all(bind=engine)

app = FastAPI(title="琴行排課系統", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

ADMIN_USERNAME = "admin"
ADMIN_PASSWORD = "admin123"


def time_to_str(t: time) -> str:
    return t.strftime("%H:%M")


def str_to_time(s: str) -> time:
    h, m = map(int, s.split(":"))
    return time(h, m)


def calc_end_time(start: time, duration_minutes: int) -> time:
    dt = datetime.combine(datetime.today(), start) + timedelta(minutes=duration_minutes)
    return dt.time()


def calc_hours(start: time, end: time) -> float:
    dt_start = datetime.combine(datetime.today(), start)
    dt_end = datetime.combine(datetime.today(), end)
    return (dt_end - dt_start).total_seconds() / 3600


def schedule_to_out(s: Schedule) -> ScheduleOut:
    return ScheduleOut(
        id=s.id,
        teacher_id=s.teacher_id,
        course_id=s.course_id,
        day_of_week=s.day_of_week,
        start_time=time_to_str(s.start_time),
        end_time=time_to_str(s.end_time),
        student_name=s.student_name,
        notes=s.notes,
        teacher_name=s.teacher.name,
        course_name=s.course.name,
        teacher_color=s.teacher.color,
        duration_minutes=s.course.duration_minutes,
        created_at=s.created_at,
    )


def get_teacher_total_hours(db: Session, teacher_id: int) -> float:
    schedules = db.query(Schedule).filter(Schedule.teacher_id == teacher_id).all()
    return sum(calc_hours(s.start_time, s.end_time) for s in schedules)


def log_change(db: Session, teacher_id: int, schedule_id: int | None,
               change_type: str, description: str, created_by: str):
    log = ChangeLog(
        teacher_id=teacher_id,
        schedule_id=schedule_id,
        change_type=change_type,
        description=description,
        created_by=created_by,
    )
    db.add(log)
    db.commit()


# ── 認證 ──

@app.post("/api/login", response_model=TokenResponse)
def login(req: LoginRequest, db: Session = Depends(get_db)):
    if req.username == ADMIN_USERNAME and req.password == ADMIN_PASSWORD:
        token = create_access_token({"sub": "admin", "role": "admin"})
        return TokenResponse(access_token=token, role="admin", name="管理員")
    teacher = db.query(Teacher).filter(Teacher.username == req.username).first()
    if not teacher or not verify_password(req.password, teacher.password_hash):
        raise HTTPException(status_code=401, detail="帳號或密碼錯誤")
    token = create_access_token({"sub": teacher.username, "role": "teacher"})
    return TokenResponse(
        access_token=token, role="teacher",
        teacher_id=teacher.id, name=teacher.name,
    )


# ── 老師 ──

@app.get("/api/teachers", response_model=list[TeacherOut])
def list_teachers(db: Session = Depends(get_db), _=Depends(get_current_user)):
    teachers = db.query(Teacher).order_by(Teacher.name).all()
    result = []
    for t in teachers:
        out = TeacherOut.model_validate(t)
        out.total_hours = get_teacher_total_hours(db, t.id)
        result.append(out)
    return result


@app.post("/api/teachers", response_model=TeacherOut)
def create_teacher(req: TeacherCreate, db: Session = Depends(get_db), _=Depends(require_admin)):
    if db.query(Teacher).filter(Teacher.username == req.username).first():
        raise HTTPException(status_code=400, detail="使用者名稱已存在")
    teacher = Teacher(
        name=req.name,
        username=req.username,
        password_hash=hash_password(req.password),
        phone=req.phone,
        color=req.color,
    )
    db.add(teacher)
    db.commit()
    db.refresh(teacher)
    out = TeacherOut.model_validate(teacher)
    out.total_hours = 0
    return out


@app.delete("/api/teachers/{teacher_id}")
def delete_teacher(teacher_id: int, db: Session = Depends(get_db), user=Depends(require_admin)):
    teacher = db.query(Teacher).filter(Teacher.id == teacher_id).first()
    if not teacher:
        raise HTTPException(status_code=404, detail="老師不存在")
    db.query(Schedule).filter(Schedule.teacher_id == teacher_id).delete()
    db.query(ChangeLog).filter(ChangeLog.teacher_id == teacher_id).delete()
    db.delete(teacher)
    db.commit()
    return {"message": "已刪除老師"}


# ── 課程 ──

@app.get("/api/courses", response_model=list[CourseOut])
def list_courses(db: Session = Depends(get_db), _=Depends(get_current_user)):
    return db.query(Course).order_by(Course.name).all()


@app.post("/api/courses", response_model=CourseOut)
def create_course(req: CourseCreate, db: Session = Depends(get_db), _=Depends(require_admin)):
    course = Course(name=req.name, duration_minutes=req.duration_minutes, description=req.description)
    db.add(course)
    db.commit()
    db.refresh(course)
    return course


@app.delete("/api/courses/{course_id}")
def delete_course(course_id: int, db: Session = Depends(get_db), _=Depends(require_admin)):
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=404, detail="課程不存在")
    if db.query(Schedule).filter(Schedule.course_id == course_id).first():
        raise HTTPException(status_code=400, detail="此課程仍有排課，無法刪除")
    db.delete(course)
    db.commit()
    return {"message": "已刪除課程"}


# ── 排課 ──

@app.get("/api/schedules", response_model=list[ScheduleOut])
def list_schedules(db: Session = Depends(get_db), user=Depends(get_current_user)):
    q = db.query(Schedule)
    if user["role"] == "teacher":
        q = q.filter(Schedule.teacher_id == user["teacher_id"])
    schedules = q.all()
    return [schedule_to_out(s) for s in schedules]


@app.post("/api/schedules", response_model=ScheduleOut)
def create_schedule(req: ScheduleCreate, db: Session = Depends(get_db), user=Depends(require_admin)):
    teacher = db.query(Teacher).filter(Teacher.id == req.teacher_id).first()
    course = db.query(Course).filter(Course.id == req.course_id).first()
    if not teacher or not course:
        raise HTTPException(status_code=404, detail="老師或課程不存在")

    start = str_to_time(req.start_time)
    end = calc_end_time(start, course.duration_minutes)

    conflict = db.query(Schedule).filter(
        Schedule.teacher_id == req.teacher_id,
        Schedule.day_of_week == req.day_of_week,
        Schedule.start_time == start,
    ).first()
    if conflict:
        raise HTTPException(status_code=400, detail="該時段已有排課")

    schedule = Schedule(
        teacher_id=req.teacher_id,
        course_id=req.course_id,
        day_of_week=req.day_of_week,
        start_time=start,
        end_time=end,
        student_name=req.student_name,
        notes=req.notes,
    )
    db.add(schedule)
    db.commit()
    db.refresh(schedule)

    days = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"]
    desc = f"新增排課：{days[req.day_of_week]} {req.start_time} {course.name}"
    if req.student_name:
        desc += f"（學生：{req.student_name}）"
    log_change(db, req.teacher_id, schedule.id, "新增", desc, user["name"])

    return schedule_to_out(schedule)


@app.put("/api/schedules/{schedule_id}", response_model=ScheduleOut)
def update_schedule(schedule_id: int, req: ScheduleUpdate,
                    db: Session = Depends(get_db), user=Depends(require_admin)):
    schedule = db.query(Schedule).filter(Schedule.id == schedule_id).first()
    if not schedule:
        raise HTTPException(status_code=404, detail="排課不存在")

    changes = []
    if req.course_id and req.course_id != schedule.course_id:
        course = db.query(Course).filter(Course.id == req.course_id).first()
        if not course:
            raise HTTPException(status_code=404, detail="課程不存在")
        changes.append(f"課程改為 {course.name}")
        schedule.course_id = req.course_id
        schedule.end_time = calc_end_time(schedule.start_time, course.duration_minutes)
    if req.teacher_id and req.teacher_id != schedule.teacher_id:
        teacher = db.query(Teacher).filter(Teacher.id == req.teacher_id).first()
        if not teacher:
            raise HTTPException(status_code=404, detail="老師不存在")
        changes.append(f"老師改為 {teacher.name}")
        schedule.teacher_id = req.teacher_id
    if req.student_name is not None:
        changes.append(f"學生改為 {req.student_name or '（無）'}")
        schedule.student_name = req.student_name
    if req.notes is not None:
        schedule.notes = req.notes

    db.commit()
    db.refresh(schedule)

    if changes:
        log_change(db, schedule.teacher_id, schedule.id, "修改",
                   "；".join(changes), user["name"])

    return schedule_to_out(schedule)


@app.delete("/api/schedules/{schedule_id}")
def delete_schedule(schedule_id: int, db: Session = Depends(get_db), user=Depends(require_admin)):
    schedule = db.query(Schedule).filter(Schedule.id == schedule_id).first()
    if not schedule:
        raise HTTPException(status_code=404, detail="排課不存在")

    days = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"]
    desc = f"刪除排課：{days[schedule.day_of_week]} {time_to_str(schedule.start_time)} {schedule.course.name}"
    teacher_id = schedule.teacher_id
    db.delete(schedule)
    db.commit()
    log_change(db, teacher_id, schedule_id, "刪除", desc, user["name"])
    return {"message": "已刪除排課"}


# ── 變更紀錄 ──

@app.get("/api/changes", response_model=list[ChangeLogOut])
def list_changes(db: Session = Depends(get_db), user=Depends(get_current_user)):
    q = db.query(ChangeLog).order_by(ChangeLog.created_at.desc())
    if user["role"] == "teacher":
        q = q.filter(ChangeLog.teacher_id == user["teacher_id"])
    return q.limit(100).all()


# ── 工作時長統計 ──

@app.get("/api/work-hours")
def work_hours(db: Session = Depends(get_db), _=Depends(get_current_user)):
    teachers = db.query(Teacher).all()
    result = []
    for t in teachers:
        hours = get_teacher_total_hours(db, t.id)
        count = db.query(Schedule).filter(Schedule.teacher_id == t.id).count()
        result.append({"teacher_id": t.id, "name": t.name, "total_hours": round(hours, 1), "lesson_count": count})
    return result

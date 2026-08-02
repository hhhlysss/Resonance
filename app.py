"""琴行排課系統 — Flask 主程式"""
import os
from datetime import datetime, timedelta
from functools import wraps
from flask import (
    Flask, render_template, request, jsonify,
    session, redirect, url_for,
)
from werkzeug.middleware.proxy_fix import ProxyFix

from models import (
    db, Branch, Teacher, Course, Student, Schedule,
    Adjustment, LessonRecord, ChangeLog,
    StudentEnrollment, TeacherRate, GRADE_LEVELS,
)

app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "qinhang-scheduler-secret-2026")
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

# 資料庫：雲端優先用 DATABASE_URL（Postgres）；否則用 SQLite
_database_url = os.environ.get("DATABASE_URL", "").strip()
if _database_url:
    # Railway / Render 有時給 postgres://，SQLAlchemy 需要 postgresql://
    if _database_url.startswith("postgres://"):
        _database_url = _database_url.replace("postgres://", "postgresql://", 1)
    app.config["SQLALCHEMY_DATABASE_URI"] = _database_url
else:
    _data_dir = os.environ.get("DATA_DIR", "").strip()
    if _data_dir:
        os.makedirs(_data_dir, exist_ok=True)
        _db_path = os.path.join(_data_dir, "qinhang.db")
        app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///" + _db_path
    else:
        app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///qinhang.db"

if os.environ.get("FLASK_ENV") == "production" or os.environ.get("RENDER") or os.environ.get("RAILWAY_ENVIRONMENT"):
    app.config["SESSION_COOKIE_SECURE"] = True
    app.config["SESSION_COOKIE_HTTPONLY"] = True
    app.config["SESSION_COOKIE_SAMESITE"] = "Lax"

db.init_app(app)

DAYS = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"]
TIME_SLOTS = [
    "09:00", "10:00", "11:00", "12:00",
    "13:00", "14:00", "15:00", "16:00",
    "17:00", "18:00", "19:00", "20:00",
]
BRANCH_NAMES = ["金龍", "同益", "康樂"]
# 舊名稱 → 新名稱（升級既有資料庫用）
BRANCH_RENAME = {"一分行": "金龍", "二分行": "同益", "三分行": "康樂"}
ADMIN_USER = os.environ.get("ADMIN_USERNAME", "admin")
ADMIN_PASS = os.environ.get("ADMIN_PASSWORD", "admin123")


def calc_end_time(start: str, duration_minutes: int) -> str:
    dt = datetime.strptime(start, "%H:%M") + timedelta(minutes=duration_minutes)
    return dt.strftime("%H:%M")


def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if "user" not in session:
            if request.path.startswith("/api/"):
                return jsonify({"error": "請先登入"}), 401
            return redirect(url_for("login_page"))
        return f(*args, **kwargs)
    return decorated


def admin_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if session.get("role") != "admin":
            return jsonify({"error": "需要管理員權限"}), 403
        return f(*args, **kwargs)
    return decorated


def log_change(teacher_id, change_type, description, created_by,
               branch_id=None, schedule_id=None, adjustment_id=None,
               is_announcement=False):
    log = ChangeLog(
        teacher_id=teacher_id,
        branch_id=branch_id,
        schedule_id=schedule_id,
        adjustment_id=adjustment_id,
        change_type=change_type,
        description=description,
        created_by=created_by,
        is_announcement=is_announcement,
    )
    db.session.add(log)
    db.session.commit()


def get_branches_by_ids(ids):
    if not ids:
        return []
    return Branch.query.filter(Branch.id.in_(ids)).all()


def resolve_hourly_rate(student, teacher_id=None, course_id=None):
    """學費優先序：學生專科單價 → 老師標準費率（老師×課程×級數）→ 學生預設單價"""
    grade = None
    enr = None
    if student and course_id:
        enr = StudentEnrollment.query.filter_by(
            student_id=student.id, course_id=course_id
        ).first()
        if enr:
            grade = enr.grade_level
            if enr.hourly_rate and enr.hourly_rate > 0:
                return float(enr.hourly_rate), grade

    tid = teacher_id or (enr.teacher_id if enr else None)
    if tid and course_id and grade:
        tr = TeacherRate.query.filter_by(
            teacher_id=tid, course_id=course_id, grade_level=grade
        ).first()
        if tr and tr.hourly_rate > 0:
            return float(tr.hourly_rate), grade

    return float(student.hourly_rate or 0) if student else 0.0, grade


# ── 頁面 ──

@app.route("/")
def index():
    if "user" not in session:
        return redirect(url_for("login_page"))
    return render_template(
        "index.html",
        user_name=session.get("name"),
        role=session.get("role"),
        teacher_id=session.get("teacher_id"),
        days=DAYS,
        time_slots=TIME_SLOTS,
    )


@app.route("/login", methods=["GET"])
def login_page():
    if "user" in session:
        return redirect(url_for("index"))
    return render_template("login.html")


@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("login_page"))


# ── 認證 ──

@app.route("/api/login", methods=["POST"])
def api_login():
    data = request.get_json() or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""

    if username == ADMIN_USER and password == ADMIN_PASS:
        session["user"] = "admin"
        session["role"] = "admin"
        session["name"] = "管理員"
        session["teacher_id"] = None
        return jsonify({"ok": True, "role": "admin", "name": "管理員"})

    teacher = Teacher.query.filter_by(username=username).first()
    if teacher and teacher.check_password(password):
        session["user"] = teacher.username
        session["role"] = "teacher"
        session["name"] = teacher.name
        session["teacher_id"] = teacher.id
        return jsonify({"ok": True, "role": "teacher", "name": teacher.name})

    return jsonify({"error": "帳號或密碼錯誤"}), 401


# ── 分行 ──

@app.route("/api/branches", methods=["GET"])
@login_required
def list_branches():
    branches = Branch.query.order_by(Branch.id).all()
    if session.get("role") == "teacher":
        teacher = Teacher.query.get(session["teacher_id"])
        if teacher:
            branches = sorted(teacher.branches, key=lambda b: b.id)
    return jsonify([b.to_dict() for b in branches])


# ── 老師 ──

@app.route("/api/teachers", methods=["GET"])
@login_required
def list_teachers():
    """單日課表需顯示分店全部老師；週表隱私在 schedules API 控制。"""
    branch_id = request.args.get("branch_id", type=int)
    teachers = Teacher.query.order_by(Teacher.name).all()
    if branch_id:
        teachers = [t for t in teachers if any(b.id == branch_id for b in t.branches)]
    return jsonify([t.to_dict(branch_id) for t in teachers])


@app.route("/api/teachers", methods=["POST"])
@login_required
@admin_required
def create_teacher():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    branch_ids = data.get("branch_ids") or []

    if not name or not username or not password:
        return jsonify({"error": "姓名、帳號、密碼為必填"}), 400
    if not branch_ids:
        return jsonify({"error": "請至少選擇一間分行"}), 400
    if Teacher.query.filter_by(username=username).first():
        return jsonify({"error": "使用者名稱已存在"}), 400

    teacher = Teacher(
        name=name,
        username=username,
        phone=data.get("phone") or None,
        color=data.get("color") or "#6F2DA8",
    )
    teacher.set_password(password)
    teacher.branches = get_branches_by_ids(branch_ids)
    db.session.add(teacher)
    db.session.commit()
    return jsonify(teacher.to_dict()), 201


@app.route("/api/teachers/<int:teacher_id>", methods=["PUT"])
@login_required
@admin_required
def update_teacher(teacher_id):
    teacher = Teacher.query.get_or_404(teacher_id)
    data = request.get_json() or {}
    if data.get("name"):
        teacher.name = data["name"].strip()
    if "phone" in data:
        teacher.phone = data["phone"] or None
    if data.get("color"):
        teacher.color = data["color"]
    if "branch_ids" in data:
        ids = data["branch_ids"] or []
        if not ids:
            return jsonify({"error": "請至少選擇一間分行"}), 400
        teacher.branches = get_branches_by_ids(ids)
    if data.get("password"):
        teacher.set_password(data["password"])
    db.session.commit()
    return jsonify(teacher.to_dict())


@app.route("/api/teachers/<int:teacher_id>", methods=["DELETE"])
@login_required
@admin_required
def delete_teacher(teacher_id):
    teacher = Teacher.query.get_or_404(teacher_id)
    db.session.delete(teacher)
    db.session.commit()
    return jsonify({"message": "已刪除老師"})


# ── 課程 ──

@app.route("/api/courses", methods=["GET"])
@login_required
def list_courses():
    return jsonify([c.to_dict() for c in Course.query.order_by(Course.name).all()])


@app.route("/api/courses", methods=["POST"])
@login_required
@admin_required
def create_course():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    if not name:
        return jsonify({"error": "課程名稱為必填"}), 400
    course = Course(
        name=name,
        duration_minutes=int(data.get("duration_minutes") or 60),
        description=data.get("description") or None,
    )
    db.session.add(course)
    db.session.commit()
    return jsonify(course.to_dict()), 201


@app.route("/api/courses/<int:course_id>", methods=["DELETE"])
@login_required
@admin_required
def delete_course(course_id):
    course = Course.query.get_or_404(course_id)
    if course.schedules:
        return jsonify({"error": "此課程仍有排課，無法刪除"}), 400
    db.session.delete(course)
    db.session.commit()
    return jsonify({"message": "已刪除課程"})


# ── 學生 ──

@app.route("/api/students", methods=["GET"])
@login_required
def list_students():
    # 學生學費資料僅管理員可見
    if session.get("role") != "admin":
        return jsonify({"error": "需要管理員權限"}), 403
    branch_id = request.args.get("branch_id", type=int)
    students = Student.query.order_by(Student.name).all()
    if branch_id:
        students = [s for s in students if any(b.id == branch_id for b in s.branches)]
    return jsonify([s.to_dict() for s in students])


@app.route("/api/students", methods=["POST"])
@login_required
@admin_required
def create_student():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    if not name:
        return jsonify({"error": "學生姓名為必填"}), 400
    branch_ids = data.get("branch_ids") or []
    if not branch_ids:
        return jsonify({"error": "請至少選擇一間分行"}), 400

    student = Student(
        name=name,
        phone=data.get("phone") or None,
        hourly_rate=float(data.get("hourly_rate") or 0),
        notes=data.get("notes") or None,
    )
    student.branches = get_branches_by_ids(branch_ids)
    db.session.add(student)
    db.session.commit()
    return jsonify(student.to_dict()), 201


@app.route("/api/students/<int:student_id>", methods=["PUT"])
@login_required
@admin_required
def update_student(student_id):
    student = Student.query.get_or_404(student_id)
    data = request.get_json() or {}
    if data.get("name"):
        student.name = data["name"].strip()
    if "phone" in data:
        student.phone = data["phone"] or None
    if "hourly_rate" in data:
        student.hourly_rate = float(data["hourly_rate"] or 0)
    if "notes" in data:
        student.notes = data["notes"] or None
    if "branch_ids" in data:
        ids = data["branch_ids"] or []
        if not ids:
            return jsonify({"error": "請至少選擇一間分行"}), 400
        student.branches = get_branches_by_ids(ids)
    db.session.commit()
    return jsonify(student.to_dict())


@app.route("/api/students/<int:student_id>", methods=["DELETE"])
@login_required
@admin_required
def delete_student(student_id):
    student = Student.query.get_or_404(student_id)
    db.session.delete(student)
    db.session.commit()
    return jsonify({"message": "已刪除學生"})


@app.route("/api/grades", methods=["GET"])
@login_required
def list_grades():
    return jsonify(GRADE_LEVELS)


@app.route("/api/students/<int:student_id>/enrollments", methods=["POST"])
@login_required
@admin_required
def create_enrollment(student_id):
    student = Student.query.get_or_404(student_id)
    data = request.get_json() or {}
    course_id = data.get("course_id")
    course = Course.query.get(course_id)
    if not course:
        return jsonify({"error": "課程不存在"}), 404
    grade = (data.get("grade_level") or "預備級").strip()
    if grade not in GRADE_LEVELS:
        return jsonify({"error": "級數無效"}), 400
    if StudentEnrollment.query.filter_by(student_id=student.id, course_id=course.id).first():
        return jsonify({"error": "此學生已有該樂器課程，請直接修改"}), 400

    teacher_id = data.get("teacher_id")
    if data.get("hourly_rate") is None or data.get("hourly_rate") == "":
        if teacher_id:
            tr = TeacherRate.query.filter_by(
                teacher_id=teacher_id, course_id=course.id, grade_level=grade
            ).first()
            rate = float(tr.hourly_rate) if tr else float(student.hourly_rate or 0)
        else:
            rate = float(student.hourly_rate or 0)
    else:
        rate = float(data["hourly_rate"])

    enr = StudentEnrollment(
        student_id=student.id,
        course_id=course.id,
        teacher_id=teacher_id or None,
        grade_level=grade,
        hourly_rate=rate,
        notes=data.get("notes") or None,
    )
    db.session.add(enr)
    db.session.commit()
    return jsonify(enr.to_dict()), 201


@app.route("/api/enrollments/<int:enr_id>", methods=["PUT"])
@login_required
@admin_required
def update_enrollment(enr_id):
    """快速修改學費與級數"""
    enr = StudentEnrollment.query.get_or_404(enr_id)
    data = request.get_json() or {}
    if "grade_level" in data:
        grade = (data.get("grade_level") or "").strip()
        if grade not in GRADE_LEVELS:
            return jsonify({"error": "級數無效"}), 400
        enr.grade_level = grade
    if "hourly_rate" in data:
        enr.hourly_rate = float(data["hourly_rate"] or 0)
    if "teacher_id" in data:
        enr.teacher_id = data["teacher_id"] or None
    if "notes" in data:
        enr.notes = data["notes"] or None
    # 若只改級數且要求套用標準價
    if data.get("apply_standard_rate") and enr.teacher_id:
        tr = TeacherRate.query.filter_by(
            teacher_id=enr.teacher_id,
            course_id=enr.course_id,
            grade_level=enr.grade_level,
        ).first()
        if tr:
            enr.hourly_rate = float(tr.hourly_rate)
    db.session.commit()
    return jsonify(enr.to_dict())


@app.route("/api/enrollments/<int:enr_id>", methods=["DELETE"])
@login_required
@admin_required
def delete_enrollment(enr_id):
    enr = StudentEnrollment.query.get_or_404(enr_id)
    db.session.delete(enr)
    db.session.commit()
    return jsonify({"message": "已刪除"})


@app.route("/api/teacher-rates", methods=["GET"])
@login_required
@admin_required
def list_teacher_rates():
    teacher_id = request.args.get("teacher_id", type=int)
    q = TeacherRate.query
    if teacher_id:
        q = q.filter_by(teacher_id=teacher_id)
    rates = q.order_by(TeacherRate.teacher_id, TeacherRate.course_id).all()
    return jsonify([r.to_dict() for r in rates])


@app.route("/api/teacher-rates", methods=["POST"])
@login_required
@admin_required
def upsert_teacher_rate():
    data = request.get_json() or {}
    teacher = Teacher.query.get(data.get("teacher_id"))
    course = Course.query.get(data.get("course_id"))
    grade = (data.get("grade_level") or "").strip()
    if not teacher or not course:
        return jsonify({"error": "老師或課程不存在"}), 404
    if grade not in GRADE_LEVELS:
        return jsonify({"error": "級數無效"}), 400
    rate = float(data.get("hourly_rate") or 0)
    row = TeacherRate.query.filter_by(
        teacher_id=teacher.id, course_id=course.id, grade_level=grade
    ).first()
    if row:
        row.hourly_rate = rate
    else:
        row = TeacherRate(
            teacher_id=teacher.id,
            course_id=course.id,
            grade_level=grade,
            hourly_rate=rate,
        )
        db.session.add(row)
    db.session.commit()
    return jsonify(row.to_dict())


@app.route("/api/teacher-rates/<int:rate_id>", methods=["DELETE"])
@login_required
@admin_required
def delete_teacher_rate(rate_id):
    row = TeacherRate.query.get_or_404(rate_id)
    db.session.delete(row)
    db.session.commit()
    return jsonify({"message": "已刪除"})


@app.route("/api/students/<int:student_id>/summary", methods=["GET"])
@login_required
@admin_required
def student_summary(student_id):
    student = Student.query.get_or_404(student_id)
    records = LessonRecord.query.filter_by(student_id=student_id).order_by(
        LessonRecord.lesson_date.desc()
    ).all()

    by_teacher = {}
    by_course = {}
    for r in records:
        th = by_teacher.setdefault(r.teacher_id, {
            "teacher_id": r.teacher_id, "teacher_name": r.teacher.name,
            "hours": 0, "amount": 0, "count": 0,
        })
        th["hours"] += r.duration_minutes / 60
        th["amount"] += r.amount
        th["count"] += 1

        ch = by_course.setdefault(r.course_id, {
            "course_id": r.course_id, "course_name": r.course.name,
            "hours": 0, "amount": 0, "count": 0,
        })
        ch["hours"] += r.duration_minutes / 60
        ch["amount"] += r.amount
        ch["count"] += 1

    for d in list(by_teacher.values()) + list(by_course.values()):
        d["hours"] = round(d["hours"], 1)
        d["amount"] = round(d["amount"], 1)

    return jsonify({
        "student": student.to_dict(),
        "records": [r.to_dict() for r in records],
        "by_teacher": list(by_teacher.values()),
        "by_course": list(by_course.values()),
    })


# ── 排課（正常安排）──

@app.route("/api/schedules", methods=["GET"])
@login_required
def list_schedules():
    """
    不帶 teacher_id：單日課表用，回傳該分行全部排課。
    帶 teacher_id：週表／個人頁用；老師僅能查自己。
    """
    branch_id = request.args.get("branch_id", type=int)
    teacher_id = request.args.get("teacher_id", type=int)
    q = Schedule.query.filter_by(is_active=True)
    if branch_id:
        q = q.filter_by(branch_id=branch_id)

    if teacher_id is not None:
        if session.get("role") == "teacher" and teacher_id != session.get("teacher_id"):
            return jsonify({"error": "無權查看其他老師週表"}), 403
        q = q.filter_by(teacher_id=teacher_id)
    # 單日全店課表：不依老師過濾

    return jsonify([s.to_dict() for s in q.all()])


@app.route("/api/schedules", methods=["POST"])
@login_required
@admin_required
def create_schedule():
    data = request.get_json() or {}
    teacher = Teacher.query.get(data.get("teacher_id"))
    course = Course.query.get(data.get("course_id"))
    branch = Branch.query.get(data.get("branch_id"))
    if not teacher or not course or not branch:
        return jsonify({"error": "老師、課程或分行不存在"}), 404
    if not any(b.id == branch.id for b in teacher.branches):
        return jsonify({"error": "此老師不屬於該分行"}), 400

    day = int(data["day_of_week"])
    start = data["start_time"]
    end = calc_end_time(start, course.duration_minutes)

    conflict = Schedule.query.filter_by(
        branch_id=branch.id, teacher_id=teacher.id,
        day_of_week=day, start_time=start, is_active=True,
    ).first()
    if conflict:
        return jsonify({"error": "該時段已有排課"}), 400

    student_id = data.get("student_id")
    student = Student.query.get(student_id) if student_id else None

    schedule = Schedule(
        branch_id=branch.id,
        teacher_id=teacher.id,
        course_id=course.id,
        student_id=student.id if student else None,
        day_of_week=day,
        start_time=start,
        end_time=end,
        notes=data.get("notes") or None,
    )
    db.session.add(schedule)
    db.session.commit()

    desc = f"【{branch.name}】正常安排：{DAYS[day]} {start} {course.name}"
    if student:
        desc += f"（學生：{student.name}）"
    log_change(
        teacher.id, "新增", desc, session.get("name", "管理員"),
        branch_id=branch.id, schedule_id=schedule.id,
    )
    return jsonify(schedule.to_dict()), 201


@app.route("/api/schedules/<int:schedule_id>", methods=["PUT"])
@login_required
@admin_required
def update_schedule(schedule_id):
    schedule = Schedule.query.get_or_404(schedule_id)
    data = request.get_json() or {}
    changes = []

    if data.get("course_id") and data["course_id"] != schedule.course_id:
        course = Course.query.get(data["course_id"])
        if not course:
            return jsonify({"error": "課程不存在"}), 404
        changes.append(f"課程改為 {course.name}")
        schedule.course_id = course.id
        schedule.end_time = calc_end_time(schedule.start_time, course.duration_minutes)

    if "student_id" in data:
        sid = data["student_id"]
        student = Student.query.get(sid) if sid else None
        schedule.student_id = student.id if student else None
        changes.append(f"學生改為 {student.name if student else '（無）'}")

    if "notes" in data:
        schedule.notes = data["notes"] or None

    db.session.commit()
    if changes:
        log_change(
            schedule.teacher_id, "修改", "；".join(changes),
            session.get("name", "管理員"),
            branch_id=schedule.branch_id, schedule_id=schedule.id,
        )
    return jsonify(schedule.to_dict())


@app.route("/api/schedules/<int:schedule_id>", methods=["DELETE"])
@login_required
@admin_required
def delete_schedule(schedule_id):
    schedule = Schedule.query.get_or_404(schedule_id)
    desc = (
        f"【{schedule.branch.name}】刪除排課："
        f"{DAYS[schedule.day_of_week]} {schedule.start_time} {schedule.course.name}"
    )
    teacher_id = schedule.teacher_id
    branch_id = schedule.branch_id
    db.session.delete(schedule)
    db.session.commit()
    log_change(
        teacher_id, "刪除", desc, session.get("name", "管理員"),
        branch_id=branch_id, schedule_id=schedule_id,
    )
    return jsonify({"message": "已刪除排課"})


# ── 臨時調動 ──

@app.route("/api/adjustments", methods=["GET"])
@login_required
def list_adjustments():
    branch_id = request.args.get("branch_id", type=int)
    teacher_id = request.args.get("teacher_id", type=int)
    q = Adjustment.query.filter_by(status="生效中")
    if branch_id:
        q = q.filter_by(branch_id=branch_id)
    if teacher_id is not None:
        if session.get("role") == "teacher" and teacher_id != session.get("teacher_id"):
            return jsonify({"error": "無權查看其他老師週表"}), 403
        q = q.filter_by(teacher_id=teacher_id)
    return jsonify([a.to_dict() for a in q.order_by(Adjustment.created_at.desc()).all()])


ADJ_TYPES = ("順延課堂", "缺席", "代課", "請假取消")


def _create_lesson_for_absence(adj, course, student, teacher, branch):
    """缺席：仍計為已上課，寫入學費紀錄"""
    if not student:
        return
    duration = course.duration_minutes
    rate, _ = resolve_hourly_rate(student, teacher.id, course.id)
    amount = round((duration / 60) * rate, 1)
    lesson_date = adj.adjust_date or datetime.utcnow().strftime("%Y-%m-%d")
    record = LessonRecord(
        student_id=student.id,
        teacher_id=teacher.id,
        course_id=course.id,
        branch_id=branch.id,
        schedule_id=adj.schedule_id,
        adjustment_id=adj.id,
        lesson_date=lesson_date,
        duration_minutes=duration,
        hourly_rate=rate,
        amount=amount,
        notes=f"缺席{('；' + adj.notes) if adj.notes else ''}",
    )
    db.session.add(record)
    db.session.commit()


@app.route("/api/adjustments", methods=["POST"])
@login_required
@admin_required
def create_adjustment():
    data = request.get_json() or {}
    adj_type = data.get("adj_type") or "順延課堂"
    if adj_type not in ADJ_TYPES:
        return jsonify({"error": "調動類型無效"}), 400

    schedule = None
    if data.get("schedule_id"):
        schedule = Schedule.query.get(data["schedule_id"])
        if not schedule:
            return jsonify({"error": "原排課不存在"}), 404

    branch_id = data.get("branch_id") or (schedule.branch_id if schedule else None)
    course_id = data.get("course_id") or (schedule.course_id if schedule else None)
    student_id = data.get("student_id") if "student_id" in data else (
        schedule.student_id if schedule else None
    )
    teacher_id = data.get("teacher_id") or (schedule.teacher_id if schedule else None)

    branch = Branch.query.get(branch_id)
    course = Course.query.get(course_id)
    teacher = Teacher.query.get(teacher_id)
    if not branch or not course or not teacher:
        return jsonify({"error": "分行、課程或老師不存在"}), 404

    # 缺席／請假取消：標註在原時段；順延／代課：移到新時段
    if adj_type in ("缺席", "請假取消"):
        if not schedule:
            return jsonify({"error": "缺席／請假取消需指定原排課"}), 400
        new_day = schedule.day_of_week
        new_time = schedule.start_time
    else:
        if "new_day" not in data or not data.get("new_time"):
            return jsonify({"error": "請指定新星期與新時間"}), 400
        new_day = int(data["new_day"])
        new_time = data["new_time"]

    end_time = calc_end_time(new_time, course.duration_minutes)

    adj = Adjustment(
        schedule_id=schedule.id if schedule else None,
        branch_id=branch.id,
        teacher_id=teacher.id,
        course_id=course.id,
        student_id=student_id,
        adj_type=adj_type,
        original_day=schedule.day_of_week if schedule else data.get("original_day"),
        original_time=schedule.start_time if schedule else data.get("original_time"),
        new_day=new_day,
        new_time=new_time,
        end_time=end_time,
        adjust_date=data.get("adjust_date") or None,
        notes=data.get("notes") or None,
        created_by=session.get("name", "管理員"),
    )
    db.session.add(adj)
    db.session.commit()

    student = Student.query.get(student_id) if student_id else None
    student_name = student.name if student else "（無學生）"

    if adj_type == "缺席":
        desc = (
            f"【{branch.name}】缺席："
            f"{DAYS[new_day]} {new_time}｜老師 {teacher.name}｜學生 {student_name}｜{course.name}"
        )
        _create_lesson_for_absence(adj, course, student, teacher, branch)
    elif adj_type == "請假取消":
        desc = (
            f"【{branch.name}】老師請假取消："
            f"{DAYS[new_day]} {new_time}｜老師 {teacher.name}｜學生 {student_name}｜{course.name}"
        )
    else:
        orig = ""
        if adj.original_day is not None and adj.original_time:
            orig = f"{DAYS[adj.original_day]} {adj.original_time} → "
        desc = (
            f"【{branch.name}】{adj_type}：{orig}{DAYS[new_day]} {new_time}｜"
            f"老師 {teacher.name}｜學生 {student_name}｜{course.name}"
        )

    log_change(
        teacher.id, adj_type, desc, session.get("name", "管理員"),
        branch_id=branch.id, schedule_id=adj.schedule_id,
        adjustment_id=adj.id, is_announcement=True,
    )
    return jsonify(adj.to_dict()), 201


@app.route("/api/schedules/<int:schedule_id>/leave", methods=["POST"])
@login_required
@admin_required
def teacher_leave_cancel(schedule_id):
    """一鍵：老師請假取消該堂課"""
    schedule = Schedule.query.get_or_404(schedule_id)
    data = request.get_json() or {}

    existing = Adjustment.query.filter_by(
        schedule_id=schedule.id, adj_type="請假取消", status="生效中",
    ).first()
    if existing:
        return jsonify({"error": "此堂已標記請假取消"}), 400

    adj = Adjustment(
        schedule_id=schedule.id,
        branch_id=schedule.branch_id,
        teacher_id=schedule.teacher_id,
        course_id=schedule.course_id,
        student_id=schedule.student_id,
        adj_type="請假取消",
        original_day=schedule.day_of_week,
        original_time=schedule.start_time,
        new_day=schedule.day_of_week,
        new_time=schedule.start_time,
        end_time=schedule.end_time,
        adjust_date=data.get("adjust_date") or None,
        notes=data.get("notes") or "老師請假",
        created_by=session.get("name", "管理員"),
    )
    db.session.add(adj)
    db.session.commit()

    student_name = schedule.student.name if schedule.student else "（無學生）"
    desc = (
        f"【{schedule.branch.name}】老師請假取消："
        f"{DAYS[schedule.day_of_week]} {schedule.start_time}｜"
        f"老師 {schedule.teacher.name}｜學生 {student_name}｜{schedule.course.name}"
    )
    log_change(
        schedule.teacher_id, "請假取消", desc, session.get("name", "管理員"),
        branch_id=schedule.branch_id, schedule_id=schedule.id,
        adjustment_id=adj.id, is_announcement=True,
    )
    return jsonify(adj.to_dict()), 201


@app.route("/api/adjustments/<int:adj_id>", methods=["DELETE"])
@login_required
@admin_required
def cancel_adjustment(adj_id):
    adj = Adjustment.query.get_or_404(adj_id)
    adj.status = "已取消"
    db.session.commit()
    desc = (
        f"【{adj.branch.name}】取消調動：{DAYS[adj.new_day]} {adj.new_time} "
        f"{adj.course.name}（{adj.adj_type}）"
    )
    log_change(
        adj.teacher_id, "取消調動", desc, session.get("name", "管理員"),
        branch_id=adj.branch_id, adjustment_id=adj.id, is_announcement=True,
    )
    return jsonify({"message": "已取消調動"})


# ── 公告欄 ──

@app.route("/api/announcements", methods=["GET"])
@login_required
def list_announcements():
    branch_id = request.args.get("branch_id", type=int)
    q = ChangeLog.query.filter_by(is_announcement=True).order_by(ChangeLog.created_at.desc())
    if branch_id:
        q = q.filter_by(branch_id=branch_id)
    if session.get("role") == "teacher":
        q = q.filter_by(teacher_id=session["teacher_id"])
    return jsonify([c.to_dict() for c in q.limit(50).all()])


# ── 上課紀錄／學費 ──

@app.route("/api/lesson-records", methods=["GET"])
@login_required
@admin_required
def list_lesson_records():
    student_id = request.args.get("student_id", type=int)
    branch_id = request.args.get("branch_id", type=int)
    q = LessonRecord.query.order_by(LessonRecord.lesson_date.desc())
    if student_id:
        q = q.filter_by(student_id=student_id)
    if branch_id:
        q = q.filter_by(branch_id=branch_id)
    return jsonify([r.to_dict() for r in q.limit(200).all()])


@app.route("/api/lesson-records", methods=["POST"])
@login_required
@admin_required
def create_lesson_record():
    data = request.get_json() or {}
    student = Student.query.get(data.get("student_id"))
    teacher = Teacher.query.get(data.get("teacher_id"))
    course = Course.query.get(data.get("course_id"))
    branch = Branch.query.get(data.get("branch_id"))
    if not student or not teacher or not course or not branch:
        return jsonify({"error": "學生、老師、課程或分行不存在"}), 404

    duration = int(data.get("duration_minutes") or course.duration_minutes)
    if data.get("hourly_rate") is not None:
        rate = float(data["hourly_rate"])
    else:
        rate, _ = resolve_hourly_rate(student, teacher.id, course.id)
    amount = round((duration / 60) * rate, 1)
    lesson_date = data.get("lesson_date") or datetime.utcnow().strftime("%Y-%m-%d")

    record = LessonRecord(
        student_id=student.id,
        teacher_id=teacher.id,
        course_id=course.id,
        branch_id=branch.id,
        schedule_id=data.get("schedule_id"),
        adjustment_id=data.get("adjustment_id"),
        lesson_date=lesson_date,
        duration_minutes=duration,
        hourly_rate=rate,
        amount=amount,
        notes=data.get("notes") or None,
    )
    db.session.add(record)
    db.session.commit()
    return jsonify(record.to_dict()), 201


@app.route("/api/lesson-records/<int:record_id>", methods=["DELETE"])
@login_required
@admin_required
def delete_lesson_record(record_id):
    record = LessonRecord.query.get_or_404(record_id)
    db.session.delete(record)
    db.session.commit()
    return jsonify({"message": "已刪除上課紀錄"})


# ── 工作時長 ──

@app.route("/api/work-hours", methods=["GET"])
@login_required
@admin_required
def work_hours():
    branch_id = request.args.get("branch_id", type=int)
    teachers = Teacher.query.all()
    if branch_id:
        teachers = [t for t in teachers if any(b.id == branch_id for b in t.branches)]
    result = []
    for t in teachers:
        schedules = [s for s in t.schedules if s.is_active and (not branch_id or s.branch_id == branch_id)]
        result.append({
            "teacher_id": t.id,
            "name": t.name,
            "total_hours": t.total_hours(branch_id),
            "lesson_count": len(schedules),
            "branch_names": [b.name for b in t.branches],
        })
    return jsonify(result)


@app.route("/api/changes", methods=["GET"])
@login_required
def list_changes():
    branch_id = request.args.get("branch_id", type=int)
    q = ChangeLog.query.order_by(ChangeLog.created_at.desc())
    if branch_id:
        q = q.filter_by(branch_id=branch_id)
    if session.get("role") == "teacher":
        q = q.filter_by(teacher_id=session["teacher_id"])
    return jsonify([c.to_dict() for c in q.limit(100).all()])


# ── 初始化 ──

def seed_branches():
    if Branch.query.count() == 0:
        for name in BRANCH_NAMES:
            db.session.add(Branch(name=name))
        db.session.commit()
        return
    # 將舊分行名稱更新為金龍／同益／康樂
    for old, new in BRANCH_RENAME.items():
        b = Branch.query.filter_by(name=old).first()
        if b:
            b.name = new
    db.session.commit()


def init_db():
    with app.app_context():
        db.create_all()
        seed_branches()


# gunicorn / 雲端啟動時也會建立資料表
init_db()


if __name__ == "__main__":
    import socket

    # 取得區網 IP，方便其他裝置連線
    lan_ip = "127.0.0.1"
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        lan_ip = s.getsockname()[0]
        s.close()
    except Exception:
        pass

    port = int(os.environ.get("PORT", "8080"))  # 避開 macOS AirPlay 常用的 5000
    print("=" * 44)
    print("  🎹 心聲琴行已啟動")
    print(f"  本機：http://127.0.0.1:{port}")
    print(f"  其他裝置（同一 Wi‑Fi）：http://{lan_ip}:{port}")
    print(f"  管理員：{ADMIN_USER} / （環境變數 ADMIN_PASSWORD 或預設）")
    print("=" * 44)
    # host=0.0.0.0 才允許區網其他裝置連入
    app.run(host="0.0.0.0", debug=True, port=port)

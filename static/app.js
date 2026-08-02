/* 琴行排課系統 — 前端邏輯 */
const DAYS = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"];
const TIME_SLOTS = [
  "09:00", "10:00", "11:00", "12:00",
  "13:00", "14:00", "15:00", "16:00",
  "17:00", "18:00", "19:00", "20:00",
];
const TYPE_COLORS = {
  "新增": "#2ECC71", "修改": "#F39C12", "刪除": "#E74C3C",
  "順延課堂": "#E67E22", "缺席": "#95A5A6", "代課": "#D35400",
  "請假取消": "#7F8C8D", "取消調動": "#95A5A6",
};

const appEl = document.getElementById("app");
const isAdmin = appEl.dataset.role === "admin";
const myTeacherId = appEl.dataset.teacherId ? Number(appEl.dataset.teacherId) : null;

// JS: 0=週日 → 我們系統 0=週一
function todayDayIndex() {
  const js = new Date().getDay();
  return js === 0 ? 6 : js - 1;
}

let branches = [];
let currentBranchId = Number(localStorage.getItem("branchId")) || null;
let selectedDay = todayDayIndex();
let weeklyTeacherId = myTeacherId || null;
let teachers = [];
let courses = [];
let students = [];
let gradeLevels = [];
let daySchedules = [];      // 單日課表：全店
let dayAdjustments = [];
let weeklySchedules = [];   // 週表：單一老師
let weeklyAdjustments = [];
let dragTeacherId = null;
let currentAdjId = null;
let editingSchedule = null;

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "請求失敗");
  return data;
}

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 2800);
}

function showModal(id) { document.getElementById(id).hidden = false; }
function hideModal(id) { document.getElementById(id).hidden = true; }
function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ── 分行 ──
function renderBranchTabs() {
  const el = document.getElementById("branchTabs");
  if (!branches.length) {
    el.innerHTML = "";
    return;
  }
  if (!currentBranchId || !branches.find((b) => b.id === currentBranchId)) {
    currentBranchId = branches[0].id;
    localStorage.setItem("branchId", String(currentBranchId));
  }
  el.innerHTML = branches.map((b) => `
    <button class="branch-tab ${b.id === currentBranchId ? "active" : ""}"
            data-branch="${b.id}">${esc(b.name)}</button>
  `).join("");
  el.querySelectorAll(".branch-tab").forEach((btn) => {
    btn.addEventListener("click", async () => {
      currentBranchId = Number(btn.dataset.branch);
      localStorage.setItem("branchId", String(currentBranchId));
      renderBranchTabs();
      await loadBranchData();
    });
  });
}

function renderBranchChecks(containerId, selected = []) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.innerHTML = branches.map((b) => `
    <label class="check-item">
      <input type="checkbox" value="${b.id}" ${selected.includes(b.id) ? "checked" : ""} />
      ${esc(b.name)}
    </label>
  `).join("");
}

function selectedBranchIds(containerId) {
  return [...document.querySelectorAll(`#${containerId} input:checked`)].map((i) => Number(i.value));
}

// ── 載入 ──
async function loadBranches() {
  branches = await api("/api/branches");
  if (isAdmin) {
    gradeLevels = await api("/api/grades");
  }
  renderBranchTabs();
  renderBranchChecks("teacherBranchChecks", currentBranchId ? [currentBranchId] : []);
  renderBranchChecks("studentBranchChecks", currentBranchId ? [currentBranchId] : []);
}

function gradeOptions(selected) {
  const levels = gradeLevels.length ? gradeLevels : ["預備級"];
  return levels.map((g) =>
    `<option value="${esc(g)}" ${g === selected ? "selected" : ""}>${esc(g)}</option>`
  ).join("");
}

function teacherOptions(selectedId, includeEmpty = true) {
  let html = includeEmpty ? '<option value="">— 未指定 —</option>' : "";
  html += teachers.map((t) =>
    `<option value="${t.id}" ${t.id === selectedId ? "selected" : ""}>${esc(t.name)}</option>`
  ).join("");
  return html;
}

function courseOptions(selectedId) {
  return courses.map((c) =>
    `<option value="${c.id}" ${c.id === selectedId ? "selected" : ""}>${esc(c.name)}</option>`
  ).join("");
}

async function loadBranchData() {
  if (!currentBranchId) return;
  const q = `branch_id=${currentBranchId}`;
  const reqs = [
    api(`/api/teachers?${q}`),
    api("/api/courses"),
    api(`/api/schedules?${q}`),           // 單日全店
    api(`/api/adjustments?${q}`),
    api(`/api/announcements?${q}`),
  ];
  if (isAdmin) reqs.push(api(`/api/students?${q}`));
  const results = await Promise.all(reqs);
  teachers = results[0];
  courses = results[1];
  daySchedules = results[2];
  dayAdjustments = results[3];
  const ann = results[4];
  students = isAdmin ? results[5] : [];

  if (!isAdmin) {
    weeklyTeacherId = myTeacherId;
  } else if (!weeklyTeacherId && teachers.length) {
    weeklyTeacherId = teachers[0].id;
  } else if (weeklyTeacherId && !teachers.find((t) => t.id === weeklyTeacherId) && teachers.length) {
    weeklyTeacherId = teachers[0].id;
  }

  await loadWeeklyData();
  renderDayPicker();
  renderTeachers();
  renderCourses();
  renderDayBoard();
  renderWeeklySchedule();
  renderAnnouncements(ann);
  if (isAdmin) renderStudents();
}

async function loadWeeklyData() {
  if (!currentBranchId || !weeklyTeacherId) {
    weeklySchedules = [];
    weeklyAdjustments = [];
    return;
  }
  const q = `branch_id=${currentBranchId}&teacher_id=${weeklyTeacherId}`;
  try {
    const [sch, adj] = await Promise.all([
      api(`/api/schedules?${q}`),
      api(`/api/adjustments?${q}`),
    ]);
    weeklySchedules = sch;
    weeklyAdjustments = adj;
  } catch (e) {
    weeklySchedules = [];
    weeklyAdjustments = [];
    toast(e.message);
  }
  const title = document.getElementById("weeklyTitle");
  const t = teachers.find((x) => x.id === weeklyTeacherId);
  if (title) {
    title.textContent = t ? `${t.name} 的週表` : "週表";
  }
}

// ── 公告欄 ──
function renderAnnouncements(list) {
  const el = document.getElementById("announceList");
  if (!list.length) {
    el.innerHTML = '<div class="empty-hint">目前無調動公告</div>';
    return;
  }
  el.innerHTML = list.slice(0, 8).map((a) => `
    <div class="announce-item">
      <span class="announce-type" style="background:${TYPE_COLORS[a.change_type] || "#E67E22"}">${esc(a.change_type)}</span>
      <div class="announce-body">
        <div class="announce-desc">${esc(a.description)}</div>
        <div class="announce-meta">${esc(a.created_by)} · ${a.created_at}</div>
      </div>
    </div>
  `).join("");
}

// ── 單日選擇 ──
function renderDayPicker() {
  document.querySelectorAll(".day-pick-btn").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.day) === selectedDay);
  });
}

// ── 老師（週表側欄）──
function renderTeachers() {
  const list = document.getElementById("teacherList");
  if (!list) return;
  const listTeachers = isAdmin ? teachers : teachers.filter((t) => t.id === myTeacherId);
  if (!listTeachers.length) {
    list.innerHTML = '<div class="empty-hint">本分行尚無老師</div>';
    return;
  }
  list.innerHTML = listTeachers.map((t) => `
    <div class="teacher-card ${t.id === weeklyTeacherId ? "selected" : ""} ${isAdmin ? "" : "static"}"
         style="border-left-color:${t.color}"
         data-teacher-id="${t.id}"
         ${isAdmin ? `draggable="true"
           ondragstart="onDragStart(event)" ondragend="onDragEnd(event)"` : ""}>
      <div class="teacher-avatar" style="background:${t.color}">${esc(t.name[0])}</div>
      <div class="teacher-info">
        <div class="teacher-name">${esc(t.name)}</div>
        <div class="teacher-hours">${t.total_hours} 小時</div>
      </div>
      ${isAdmin ? '<div class="drag-handle">⠿</div>' : ""}
      ${isAdmin ? `<button class="btn-delete" onclick="event.stopPropagation();deleteTeacher(${t.id})" title="刪除">×</button>` : ""}
    </div>
  `).join("");

  list.querySelectorAll(".teacher-card").forEach((card) => {
    card.addEventListener("click", async (e) => {
      if (e.target.classList.contains("btn-delete")) return;
      const id = Number(card.dataset.teacherId);
      if (!isAdmin && id !== myTeacherId) return;
      weeklyTeacherId = id;
      await loadWeeklyData();
      renderTeachers();
      renderWeeklySchedule();
    });
  });
}

function renderCourses() {
  const list = document.getElementById("courseList");
  if (!list) return;
  if (!courses.length) {
    list.innerHTML = '<div class="empty-hint">尚無課程</div>';
    return;
  }
  list.innerHTML = courses.map((c) => `
    <div class="course-item">
      <div>${esc(c.name)}</div>
      <span>${c.duration_minutes} 分鐘</span>
    </div>
  `).join("");
}

// ── 單日課表：時間 × 全部老師 ──
function cellContent(sch, adjList, day, time, teacherId) {
  const movedFrom = new Set(
    adjList
      .filter((a) => ["順延課堂", "代課", "改期", "改時間"].includes(a.adj_type)
        && a.original_day != null && a.original_time && a.teacher_id === teacherId)
      .map((a) => `${a.original_day}|${a.original_time}|${a.schedule_id}`)
  );
  const markOnOrigin = {};
  adjList
    .filter((a) => (a.adj_type === "缺席" || a.adj_type === "請假取消") && a.teacher_id === teacherId)
    .forEach((a) => {
      markOnOrigin[`${a.original_day}|${a.original_time}|${a.schedule_id}`] = a;
    });

  const movedAdj = adjList.find((a) =>
    a.teacher_id === teacherId
    && a.new_day === day && a.new_time === time
    && ["順延課堂", "代課", "改期", "改時間"].includes(a.adj_type)
  );

  if (movedAdj) {
    return {
      className: "occupied is-adjust",
      html: `
        <div class="schedule-block adjust-block">
          <div class="block-badge">${esc(movedAdj.adj_type)}</div>
          <div class="block-course">${esc(movedAdj.course_name)}</div>
          ${movedAdj.student_name ? `<div class="block-student">${esc(movedAdj.student_name)}</div>` : ""}
          <div class="block-time">${movedAdj.new_time}–${movedAdj.end_time}</div>
        </div>`,
      onClick: () => openAdjDetail(movedAdj),
    };
  }

  if (sch) {
    const markKey = `${day}|${time}|${sch.id}`;
    const originMark = markOnOrigin[markKey];
    const isMoved = movedFrom.has(markKey);
    if (originMark) {
      const isLeave = originMark.adj_type === "請假取消";
      return {
        className: `occupied ${isLeave ? "is-leave" : "is-absent"}`,
        html: `
          <div class="schedule-block ${isLeave ? "leave-block" : "absent-block"}">
            <div class="block-badge ${isLeave ? "leave-badge" : "absent-badge"}">${esc(originMark.adj_type)}</div>
            <div class="block-course">${esc(sch.course_name)}</div>
            ${sch.student_name ? `<div class="block-student">${esc(sch.student_name)}</div>` : ""}
            <div class="block-time">${sch.start_time}–${sch.end_time}</div>
          </div>`,
        onClick: () => openAdjDetail(originMark),
      };
    }
    return {
      className: `occupied${isMoved ? " is-moved" : ""}`,
      html: `
        <div class="schedule-block ${isMoved ? "moved-block" : ""}"
             style="background:${sch.teacher_color}22;border-color:${sch.teacher_color}">
          ${isMoved ? '<div class="block-badge moved-badge">原時段</div>' : ""}
          <div class="block-course">${esc(sch.course_name)}</div>
          ${sch.student_name ? `<div class="block-student">${esc(sch.student_name)}</div>` : ""}
          <div class="block-time">${sch.start_time}–${sch.end_time}</div>
        </div>`,
      onClick: isAdmin ? () => openEditSchedule(sch) : null,
    };
  }
  return { className: "", html: "", onClick: null };
}

function renderDayBoard() {
  const head = document.getElementById("dayTableHead");
  const body = document.getElementById("dayTableBody");
  if (!head || !body) return;

  if (!teachers.length) {
    head.innerHTML = "";
    body.innerHTML = '<tr><td class="empty-hint">本分行尚無老師</td></tr>';
    return;
  }

  head.innerHTML = `<tr>
    <th class="time-col">時間</th>
    ${teachers.map((t) => `
      <th class="teacher-col">
        <span class="th-dot" style="background:${t.color}"></span>${esc(t.name)}
      </th>`).join("")}
  </tr>`;

  body.innerHTML = TIME_SLOTS.map((time) => `
    <tr>
      <td class="time-label">${time}</td>
      ${teachers.map((t) => `
        <td class="schedule-cell day-cell"
            data-day="${selectedDay}"
            data-time="${time}"
            data-teacher-id="${t.id}"></td>`).join("")}
    </tr>
  `).join("");

  body.querySelectorAll(".day-cell").forEach((cell) => {
    const day = Number(cell.dataset.day);
    const time = cell.dataset.time;
    const teacherId = Number(cell.dataset.teacherId);
    const sch = daySchedules.find(
      (s) => s.day_of_week === day && s.start_time === time && s.teacher_id === teacherId
    );
    const info = cellContent(sch, dayAdjustments, day, time, teacherId);
    cell.className = `schedule-cell day-cell ${info.className}`.trim();
    cell.innerHTML = info.html;
    cell.onclick = null;
    if (info.onClick) {
      cell.onclick = info.onClick;
    } else if (isAdmin && !info.html) {
      cell.onclick = () => openNewSchedule(teacherId, day, time);
      cell.classList.add("clickable-empty");
    }
  });
}

// ── 週表（單一老師個人頁）──
function renderWeeklySchedule() {
  document.querySelectorAll(".weekly-cell").forEach((cell) => {
    const day = Number(cell.dataset.day);
    const time = cell.dataset.time;
    cell.className = "schedule-cell weekly-cell";
    cell.onclick = null;
    cell.innerHTML = "";

    if (!weeklyTeacherId) return;

    const sch = weeklySchedules.find(
      (s) => s.day_of_week === day && s.start_time === time && s.teacher_id === weeklyTeacherId
    );
    const info = cellContent(sch, weeklyAdjustments, day, time, weeklyTeacherId);
    cell.className = `schedule-cell weekly-cell ${info.className}`.trim();
    cell.innerHTML = info.html;
    if (info.onClick) {
      cell.onclick = info.onClick;
    } else if (isAdmin && !info.html) {
      cell.onclick = () => openNewSchedule(weeklyTeacherId, day, time);
      cell.classList.add("clickable-empty");
    }
  });
}

// ── 拖拽 ──
function onDragStart(e) {
  dragTeacherId = Number(e.currentTarget.dataset.teacherId);
  e.currentTarget.classList.add("dragging");
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", String(dragTeacherId));
}
function onDragEnd(e) {
  e.currentTarget.classList.remove("dragging");
  dragTeacherId = null;
  document.querySelectorAll(".drop-over").forEach((c) => c.classList.remove("drop-over"));
}
function onDragOver(e) {
  if (!isAdmin) return;
  e.preventDefault();
  e.currentTarget.classList.add("drop-over");
}
function onDragLeave(e) { e.currentTarget.classList.remove("drop-over"); }
function onDrop(e) {
  if (!isAdmin) return;
  e.preventDefault();
  e.currentTarget.classList.remove("drop-over");
  const day = Number(e.currentTarget.dataset.day);
  const time = e.currentTarget.dataset.time;
  const teacherId = Number(e.dataTransfer.getData("text/plain") || dragTeacherId);
  if (!teacherId) return;
  weeklyTeacherId = teacherId;
  if (weeklySchedules.find((s) => s.day_of_week === day && s.start_time === time && s.teacher_id === teacherId)
      || weeklyAdjustments.find((a) => a.new_day === day && a.new_time === time && a.teacher_id === teacherId)
      || daySchedules.find((s) => s.day_of_week === day && s.start_time === time && s.teacher_id === teacherId)) {
    toast("該時段已有安排");
    return;
  }
  openNewSchedule(teacherId, day, time);
}

function fillCourseSelect(selId, selectedId) {
  const sel = document.getElementById(selId);
  sel.innerHTML = courses.map((c) =>
    `<option value="${c.id}" ${c.id === selectedId ? "selected" : ""}>${esc(c.name)}（${c.duration_minutes}分）</option>`
  ).join("");
}

function fillStudentSelect(selId, selectedId) {
  const sel = document.getElementById(selId);
  sel.innerHTML = '<option value="">— 未指定 —</option>' + students.map((s) =>
    `<option value="${s.id}" ${s.id === selectedId ? "selected" : ""}>${esc(s.name)}</option>`
  ).join("");
}

function openNewSchedule(teacherId, day, time) {
  const teacher = teachers.find((t) => t.id === teacherId);
  if (!teacher) return;
  if (!courses.length) { toast("請先新增課程"); return; }
  editingSchedule = null;
  document.getElementById("scheduleModalTitle").textContent = "正常安排";
  document.getElementById("schId").value = "";
  document.getElementById("schTeacherId").value = teacherId;
  document.getElementById("schDay").value = day;
  document.getElementById("schTime").value = time;
  document.getElementById("schNotes").value = "";
  document.getElementById("btnDeleteSchedule").hidden = true;
  document.getElementById("btnOpenAdjust").hidden = true;
  document.getElementById("btnLeaveCancel").hidden = true;
  document.getElementById("btnSaveSchedule").textContent = "確認排課";
  document.getElementById("scheduleInfo").innerHTML = `
    <span class="info-tag">${DAYS[day]}</span>
    <span class="info-tag">${time}</span>
    <span class="info-tag" style="color:${teacher.color}">${esc(teacher.name)}</span>`;
  fillCourseSelect("schCourse");
  fillStudentSelect("schStudent");
  showModal("modalSchedule");
}

function openEditSchedule(s) {
  editingSchedule = s;
  document.getElementById("scheduleModalTitle").textContent = "編輯固定課";
  document.getElementById("schId").value = s.id;
  document.getElementById("schTeacherId").value = s.teacher_id;
  document.getElementById("schDay").value = s.day_of_week;
  document.getElementById("schTime").value = s.start_time;
  document.getElementById("schNotes").value = s.notes || "";
  document.getElementById("btnDeleteSchedule").hidden = false;
  document.getElementById("btnOpenAdjust").hidden = false;
  document.getElementById("btnLeaveCancel").hidden = false;
  document.getElementById("btnSaveSchedule").textContent = "儲存";
  document.getElementById("scheduleInfo").innerHTML = `
    <span class="info-tag">${DAYS[s.day_of_week]}</span>
    <span class="info-tag">${s.start_time}</span>
    <span class="info-tag">${esc(s.teacher_name)}</span>`;
  fillCourseSelect("schCourse", s.course_id);
  fillStudentSelect("schStudent", s.student_id);
  showModal("modalSchedule");
}

function updateAdjTypeUI() {
  const type = document.getElementById("adjType").value;
  const slotGroup = document.getElementById("adjNewSlotGroup");
  const teacherGroup = document.getElementById("adjTeacherGroup");
  const hint = document.getElementById("adjTypeHint");
  teacherGroup.hidden = type !== "代課";
  slotGroup.hidden = type === "缺席";
  if (type === "順延課堂") hint.textContent = "順延：原固定課保留，新時段以橘色標註";
  else if (type === "缺席") hint.textContent = "缺席：以灰色標註在原時段";
  else if (type === "代課") hint.textContent = "代課：更換老師並移到指定時段（可同原時段）";
}

function openAdjustFromSchedule() {
  if (!editingSchedule) return;
  const s = editingSchedule;
  hideModal("modalSchedule");
  document.getElementById("adjScheduleId").value = s.id;
  document.getElementById("adjType").value = "順延課堂";
  document.getElementById("adjNewDay").value = String(s.day_of_week);
  document.getElementById("adjNewTime").value = s.start_time;
  document.getElementById("adjDate").value = "";
  document.getElementById("adjNotes").value = "";
  document.getElementById("adjTeacher").innerHTML = teachers.map((t) =>
    `<option value="${t.id}" ${t.id === s.teacher_id ? "selected" : ""}>${esc(t.name)}</option>`
  ).join("");
  document.getElementById("adjustInfo").innerHTML = `
    <span class="info-tag">原：${DAYS[s.day_of_week]} ${s.start_time}</span>
    <span class="info-tag">${esc(s.teacher_name)}</span>
    ${s.student_name ? `<span class="info-tag">${esc(s.student_name)}</span>` : ""}`;
  updateAdjTypeUI();
  showModal("modalAdjust");
}

async function oneClickLeaveCancel() {
  if (!editingSchedule) return;
  const s = editingSchedule;
  if (!confirm(`確定標記「${s.teacher_name}」於 ${DAYS[s.day_of_week]} ${s.start_time} 請假取消此堂？\n將發佈至公告欄。`)) return;
  try {
    await api(`/api/schedules/${s.id}/leave`, {
      method: "POST",
      body: JSON.stringify({ notes: "老師請假" }),
    });
    hideModal("modalSchedule");
    toast("已請假取消，並發佈公告");
    await loadBranchData();
  } catch (err) { toast(err.message); }
}

function openAdjDetail(adj) {
  currentAdjId = adj.id;
  const orig = (adj.original_day != null && adj.original_time)
    ? `${DAYS[adj.original_day]} ${adj.original_time}` : "—";
  document.getElementById("adjDetailBody").innerHTML = `
    <div class="detail-rows">
      <div><b>類型</b> ${esc(adj.adj_type)}</div>
      <div><b>原時段</b> ${orig}</div>
      <div><b>新時段</b> ${DAYS[adj.new_day]} ${adj.new_time}–${adj.end_time}</div>
      ${adj.adjust_date ? `<div><b>日期</b> ${esc(adj.adjust_date)}</div>` : ""}
      <div><b>老師</b> ${esc(adj.teacher_name)}</div>
      <div><b>課程</b> ${esc(adj.course_name)}</div>
      <div><b>學生</b> ${esc(adj.student_name || "—")}</div>
      <div><b>備註</b> ${esc(adj.notes || "—")}</div>
      <div><b>建立</b> ${esc(adj.created_by)} · ${adj.created_at}</div>
    </div>`;
  showModal("modalAdjDetail");
}

// ── 學生（快速改學費／級數）──
function renderStudents() {
  const body = document.getElementById("studentsBody");
  if (!body) return;
  if (!students.length) {
    body.innerHTML = '<div class="empty-hint">本分行尚無學生</div>';
    return;
  }
  body.innerHTML = students.map((s) => {
    const enrs = s.enrollments || [];
    const enrRows = enrs.length
      ? enrs.map((e) => `
        <div class="enr-row" data-enr-id="${e.id}">
          <div class="enr-course">${esc(e.course_name)}</div>
          <label class="enr-field">
            <span>老師</span>
            <select class="enr-teacher">${teacherOptions(e.teacher_id)}</select>
          </label>
          <label class="enr-field">
            <span>級數</span>
            <select class="enr-grade">${gradeOptions(e.grade_level)}</select>
          </label>
          <label class="enr-field">
            <span>學費／時</span>
            <input type="number" class="enr-rate" min="0" step="1" value="${e.hourly_rate}" />
          </label>
          <div class="enr-actions">
            <button type="button" class="btn btn-sm btn-primary" onclick="saveEnrollment(${e.id})">儲存</button>
            <button type="button" class="btn btn-sm" onclick="applyStandardRate(${e.id})" title="套用老師標準費率">套用標準價</button>
            <button type="button" class="btn btn-sm btn-danger" onclick="removeEnrollment(${e.id})">刪</button>
          </div>
        </div>`).join("")
      : '<div class="empty-hint">尚未設定樂器課程級數，請按「＋樂器」</div>';

    return `
      <div class="student-card" data-student-id="${s.id}">
        <div class="student-card-head">
          <div>
            <div class="student-card-name">${esc(s.name)}</div>
            <div class="student-card-meta">
              ${esc(s.phone || "無電話")} · 預設 $${s.hourly_rate}/時 ·
              已上 ${s.total_hours}h · 應付 $${s.total_tuition} ·
              ${esc((s.branch_names || []).join("、"))}
            </div>
          </div>
          <div class="actions">
            <button class="btn btn-sm btn-primary" onclick="openAddEnrollment(${s.id})">＋樂器</button>
            <button class="btn btn-sm" onclick="openStudentDetail(${s.id})">詳情</button>
            <button class="btn btn-sm" onclick="openEditStudent(${s.id})">基本資料</button>
            <button class="btn btn-sm btn-danger" onclick="deleteStudent(${s.id})">刪</button>
          </div>
        </div>
        <div class="enr-list">${enrRows}</div>
      </div>`;
  }).join("");
}

async function saveEnrollment(enrId) {
  const row = document.querySelector(`.enr-row[data-enr-id="${enrId}"]`);
  if (!row) return;
  try {
    await api(`/api/enrollments/${enrId}`, {
      method: "PUT",
      body: JSON.stringify({
        teacher_id: row.querySelector(".enr-teacher").value
          ? Number(row.querySelector(".enr-teacher").value) : null,
        grade_level: row.querySelector(".enr-grade").value,
        hourly_rate: Number(row.querySelector(".enr-rate").value),
      }),
    });
    toast("已儲存學費／級數");
    await loadBranchData();
  } catch (e) { toast(e.message); }
}

async function applyStandardRate(enrId) {
  const row = document.querySelector(`.enr-row[data-enr-id="${enrId}"]`);
  if (!row) return;
  try {
    const updated = await api(`/api/enrollments/${enrId}`, {
      method: "PUT",
      body: JSON.stringify({
        teacher_id: row.querySelector(".enr-teacher").value
          ? Number(row.querySelector(".enr-teacher").value) : null,
        grade_level: row.querySelector(".enr-grade").value,
        apply_standard_rate: true,
      }),
    });
    row.querySelector(".enr-rate").value = updated.hourly_rate;
    toast(updated.hourly_rate > 0 ? `已套用標準價 $${updated.hourly_rate}` : "尚無對應標準費率，請先設定");
    await loadBranchData();
  } catch (e) { toast(e.message); }
}

async function removeEnrollment(enrId) {
  if (!confirm("確定移除此樂器課程設定？")) return;
  try {
    await api(`/api/enrollments/${enrId}`, { method: "DELETE" });
    toast("已移除");
    await loadBranchData();
  } catch (e) { toast(e.message); }
}

function openAddEnrollment(studentId) {
  if (!courses.length) { toast("請先新增樂器／課程"); return; }
  document.getElementById("enrStudentId").value = studentId;
  document.getElementById("enrCourse").innerHTML = courseOptions();
  document.getElementById("enrTeacher").innerHTML = teacherOptions();
  document.getElementById("enrGrade").innerHTML = gradeOptions("預備級");
  const s = students.find((x) => x.id === studentId);
  document.getElementById("enrRate").value = s ? s.hourly_rate : 0;
  showModal("modalEnrollment");
}

async function openTeacherRates() {
  document.getElementById("trTeacher").innerHTML = teacherOptions(null, false);
  document.getElementById("trCourse").innerHTML = courseOptions();
  document.getElementById("trGrade").innerHTML = gradeOptions("預備級");
  document.getElementById("trRate").value = "";
  await refreshTeacherRatesList();
  showModal("modalTeacherRates");
}

async function refreshTeacherRatesList() {
  const list = document.getElementById("teacherRatesList");
  if (!list) return;
  const rates = await api("/api/teacher-rates");
  if (!rates.length) {
    list.innerHTML = '<div class="empty-hint">尚未設定標準費率</div>';
    return;
  }
  list.innerHTML = rates.map((r) => `
    <div class="record-item">
      <div>${esc(r.teacher_name)} · ${esc(r.course_name)} · ${esc(r.grade_level)}</div>
      <div class="record-meta">$${r.hourly_rate}/時
        <button class="link-btn" onclick="deleteTeacherRate(${r.id})">刪除</button>
      </div>
    </div>`).join("");
}

async function deleteTeacherRate(id) {
  if (!confirm("確定刪除此標準費率？")) return;
  try {
    await api(`/api/teacher-rates/${id}`, { method: "DELETE" });
    await refreshTeacherRatesList();
    toast("已刪除");
  } catch (e) { toast(e.message); }
}

function openNewStudent() {
  document.getElementById("studentModalTitle").textContent = "新增學生";
  document.getElementById("studentId").value = "";
  document.getElementById("stuName").value = "";
  document.getElementById("stuPhone").value = "";
  document.getElementById("stuRate").value = "";
  document.getElementById("stuNotes").value = "";
  renderBranchChecks("studentBranchChecks", currentBranchId ? [currentBranchId] : []);
  showModal("modalStudent");
}

function openEditStudent(id) {
  const s = students.find((x) => x.id === id);
  if (!s) return;
  document.getElementById("studentModalTitle").textContent = "編輯學生";
  document.getElementById("studentId").value = s.id;
  document.getElementById("stuName").value = s.name;
  document.getElementById("stuPhone").value = s.phone || "";
  document.getElementById("stuRate").value = s.hourly_rate;
  document.getElementById("stuNotes").value = s.notes || "";
  renderBranchChecks("studentBranchChecks", s.branch_ids || []);
  showModal("modalStudent");
}

async function openStudentDetail(id) {
  const data = await api(`/api/students/${id}/summary`);
  const s = data.student;
  document.getElementById("stuDetailTitle").textContent = `${s.name} — 時數與學費`;
  document.getElementById("stuDetailStats").innerHTML = `
    <div class="stat-card"><div class="stat-value">${s.total_hours}</div><div class="stat-label">總時數</div></div>
    <div class="stat-card"><div class="stat-value">$${s.total_tuition}</div><div class="stat-label">應付學費</div></div>
    <div class="stat-card"><div class="stat-value">$${s.hourly_rate}</div><div class="stat-label">小時單價</div></div>`;
  document.getElementById("stuByTeacher").innerHTML = data.by_teacher.length
    ? `<table class="mini-table">${data.by_teacher.map((r) =>
        `<tr><td>${esc(r.teacher_name)}</td><td>${r.hours}h</td><td>$${r.amount}</td></tr>`).join("")}</table>`
    : '<div class="empty-hint">尚無紀錄</div>';
  document.getElementById("stuByCourse").innerHTML = data.by_course.length
    ? `<table class="mini-table">${data.by_course.map((r) =>
        `<tr><td>${esc(r.course_name)}</td><td>${r.hours}h</td><td>$${r.amount}</td></tr>`).join("")}</table>`
    : '<div class="empty-hint">尚無紀錄</div>';
  document.getElementById("stuRecords").innerHTML = data.records.length
    ? data.records.map((r) => `
        <div class="record-item">
          <div>${r.lesson_date} · ${esc(r.teacher_name)} · ${esc(r.course_name)}</div>
          <div class="record-meta">${r.hours}h × $${r.hourly_rate} = $${r.amount}
            ${isAdmin ? ` <button class="link-btn" onclick="deleteLesson(${r.id},${s.id})">刪除</button>` : ""}
          </div>
        </div>`).join("")
    : '<div class="empty-hint">尚無上課紀錄</div>';

  const lessonStu = document.getElementById("lessonStudentId");
  if (lessonStu) {
    lessonStu.value = s.id;
    document.getElementById("lessonTeacher").innerHTML = teachers.map((t) =>
      `<option value="${t.id}">${esc(t.name)}</option>`).join("");
    document.getElementById("lessonCourse").innerHTML = courses.map((c) =>
      `<option value="${c.id}">${esc(c.name)}</option>`).join("");
    document.getElementById("lessonDate").value = new Date().toISOString().slice(0, 10);
    document.getElementById("lessonDuration").value = "60";
  }
  showModal("modalStudentDetail");
}

async function deleteStudent(id) {
  if (!confirm("確定刪除此學生及其上課紀錄？")) return;
  try {
    await api(`/api/students/${id}`, { method: "DELETE" });
    toast("學生已刪除");
    await loadBranchData();
  } catch (e) { toast(e.message); }
}

async function deleteLesson(recordId, studentId) {
  if (!confirm("確定刪除此上課紀錄？")) return;
  try {
    await api(`/api/lesson-records/${recordId}`, { method: "DELETE" });
    toast("已刪除");
    await loadBranchData();
    await openStudentDetail(studentId);
  } catch (e) { toast(e.message); }
}

async function deleteTeacher(id) {
  if (!confirm("確定刪除此老師及其排課？")) return;
  try {
    await api(`/api/teachers/${id}`, { method: "DELETE" });
    toast("老師已刪除");
    await loadBranchData();
  } catch (e) { toast(e.message); }
}

// ── 工作時長／變動 ──
async function loadHours() {
  const data = await api(`/api/work-hours?branch_id=${currentBranchId}`);
  const totalH = data.reduce((s, w) => s + w.total_hours, 0);
  const totalL = data.reduce((s, w) => s + w.lesson_count, 0);
  document.getElementById("statsSummary").innerHTML = `
    <div class="stat-card"><div class="stat-value">${totalH.toFixed(1)}</div><div class="stat-label">總時數</div></div>
    <div class="stat-card"><div class="stat-value">${totalL}</div><div class="stat-label">總堂數</div></div>`;
  document.getElementById("hoursBody").innerHTML = data.length
    ? data.map((w) => `<tr><td>${esc(w.name)}</td><td>${esc((w.branch_names||[]).join("、"))}</td><td>${w.lesson_count}</td><td>${w.total_hours} 小時</td></tr>`).join("")
    : '<tr><td colspan="4" class="empty-hint">尚無資料</td></tr>';
}

async function loadChanges() {
  const data = await api(`/api/changes?branch_id=${currentBranchId}`);
  const list = document.getElementById("changeList");
  if (!data.length) {
    list.innerHTML = '<div class="empty-hint">尚無變動紀錄</div>';
    return;
  }
  list.innerHTML = data.map((c) => `
    <div class="changelog-item">
      <div class="changelog-type" style="background:${TYPE_COLORS[c.change_type] || "#999"}">${esc(c.change_type)}</div>
      <div class="changelog-content">
        <div class="changelog-desc">${esc(c.description)}</div>
        <div class="changelog-meta">${esc(c.created_by)} · ${c.created_at}</div>
      </div>
    </div>
  `).join("");
}

// ── 事件 ──
document.querySelectorAll(".nav-tab").forEach((btn) => {
  btn.addEventListener("click", async () => {
    document.querySelectorAll(".nav-tab").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".tab-panel").forEach((p) => { p.hidden = true; });
    const tab = btn.dataset.tab;
    const panel = document.getElementById(`tab-${tab}`);
    if (panel) panel.hidden = false;
    if (tab === "hours") await loadHours();
    if (tab === "changes") await loadChanges();
    if (tab === "students") renderStudents();
    if (tab === "weekly") {
      await loadWeeklyData();
      renderTeachers();
      renderWeeklySchedule();
    }
    if (tab === "schedule") renderDayBoard();
  });
});

document.querySelectorAll(".day-pick-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    selectedDay = Number(btn.dataset.day);
    renderDayPicker();
    renderDayBoard();
  });
});

document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.addEventListener("click", () => hideModal(btn.dataset.close));
});
document.querySelectorAll(".modal-overlay").forEach((overlay) => {
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) overlay.hidden = true;
  });
});

const btnAddTeacher = document.getElementById("btnAddTeacher");
if (btnAddTeacher) btnAddTeacher.addEventListener("click", () => {
  renderBranchChecks("teacherBranchChecks", currentBranchId ? [currentBranchId] : []);
  showModal("modalTeacher");
});
const btnAddCourse = document.getElementById("btnAddCourse");
if (btnAddCourse) btnAddCourse.addEventListener("click", () => showModal("modalCourse"));
const btnAddStudent = document.getElementById("btnAddStudent");
if (btnAddStudent) btnAddStudent.addEventListener("click", openNewStudent);
const btnTeacherRates = document.getElementById("btnTeacherRates");
if (btnTeacherRates) btnTeacherRates.addEventListener("click", openTeacherRates);

const formEnrollment = document.getElementById("formEnrollment");
if (formEnrollment) {
  formEnrollment.addEventListener("submit", async (e) => {
    e.preventDefault();
    const studentId = Number(document.getElementById("enrStudentId").value);
    try {
      await api(`/api/students/${studentId}/enrollments`, {
        method: "POST",
        body: JSON.stringify({
          course_id: Number(document.getElementById("enrCourse").value),
          teacher_id: document.getElementById("enrTeacher").value
            ? Number(document.getElementById("enrTeacher").value) : null,
          grade_level: document.getElementById("enrGrade").value,
          hourly_rate: Number(document.getElementById("enrRate").value),
        }),
      });
      hideModal("modalEnrollment");
      toast("已新增樂器課程");
      await loadBranchData();
    } catch (err) { toast(err.message); }
  });
}

const formTeacherRate = document.getElementById("formTeacherRate");
if (formTeacherRate) {
  formTeacherRate.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api("/api/teacher-rates", {
        method: "POST",
        body: JSON.stringify({
          teacher_id: Number(document.getElementById("trTeacher").value),
          course_id: Number(document.getElementById("trCourse").value),
          grade_level: document.getElementById("trGrade").value,
          hourly_rate: Number(document.getElementById("trRate").value),
        }),
      });
      document.getElementById("trRate").value = "";
      toast("標準費率已儲存");
      await refreshTeacherRatesList();
    } catch (err) { toast(err.message); }
  });
}

const btnOpenAdjust = document.getElementById("btnOpenAdjust");
if (btnOpenAdjust) btnOpenAdjust.addEventListener("click", openAdjustFromSchedule);
const btnLeaveCancel = document.getElementById("btnLeaveCancel");
if (btnLeaveCancel) btnLeaveCancel.addEventListener("click", oneClickLeaveCancel);

document.getElementById("adjType").addEventListener("change", updateAdjTypeUI);

document.querySelectorAll("#colorPicker .color-dot").forEach((dot) => {
  dot.addEventListener("click", () => {
    document.querySelectorAll("#colorPicker .color-dot").forEach((d) => d.classList.remove("selected"));
    dot.classList.add("selected");
    document.getElementById("teacherColor").value = dot.dataset.color;
  });
});

document.getElementById("formTeacher").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const branch_ids = selectedBranchIds("teacherBranchChecks");
  if (!branch_ids.length) { toast("請至少選擇一間分行"); return; }
  try {
    await api("/api/teachers", {
      method: "POST",
      body: JSON.stringify({
        name: fd.get("name"),
        username: fd.get("username"),
        password: fd.get("password"),
        phone: fd.get("phone") || undefined,
        color: fd.get("color"),
        branch_ids,
      }),
    });
    hideModal("modalTeacher");
    e.target.reset();
    document.getElementById("teacherColor").value = "#6F2DA8";
    toast("老師新增成功");
    await loadBranchData();
  } catch (err) { toast(err.message); }
});

document.getElementById("formCourse").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    await api("/api/courses", {
      method: "POST",
      body: JSON.stringify({
        name: fd.get("name"),
        duration_minutes: Number(fd.get("duration_minutes")),
        description: fd.get("description") || undefined,
      }),
    });
    hideModal("modalCourse");
    e.target.reset();
    toast("課程新增成功");
    await loadBranchData();
  } catch (err) { toast(err.message); }
});

document.getElementById("formSchedule").addEventListener("submit", async (e) => {
  e.preventDefault();
  const schId = document.getElementById("schId").value;
  const studentVal = document.getElementById("schStudent").value;
  const payload = {
    course_id: Number(document.getElementById("schCourse").value),
    student_id: studentVal ? Number(studentVal) : null,
    notes: document.getElementById("schNotes").value,
  };
  try {
    if (schId) {
      await api(`/api/schedules/${schId}`, { method: "PUT", body: JSON.stringify(payload) });
      toast("已更新");
    } else {
      await api("/api/schedules", {
        method: "POST",
        body: JSON.stringify({
          branch_id: currentBranchId,
          teacher_id: Number(document.getElementById("schTeacherId").value),
          day_of_week: Number(document.getElementById("schDay").value),
          start_time: document.getElementById("schTime").value,
          ...payload,
        }),
      });
      toast("排課成功");
    }
    hideModal("modalSchedule");
    await loadBranchData();
  } catch (err) { toast(err.message); }
});

document.getElementById("btnDeleteSchedule").addEventListener("click", async () => {
  const schId = document.getElementById("schId").value;
  if (!schId || !confirm("確定刪除此固定排課？")) return;
  try {
    await api(`/api/schedules/${schId}`, { method: "DELETE" });
    hideModal("modalSchedule");
    toast("已刪除");
    await loadBranchData();
  } catch (err) { toast(err.message); }
});

document.getElementById("formAdjust").addEventListener("submit", async (e) => {
  e.preventDefault();
  const scheduleId = Number(document.getElementById("adjScheduleId").value);
  const adjType = document.getElementById("adjType").value;
  const body = {
    schedule_id: scheduleId,
    adj_type: adjType,
    adjust_date: document.getElementById("adjDate").value || undefined,
    notes: document.getElementById("adjNotes").value || undefined,
  };
  if (adjType !== "缺席") {
    body.new_day = Number(document.getElementById("adjNewDay").value);
    body.new_time = document.getElementById("adjNewTime").value;
  }
  if (adjType === "代課") {
    body.teacher_id = Number(document.getElementById("adjTeacher").value);
  }
  try {
    await api("/api/adjustments", { method: "POST", body: JSON.stringify(body) });
    hideModal("modalAdjust");
    toast(adjType === "缺席" ? "已標記缺席" : "調動已建立，已發佈至公告欄");
    await loadBranchData();
  } catch (err) { toast(err.message); }
});

const btnCancelAdj = document.getElementById("btnCancelAdj");
if (btnCancelAdj) {
  btnCancelAdj.addEventListener("click", async () => {
    if (!currentAdjId || !confirm("確定取消此調動？")) return;
    try {
      await api(`/api/adjustments/${currentAdjId}`, { method: "DELETE" });
      hideModal("modalAdjDetail");
      toast("已取消調動");
      await loadBranchData();
    } catch (err) { toast(err.message); }
  });
}

document.getElementById("formStudent").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("studentId").value;
  const branch_ids = selectedBranchIds("studentBranchChecks");
  if (!branch_ids.length) { toast("請至少選擇一間分行"); return; }
  const body = {
    name: document.getElementById("stuName").value,
    phone: document.getElementById("stuPhone").value || undefined,
    hourly_rate: Number(document.getElementById("stuRate").value),
    notes: document.getElementById("stuNotes").value || undefined,
    branch_ids,
  };
  try {
    if (id) {
      await api(`/api/students/${id}`, { method: "PUT", body: JSON.stringify(body) });
      toast("學生已更新");
    } else {
      await api("/api/students", { method: "POST", body: JSON.stringify(body) });
      toast("學生新增成功");
    }
    hideModal("modalStudent");
    await loadBranchData();
  } catch (err) { toast(err.message); }
});

const formLesson = document.getElementById("formLesson");
if (formLesson) {
  formLesson.addEventListener("submit", async (e) => {
    e.preventDefault();
    const studentId = Number(document.getElementById("lessonStudentId").value);
    try {
      await api("/api/lesson-records", {
        method: "POST",
        body: JSON.stringify({
          student_id: studentId,
          teacher_id: Number(document.getElementById("lessonTeacher").value),
          course_id: Number(document.getElementById("lessonCourse").value),
          branch_id: currentBranchId,
          lesson_date: document.getElementById("lessonDate").value,
          duration_minutes: Number(document.getElementById("lessonDuration").value),
        }),
      });
      toast("已登記上課");
      await loadBranchData();
      await openStudentDetail(studentId);
    } catch (err) { toast(err.message); }
  });
}

// 啟動
(async () => {
  try {
    await loadBranches();
    await loadBranchData();
  } catch {
    location.href = "/login";
  }
})();

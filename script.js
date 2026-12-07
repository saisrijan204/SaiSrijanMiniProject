(() => {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const STORAGE_KEY = "studyspace_planner_v1";
  const palette = ["purple", "blue", "green", "orange", "pink"];
  let state = loadState();
  let currentFilter = "all";
  let showAll = false;
  let timerSeconds = 25 * 60;
  let selectedMinutes = 25;
  let timerInterval = null;
  let timerRunning = false;
  let toastTimeout;

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && Array.isArray(saved.tasks) && Array.isArray(saved.subjects)) {
        return { tasks: saved.tasks, subjects: saved.subjects, sessions: Number(saved.sessions) || 0, completedDates: Array.isArray(saved.completedDates) ? saved.completedDates : [], dark: !!saved.dark };
      }
    } catch (error) { console.warn("Could not load saved planner data:", error); }
    return { tasks: [], subjects: [], sessions: 0, completedDates: [], dark: false };
  }
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (error) { showToast("Could not save data in this browser."); }
  }
  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
  }
  function dateString(date) {
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  }
  function prettyDate(value) {
    if (!value) return "No due date";
    const d = new Date(`${value}T00:00:00`);
    return d.toLocaleDateString(undefined, { day:"numeric", month:"short" });
  }
  function showToast(message) {
    const toast = $("#toast"); toast.textContent = message; toast.classList.add("show");
    clearTimeout(toastTimeout); toastTimeout = setTimeout(() => toast.classList.remove("show"), 2400);
  }
  function render() {
    document.body.classList.toggle("dark", state.dark);
    $("#todayLabel").textContent = new Date().toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short"});
    $("#welcomeDate").textContent = new Date().toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"}).toUpperCase();
    const completed = state.tasks.filter(t => t.done).length;
    const pending = state.tasks.length - completed;
    $("#completedCount").textContent = completed;
    $("#pendingCount").textContent = pending;
    $("#subjectCount").textContent = state.subjects.length;
    $("#sessionCount").textContent = state.sessions;
    $("#completionRate").textContent = `${state.tasks.length ? Math.round(completed/state.tasks.length*100) : 0}%`;
    renderTasks(); renderSubjects(); renderWeeklyProgress(); renderSubjectOptions();
  }
  function renderTasks() {
    let tasks = [...state.tasks];
    if (currentFilter === "pending") tasks = tasks.filter(t => !t.done);
    if (currentFilter === "completed") tasks = tasks.filter(t => t.done);
    tasks.sort((a,b) => Number(a.done)-Number(b.done) || (a.due || "9999").localeCompare(b.due || "9999"));
    if (!showAll) tasks = tasks.slice(0,5);
    const list = $("#taskList");
    if (!tasks.length) {
      list.innerHTML = `<div class="empty-state"><span>✦</span><strong>${currentFilter === "completed" ? "No completed tasks yet" : currentFilter === "pending" ? "You're all caught up" : "Your task list is clear"}</strong><p>${currentFilter === "all" ? "Add a task to start planning your study day." : "Tasks will appear here when they match this filter."}</p></div>`;
      return;
    }
    list.innerHTML = tasks.map(task => {
      const subject = state.subjects.find(s => s.id === task.subjectId);
      const dueText = task.due === dateString(new Date()) ? "Due today" : `Due ${prettyDate(task.due)}`;
      const overdue = !task.done && task.due && task.due < dateString(new Date());
      return `<div class="task-item ${task.done ? "done" : ""}">
        <input class="task-check" type="checkbox" data-task-toggle="${task.id}" aria-label="Mark ${escapeHTML(task.title)} complete" ${task.done ? "checked" : ""}>
        <div class="task-info"><div class="task-title">${escapeHTML(task.title)}</div><div class="task-meta">${escapeHTML(subject ? subject.name : "General")} · <span style="${overdue ? "color:#d8796c;font-weight:700" : ""}">${overdue ? "Overdue" : dueText}</span></div></div>
        <span class="task-badge ${task.priority.toLowerCase()}">${escapeHTML(task.priority)}</span>
        <button class="task-delete" data-task-delete="${task.id}" aria-label="Delete task">×</button>
      </div>`;
    }).join("");
  }
  function renderSubjects() {
    const grid = $("#subjectGrid");
    if (!state.subjects.length) { grid.innerHTML = `<div class="empty-subject">No subjects yet. Add your first subject to organize your tasks.</div>`; return; }
    grid.innerHTML = state.subjects.map(subject => {
      const count = state.tasks.filter(t => t.subjectId === subject.id).length;
      return `<article class="subject-card subject-${subject.color}"><button class="subject-delete" data-subject-delete="${subject.id}" title="Delete subject" aria-label="Delete ${escapeHTML(subject.name)}">×</button><div class="subject-top"><span class="subject-dot"></span><strong>${escapeHTML(subject.name)}</strong></div><p>${count} ${count === 1 ? "task" : "tasks"} assigned</p></article>`;
    }).join("");
  }
  function renderSubjectOptions() {
    const select = $("#taskSubject"); const previous = select.value;
    select.innerHTML = `<option value="">General / No subject</option>` + state.subjects.map(s => `<option value="${s.id}">${escapeHTML(s.name)}</option>`).join("");
    if ([...select.options].some(o => o.value === previous)) select.value = previous;
  }
  function renderWeeklyProgress() {
    const today = new Date(); const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay()+6)%7)); monday.setHours(0,0,0,0);
    const week = Array.from({length:7},(_,i)=>{const d=new Date(monday);d.setDate(monday.getDate()+i);return d;});
    const doneThisWeek = state.completedDates.filter(x => {const d=new Date(`${x}T00:00:00`);return d>=monday && d<=new Date(monday.getTime()+7*86400000-1)}).length;
    const total = state.tasks.length;
    const percent = total ? Math.min(100,Math.round(doneThisWeek/total*100)) : 0;
    $("#weeklyPercent").textContent = `${percent}%`; $("#weeklyBar").style.width = `${percent}%`;
    $("#weekDays").innerHTML = week.map(d => `<div class="day-cell"><div class="day-dot ${dateString(d)===dateString(today)?"today":""}">${d.getDate()}</div>${d.toLocaleDateString(undefined,{weekday:"short"}).slice(0,2)}</div>`).join("");
  }
  function openDialog(id) { const dialog = document.getElementById(id); if (typeof dialog.showModal === "function") dialog.showModal(); else dialog.setAttribute("open",""); }
  function closeDialog(id) { const dialog = document.getElementById(id); if (typeof dialog.close === "function") dialog.close(); else dialog.removeAttribute("open"); }

  $("#quickAddBtn").addEventListener("click", () => {
    $("#taskForm").reset(); $("#taskDue").value = dateString(new Date()); $("#taskDialogTitle").textContent = "Add a task"; openDialog("taskDialog");
    setTimeout(() => $("#taskTitle").focus(), 50);
  });
  $("#taskForm").addEventListener("submit", event => {
    event.preventDefault();
    const title = $("#taskTitle").value.trim(); const due = $("#taskDue").value;
    if (!title || !due) { showToast("Please enter a task name and due date."); return; }
    state.tasks.push({ id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), title, due, subjectId: $("#taskSubject").value, priority: $("#taskPriority").value, done:false });
    saveState(); render(); closeDialog("taskDialog"); showToast("Task added to your planner!");
  });
  $("#addSubjectBtn").addEventListener("click", () => { $("#subjectForm").reset(); openDialog("subjectDialog"); setTimeout(() => $("#subjectName").focus(),50); });
  $("#subjectForm").addEventListener("submit", event => {
    event.preventDefault(); const name = $("#subjectName").value.trim();
    if (!name) { showToast("Enter a subject name."); return; }
    if (state.subjects.some(s => s.name.toLowerCase() === name.toLowerCase())) { showToast("That subject already exists."); return; }
    state.subjects.push({ id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), name, color: $("#subjectColor").value || palette[state.subjects.length%palette.length] });
    saveState(); render(); closeDialog("subjectDialog"); showToast("Subject added!");
  });
  document.addEventListener("click", event => {
    const close = event.target.closest("[data-close]"); if (close) closeDialog(close.dataset.close);
    const delTask = event.target.closest("[data-task-delete]");
    if (delTask) { state.tasks = state.tasks.filter(t => t.id !== delTask.dataset.taskDelete); saveState(); render(); showToast("Task deleted."); }
    const delSubject = event.target.closest("[data-subject-delete]");
    if (delSubject) {
      const id = delSubject.dataset.subjectDelete;
      if (state.tasks.some(t => t.subjectId === id) && !confirm("This subject has tasks. Delete the subject and leave those tasks under General?")) return;
      state.subjects = state.subjects.filter(s => s.id !== id); state.tasks.forEach(t => { if(t.subjectId===id)t.subjectId=""; }); saveState(); render(); showToast("Subject deleted.");
    }
  });
  document.addEventListener("change", event => {
    if (event.target.matches("[data-task-toggle]")) {
      const task = state.tasks.find(t => t.id === event.target.dataset.taskToggle); if (!task) return;
      task.done = event.target.checked;
      if (task.done) state.completedDates.push(dateString(new Date()));
      saveState(); render(); showToast(task.done ? "Nice work — task completed!" : "Task moved back to pending.");
    }
  });
  $$(".filter-chip").forEach(button => button.addEventListener("click", () => {
    currentFilter = button.dataset.filter; $$(".filter-chip").forEach(b => b.classList.toggle("selected",b===button)); renderTasks();
  }));
  $("#showAllBtn").addEventListener("click", () => { showAll = !showAll; $("#showAllBtn").innerHTML = showAll ? "Show less <span>↑</span>" : "Show all <span>→</span>"; renderTasks(); });
  $("#themeToggle").addEventListener("click", () => { state.dark = !state.dark; saveState(); render(); });
  $$(".mode-button").forEach(button => button.addEventListener("click", () => {
    pauseTimer(); selectedMinutes = Number(button.dataset.minutes); timerSeconds = selectedMinutes*60;
    $$(".mode-button").forEach(b => b.classList.toggle("active",b===button)); updateTimerDisplay();
    $("#timerStart").textContent = "Start focus"; $("#timerHint").textContent = `${selectedMinutes} minutes ${selectedMinutes===25?"of focused work":"for a refreshing break"}`;
  }));
  function updateTimerDisplay() { $("#timerDisplay").textContent = `${String(Math.floor(timerSeconds/60)).padStart(2,"0")}:${String(timerSeconds%60).padStart(2,"0")}`; }
  function pauseTimer() { if(timerInterval)clearInterval(timerInterval); timerInterval=null; timerRunning=false; }
  function finishTimer() {
    pauseTimer(); $("#timerStart").textContent = "Start focus";
    if(selectedMinutes===25){state.sessions++;saveState();render();}
    $("#timerHint").textContent = "Session complete — take a moment to reset."; showToast(selectedMinutes===25?"Focus session completed!":"Break completed!");
    if ("Notification" in window && Notification.permission === "granted") new Notification("StudySpace", {body:"Your timer has finished."});
  }
  $("#timerStart").addEventListener("click", () => {
    if(timerRunning){pauseTimer();$("#timerStart").textContent="Resume";return;}
    if(timerSeconds<=0)timerSeconds=selectedMinutes*60;
    timerRunning=true;$("#timerStart").textContent="Pause";
    if ("Notification" in window && Notification.permission==="default" && selectedMinutes===25) Notification.requestPermission().catch(()=>{});
    timerInterval=setInterval(()=>{timerSeconds--;updateTimerDisplay();if(timerSeconds<=0)finishTimer();},1000);
  });
  $("#timerReset").addEventListener("click", () => {pauseTimer();timerSeconds=selectedMinutes*60;updateTimerDisplay();$("#timerStart").textContent="Start focus";$("#timerHint").textContent="Timer reset. Ready when you are.";});
  window.addEventListener("beforeunload", pauseTimer);
  render(); updateTimerDisplay();
})();
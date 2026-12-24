// DÁN ĐƯỜNG LINK WEB APP (/exec) TỪ GOOGLE APPS SCRIPT VÀO DÒNG DƯỚI ĐÂY:
const API_URL = "https://script.google.com/macros/s/AKfycbyzdZRYMc2LO4OQTk0XCfmACW4sv8qM8Cbh4uUm6616LmS1kWcxYTZwqcEWOEArur7Rew/exec";

const UNITS = [
  { id: "1", name: "Local Community" },
  { id: "2", name: "City Life" },
  { id: "3", name: "Healthy Living for Teens" },
  { id: "4", name: "Remembering the Past" },
  { id: "5", name: "Our Experiences" },
  { id: "6", name: "Vietnamese Lifestyle: Then and Now" },
  { id: "7", name: "Natural Wonders of the World" },
  { id: "8", name: "Tourism" },
  { id: "9", name: "World Englishes" },
  { id: "10", name: "Planet Earth" },
  { id: "11", name: "Electronic Devices" },
  { id: "12", name: "Career Choices" }
];

const state = {
  db: null,
  section: "units",       // units | exams | history
  unitId: "1",
  unitTab: "vocab",       // vocab | grammar | reading | writing
  historyTab: "KQ_LuyenDe",
  activeExam: null,
  examAnswers: {},
  examGraded: false,
  timer: {
    mode: "countdown",    // countdown | stopwatch
    seconds: 0,
    initialSeconds: 0,
    running: false,
    intervalId: null,
    elapsedSeconds: 0
  }
};

// ===== TIỆN ÍCH =====
function esc(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), 3200);
}

function speakWord(word) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(word);
  u.lang = "en-US";
  u.rate = 0.92;
  window.speechSynthesis.speak(u);
}

function normalizeAnswer(str) {
  return String(str || "")
    .toLowerCase()
    .trim()
    .replace(/[.,!?;:]+$/g, "")
    .replace(/\s+/g, " ");
}

function extractDriveId(url) {
  const s = String(url || "").trim();
  if (!s) return "";
  const m1 = s.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (m1) return m1[1];
  const m2 = s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (m2) return m2[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(s)) return s;
  return "";
}

function getDriveImageUrl(url) {
  const id = extractDriveId(url);
  return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w1200` : url;
}

function getDrivePdfPreviewUrl(url) {
  const id = extractDriveId(url);
  return id ? `https://drive.google.com/file/d/${id}/preview` : url;
}

function parseAnswerKey(str) {
  return String(str || "").toUpperCase().match(/[A-D]/g) || [];
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(s / 60)).padStart(2, "0");
  const r = String(s % 60).padStart(2, "0");
  return `${m}:${r}`;
}

function matchUnit(rowUnit, targetId) {
  const cleaned = String(rowUnit || "").replace(/[^0-9]/g, "");
  return cleaned === String(targetId);
}

// ===== KẾT NỐI GOOGLE SHEETS =====
async function fetchAllData() {
  const statusEl = document.getElementById("sync-status");
  statusEl.textContent = "Đang đồng bộ...";
  try {
    const res = await fetch(API_URL);
    const json = await res.json();
    if (json.status !== "success") throw new Error(json.message || "Lỗi dữ liệu");
    state.db = json.data;
    statusEl.textContent = "Đã đồng bộ Sheets";
    render();
  } catch (err) {
    statusEl.textContent = "Lỗi kết nối";
    document.getElementById("main-content").innerHTML = `
      <div class="empty-state">
        <strong>Chưa kết nối được với Google Sheets.</strong><br/>
        Em kiểm tra lại đường link <code>API_URL</code> trong file <code>app.js</code> đã đúng link đuôi <code>/exec</code> và đã chọn quyền <em>Bất kỳ ai (Anyone)</em> chưa nhé.
      </div>`;
  }
}

async function saveResultToSheet(tab, duLieu) {
  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ tab, duLieu })
    });
    const json = await res.json();
    if (json.status === "success") {
      // Cập nhật luôn vào bộ nhớ tạm để xem ngay trong Lịch sử
      const headersMap = {
        KQ_TracNghiem: ["ThoiGian", "Unit", "Phan", "SoCauDung", "TongCau", "Diem"],
        KQ_VietLaiCau: ["ThoiGian", "Unit", "SoCauDung", "TongCau", "Diem", "ChiTietSai"],
        KQ_DocHieu: ["ThoiGian", "Unit", "TieuDe", "SoCauDung", "TongCau", "Diem"],
        KQ_VietDoan: ["ThoiGian", "Unit", "ChuDe", "BaiLamHocSinh", "SoTu", "DiemGiaoVien", "NhanXetGiaoVien"],
        KQ_LuyenDe: ["ThoiGian", "MaDe", "TenDe", "SoCauDung", "TongCau", "Diem", "ThoiGianLam", "ChiTietCauSai"]
      };
      const rowObj = {};
      const fullVals = [json.thoiGian, ...duLieu];
      headersMap[tab].forEach((h, i) => { rowObj[h] = fullVals[i] !== undefined ? String(fullVals[i]) : ""; });
      if (!state.db[tab]) state.db[tab] = [];
      state.db[tab].push(rowObj);
      showToast("Đã lưu kết quả vào Google Sheets!");
    } else {
      showToast("Không lưu được kết quả: " + json.message);
    }
  } catch (e) {
    showToast("Lỗi mạng khi lưu kết quả lên Google Sheets.");
  }
}

// ===== ĐIỀU HƯỚNG & RENDER CHÍNH =====
function renderSidebar() {
  const ul = document.getElementById("unit-list");
  ul.innerHTML = UNITS.map(u => `
    <li class="unit-item ${state.unitId === u.id ? "active" : ""}" data-unit="${u.id}">
      <span class="unit-num">Unit ${u.id}</span>
      ${esc(u.name)}
    </li>
  `).join("");

  ul.querySelectorAll(".unit-item").forEach(li => {
    li.onclick = () => {
      state.unitId = li.dataset.unit;
      render();
    };
  });
}

function render() {
  if (!state.db) return;
  const layout = document.getElementById("app-layout");
  layout.classList.toggle("full-width", state.section !== "units");

  document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.section === state.section);
  });

  if (state.section === "units") {
    stopTimer();
    renderSidebar();
    renderUnitSection();
  } else if (state.section === "exams") {
    renderExamSection();
  } else {
    stopTimer();
    renderHistorySection();
  }
}

// ===== MỤC 1: HỌC THEO UNIT =====
function renderUnitSection() {
  const unit = UNITS.find(u => u.id === state.unitId);
  const main = document.getElementById("main-content");

  const tabs = [
    { id: "vocab", label: "Từ vựng & Phát âm" },
    { id: "grammar", label: "Ngữ pháp & Viết lại câu" },
    { id: "reading", label: "Đọc hiểu" },
    { id: "writing", label: "Viết đoạn ngắn" }
  ];

  main.innerHTML = `
    <div class="kicker">GLOBAL SUCCESS 9 — UNIT ${unit.id}</div>
    <h1 class="page-title">${esc(unit.name)}</h1>
    <div class="sub-tabs">
      ${tabs.map(t => `<button class="sub-tab ${state.unitTab === t.id ? "active" : ""}" data-tab="${t.id}">${t.label}</button>`).join("")}
    </div>
    <div id="unit-tab-body"></div>
  `;

  main.querySelectorAll(".sub-tab").forEach(btn => {
    btn.onclick = () => {
      state.unitTab = btn.dataset.tab;
      renderUnitSection();
    };
  });

  const body = document.getElementById("unit-tab-body");
  if (state.unitTab === "vocab") renderVocabTab(body);
  else if (state.unitTab === "grammar") renderGrammarTab(body);
  else if (state.unitTab === "reading") renderReadingTab(body);
  else renderWritingTab(body);
}

function renderVocabTab(container) {
  const vocabs = (state.db.TuVung || []).filter(r => matchUnit(r.Unit, state.unitId));
  const quizzes = (state.db.BT_TracNghiem || []).filter(r => matchUnit(r.Unit, state.unitId));

  let html = `<div class="section-heading">1. Bảng từ vựng trọng tâm</div>`;
  if (!vocabs.length) {
    html += `<div class="empty-state">Chưa có từ vựng cho Unit ${state.unitId} trong tab <code>TuVung</code>.</div>`;
  } else {
    html += `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Từ vựng</th><th>Loại từ</th><th>Phiên âm</th><th>Nghĩa tiếng Việt</th><th>Ví dụ</th></tr></thead>
          <tbody>
            ${vocabs.map(v => `
              <tr>
                <td>
                  <button class="speak-btn" onclick="speakWord('${esc(v.Tu).replace(/'/g, "\\'")}')">🔊</button>
                  <strong>${esc(v.Tu)}</strong>
                </td>
                <td>${esc(v.LoaiTu)}</td>
                <td><code>${esc(v.PhienAm)}</code></td>
                <td>${esc(v.Nghia)}</td>
                <td>${esc(v.ViDu)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>`;
  }

  html += `<div class="section-heading">2. Bài tập Trắc nghiệm (Phát âm, Trọng âm & Từ vựng)</div>`;
  if (!quizzes.length) {
    html += `<div class="empty-state">Chưa có câu hỏi trắc nghiệm cho Unit ${state.unitId} trong tab <code>BT_TracNghiem</code>.</div>`;
  } else {
    html += quizzes.map((q, idx) => `
      <div class="quiz-item" id="mcq-${idx}">
        ${q.Phan ? `<span class="quiz-tag">${esc(q.Phan)}</span>` : ""}
        <div class="quiz-q">Câu ${idx + 1}: ${esc(q.CauHoi)}</div>
        <div class="options-grid">
          ${["A", "B", "C", "D"].map(opt => q[opt] ? `
            <label class="opt-label">
              <input type="radio" name="mcq-${idx}" value="${opt}" />
              <span><strong>${opt}.</strong> ${esc(q[opt])}</span>
            </label>` : "").join("")}
        </div>
        <div class="feedback-note" id="mcq-fb-${idx}"></div>
      </div>
    `).join("");

    html += `
      <button id="btn-grade-mcq" class="btn-primary">Chấm điểm & Lưu kết quả</button>
      <div id="mcq-result"></div>
    `;
  }

  container.innerHTML = html;

  const gradeBtn = document.getElementById("btn-grade-mcq");
  if (gradeBtn) {
    gradeBtn.onclick = () => {
      let correct = 0;
      quizzes.forEach((q, idx) => {
        const card = document.getElementById(`mcq-${idx}`);
        const fb = document.getElementById(`mcq-fb-${idx}`);
        const checked = container.querySelector(`input[name="mcq-${idx}"]:checked`);
        const userAns = checked ? checked.value.toUpperCase() : "";
        const key = String(q.DapAn || "").trim().toUpperCase();

        card.classList.remove("correct", "wrong");
        if (userAns === key) {
          correct++;
          card.classList.add("correct");
          fb.innerHTML = `✔ Chính xác! ${q.GiaiThich ? "— " + esc(q.GiaiThich) : ""}`;
        } else {
          card.classList.add("wrong");
          fb.innerHTML = `✘ Chưa đúng. Đáp án đúng: <strong>${key}</strong>${q.GiaiThich ? " — " + esc(q.GiaiThich) : ""}`;
        }
      });

      const score = ((correct / quizzes.length) * 10).toFixed(1);
      document.getElementById("mcq-result").innerHTML = `
        <div class="result-banner">
          <span>Kết quả: ${correct}/${quizzes.length} câu đúng</span>
          <span>Điểm: ${score}/10</span>
        </div>`;

      saveResultToSheet("KQ_TracNghiem", [`Unit ${state.unitId}`, "Tổng hợp Unit", correct, quizzes.length, score]);
    };
  }
}

function renderGrammarTab(container) {
  const grammars = (state.db.NguPhap || []).filter(r => matchUnit(r.Unit, state.unitId));
  const rewrites = (state.db.BT_VietLaiCau || []).filter(r => matchUnit(r.Unit, state.unitId));

  let html = `<div class="section-heading">1. Kiến thức ngữ pháp cốt lõi</div>`;
  if (!grammars.length) {
    html += `<div class="empty-state">Chưa có bài ngữ pháp cho Unit ${state.unitId} trong tab <code>NguPhap</code>.</div>`;
  } else {
    html += grammars.map(g => `
      <div class="grammar-card">
        <h3>${esc(g.TieuDe)}</h3>
        ${g.NoiDung ? `<div class="grammar-body">${esc(g.NoiDung)}</div>` : ""}
        ${g.CongThuc ? `<div class="formula-pill">${esc(g.CongThuc)}</div>` : ""}
        ${g.ViDu ? `<div class="example-line">${esc(g.ViDu)}</div>` : ""}
      </div>
    `).join("");
  }

  html += `<div class="section-heading">2. Bài tập Viết lại câu (Sentence Transformation)</div>`;
  if (!rewrites.length) {
    html += `<div class="empty-state">Chưa có bài viết lại câu cho Unit ${state.unitId} trong tab <code>BT_VietLaiCau</code>.</div>`;
  } else {
    html += rewrites.map((r, idx) => `
      <div class="quiz-item" id="rw-${idx}">
        <div class="quiz-q">Câu ${idx + 1}: ${esc(r.CauGoc)}</div>
        ${r.GoiY ? `<div style="font-size:13.5px; color:var(--text-muted); margin-bottom:4px;">Gợi ý: <strong>${esc(r.GoiY)}</strong></div>` : ""}
        <input type="text" class="text-input" id="rw-in-${idx}" placeholder="Nhập câu viết lại đầy đủ..." autocomplete="off" />
        <div class="feedback-note" id="rw-fb-${idx}"></div>
      </div>
    `).join("");

    html += `
      <button id="btn-grade-rw" class="btn-primary">Chấm điểm & Lưu kết quả</button>
      <div id="rw-result"></div>
    `;
  }

  container.innerHTML = html;

  const gradeBtn = document.getElementById("btn-grade-rw");
  if (gradeBtn) {
    gradeBtn.onclick = () => {
      let correct = 0;
      const wrongList = [];

      rewrites.forEach((r, idx) => {
        const card = document.getElementById(`rw-${idx}`);
        const fb = document.getElementById(`rw-fb-${idx}`);
        const val = document.getElementById(`rw-in-${idx}`).value;
        const userNorm = normalizeAnswer(val);
        const accepted = String(r.DapAnDung || "").split("|").map(s => normalizeAnswer(s)).filter(Boolean);

        card.classList.remove("correct", "wrong");
        if (userNorm && accepted.includes(userNorm)) {
          correct++;
          card.classList.add("correct");
          fb.innerHTML = `✔ Chính xác! ${r.GiaiThich ? "— " + esc(r.GiaiThich) : ""}`;
        } else {
          card.classList.add("wrong");
          const firstCorrect = String(r.DapAnDung || "").split("|")[0].trim();
          fb.innerHTML = `✘ Chưa đúng. Đáp án chuẩn: <strong>${esc(firstCorrect)}</strong>${r.GiaiThich ? " — " + esc(r.GiaiThich) : ""}`;
          wrongList.push(`Câu ${idx + 1}`);
        }
      });

      const score = ((correct / rewrites.length) * 10).toFixed(1);
      document.getElementById("rw-result").innerHTML = `
        <div class="result-banner">
          <span>Kết quả: ${correct}/${rewrites.length} câu đúng</span>
          <span>Điểm: ${score}/10</span>
        </div>`;

      saveResultToSheet("KQ_VietLaiCau", [
        `Unit ${state.unitId}`,
        correct,
        rewrites.length,
        score,
        wrongList.length ? wrongList.join(", ") : "Không sai câu nào"
      ]);
    };
  }
}

function renderReadingTab(container) {
  const rows = (state.db.BT_DocHieu || []).filter(r => matchUnit(r.Unit, state.unitId));
  if (!rows.length) {
    container.innerHTML = `<div class="empty-state">Chưa có bài đọc hiểu cho Unit ${state.unitId} trong tab <code>BT_DocHieu</code>.</div>`;
    return;
  }

  // Lấy thông tin bài đọc từ dòng đầu tiên có nội dung/ảnh
  const title = rows.find(r => r.TieuDe)?.TieuDe || `Bài đọc Unit ${state.unitId}`;
  const imgLink = rows.find(r => r.LinkAnhDrive)?.LinkAnhDrive || "";
  const passage = rows.find(r => r.DoanVan)?.DoanVan || "";

  let html = `
    <div class="reading-box">
      <h3 style="margin-bottom:12px;">${esc(title)}</h3>
      ${imgLink ? `<img class="reading-img" src="${esc(getDriveImageUrl(imgLink))}" alt="${esc(title)}" />` : ""}
      ${passage ? `<div class="reading-text">${esc(passage)}</div>` : ""}
    </div>
  `;

  html += rows.map((q, idx) => `
    <div class="quiz-item" id="rd-${idx}">
      <div class="quiz-q">Câu ${idx + 1}: ${esc(q.CauHoi)}</div>
      <div class="options-grid">
        ${["A", "B", "C", "D"].map(opt => q[opt] ? `
          <label class="opt-label">
            <input type="radio" name="rd-${idx}" value="${opt}" />
            <span><strong>${opt}.</strong> ${esc(q[opt])}</span>
          </label>` : "").join("")}
      </div>
      <div class="feedback-note" id="rd-fb-${idx}"></div>
    </div>
  `).join("");

  html += `
    <button id="btn-grade-rd" class="btn-primary">Chấm điểm & Lưu kết quả</button>
    <div id="rd-result"></div>
  `;

  container.innerHTML = html;

  document.getElementById("btn-grade-rd").onclick = () => {
    let correct = 0;
    rows.forEach((q, idx) => {
      const card = document.getElementById(`rd-${idx}`);
      const fb = document.getElementById(`rd-fb-${idx}`);
      const checked = container.querySelector(`input[name="rd-${idx}"]:checked`);
      const userAns = checked ? checked.value.toUpperCase() : "";
      const key = String(q.DapAn || "").trim().toUpperCase();

      card.classList.remove("correct", "wrong");
      if (userAns === key) {
        correct++;
        card.classList.add("correct");
        fb.innerHTML = `✔ Chính xác! ${q.GiaiThich ? "— " + esc(q.GiaiThich) : ""}`;
      } else {
        card.classList.add("wrong");
        fb.innerHTML = `✘ Chưa đúng. Đáp án đúng: <strong>${key}</strong>${q.GiaiThich ? " — " + esc(q.GiaiThich) : ""}`;
      }
    });

    const score = ((correct / rows.length) * 10).toFixed(1);
    document.getElementById("rd-result").innerHTML = `
      <div class="result-banner">
        <span>Kết quả đọc hiểu: ${correct}/${rows.length} câu đúng</span>
        <span>Điểm: ${score}/10</span>
      </div>`;

    saveResultToSheet("KQ_DocHieu", [`Unit ${state.unitId}`, title, correct, rows.length, score]);
  };
}

function renderWritingTab(container) {
  const prompts = (state.db.BT_VietDoan || []).filter(r => matchUnit(r.Unit, state.unitId));
  if (!prompts.length) {
    container.innerHTML = `<div class="empty-state">Chưa có đề viết đoạn ngắn cho Unit ${state.unitId} trong tab <code>BT_VietDoan</code>.</div>`;
    return;
  }

  container.innerHTML = prompts.map((p, idx) => `
    <div class="quiz-item" style="margin-bottom:24px;">
      <div class="quiz-tag">Đề viết ${idx + 1} ${p.SoTuGoiY ? "— " + esc(p.SoTuGoiY) : ""}</div>
      <h3 style="margin:6px 0;">${esc(p.ChuDe)}</h3>
      <p style="color:#3f3f46; margin-bottom:8px;">${esc(p.YeuCau)}</p>
      ${p.GoiYTuVung ? `<div class="formula-pill">Gợi ý từ vựng: ${esc(p.GoiYTuVung)}</div>` : ""}
      <textarea class="writing-area" id="wr-text-${idx}" placeholder="Viết đoạn văn tiếng Anh của em vào đây..."></textarea>
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <span id="wr-count-${idx}" style="font-size:13px; color:var(--text-muted);">Số từ: 0</span>
        <button class="btn-primary" id="wr-submit-${idx}">Nộp bài cho giáo viên</button>
      </div>
    </div>
  `).join("");

  prompts.forEach((p, idx) => {
    const area = document.getElementById(`wr-text-${idx}`);
    const counter = document.getElementById(`wr-count-${idx}`);
    const btn = document.getElementById(`wr-submit-${idx}`);

    area.oninput = () => {
      const words = area.value.trim() ? area.value.trim().split(/\s+/).length : 0;
      counter.textContent = `Số từ: ${words}`;
    };

    btn.onclick = async () => {
      const text = area.value.trim();
      if (!text) {
        showToast("Em hãy viết bài trước khi nộp nhé!");
        return;
      }
      const words = text.split(/\s+/).length;
      btn.disabled = true;
      btn.textContent = "Đang nộp bài...";
      await saveResultToSheet("KQ_VietDoan", [`Unit ${state.unitId}`, p.ChuDe, text, words, "", ""]);
      btn.disabled = false;
      btn.textContent = "Đã nộp bài (Nộp lại nếu muốn sửa)";
    };
  });
}

// ===== MỤC 2: PHÒNG LUYỆN ĐỀ =====
function stopTimer() {
  if (state.timer.intervalId) {
    clearInterval(state.timer.intervalId);
    state.timer.intervalId = null;
  }
  state.timer.running = false;
}

function startExam(exam) {
  stopTimer();
  const mins = parseInt(exam.ThoiGianPhut, 10) || 60;
  state.activeExam = exam;
  state.examAnswers = {};
  state.examGraded = false;
  state.timer = {
    mode: "countdown",
    seconds: mins * 60,
    initialSeconds: mins * 60,
    running: false,
    intervalId: null,
    elapsedSeconds: 0
  };
  renderExamSection();
}

function updateTimerUI() {
  const disp = document.getElementById("timer-display");
  if (!disp) return;
  disp.textContent = formatTime(state.timer.seconds);
  disp.classList.toggle("urgent", state.timer.mode === "countdown" && state.timer.seconds <= 300);
}

function toggleTimer() {
  if (state.timer.running) {
    stopTimer();
  } else {
    state.timer.running = true;
    state.timer.intervalId = setInterval(() => {
      state.timer.elapsedSeconds++;
      if (state.timer.mode === "countdown") {
        if (state.timer.seconds > 0) {
          state.timer.seconds--;
        } else {
          stopTimer();
          showToast("Hết giờ làm bài!");
        }
      } else {
        state.timer.seconds++;
      }
      updateTimerUI();
    }, 1000);
  }
  const btn = document.getElementById("btn-timer-toggle");
  if (btn) btn.textContent = state.timer.running ? "Tạm dừng" : "Bắt đầu";
}

function renderExamSection() {
  const main = document.getElementById("main-content");

  if (!state.activeExam) {
    const exams = (state.db.DeThi || []).filter(e => String(e.TrangThai || "").trim().toLowerCase() === "hien");
    main.innerHTML = `
      <div class="kicker">PHÒNG LUYỆN ĐỀ VÀO 10</div>
      <h1 class="page-title">Danh sách đề thi</h1>
      ${!exams.length ? `
        <div class="empty-state">Hiện chưa có đề thi nào được mở (cột <code>TrangThai</code> = <code>Hien</code> trong tab <code>DeThi</code>).</div>
      ` : `
        <div class="exam-grid">
          ${exams.map((ex, idx) => {
            const totalQ = parseAnswerKey(ex.ChuoiDapAn).length;
            return `
              <div class="exam-card">
                <div>
                  <span class="quiz-tag">${esc(ex.MaDe || "Đề " + (idx + 1))}</span>
                  <h3 style="margin-top:8px;">${esc(ex.TenDe)}</h3>
                  <div class="exam-meta" style="margin-top:6px;">
                    Thời gian: ${esc(ex.ThoiGianPhut || 60)} phút • ${totalQ} câu trắc nghiệm
                  </div>
                </div>
                <button class="btn-primary" data-exam-idx="${idx}">Vào làm đề</button>
              </div>`;
          }).join("")}
        </div>
      `}
    `;

    main.querySelectorAll("[data-exam-idx]").forEach(btn => {
      btn.onclick = () => startExam(exams[Number(btn.dataset.examIdx)]);
    });
    return;
  }

  // Đang trong phòng làm đề
  const ex = state.activeExam;
  const keys = parseAnswerKey(ex.ChuoiDapAn);
  const previewUrl = getDrivePdfPreviewUrl(ex.LinkPDFDrive);

  main.innerHTML = `
    <div class="exam-toolbar">
      <div style="display:flex; align-items:center; gap:12px;">
        <button id="btn-exam-back" class="btn-ghost">← Danh sách đề</button>
        <div>
          <strong>${esc(ex.TenDe)}</strong>
          <div style="font-size:12.5px; color:var(--text-muted);">${esc(ex.MaDe)} • ${keys.length} câu</div>
        </div>
      </div>

      <div class="timer-box">
        <select id="timer-mode" class="btn-ghost">
          <option value="countdown" ${state.timer.mode === "countdown" ? "selected" : ""}>Đếm ngược</option>
          <option value="stopwatch" ${state.timer.mode === "stopwatch" ? "selected" : ""}>Bấm giờ tăng dần</option>
        </select>
        <div id="timer-display" class="timer-display">${formatTime(state.timer.seconds)}</div>
        <button id="btn-timer-toggle" class="btn-primary" style="padding:7px 14px;">${state.timer.running ? "Tạm dừng" : "Bắt đầu"}</button>
        <button id="btn-timer-reset" class="btn-ghost">Đặt lại</button>
      </div>
    </div>

    <div class="exam-split">
      <div class="pdf-panel">
        <iframe src="${esc(previewUrl)}" allow="autoplay"></iframe>
        <div class="pdf-footer">
          <span>Đề thi PDF từ Google Drive</span>
          <a href="${esc(ex.LinkPDFDrive)}" target="_blank" rel="noopener" style="color:var(--text-main); font-weight:600;">Mở PDF ở tab mới ↗</a>
        </div>
      </div>

      <div class="sheet-panel">
        <h3 style="margin-bottom:12px;">Phiếu tô đáp án (${keys.length} câu)</h3>
        <div id="answer-rows">
          ${keys.map((key, i) => {
            const qNum = i + 1;
            const chosen = state.examAnswers[qNum] || "";
            let rowClass = "";
            let hint = "";
            if (state.examGraded) {
              if (chosen === key) {
                rowClass = "correct";
                hint = "✔ Đúng";
              } else {
                rowClass = "wrong";
                hint = `ĐA: ${key}`;
              }
            }
            return `
              <div class="ans-row ${rowClass}">
                <span class="ans-num">Câu ${qNum}</span>
                <div class="ans-choices">
                  ${["A", "B", "C", "D"].map(opt => `
                    <button class="bubble ${chosen === opt ? "selected" : ""}" data-q="${qNum}" data-opt="${opt}" ${state.examGraded ? "disabled" : ""}>${opt}</button>
                  `).join("")}
                </div>
                <span class="ans-key-hint">${hint}</span>
              </div>`;
          }).join("")}
        </div>

        <div style="margin-top:16px;">
          <button id="btn-grade-exam" class="btn-primary" style="width:100%;" ${state.examGraded ? "disabled" : ""}>
            ${state.examGraded ? "Đã chấm điểm & lưu kết quả" : "Chấm điểm & Lưu kết quả"}
          </button>
        </div>
        <div id="exam-result-box"></div>
      </div>
    </div>
  `;

  document.getElementById("btn-exam-back").onclick = () => {
    stopTimer();
    state.activeExam = null;
    renderExamSection();
  };

  document.getElementById("btn-timer-toggle").onclick = toggleTimer;

  document.getElementById("btn-timer-reset").onclick = () => {
    stopTimer();
    state.timer.seconds = state.timer.mode === "countdown" ? state.timer.initialSeconds : 0;
    state.timer.elapsedSeconds = 0;
    updateTimerUI();
    document.getElementById("btn-timer-toggle").textContent = "Bắt đầu";
  };

  document.getElementById("timer-mode").onchange = (e) => {
    stopTimer();
    state.timer.mode = e.target.value;
    state.timer.seconds = state.timer.mode === "countdown" ? state.timer.initialSeconds : 0;
    updateTimerUI();
    document.getElementById("btn-timer-toggle").textContent = "Bắt đầu";
  };

  main.querySelectorAll(".bubble").forEach(b => {
    b.onclick = () => {
      if (state.examGraded) return;
      state.examAnswers[Number(b.dataset.q)] = b.dataset.opt;
      b.parentElement.querySelectorAll(".bubble").forEach(x => x.classList.remove("selected"));
      b.classList.add("selected");
    };
  });

  document.getElementById("btn-grade-exam").onclick = () => {
    stopTimer();
    state.examGraded = true;
    let correct = 0;
    const wrongNums = [];

    keys.forEach((key, i) => {
      const qNum = i + 1;
      if (state.examAnswers[qNum] === key) correct++;
      else wrongNums.push(`C${qNum}`);
    });

    const score = keys.length ? ((correct / keys.length) * 10).toFixed(2) : "0";
    const timeUsed = formatTime(state.timer.elapsedSeconds);

    renderExamSection();
    document.getElementById("exam-result-box").innerHTML = `
      <div class="result-banner">
        <span>Đúng ${correct}/${keys.length} câu • Thời gian: ${timeUsed}</span>
        <span>Điểm: ${score}/10</span>
      </div>`;

    saveResultToSheet("KQ_LuyenDe", [
      ex.MaDe || "",
      ex.TenDe || "",
      correct,
      keys.length,
      score,
      timeUsed,
      wrongNums.length ? wrongNums.join(", ") : "Không sai câu nào"
    ]);
  };
}

// ===== MỤC 3: LỊCH SỬ KẾT QUẢ =====
function renderHistorySection() {
  const main = document.getElementById("main-content");
  const tabs = [
    { id: "KQ_LuyenDe", label: "Phòng Luyện Đề" },
    { id: "KQ_TracNghiem", label: "Trắc nghiệm Unit" },
    { id: "KQ_VietLaiCau", label: "Viết lại câu" },
    { id: "KQ_DocHieu", label: "Đọc hiểu" },
    { id: "KQ_VietDoan", label: "Bài viết đoạn ngắn" }
  ];

  const rows = [...(state.db[state.historyTab] || [])].reverse();

  let tableHtml = `<div class="empty-state">Chưa có dữ liệu kết quả ở mục này.</div>`;
  if (rows.length) {
    const cols = Object.keys(rows[0]);
    tableHtml = `
      <div class="table-wrap">
        <table>
          <thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead>
          <tbody>
            ${rows.map(r => `<tr>${cols.map(c => `<td style="white-space:pre-line;">${esc(r[c])}</td>`).join("")}</tr>`).join("")}
          </tbody>
        </table>
      </div>`;
  }

  main.innerHTML = `
    <div class="kicker">THEO DÕI TIẾN ĐỘ HỌC TẬP</div>
    <h1 class="page-title">Lịch sử kết quả</h1>
    <div class="sub-tabs">
      ${tabs.map(t => `<button class="sub-tab ${state.historyTab === t.id ? "active" : ""}" data-htab="${t.id}">${t.label}</button>`).join("")}
    </div>
    ${tableHtml}
  `;

  main.querySelectorAll("[data-htab]").forEach(btn => {
    btn.onclick = () => {
      state.historyTab = btn.dataset.htab;
      renderHistorySection();
    };
  });
}

// ===== KHỞI CHẠY =====
document.querySelectorAll(".nav-btn").forEach(btn => {
  btn.onclick = () => {
    state.section = btn.dataset.section;
    render();
  };
});

document.getElementById("btn-reload").onclick = fetchAllData;

fetchAllData();

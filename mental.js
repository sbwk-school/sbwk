/**
 * mental.js - ระบบแบบประเมินสุขภาพจิตและรายงานผล (Mental Health Evaluation & Report)
 * โรงเรียนซับบอนวิทยาคม
 * 
 * 1:1 Standalone logic สำหรับ mental.html
 * 1. หมวด 1: แบบประเมินความเครียดและอารมณ์ซึมเศร้า (ST-5 & 8Q ซึมเศร้า รวม 13 ข้อ -> stress_eval)
 * 2. หมวด 2: แบบประเมินจุดแข็งและจุดอ่อน SDQ (25 ข้อ 5 ด้าน -> sdq_eval)
 * 3. หมวด 3: แบบประเมินความเสี่ยงต่อการทำร้ายตนเอง (คัดกรองเบื้องต้น + 8Q รวม 9 ข้อ -> suicide_eval)
 * 4. รายงานผลการประเมิน (Dashboard, ฟิลเตอร์, สรุปสถิติ, ประวัติรายบุคคล, คำแนะนำเชิงจิตวิทยา)
 */

// =========================================================================
// Global State
// =========================================================================
let students = [];
window.students = students;
window.currentMentalCategory = 1; // 1 = หมวด 1, 2 = หมวด 2, 3 = หมวด 3
window.selectedMentalStudent = null;
window.mentalAnswersCat1 = {};
window.mentalAnswersCat2 = {};
window.mentalAnswersCat3 = {};
window.mentalEvalHistoryCache = [];
window.modalHistoryActiveCat = 1;

// =========================================================================
// ข้อคำถามในแต่ละหมวด
// =========================================================================

// หมวด 1: แบบประเมินความเครียดและอารมณ์ซึมเศร้า (13 ข้อ)
const MENTAL_QUESTIONS_CAT1 = [
    "มีปัญหาการนอน หลับยาก หรือหลับๆ ตื่นๆ",
    "สมาธิไม่ดี ความจำลดลง หลงลืมง่าย",
    "หงุดหงิด กระวนกระวาย ใจร้อน ว้าวุ่นใจ",
    "รู้สึกเบื่อ เซ็ง ไม่อยากพบปะผู้คน",
    "ไม่อยากทำอะไร รู้สึกหมดพลังหรือท้อแท้",
    "เบื่อ ไม่สนใจ หรือไม่เพลิดเพลินในการทำกิจกรรมต่างๆ",
    "รู้สึกไม่สบายใจ ซึมเศร้า หรือหมดหวัง",
    "เหนื่อยง่ายหรือไม่ค่อยมีแรง",
    "เบื่ออาหาร หรือกินมากเกินไป",
    "รู้สึกไม่ดีกับตัวเอง คิดว่าตัวเองล้มเหลว หรือทำให้ตนเอง/ครอบครัวผิดหวัง",
    "สมาธิไม่ดีเวลาทำอะไร เช่น ทำการบ้าน อ่านหนังสือ หรือดูโทรทัศน์",
    "พูดช้า เคลื่อนไหวช้าจนคนอื่นสังเกตเห็น หรือกระสับกระส่ายอยู่ไม่สุข",
    "รู้สึกกระวนกระวายใจหรืออยู่ไม่นิ่งอย่างเห็นได้ชัด"
];

// หมวด 2: แบบประเมิน SDQ (จุดแข็งและจุดอ่อน 25 ข้อ)
const MENTAL_QUESTIONS_CAT2 = [
    "คำนึงถึงความรู้สึกของผู้อื่น มักเห็นอกเห็นใจผู้อื่น",
    "อยู่ไม่นิ่ง สมาธิสั้น วิ่งวุ่นหรืออยู่ไม่สุข",
    "มักบ่นว่าปวดศีรษะ ปวดท้อง หรือไม่สบายบ่อยๆ",
    "เต็มใจแบ่งปันสิ่งของให้ผู้อื่น (เช่น ขนม ของเล่น ดินสอ)",
    "มักอารมณ์เสีย โมโหร้าย หรืออาละวาดบ่อยๆ",
    "ค่อนข้างแยกตัว มักเล่นคนเดียว หรือทำอะไรตามลำพัง",
    "เชื่อฟังคำสั่ง มักทำตามที่ผู้ใหญ่ขอร้อง",
    "ขี้กังวล มีเรื่องกังวลใจอยู่เสมอ",
    "ชอบช่วยเหลือผู้อื่นเมื่อเห็นเขาเสียใจหรือเดือดร้อน",
    "อยู่ไม่สุข ลุกลี้ลุกลน ยุกยิกตลอดเวลา",
    "มีเพื่อนสนิทอย่างน้อย 1 คน",
    "มักมีเรื่องทะเลาะวิวาทหรือรังแกผู้อื่น",
    "มักดูไม่มีความสุข ท้อแท้ หรือร้องไห้ง่าย",
    "เป็นที่ชื่นชอบของเพื่อนๆ รุ่นเดียวกัน",
    "วอกแวกง่าย ขาดสมาธิในการเรียนหรือทำงาน",
    "ตื่นตระหนกหรือขี้กลัวง่ายในสถานการณ์ใหม่ๆ",
    "มีน้ำใจและโอบอ้อมอารีต่อเด็กที่อายุน้อยกว่า",
    "มักโกหกหรือขี้โกงผู้อื่น",
    "ถูกเด็กคนอื่นล้อเลียน หรือถูกกลั่นแกล้งบ่อยๆ",
    "มักอาสาช่วยเหลือผู้อื่น (ครู ผู้ปกครอง หรือเพื่อน)",
    "คิดก่อนทำ สามารถหยุดคิดก่อนที่จะลงมือทำได้",
    "แอบหยิบหรือขโมยของที่บ้าน ที่โรงเรียน หรือที่อื่น",
    "เข้ากับผู้ใหญ่ได้ดีกว่าเด็กวัยเดียวกัน",
    "ขี้กลัว กลัวอะไรง่ายๆ",
    "มีความพยายามทำงานที่ได้รับมอบหมายให้สำเร็จ"
];

// หมวด 3: แบบประเมินความเสี่ยงต่อการทำร้ายตนเอง (ข้อคัดกรอง + 8Q)
const MENTAL_QUESTIONS_CAT3 = [
    { text: "คิดทำร้ายตนเอง หรือคิดว่าถ้าตายไปคงจะดี (ข้อคัดกรองเบื้องต้น)", weight: 1 },
    { text: "ในช่วง 1 เดือนที่ผ่านมา คิดอยากตาย หรือคิดว่าตายไปจะดีกว่า", weight: 1 },
    { text: "ในช่วง 1 เดือนที่ผ่านมา อยากทำร้ายตัวเอง หรือทำให้ตัวเองบาดเจ็บ", weight: 2 },
    { text: "ในช่วง 1 เดือนที่ผ่านมา คิดเกี่ยวกับการฆ่าตัวตาย", weight: 6 },
    { text: "ในช่วง 1 เดือนที่ผ่านมา มีแผนการที่จะฆ่าตัวตาย", weight: 8 },
    { text: "ในช่วง 1 เดือนที่ผ่านมา ได้เตรียมการที่จะทำร้ายตนเองหรือเตรียมการจะฆ่าตัวตาย โดยตั้งใจให้ตายจริงๆ", weight: 9 },
    { text: "ในช่วง 1 เดือนที่ผ่านมา ได้ลงมือทำร้ายตนเอง โดยตั้งใจให้ตายจริงๆ (แต่ไม่ตาย)", weight: 4 },
    { text: "ตลอดชีวิตที่ผ่านมา เคยพยายามฆ่าตัวตาย", weight: 4 },
    { text: "ในช่วง 1 เดือนที่ผ่านมา ยังคงมีความคิดหรือความรู้สึกอยากฆ่าตัวตายอยู่", weight: 10 }
];

// Helper: ดึง Supabase Client ที่พร้อมใช้งานเสมอ
function getSupabaseSafe() {
    if (typeof getSupabase === "function") {
        const cl = getSupabase();
        if (cl) return cl;
    }
    if (typeof window._supabaseInstance !== "undefined" && window._supabaseInstance) {
        return window._supabaseInstance;
    }
    if (typeof window.supabase !== "undefined") {
        const url = (typeof GLOBAL_CONFIG !== "undefined" && GLOBAL_CONFIG.supabaseUrl) || "https://lkpgexffxxyczxfevqkc.supabase.co";
        const key = (typeof GLOBAL_CONFIG !== "undefined" && GLOBAL_CONFIG.supabaseKey) || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxrcGdleGZmeHh5Y3p4ZmV2cWtjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc0NzA4ODgsImV4cCI6MjEwMzA0Njg4OH0.nZe6-3Hzw2ogcM_akBIK_w-JC9okXvp0r7GSjVj5YSM";
        if (url && key) {
            window._supabaseInstance = window.supabase.createClient(url, key);
            return window._supabaseInstance;
        }
    }
    return null;
}

// Helper: วันที่ในเขตเวลาไทย (Local Time YYYY-MM-DD)
function getLocalDateString() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Helper: ดึงรายชื่อนักเรียนอย่างปลอดภัยจาก master table std (กรองเด็กที่ออกแล้ว และใช้เลขที่จริง พร้อมระบบแคชในหน่วยความจำ)
async function getStudentsSafe() {
    if (students && students.length > 0) {
        return students.filter(s => String(s.status || '').trim() !== 'ออก' && Number(s.no) !== 99);
    }
    const db = getSupabaseSafe();
    if (db) {
        try {
            const { data } = await db.from('std').select('*').order('grade').order('room').order('no');
            if (data && data.length > 0) {
                const activeData = data.filter(r => {
                    const status = String(r.status || '').trim();
                    const noNum = parseInt(r.no, 10);
                    return status !== 'ออก' && noNum !== 99;
                });
                const mapped = activeData.map(r => {
                    return {
                        studentId: String(r.student_id),
                        grade: r.grade,
                        room: r.room,
                        no: parseInt(r.no, 10) || r.no,
                        fullName: r.full_name,
                        gender: r.gender || '1',
                        status: r.status
                    };
                });
                students = mapped;
                window.students = mapped;
                return mapped;
            }
        } catch (e) {
            console.warn("getStudentsSafe error:", e);
        }
    }
    return [];
}

function isGradeMatch(studentGrade, filterGrade) {
    if (!filterGrade || filterGrade === "ALL") return true;
    const cleanStd = String(studentGrade || "").replace(/[^0-9]/g, "");
    const cleanFilt = String(filterGrade || "").replace(/[^0-9]/g, "");
    if (cleanStd && cleanFilt) {
        return cleanStd === cleanFilt;
    }
    return String(studentGrade || "").trim() === String(filterGrade || "").trim();
}

function isRoomMatch(studentRoom, filterRoom) {
    if (!filterRoom || filterRoom === "ALL") return true;
    const cleanStd = String(studentRoom || "").replace(/[^0-9]/g, "");
    const cleanFilt = String(filterRoom || "").replace(/[^0-9]/g, "");
    if (cleanStd && cleanFilt) {
        return cleanStd === cleanFilt;
    }
    return String(studentRoom || "").trim() === String(filterRoom || "").trim();
}

// =========================================================================
// สลับหมวดในแบบประเมิน (หมวด 1, หมวด 2, หมวด 3)
// =========================================================================
window.switchMentalCategory = function(catNum) {
    window.currentMentalCategory = catNum;

    document.querySelectorAll(".mental-nav-tab").forEach(tab => {
        const tabCat = parseInt(tab.getAttribute("data-cat"));
        if (tabCat === catNum) {
            tab.classList.add("active");
        } else {
            tab.classList.remove("active");
        }
    });

    const v1 = document.getElementById("mental-cat-1-view");
    const v2 = document.getElementById("mental-cat-2-view");
    const v3 = document.getElementById("mental-cat-3-view");

    if (v1) v1.style.display = (catNum === 1) ? "block" : "none";
    if (v2) v2.style.display = (catNum === 2) ? "block" : "none";
    if (v3) v3.style.display = (catNum === 3) ? "block" : "none";

    const titleEl = document.getElementById("header-page-title");
    if (catNum === 1) {
        if (titleEl) titleEl.innerText = "แบบประเมินความเครียดและอารมณ์ซึมเศร้า";
        renderMentalQuestionsCat1();
    } else if (catNum === 2) {
        if (titleEl) titleEl.innerText = "แบบประเมิน SDQ";
        renderMentalQuestionsCat2();
    } else if (catNum === 3) {
        if (titleEl) titleEl.innerText = "แบบประเมินความเสี่ยงต่อการทำร้ายตนเอง";
        renderMentalQuestionsCat3();
    }
    updateStudentCardDisplay();
};

window.onMentalStudentSearch = async function(query) {
    const dropdown = document.getElementById("mental-student-dropdown");
    if (!dropdown) return;

    const stdList = await getStudentsSafe();
    query = (query || "").trim().toLowerCase();
    if (!query) {
        dropdown.style.display = "none";
        return;
    }

    const matches = stdList.filter(s => {
        const name = (s.fullName || s.name || "").toLowerCase();
        const id = String(s.studentId || "");
        return name.includes(query) || id.includes(query);
    }).slice(0, 10);

    if (matches.length === 0) {
        dropdown.innerHTML = `<div style="padding: 10px; color: #94a3b8; font-size: 13px; text-align: center;">ไม่พบข้อมูลนักเรียน</div>`;
        dropdown.style.display = "block";
        return;
    }

    let html = "";
    matches.forEach(s => {
        const rawG = String(s.grade || "").trim();
        const dispG = rawG.startsWith("ม.") ? rawG : `ม.${rawG}`;
        html += `
            <div class="mental-dropdown-item" onclick="selectMentalStudent('${s.studentId}')" style="padding: 10px 14px; cursor: pointer; border-bottom: 1px solid #f1f5f9; display: flex; justify-content: space-between; align-items: center;">
                <div>
                    <strong style="color: #1e293b; font-size: 14px;">${s.fullName || s.name}</strong>
                    <div style="font-size: 12px; color: #64748b;">${dispG}/${s.room} เลขที่ ${s.no || '-'} | รหัส ${s.studentId}</div>
                </div>
                <i class="fa-solid fa-chevron-right" style="color: #94a3b8; font-size: 12px;"></i>
            </div>
        `;
    });

    dropdown.innerHTML = html;
    dropdown.style.display = "block";
};

window.selectMentalStudent = async function(studentId) {
    const stdList = await getStudentsSafe();
    const st = stdList.find(s => String(s.studentId) === String(studentId));
    if (st) {
        window.selectedMentalStudent = st;
        // ล้างคำตอบเดิมเพื่อไม่ให้คำตอบค้างข้ามคน
        window.mentalAnswersCat1 = {};
        window.mentalAnswersCat2 = {};
        window.mentalAnswersCat3 = {};
        const searchInput = document.getElementById("mental-student-search-input");
        if (searchInput) searchInput.value = "";
        const dropdown = document.getElementById("mental-student-dropdown");
        if (dropdown) dropdown.style.display = "none";
        updateStudentCardDisplay();
        renderMentalQuestionsCat1();
        renderMentalQuestionsCat2();
        renderMentalQuestionsCat3();
    }
};

window.clearSelectedMentalStudent = function() {
    window.selectedMentalStudent = null;
    // ล้างคำตอบเดิมเมื่อเปลี่ยนคน
    window.mentalAnswersCat1 = {};
    window.mentalAnswersCat2 = {};
    window.mentalAnswersCat3 = {};
    updateStudentCardDisplay();
    renderMentalQuestionsCat1();
    renderMentalQuestionsCat2();
    renderMentalQuestionsCat3();
};

function updateStudentCardDisplay() {
    const searchSection = document.getElementById("mental-search-section");
    const cardSection = document.getElementById("mental-selected-card-section");

    if (window.selectedMentalStudent) {
        if (searchSection) searchSection.style.display = "none";
        if (cardSection) {
            cardSection.style.display = "block";
            const st = window.selectedMentalStudent;
            const isMale = (st.prefix || st.fullName || "").includes("ด.ช.") || (st.prefix || st.fullName || "").includes("นาย");
            const avatarEl = document.getElementById("mental-card-avatar");
            if (avatarEl) avatarEl.innerText = isMale ? "👦" : "👧";

            const rawGrade = String(st.grade || "").trim();
            const displayGrade = rawGrade.startsWith("ม.") ? rawGrade : `ม.${rawGrade}`;

            if (document.getElementById("mental-card-name")) document.getElementById("mental-card-name").innerText = st.fullName || st.name;
            if (document.getElementById("mental-card-grade")) document.getElementById("mental-card-grade").innerText = `${displayGrade}/${st.room}`;
            if (document.getElementById("mental-card-no")) document.getElementById("mental-card-no").innerText = `เลขที่ ${st.no || '-'}`;
            if (document.getElementById("mental-card-id")) document.getElementById("mental-card-id").innerText = `รหัส ${st.studentId}`;
        }
    } else {
        if (searchSection) searchSection.style.display = "block";
        if (cardSection) cardSection.style.display = "none";
    }
}

// =========================================================================
// หมวด 1: แบบประเมินความเครียดและอารมณ์ซึมเศร้า (13 ข้อ)
// =========================================================================
function renderMentalQuestionsCat1() {
    const container = document.getElementById("mental-questions-cat1-container");
    if (!container) return;

    let html = "";
    MENTAL_QUESTIONS_CAT1.forEach((qText, idx) => {
        const currentVal = window.mentalAnswersCat1[idx];
        html += `
            <div class="mental-q-card" style="background: white; border-radius: 16px; padding: 16px 18px; margin-bottom: 14px; border: 1px solid #eef2f6; box-shadow: 0 2px 8px rgba(0,0,0,0.02);">
                <div style="display: flex; align-items: flex-start; gap: 10px; margin-bottom: 14px;">
                    <div style="width: 28px; height: 28px; border-radius: 50%; background: #ede9fe; color: #6366f1; font-weight: 700; font-size: 13px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 2px;">
                        ${idx + 1}
                    </div>
                    <div style="font-weight: 600; font-size: 15px; color: #1e293b; line-height: 1.4;">
                        ${qText}
                    </div>
                </div>
                
                <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px;">
                    ${[0, 1, 2, 3].map(score => `
                        <button type="button" class="mental-option-btn ${currentVal === score ? 'active' : ''}" onclick="setMentalAnswerCat1(${idx}, ${score})" style="padding: 10px 0; border-radius: 12px; font-weight: 700; font-size: 15px; border: 1px solid ${currentVal === score ? '#5850ec' : '#e2e8f0'}; background: ${currentVal === score ? '#5850ec' : '#f8fafc'}; color: ${currentVal === score ? '#ffffff' : '#475569'}; cursor: pointer; transition: 0.15s; box-shadow: ${currentVal === score ? '0 4px 12px rgba(88,80,236,0.3)' : 'none'};">
                            ${score}
                        </button>
                    `).join('')}
                </div>
            </div>
        `;
    });

    container.innerHTML = html;
    updateCounterCat1();
}

window.setMentalAnswerCat1 = function(qIdx, score) {
    window.mentalAnswersCat1[qIdx] = score;
    renderMentalQuestionsCat1();
};

function updateCounterCat1() {
    const count = Object.keys(window.mentalAnswersCat1).length;
    const badge = document.getElementById("mental-counter-badge-cat1");
    if (badge) badge.innerText = `ตอบแล้ว ${count} / 13 ข้อ`;
}

// =========================================================================
// หมวด 2: แบบประเมิน SDQ (จุดแข็งและจุดอ่อน 25 ข้อ)
// =========================================================================
function renderMentalQuestionsCat2() {
    const container = document.getElementById("mental-questions-cat2-container");
    if (!container) return;

    let html = "";
    MENTAL_QUESTIONS_CAT2.forEach((qText, idx) => {
        const currentVal = window.mentalAnswersCat2[idx];
        html += `
            <div class="mental-q-card" style="background: white; border-radius: 16px; padding: 16px 18px; margin-bottom: 14px; border: 1px solid #eef2f6; box-shadow: 0 2px 8px rgba(0,0,0,0.02);">
                <div style="display: flex; align-items: flex-start; gap: 10px; margin-bottom: 14px;">
                    <div style="width: 28px; height: 28px; border-radius: 50%; background: #e0e7ff; color: #4338ca; font-weight: 700; font-size: 13px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 2px;">
                        ${idx + 1}
                    </div>
                    <div style="font-weight: 600; font-size: 15px; color: #1e293b; line-height: 1.4;">
                        ${qText}
                    </div>
                </div>
                
                <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;">
                    ${[
                        { score: 0, label: "0 (ไม่จริง)" },
                        { score: 1, label: "1 (บางครั้ง)" },
                        { score: 2, label: "2 (จริงแท้)" }
                    ].map(opt => `
                        <button type="button" class="mental-option-btn ${currentVal === opt.score ? 'active' : ''}" onclick="setMentalAnswerCat2(${idx}, ${opt.score})" style="padding: 10px 0; border-radius: 12px; font-weight: 700; font-size: 13px; border: 1px solid ${currentVal === opt.score ? '#5850ec' : '#e2e8f0'}; background: ${currentVal === opt.score ? '#5850ec' : '#f8fafc'}; color: ${currentVal === opt.score ? '#ffffff' : '#475569'}; cursor: pointer; transition: 0.15s; box-shadow: ${currentVal === opt.score ? '0 4px 12px rgba(88,80,236,0.3)' : 'none'};">
                            ${opt.label}
                        </button>
                    `).join('')}
                </div>
            </div>
        `;
    });

    container.innerHTML = html;
    updateCounterCat2();
}

window.setMentalAnswerCat2 = function(qIdx, score) {
    window.mentalAnswersCat2[qIdx] = score;
    renderMentalQuestionsCat2();
};

function updateCounterCat2() {
    const count = Object.keys(window.mentalAnswersCat2).length;
    const badge = document.getElementById("mental-counter-badge-cat2");
    if (badge) badge.innerText = `ตอบแล้ว ${count} / 25 ข้อ`;
}

// =========================================================================
// หมวด 3: ประเมินความเสี่ยงต่อการทำร้ายตนเอง (ข้อ 14 เดิม + 8Q)
// =========================================================================
function renderMentalQuestionsCat3() {
    const container = document.getElementById("mental-questions-cat3-container");
    if (!container) return;

    let html = "";
    MENTAL_QUESTIONS_CAT3.forEach((qObj, idx) => {
        const currentVal = window.mentalAnswersCat3[idx];
        html += `
            <div class="mental-q-card" style="background: white; border-radius: 16px; padding: 16px 18px; margin-bottom: 14px; border: 1px solid #eef2f6; box-shadow: 0 2px 8px rgba(0,0,0,0.02);">
                <div style="display: flex; align-items: flex-start; gap: 10px; margin-bottom: 14px;">
                    <div style="width: 28px; height: 28px; border-radius: 50%; background: #e0e7ff; color: #4338ca; font-weight: 700; font-size: 13px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 2px;">
                        ${idx + 1}
                    </div>
                    <div style="font-weight: 600; font-size: 15px; color: #1e293b; line-height: 1.4;">
                        ${qObj.text}
                    </div>
                </div>
                
                <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px;">
                    <button type="button" class="mental-option-btn ${currentVal === 0 ? 'active' : ''}" onclick="setMentalAnswerCat3(${idx}, 0)" style="padding: 10px 0; border-radius: 12px; font-weight: 700; font-size: 14px; border: 1px solid ${currentVal === 0 ? '#5850ec' : '#e2e8f0'}; background: ${currentVal === 0 ? '#5850ec' : '#f8fafc'}; color: ${currentVal === 0 ? '#ffffff' : '#475569'}; cursor: pointer; transition: 0.15s; box-shadow: ${currentVal === 0 ? '0 4px 12px rgba(88,80,236,0.3)' : 'none'};">
                        ไม่มี
                    </button>
                    <button type="button" class="mental-option-btn ${currentVal === 1 ? 'active' : ''}" onclick="setMentalAnswerCat3(${idx}, 1)" style="padding: 10px 0; border-radius: 12px; font-weight: 700; font-size: 14px; border: 1px solid ${currentVal === 1 ? '#5850ec' : '#e2e8f0'}; background: ${currentVal === 1 ? '#5850ec' : '#f8fafc'}; color: ${currentVal === 1 ? '#ffffff' : '#475569'}; cursor: pointer; transition: 0.15s; box-shadow: ${currentVal === 1 ? '0 4px 12px rgba(88,80,236,0.3)' : 'none'};">
                        มี
                    </button>
                </div>
            </div>
        `;
    });

    container.innerHTML = html;
    updateCounterCat3();
}

window.setMentalAnswerCat3 = function(qIdx, hasVal) {
    window.mentalAnswersCat3[qIdx] = hasVal;
    renderMentalQuestionsCat3();
};

function updateCounterCat3() {
    const count = Object.keys(window.mentalAnswersCat3).length;
    const badge = document.getElementById("mental-counter-badge-cat3");
    if (badge) badge.innerText = `ตอบแล้ว ${count} / ${MENTAL_QUESTIONS_CAT3.length} ข้อ`;
}

// =========================================================================
// ฟังก์ชันช่วยบันทึกลงตาราง พร้อมระบบ Adaptive Dynamic Fallback
// ดักจับชื่อคอลัมน์ที่ฐานข้อมูลแจ้งว่าไม่มีใน Schema Cache หรือติด Auto Identity อัตโนมัติทุกกรณี
// =========================================================================
async function safeInsertMentalRecord(db, table, payload) {
    let currentPayload = { ...payload };
    let res = await db.from(table).insert(currentPayload);
    if (!res.error) return res;

    // ทำการวนตัดฟิลด์ที่ฐานข้อมูลยังไม่รองรับออกทีละตัวตาม error ที่ Supabase ส่งกลับมา
    for (let attempt = 0; attempt < 12; attempt++) {
        if (!res.error) break;

        const errMsg = String(res.error.message || '');
        const lowerErr = errMsg.toLowerCase();

        // 1. ตรวจสอบกรณี id ติดปัญหา IDENTITY (cannot insert a non-DEFAULT value into column "id")
        if (currentPayload.id !== undefined && (
            lowerErr.includes('non-default') ||
            lowerErr.includes('identity') ||
            lowerErr.includes('column "id"') ||
            lowerErr.includes('column \'id\'') ||
            lowerErr.includes('invalid input syntax') ||
            lowerErr.includes('type bigint') ||
            lowerErr.includes('type integer')
        )) {
            console.warn(`[SafeInsert] ตาราง ${table} ใช้ Auto Identity ID -> ตัดฟิลด์ id ออกเพื่อให้ฐานข้อมูลสร้างให้อัตโนมัติ...`);
            delete currentPayload.id;
            res = await db.from(table).insert(currentPayload);
            continue;
        }

        // 2. ตรวจสอบกรณีตารางตั้งใจให้ส่ง id แต่ไม่ได้ส่ง (violates not-null constraint on id)
        if (currentPayload.id === undefined && (
            lowerErr.includes('null value in column "id"') || 
            (lowerErr.includes('violates not-null constraint') && lowerErr.includes('id'))
        )) {
            const fallbackId = `${table.toUpperCase().slice(0, 3)}_${Date.now()}_${currentPayload.student_id || 'std'}`;
            console.warn(`[SafeInsert] ตาราง ${table} ต้องการ id -> ใส่ id: ${fallbackId} แล้วลองใหม่...`);
            currentPayload.id = fallbackId;
            res = await db.from(table).insert(currentPayload);
            continue;
        }

        // 3. ค้นหาชื่อคอลัมน์จากข้อความแจ้งเตือนของ PostgREST: Could not find the 'xyz' column of 'table' in the schema cache
        const match = errMsg.match(/could not find the '([^']+)' column/i);
        if (match && match[1]) {
            const missingCol = match[1];
            console.warn(`[SafeInsert] ตาราง ${table} ยังไม่มีคอลัมน์ '${missingCol}' -> กำลังตัดออกแล้วลองบันทึกใหม่...`);
            delete currentPayload[missingCol];
            res = await db.from(table).insert(currentPayload);
            continue;
        }

        // 4. กรณี error แจ้งชื่อคอลัมน์ในรูปแบบ "column xyz of relation abc does not exist" หรือ "column xyz does not exist"
        const match2 = errMsg.match(/column "?([^"'\s]+)"? (?:of relation|does not exist)/i);
        if (match2 && match2[1] && currentPayload[match2[1]] !== undefined) {
            const missingCol = match2[1];
            console.warn(`[SafeInsert] ฟิลด์ '${missingCol}' ไม่มีในตาราง ${table} -> กำลังตัดออกแล้วลองบันทึกใหม่...`);
            delete currentPayload[missingCol];
            res = await db.from(table).insert(currentPayload);
            continue;
        }

        break;
    }

    return res;
}

function saveMentalLocalBackup(record) {
    try {
        const backupKey = "sbwk_mental_local_backup";
        const oldBackup = JSON.parse(localStorage.getItem(backupKey) || "[]");
        const idx = oldBackup.findIndex(b => b.id === record.id);
        if (idx >= 0) {
            oldBackup[idx] = record;
        } else {
            oldBackup.unshift(record);
        }
        if (oldBackup.length > 300) oldBackup.length = 300;
        localStorage.setItem(backupKey, JSON.stringify(oldBackup));
    } catch (e) {
        console.warn("Could not save mental local backup:", e);
    }
}

// =========================================================================
// ส่งแบบประเมินแต่ละหมวดลง Supabase Database
// =========================================================================

// ส่งแบบประเมิน หมวด 1 (ความเครียด & ซึมเศร้า -> stress_eval)
window.submitMentalCat1 = async function() {
    if (!window.selectedMentalStudent) {
        if (typeof showToast === "function") showToast("กรุณาเลือกนักเรียนก่อนส่งแบบประเมิน", "warning");
        return;
    }

    const answeredCount = Object.keys(window.mentalAnswersCat1 || {}).length;
    if (answeredCount < 13) {
        if (typeof showToast === "function") showToast(`กรุณาตอบคำถามให้ครบทุกข้อก่อนส่ง (ตอบแล้ว ${answeredCount}/13 ข้อ)`, "warning");
        return;
    }

    let st5Score = 0;
    for (let i = 0; i < 5; i++) st5Score += (Number(window.mentalAnswersCat1[i]) || 0);

    let depressionScore = 0;
    for (let i = 5; i < 13; i++) depressionScore += (Number(window.mentalAnswersCat1[i]) || 0);

    let stressText = st5Score <= 4 ? "ปกติ" : (st5Score <= 7 ? "เครียดปานกลาง" : "เครียดสูง");
    let depressionText = depressionScore < 7 ? "ปกติ" : (depressionScore <= 12 ? "ซึมเศร้าปานกลาง" : "ซึมเศร้ารุนแรง");

    const dateStr = getLocalDateString();
    const teacherName = (typeof loggedInUser !== "undefined" && loggedInUser) ? loggedInUser.name : "ครูผู้ประเมิน";
    const sId = String(window.selectedMentalStudent.studentId);
    const rowId = `STRESS_${Date.now()}_${sId}`;

    const payload = {
        eval_date: dateStr,
        student_id: sId,
        stress_score: st5Score,
        stress_level: stressText,
        depression_score: depressionScore,
        depression_level: depressionText,
        answers: window.mentalAnswersCat1,
        q14_risk: (depressionScore >= 7),
        recorder: teacherName
    };

    // บันทึกสำรองข้อมูลเต็มครบทุกฟิลด์ลงในเบราว์เซอร์ทันที
    saveMentalLocalBackup({
        id: rowId,
        ...payload,
        eval_type: "STRESS_DEPRESSION",
        student_name: window.selectedMentalStudent.fullName || window.selectedMentalStudent.name,
        grade: window.selectedMentalStudent.grade,
        room: window.selectedMentalStudent.room,
        no: window.selectedMentalStudent.no,
        saved_at: new Date().toISOString()
    });

    const db = getSupabaseSafe();
    if (!db) {
        if (typeof showToast === "function") showToast("ไม่สามารถเชื่อมต่อฐานข้อมูลได้", "error");
        return;
    }

    if (typeof showToast === "function") showToast("กำลังบันทึกลงฐานข้อมูล...", "info");

    try {
        const { error } = await safeInsertMentalRecord(db, 'stress_eval', payload);
        if (error) throw error;

        if (typeof showToast === "function") showToast("บันทึกข้อมูลแบบประเมินหมวด 1 เรียบร้อย ⚡", "success");
        window.mentalAnswersCat1 = {};
        renderMentalQuestionsCat1();
        openStudentHistoryModal();
    } catch (err) {
        console.error("submitMentalCat1 error:", err);
        alert(`❌ ไม่สามารถบันทึกลงฐานข้อมูลได้:\n\n${err.message || err}`);
        if (typeof showToast === "function") showToast("เกิดข้อผิดพลาดในการบันทึก", "error");
    }
};

// ส่งแบบประเมิน หมวด 2 (SDQ 25 ข้อ -> sdq_eval)
window.submitMentalCat2 = async function() {
    if (!window.selectedMentalStudent) {
        if (typeof showToast === "function") showToast("กรุณาเลือกนักเรียนก่อนส่งแบบประเมิน", "warning");
        return;
    }

    const answeredCount = Object.keys(window.mentalAnswersCat2 || {}).length;
    if (answeredCount < 25) {
        if (typeof showToast === "function") showToast(`กรุณาตอบคำถามให้ครบทุกข้อก่อนส่ง (ตอบแล้ว ${answeredCount}/25 ข้อ)`, "warning");
        return;
    }

    const ans = window.mentalAnswersCat2;
    const getVal = (idx, isReverse = false) => {
        let v = Number(ans[idx]) || 0;
        if (isReverse) {
            if (v === 0) return 2;
            if (v === 2) return 0;
            return 1;
        }
        return v;
    };

    // คำนวณคะแนน 5 ด้านตามหลักจิตวิทยา SDQ มาตรฐาน
    const emotionalScore = getVal(2) + getVal(7) + getVal(12) + getVal(15) + getVal(23);
    const conductScore = getVal(4) + getVal(6, true) + getVal(11) + getVal(17) + getVal(21);
    const hyperactivityScore = getVal(1) + getVal(9) + getVal(14) + getVal(20, true) + getVal(24, true);
    const peerScore = getVal(5) + getVal(10, true) + getVal(13, true) + getVal(18) + getVal(22);
    const prosocialScore = getVal(0) + getVal(3) + getVal(8) + getVal(16) + getVal(19);

    const totalDifficultiesScore = emotionalScore + conductScore + hyperactivityScore + peerScore;

    let overallStatus = "NORMAL";
    let overallTitle = "ปกติ";
    if (totalDifficultiesScore >= 20) {
        overallStatus = "PROBLEM";
        overallTitle = "มีปัญหา";
    } else if (totalDifficultiesScore >= 16) {
        overallStatus = "RISK";
        overallTitle = "กลุ่มเสี่ยง";
    }

    const subscalesObj = {
        emotional: { score: emotionalScore, status: emotionalScore >= 7 ? "PROBLEM" : (emotionalScore >= 5 ? "RISK" : "NORMAL") },
        conduct: { score: conductScore, status: conductScore >= 5 ? "PROBLEM" : (conductScore >= 4 ? "RISK" : "NORMAL") },
        hyperactivity: { score: hyperactivityScore, status: hyperactivityScore >= 7 ? "PROBLEM" : (hyperactivityScore >= 6 ? "RISK" : "NORMAL") },
        peer: { score: peerScore, status: peerScore >= 6 ? "PROBLEM" : (peerScore >= 4 ? "RISK" : "NORMAL") },
        prosocial: { score: prosocialScore, status: prosocialScore <= 4 ? "PROBLEM" : (prosocialScore <= 5 ? "RISK" : "NORMAL") }
    };

    const dateStr = getLocalDateString();
    const teacherName = (typeof loggedInUser !== "undefined" && loggedInUser) ? loggedInUser.name : "ครูผู้ประเมิน";
    const sId = String(window.selectedMentalStudent.studentId);
    const rowId = `SDQ_${Date.now()}_${sId}`;

    const payload = {
        eval_date: dateStr,
        student_id: sId,
        total_score: totalDifficultiesScore,
        prosocial_score: prosocialScore,
        overall_status: overallStatus,
        overall_title: overallTitle,
        emotional_score: emotionalScore,
        conduct_score: conductScore,
        hyperactivity_score: hyperactivityScore,
        peer_score: peerScore,
        subscales: subscalesObj,
        answers: ans,
        recorder: teacherName
    };

    // บันทึกสำรองข้อมูลเต็มครบทุกฟิลด์ลงในเบราว์เซอร์ทันที
    saveMentalLocalBackup({
        id: rowId,
        ...payload,
        eval_type: "SDQ",
        student_name: window.selectedMentalStudent.fullName || window.selectedMentalStudent.name,
        grade: window.selectedMentalStudent.grade,
        room: window.selectedMentalStudent.room,
        no: window.selectedMentalStudent.no,
        saved_at: new Date().toISOString()
    });

    const db = getSupabaseSafe();
    if (!db) {
        if (typeof showToast === "function") showToast("ไม่สามารถเชื่อมต่อฐานข้อมูลได้", "error");
        return;
    }

    if (typeof showToast === "function") showToast("กำลังบันทึกลงฐานข้อมูล...", "info");

    try {
        const { error } = await safeInsertMentalRecord(db, 'sdq_eval', payload);
        if (error) throw error;

        if (typeof showToast === "function") showToast("บันทึกข้อมูลแบบประเมิน SDQ เรียบร้อย ⚡", "success");
        window.mentalAnswersCat2 = {};
        renderMentalQuestionsCat2();
        openStudentHistoryModal();
    } catch (err) {
        console.error("submitMentalCat2 error:", err);
        alert(`❌ ไม่สามารถบันทึกลงฐานข้อมูลได้:\n\n${err.message || err}`);
        if (typeof showToast === "function") showToast("เกิดข้อผิดพลาดในการบันทึก", "error");
    }
};

// ส่งแบบประเมิน หมวด 3 (ทำร้ายตนเอง 8Q -> suicide_eval)
window.submitMentalCat3 = async function() {
    if (!window.selectedMentalStudent) {
        if (typeof showToast === "function") showToast("กรุณาเลือกนักเรียนก่อนส่งแบบประเมิน", "warning");
        return;
    }

    const answeredCount = Object.keys(window.mentalAnswersCat3 || {}).length;
    if (answeredCount < 9) {
        if (typeof showToast === "function") showToast(`กรุณาตอบคำถามให้ครบทุกข้อก่อนส่ง (ตอบแล้ว ${answeredCount}/9 ข้อ)`, "warning");
        return;
    }

    let totalScore = 0;
    MENTAL_QUESTIONS_CAT3.forEach((q, idx) => {
        if (window.mentalAnswersCat3[idx] === 1) {
            totalScore += q.weight;
        }
    });

    let riskLevel = "NONE";
    let riskTitle = "ไม่มีความเสี่ยง";
    if (totalScore >= 17) {
        riskLevel = "SEVERE";
        riskTitle = "เสี่ยงระดับรุนแรง";
    } else if (totalScore >= 9) {
        riskLevel = "MEDIUM";
        riskTitle = "เสี่ยงระดับปานกลาง";
    } else if (totalScore >= 1) {
        riskLevel = "LOW";
        riskTitle = "เสี่ยงระดับน้อย";
    }

    const dateStr = getLocalDateString();
    const teacherName = (typeof loggedInUser !== "undefined" && loggedInUser) ? loggedInUser.name : "ครูผู้ประเมิน";
    const sId = String(window.selectedMentalStudent.studentId);
    const rowId = `SUICIDE_${Date.now()}_${sId}`;

    const payload = {
        eval_date: dateStr,
        student_id: sId,
        total_score: totalScore,
        risk_level: riskLevel,
        risk_title: riskTitle,
        answers: window.mentalAnswersCat3,
        recorder: teacherName
    };

    // บันทึกสำรองข้อมูลเต็มครบทุกฟิลด์ลงในเบราว์เซอร์ทันที
    saveMentalLocalBackup({
        id: rowId,
        ...payload,
        eval_type: "SELF_HARM_8Q",
        student_name: window.selectedMentalStudent.fullName || window.selectedMentalStudent.name,
        grade: window.selectedMentalStudent.grade,
        room: window.selectedMentalStudent.room,
        no: window.selectedMentalStudent.no,
        saved_at: new Date().toISOString()
    });

    const db = getSupabaseSafe();
    if (!db) {
        if (typeof showToast === "function") showToast("ไม่สามารถเชื่อมต่อฐานข้อมูลได้", "error");
        return;
    }

    if (typeof showToast === "function") showToast("กำลังบันทึกลงฐานข้อมูล...", "info");

    try {
        const { error } = await safeInsertMentalRecord(db, 'suicide_eval', payload);
        if (error) throw error;

        if (typeof showToast === "function") showToast("บันทึกข้อมูลแบบประเมินหมวด 3 เรียบร้อย ⚡", "success");
        window.mentalAnswersCat3 = {};
        renderMentalQuestionsCat3();
        openStudentHistoryModal();
    } catch (err) {
        console.error("submitMentalCat3 error:", err);
        alert(`❌ ไม่สามารถบันทึกลงฐานข้อมูลได้:\n\n${err.message || err}`);
        if (typeof showToast === "function") showToast("เกิดข้อผิดพลาดในการบันทึก", "error");
    }
};

// =========================================================================
// Modals & Recommendations
// =========================================================================
window.setCriteriaModalTab = function(catNum) {
    document.querySelectorAll(".criteria-tab-btn").forEach(btn => {
        btn.style.background = "transparent";
        btn.style.color = "#64748b";
        btn.classList.remove("active");
    });
    const activeBtn = document.getElementById(`criteria-tab-${catNum}`);
    if (activeBtn) {
        activeBtn.style.background = "#6366f1";
        activeBtn.style.color = "white";
        activeBtn.classList.add("active");
    }
    document.querySelectorAll(".criteria-content-pane").forEach(pane => pane.style.display = "none");
    const targetPane = document.getElementById(`criteria-pane-${catNum}`);
    if (targetPane) targetPane.style.display = "block";
};

window.openCriteriaModal = function() {
    const el = document.getElementById("modal-mental-criteria");
    if (el) {
        el.style.display = "flex";
        el.classList.add("active");
        const activeTab = window.currentMentalCategory || 1;
        setCriteriaModalTab(activeTab);
    }
};
window.closeCriteriaModal = function() {
    const el = document.getElementById("modal-mental-criteria");
    if (el) {
        el.style.display = "none";
        el.classList.remove("active");
    }
};

// คำแนะนำรายบุคคลตามผลประเมินแต่ละหมวดและแต่ละระดับ
function getMentalRecommendation(evalType, record) {
    if (evalType === "STRESS_DEPRESSION") {
        const stress = (record.st5_result || "").toLowerCase();
        const dep = (record.depression_result || "").toLowerCase();
        if (dep.includes("รุนแรง") || stress.includes("สูง") || stress.includes("รุนแรง")) {
            return {
                type: "danger",
                icon: "🚨",
                title: "คำแนะนำเร่งด่วน",
                text: "มีความเสี่ยงสูงต่อปัญหาสุขภาพจิต ควรประสานครูแนะแนว/ผู้ปกครอง และส่งต่อนักจิตวิทยาหรือจิตแพทย์เพื่อประเมินและดูแลรักษาทันที"
            };
        } else if (dep.includes("ปานกลาง") || stress.includes("ปานกลาง")) {
            return {
                type: "warning",
                icon: "⚠️",
                title: "คำแนะนำการดูแล",
                text: "พบความเครียด/ภาวะซึมเศร้าระดับปานกลาง ควรพูดคุยรับฟังอย่างเข้าใจ ให้คำปรึกษา แนะนำการผ่อนคลายความเครียด และติดตามดูแลอย่างใกล้ชิด"
            };
        } else {
            return {
                type: "success",
                icon: "💡",
                title: "คำแนะนำทั่วไป",
                text: "สุขภาพจิตอยู่ในเกณฑ์ปกติ ส่งเสริมกิจกรรมผ่อนคลาย การพักผ่อนที่เพียงพอ และเสริมสร้างสุขภาวะตามวัยอย่างต่อเนื่อง"
            };
        }
    } else if (evalType === "SDQ") {
        const sdqBadge = getThaiMentalBadge("SDQ", record.sdq_result || record.risk_level);
        if (sdqBadge.text === "มีปัญหา" || (Number(record.total_score) >= 20)) {
            return {
                type: "danger",
                icon: "🚨",
                title: "คำแนะนำการดูแล",
                text: "มีแนวโน้มมีปัญหาพฤติกรรม/อารมณ์ ควรส่งต่อครูแนะแนวหรือทีมสหวิชาชีพ ร่วมวางแผนปรับพฤติกรรม และประสานผู้ปกครองร่วมดูแลอย่างใกล้ชิด"
            };
        } else if (sdqBadge.text === "กลุ่มเสี่ยง" || (Number(record.total_score) >= 16)) {
            return {
                type: "warning",
                icon: "⚠️",
                title: "คำแนะนำการดูแล",
                text: "อยู่ในกลุ่มเสี่ยง ควรเฝ้าระวังพฤติกรรมด้านที่มีความเสี่ยง ให้การสนับสนุนรายบุคคล และส่งเสริมจุดแข็งของนักเรียน"
            };
        } else {
            return {
                type: "success",
                icon: "💡",
                title: "คำแนะนำทั่วไป",
                text: "พัฒนาการและพฤติกรรมอยู่ในเกณฑ์ปกติ ส่งเสริมจุดแข็ง ทักษะชีวิต และการมีส่วนร่วมในกิจกรรมเชิงบวกอย่างต่อเนื่อง"
            };
        }
    } else if (evalType === "SELF_HARM_8Q" || evalType === "SUICIDE") {
        const riskBadge = getThaiMentalBadge("SUICIDE", record.risk_level || record.risk_title);
        const score = Number(record.total_score) || 0;
        if (riskBadge.text === "เสี่ยงระดับรุนแรง" || score >= 17) {
            return {
                type: "danger",
                icon: "🆘",
                title: "คำแนะนำวิกฤต (ด่วนที่สุด)",
                text: "ห้ามปล่อยให้อยู่คนเดียวเด็ดขาด! แจ้งผู้ปกครองทันที และส่งพบแพทย์/จิตแพทย์ หรือประสานสายด่วนสุขภาพจิต 1323 โดยเร็วที่สุด"
            };
        } else if (riskBadge.text === "เสี่ยงระดับปานกลาง" || score >= 9) {
            return {
                type: "danger",
                icon: "🚨",
                title: "คำแนะนำการดูแล",
                text: "เฝ้าระวังความปลอดภัยอย่างใกล้ชิด สังเกตพฤติกรรมและอารมณ์ แจ้งผู้ปกครองร่วมดูแล และปรึกษาครูแนะแนวทันที"
            };
        } else if (riskBadge.text === "เสี่ยงระดับน้อย" || score >= 1) {
            return {
                type: "warning",
                icon: "⚠️",
                title: "คำแนะนำการดูแล",
                text: "พูดคุยรับฟังด้วยความเข้าใจ สังเกตการเปลี่ยนแปลงทางอารมณ์ หลีกเลี่ยงการตำหนิหรือตัดสิน และสร้างพื้นที่ปลอดภัยในการพูดคุย"
            };
        } else {
            return {
                type: "success",
                icon: "💡",
                title: "คำแนะนำทั่วไป",
                text: "ไม่พบความเสี่ยงต่อการทำร้ายตนเอง ส่งเสริมพลังใจและสัมพันธภาพที่ดีในครอบครัวและโรงเรียน"
            };
        }
    }
    return {
        type: "info",
        icon: "💡",
        title: "คำแนะนำ",
        text: "ส่งเสริมและสนับสนุนการเรียนรู้และสุขภาพจิตของนักเรียนอย่างต่อเนื่อง"
    };
}

window.setModalHistoryCat = function(cat) {
    window.modalHistoryActiveCat = cat;
    document.querySelectorAll(".modal-history-tab").forEach(tab => {
        const hcat = tab.getAttribute("data-hcat");
        if (String(hcat) === String(cat)) {
            tab.style.background = "white";
            tab.style.color = "#4338ca";
            tab.style.boxShadow = "0 1px 3px rgba(0,0,0,0.08)";
        } else {
            tab.style.background = "transparent";
            tab.style.color = "#64748b";
            tab.style.boxShadow = "none";
        }
    });
    renderModalHistoryList();
};

window.openStudentHistoryModal = async function() {
    if (!window.selectedMentalStudent) {
        if (typeof showToast === "function") showToast("กรุณาเลือกนักเรียนก่อนเปิดดูประวัติ", "warning");
        return;
    }

    const st = window.selectedMentalStudent;
    const isMale = (st.prefix || st.fullName || "").includes("ด.ช.") || (st.prefix || st.fullName || "").includes("นาย");
    
    // อัปเดตหัวข้อข้อมูลนักเรียนใน Modal
    const rawGrade = String(st.grade || "").trim();
    const displayGrade = rawGrade.startsWith("ม.") ? rawGrade : `ม.${rawGrade}`;
    
    if (document.getElementById("modal-history-name")) document.getElementById("modal-history-name").innerText = st.fullName || st.name;
    if (document.getElementById("modal-history-meta")) document.getElementById("modal-history-meta").innerText = `ชั้น ${displayGrade}/${st.room} | เลขที่ ${st.no || '-'} | รหัส ${st.studentId}`;
    
    const avatarEl = document.querySelector("#modal-mental-student-history .modal-box div[style*='font-size: 26px']");
    if (avatarEl) avatarEl.innerText = isMale ? "👦" : "👧";

    // โหลดข้อมูลล่าสุดจาก Supabase จริง
    await loadAllMentalRecords();

    // เปิดหมวดตามหมวดปัจจุบันที่กำลังใช้งาน (หรือหมวดที่เปิดอยู่ในหน้ารายงาน)
    let initialCat = window.currentMentalCategory || 1;
    const repSec = document.getElementById("section-report-wrapper");
    if (repSec && repSec.style.display !== "none") {
        const activeRepCat = window.reportActiveCategory || document.getElementById("report-category-select")?.value || "";
        if (activeRepCat === "SDQ" || activeRepCat === 2 || activeRepCat === "2") initialCat = 2;
        else if (activeRepCat === "SUICIDE" || activeRepCat === 3 || activeRepCat === "3") initialCat = 3;
        else if (activeRepCat === "STRESS" || activeRepCat === 1 || activeRepCat === "1") initialCat = 1;
    }
    setModalHistoryCat(initialCat);

    const histModal = document.getElementById("modal-mental-student-history");
    if (histModal) {
        histModal.style.display = "flex";
        histModal.classList.add("active");
    }
};

// =========================================================================
// Helpers สำหรับการวิเคราะห์ผล SDQ และสุขภาพจิตแยกรายด้าน (เกณฑ์ภาษาไทยมาตรฐาน)
// =========================================================================
function getThaiMentalBadge(type, rawVal) {
    if (rawVal === undefined || rawVal === null || rawVal === '') {
        return (type === "SUICIDE" || type === "SELF_HARM_8Q") 
            ? { text: "ไม่มีความเสี่ยง", bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" }
            : { text: "ปกติ", bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" };
    }

    const val = String(rawVal).trim();
    const upper = val.toUpperCase();

    // หมวด 3: ทำร้ายตนเอง (SUICIDE / 8Q)
    if (type === "SUICIDE" || type === "SELF_HARM_8Q") {
        if (upper === "SEVERE" || upper === "HIGH" || val.includes("รุนแรง") || val.includes("วิกฤต")) {
            return { text: "เสี่ยงระดับรุนแรง", bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" };
        }
        if (upper === "MEDIUM" || upper === "MODERATE" || val.includes("ปานกลาง")) {
            return { text: "เสี่ยงระดับปานกลาง", bg: "#fff7ed", color: "#c2410c", border: "#fed7aa" };
        }
        if (upper === "LOW" || upper === "MILD" || val.includes("น้อย")) {
            return { text: "เสี่ยงระดับน้อย", bg: "#fffbeb", color: "#b45309", border: "#fde68a" };
        }
        return { text: "ไม่มีความเสี่ยง", bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" };
    }

    // หมวด 1: ความเครียด (STRESS / ST-5)
    if (type === "STRESS") {
        if (upper === "HIGH" || upper === "SEVERE" || val.includes("สูง") || val.includes("มาก") || val.includes("รุนแรง")) {
            return { text: "เครียดสูง", bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" };
        }
        if (upper === "MEDIUM" || upper === "MODERATE" || val.includes("ปานกลาง")) {
            return { text: "เครียดปานกลาง", bg: "#fffbeb", color: "#b45309", border: "#fde68a" };
        }
        return { text: "ปกติ", bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" };
    }

    // หมวด 1: ภาวะซึมเศร้า (DEPRESSION)
    if (type === "DEPRESSION") {
        if (upper === "SEVERE" || upper === "HIGH" || val.includes("รุนแรง")) {
            return { text: "ซึมเศร้ารุนแรง", bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" };
        }
        if (upper === "MEDIUM" || upper === "MODERATE" || val.includes("ปานกลาง")) {
            return { text: "ซึมเศร้าปานกลาง", bg: "#fffbeb", color: "#b45309", border: "#fde68a" };
        }
        return { text: "ปกติ", bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" };
    }

    // หมวด 2: ด้านจุดแข็ง / สัมพันธภาพทางสังคม (PROSOCIAL)
    if (type === "PROSOCIAL") {
        if (upper === "PROBLEM" || upper === "ABNORMAL" || val.includes("ปัญหา") || val.includes("วิกฤต")) {
            return { text: "มีปัญหา", bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" };
        }
        if (upper === "RISK" || upper === "BORDERLINE" || val.includes("เสี่ยง")) {
            return { text: "กลุ่มเสี่ยง", bg: "#fffbeb", color: "#b45309", border: "#fde68a" };
        }
        return { text: "ปกติ (จุดแข็ง)", bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" };
    }

    // หมวด 2: SDQ หรือผลรวมทั่วไป
    if (upper === "PROBLEM" || upper === "ABNORMAL" || val.includes("ปัญหา") || val.includes("วิกฤต")) {
        return { text: "มีปัญหา", bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" };
    }
    if (upper === "RISK" || upper === "BORDERLINE" || val.includes("เสี่ยง")) {
        return { text: "กลุ่มเสี่ยง", bg: "#fffbeb", color: "#b45309", border: "#fde68a" };
    }
    return { text: "ปกติ", bg: "#f0fdf4", color: "#166534", border: "#bbf7d0" };
}

function getStatusBadge(status) {
    return getThaiMentalBadge("SDQ", status);
}

function toThaiMentalText(type, rawVal) {
    return getThaiMentalBadge(type, rawVal).text;
}

function getRecordSdqSubscales(r) {
    if (r.subscales && r.subscales.emotional) {
        return r.subscales;
    }

    // กรณีมี emotional_score, conduct_score เก็บไว้
    if (r.emotional_score !== undefined && r.conduct_score !== undefined) {
        const em = Number(r.emotional_score) || 0;
        const cd = Number(r.conduct_score) || 0;
        const hy = Number(r.hyperactivity_score) || 0;
        const pe = Number(r.peer_score) || 0;
        const pro = Number(r.prosocial_score) || 0;
        return {
            emotional: { score: em, status: em >= 7 ? "PROBLEM" : (em >= 6 ? "RISK" : "NORMAL"), label: "ด้านอารมณ์" },
            conduct: { score: cd, status: cd >= 5 ? "PROBLEM" : (cd >= 4 ? "RISK" : "NORMAL"), label: "ด้านความประพฤติ" },
            hyperactivity: { score: hy, status: hy >= 7 ? "PROBLEM" : (hy >= 6 ? "RISK" : "NORMAL"), label: "ด้านสมาธิสั้น/ไม่อยู่นิ่ง" },
            peer: { score: pe, status: pe >= 6 ? "PROBLEM" : (pe >= 4 ? "RISK" : "NORMAL"), label: "ด้านเพื่อน" },
            prosocial: { score: pro, status: pro <= 4 ? "PROBLEM" : (pro <= 5 ? "RISK" : "NORMAL"), label: "ด้านสัมพันธภาพ" }
        };
    }

    // กรณีมี answers 25 ข้อ
    if (r.answers && Object.keys(r.answers).length >= 25) {
        const ans = r.answers;
        const getVal = (idx, isReverse = false) => {
            let v = Number(ans[idx]) || 0;
            if (isReverse) {
                if (v === 0) return 2;
                if (v === 2) return 0;
                return 1;
            }
            return v;
        };
        const em = getVal(2) + getVal(7) + getVal(12) + getVal(15) + getVal(23);
        const cd = getVal(4) + getVal(6, true) + getVal(11) + getVal(17) + getVal(21);
        const hy = getVal(1) + getVal(9) + getVal(14) + getVal(20, true) + getVal(24, true);
        const pe = getVal(5) + getVal(10, true) + getVal(13, true) + getVal(18) + getVal(22);
        const pro = getVal(0) + getVal(3) + getVal(8) + getVal(16) + getVal(19);

        return {
            emotional: { score: em, status: em >= 7 ? "PROBLEM" : (em >= 6 ? "RISK" : "NORMAL"), label: "ด้านอารมณ์" },
            conduct: { score: cd, status: cd >= 5 ? "PROBLEM" : (cd >= 4 ? "RISK" : "NORMAL"), label: "ด้านความประพฤติ" },
            hyperactivity: { score: hy, status: hy >= 7 ? "PROBLEM" : (hy >= 6 ? "RISK" : "NORMAL"), label: "ด้านสมาธิสั้น/ไม่อยู่นิ่ง" },
            peer: { score: pe, status: pe >= 6 ? "PROBLEM" : (pe >= 4 ? "RISK" : "NORMAL"), label: "ด้านเพื่อน" },
            prosocial: { score: pro, status: pro <= 4 ? "PROBLEM" : (pro <= 5 ? "RISK" : "NORMAL"), label: "ด้านสัมพันธภาพ" }
        };
    }

    return null;
}

function renderSdqSubscaleBadge(h, key, title) {
    const subs = getRecordSdqSubscales(h);
    const badgeType = (key === "prosocial") ? "PROSOCIAL" : "SDQ";
    if (!subs || !subs[key]) {
        const defaultText = (key === "prosocial") ? "ปกติ (จุดแข็ง)" : "ปกติ";
        return `
            <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px 8px; display: flex; justify-content: space-between; align-items: center;">
                <span style="color: #475569; font-size: 11px;">${title}:</span>
                <span style="background: #f0fdf4; color: #166534; border: 1px solid #bbf7d0; border-radius: 6px; padding: 2px 6px; font-weight: 700; font-size: 10px;">${defaultText}</span>
            </div>
        `;
    }

    const item = subs[key];
    const badge = getThaiMentalBadge(badgeType, item.status);
    return `
        <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px 8px; display: flex; justify-content: space-between; align-items: center;">
            <span style="color: #334155; font-size: 11px; font-weight: 500;">${title}:</span>
            <span style="background: ${badge.bg}; color: ${badge.color}; border: 1px solid ${badge.border}; border-radius: 6px; padding: 2px 6px; font-weight: 700; font-size: 10px;">
                ${badge.text}
            </span>
        </div>
    `;
}

function renderModalHistoryList() {
    if (!window.selectedMentalStudent) return;
    const st = window.selectedMentalStudent;
    const activeCat = window.modalHistoryActiveCat || 1;

    let historyList = (window.mentalEvalHistoryCache || []).filter(r => String(r.student_id) === String(st.studentId));

    if (activeCat === 1 || activeCat === "1") {
        historyList = historyList.filter(r => r.eval_type === "STRESS_DEPRESSION");
    } else if (activeCat === 2 || activeCat === "2") {
        historyList = historyList.filter(r => r.eval_type === "SDQ");
    } else if (activeCat === 3 || activeCat === "3") {
        historyList = historyList.filter(r => r.eval_type === "SELF_HARM_8Q");
    }

    const container = document.getElementById("modal-history-list-container");
    const countBadge = document.getElementById("modal-history-round-count");

    let catLabel = "ทั้งหมด";
    if (activeCat === 1 || activeCat === "1") catLabel = "หมวด 1 (ความเครียด & ซึมเศร้า)";
    else if (activeCat === 2 || activeCat === "2") catLabel = "หมวด 2 (SDQ)";
    else if (activeCat === 3 || activeCat === "3") catLabel = "หมวด 3 (ความเสี่ยงทำร้ายตนเอง)";

    if (countBadge) countBadge.innerText = `ประวัติ ${catLabel} : ${historyList.length} รอบ`;

    if (historyList.length === 0) {
        if (container) {
            container.innerHTML = `
                <div style="text-align: center; padding: 28px 14px; color: #94a3b8; font-size: 13px;">
                    <i class="fa-regular fa-folder-open" style="font-size: 28px; margin-bottom: 8px; color: #cbd5e1; display: block;"></i>
                    ยังไม่มีประวัติการประเมินในหมวดนี้
                </div>
            `;
        }
        return;
    }

    let html = "";
    historyList.forEach((h, idx) => {
        const isCat1 = h.eval_type === "STRESS_DEPRESSION";
        const isCat2 = h.eval_type === "SDQ";
        const isCat3 = (h.eval_type === "SELF_HARM_8Q" || h.eval_type === "SUICIDE");

        let catBadge = `<span style="background: #ede9fe; color: #6366f1; border-radius: 6px; padding: 2px 8px; font-size: 11px; font-weight: 700;">หมวด 1 (ความเครียด & ซึมเศร้า)</span>`;
        if (isCat2) {
            catBadge = `<span style="background: #e0e7ff; color: #4338ca; border-radius: 6px; padding: 2px 8px; font-size: 11px; font-weight: 700;">หมวด 2 (SDQ)</span>`;
        } else if (isCat3) {
            catBadge = `<span style="background: #fee2e2; color: #dc2626; border-radius: 6px; padding: 2px 8px; font-size: 11px; font-weight: 700;">หมวด 3 (ความเสี่ยง)</span>`;
        }

        // คำแนะนำการดูแลช่วยเหลือเชิงจิตวิทยา
        const rec = getMentalRecommendation(h.eval_type, h);
        let recBg = "#f0fdf4", recBorder = "#bbf7d0", recColor = "#166534";
        if (rec.type === "danger") {
            recBg = "#fef2f2";
            recBorder = "#fecaca";
            recColor = "#991b1b";
        } else if (rec.type === "warning") {
            recBg = "#fffbeb";
            recBorder = "#fde68a";
            recColor = "#92400e";
        } else if (rec.type === "info") {
            recBg = "#eff6ff";
            recBorder = "#bfdbfe";
            recColor = "#1e40af";
        }

        let detailScoresHtml = "";
        if (isCat1) {
            const bSt = getThaiMentalBadge("STRESS", h.st5_result);
            const bDep = getThaiMentalBadge("DEPRESSION", h.depression_result);
            const stScore = (h.st5_score !== undefined && h.st5_score !== null) ? h.st5_score : (h.total_score || '-');
            const depScore = (h.depression_score !== undefined && h.depression_score !== null) ? h.depression_score : '-';

            detailScoresHtml = `
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px;">
                    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 10px;">
                        <div style="font-size: 11px; color: #64748b; margin-bottom: 3px; font-weight: 600;">ความเครียด (ST-5)</div>
                        <div style="display: flex; align-items: center; justify-content: space-between; gap: 4px;">
                            <span style="font-size: 12.5px; font-weight: 800; color: #1e293b;">${stScore} คะแนน</span>
                            <span style="background: ${bSt.bg}; color: ${bSt.color}; border: 1px solid ${bSt.border}; padding: 2px 6px; border-radius: 6px; font-weight: 700; font-size: 10.5px;">${bSt.text}</span>
                        </div>
                    </div>
                    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 10px;">
                        <div style="font-size: 11px; color: #64748b; margin-bottom: 3px; font-weight: 600;">ภาวะซึมเศร้า (8Q)</div>
                        <div style="display: flex; align-items: center; justify-content: space-between; gap: 4px;">
                            <span style="font-size: 12.5px; font-weight: 800; color: #1e293b;">${depScore} คะแนน</span>
                            <span style="background: ${bDep.bg}; color: ${bDep.color}; border: 1px solid ${bDep.border}; padding: 2px 6px; border-radius: 6px; font-weight: 700; font-size: 10.5px;">${bDep.text}</span>
                        </div>
                    </div>
                </div>
            `;
        } else if (isCat2) {
            const bTotal = getThaiMentalBadge("SDQ", h.sdq_result || h.risk_level);
            const totalScore = (h.total_score !== undefined && h.total_score !== null) ? h.total_score : '-';

            detailScoresHtml = `
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 10px; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <span style="font-size: 12px; font-weight: 700; color: #1e293b;">ผลรวม 4 ด้าน (จุดอ่อน):</span>
                        <span style="font-size: 12px; font-weight: 800; color: #4338ca; margin-left: 4px;">${totalScore} คะแนน</span>
                    </div>
                    <span style="background: ${bTotal.bg}; color: ${bTotal.color}; border: 1px solid ${bTotal.border}; padding: 3px 8px; border-radius: 6px; font-weight: 700; font-size: 11px;">${bTotal.text}</span>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 10px;">
                    ${renderSdqSubscaleBadge(h, "emotional", "ด้านอารมณ์")}
                    ${renderSdqSubscaleBadge(h, "conduct", "ด้านความประพฤติ")}
                    ${renderSdqSubscaleBadge(h, "hyperactivity", "ด้านสมาธิสั้น")}
                    ${renderSdqSubscaleBadge(h, "peer", "ด้านเพื่อน")}
                    <div style="grid-column: span 2;">
                        ${renderSdqSubscaleBadge(h, "prosocial", "สัมพันธภาพทางสังคม (จุดแข็ง)")}
                    </div>
                </div>
            `;
        } else if (isCat3) {
            const bRisk = getThaiMentalBadge("SUICIDE", h.risk_level || h.risk_title);
            const sScore = (h.total_score !== undefined && h.total_score !== null) ? h.total_score : '-';

            detailScoresHtml = `
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 12px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <div style="font-size: 11px; color: #64748b; font-weight: 600;">ความเสี่ยงต่อการทำร้ายตนเอง</div>
                        <div style="font-size: 13px; font-weight: 800; color: #1e293b; margin-top: 2px;">คะแนน: ${sScore} คะแนน</div>
                    </div>
                    <span style="background: ${bRisk.bg}; color: ${bRisk.color}; border: 1px solid ${bRisk.border}; padding: 4px 10px; border-radius: 8px; font-weight: 800; font-size: 11.5px;">${bRisk.text}</span>
                </div>
            `;
        }

        html += `
            <div style="background: white; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px 16px; margin-bottom: 12px; box-shadow: 0 1px 4px rgba(0,0,0,0.03);">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                    <div style="display: flex; align-items: center; gap: 8px;">
                        ${catBadge}
                        <span style="font-weight: 700; color: #1e293b; font-size: 13px;">
                            <i class="fa-regular fa-calendar-check" style="color: #10b981; margin-right: 4px;"></i>${h.date || '-'}
                        </span>
                    </div>
                    <span style="font-size: 11px; color: #64748b; font-weight: 600; background: #f1f5f9; padding: 3px 8px; border-radius: 6px;">
                        รอบที่ ${historyList.length - idx}
                    </span>
                </div>
                
                ${detailScoresHtml}

                <div style="background: ${recBg}; border: 1px solid ${recBorder}; border-radius: 10px; padding: 10px 12px;">
                    <div style="font-size: 12px; font-weight: 700; color: ${recColor}; display: flex; align-items: center; gap: 6px; margin-bottom: 4px;">
                        <span>${rec.icon || '💡'}</span>
                        <span>${rec.title || 'คำแนะนำการดูแล'}</span>
                    </div>
                    <div style="font-size: 11.5px; color: ${recColor}; line-height: 1.5; opacity: 0.95;">
                        ${rec.text}
                    </div>
                </div>
            </div>
        `;
    });

    if (container) container.innerHTML = html;
}

window.closeStudentHistoryModal = function() {
    const histModal = document.getElementById("modal-mental-student-history");
    if (histModal) {
        histModal.style.display = "none";
        histModal.classList.remove("active");
    }
};

// =========================================================================
// หน้ารายงานผลการประเมิน (Evaluation Report & Dashboard)
// =========================================================================
window.initReportView = async function() {
    await loadAllMentalRecords();
    renderReportDashboard();
};

async function loadAllMentalRecords() {
    window.mentalEvalHistoryCache = [];

    const db = getSupabaseSafe();
    if (db) {
        try {
            const [stressRes, sdqRes, suicideRes] = await Promise.all([
                db.from('stress_eval').select('*').order('created_at', { ascending: false }),
                db.from('sdq_eval').select('*').order('created_at', { ascending: false }),
                db.from('suicide_eval').select('*').order('created_at', { ascending: false })
            ]);

            const stdList = await getStudentsSafe();
            const fromCloud = [];

            let localBackups = [];
            try {
                localBackups = JSON.parse(localStorage.getItem("sbwk_mental_local_backup") || "[]");
            } catch (e) {}

            // 1. stress_eval (หมวด 1)
            (stressRes.data || []).forEach(d => {
                const st = stdList.find(s => String(s.studentId) === String(d.student_id));
                const matchLocal = localBackups.find(b => b.id === d.id || (b.student_id === d.student_id && b.eval_date === d.eval_date));
                const depScore = (d.depression_score !== undefined && d.depression_score !== null) ? d.depression_score : (matchLocal ? matchLocal.depression_score : 0);
                
                let rawSt = d.stress_level || (matchLocal ? matchLocal.stress_level : '');
                if (!rawSt) {
                    const sc = d.stress_score || 0;
                    rawSt = sc <= 4 ? "ปกติ" : (sc <= 7 ? "เครียดปานกลาง" : "เครียดสูง");
                }
                const stBadge = getThaiMentalBadge("STRESS", rawSt);

                let rawDep = d.depression_level || (matchLocal ? matchLocal.depression_level : '');
                if (!rawDep) {
                    rawDep = depScore < 7 ? "ปกติ" : (depScore <= 12 ? "ซึมเศร้าปานกลาง" : "ซึมเศร้ารุนแรง");
                }
                const depBadge = getThaiMentalBadge("DEPRESSION", rawDep);

                // คำนวณความเสี่ยงที่ต้องเฝ้าระวังความคิดทำร้ายตนเอง:
                // จะต้องไม่ใช่ผล "ปกติ" และมีคะแนนซึมเศร้า >= 7 หรือมีระดับซึมเศร้าปานกลาง/รุนแรง
                const isNormalDep = (depBadge.text === "ปกติ");
                let isQ14 = false;
                if (!isNormalDep) {
                    if (d.q14_risk === true || d.q14_risk === "true" || d.q14_risk === 1) {
                        isQ14 = true;
                    } else if (matchLocal && (matchLocal.q14_risk === true || matchLocal.q14_risk === "true")) {
                        isQ14 = true;
                    } else if (Number(depScore) >= 7 || depBadge.text.includes("รุนแรง") || depBadge.text.includes("ปานกลาง")) {
                        isQ14 = true;
                    }
                }

                fromCloud.push({
                    student_id: String(d.student_id),
                    student_name: st ? (st.fullName || st.name) : (d.student_id || '-'),
                    grade: st ? st.grade : '-',
                    room: st ? st.room : '-',
                    no: st ? st.no : '-',
                    date: d.eval_date || (d.created_at ? d.created_at.split('T')[0] : ''),
                    eval_type: "STRESS_DEPRESSION",
                    st5_score: d.stress_score || 0,
                    st5_result: stBadge.text,
                    depression_score: depScore,
                    depression_result: depBadge.text,
                    q14_risk: isQ14,
                    total_score: (d.stress_score || 0) + (depScore || 0),
                    risk_level: `${stBadge.text} / ${depBadge.text}`,
                    evaluator_name: d.recorder || '',
                    created_at: d.created_at || ''
                });
            });

            // 2. sdq_eval (หมวด 2)
            (sdqRes.data || []).forEach(d => {
                const st = stdList.find(s => String(s.studentId) === String(d.student_id));
                const matchLocal = localBackups.find(b => b.id === d.id || (b.student_id === d.student_id && b.eval_date === d.eval_date));

                const emScore = d.emotional_score !== undefined ? d.emotional_score : (matchLocal ? matchLocal.emotional_score : undefined);
                const cdScore = d.conduct_score !== undefined ? d.conduct_score : (matchLocal ? matchLocal.conduct_score : undefined);
                const hyScore = d.hyperactivity_score !== undefined ? d.hyperactivity_score : (matchLocal ? matchLocal.hyperactivity_score : undefined);
                const peScore = d.peer_score !== undefined ? d.peer_score : (matchLocal ? matchLocal.peer_score : undefined);
                const proScore = d.prosocial_score !== undefined ? d.prosocial_score : (matchLocal ? matchLocal.prosocial_score : undefined);
                const subs = d.subscales || (matchLocal ? matchLocal.subscales : null);
                const answersObj = d.answers || (matchLocal ? matchLocal.answers : null);

                let rawOverall = d.overall_title || d.overall_status || (matchLocal ? (matchLocal.overall_title || matchLocal.overall_status) : '');
                if (!rawOverall) {
                    const tot = d.total_score || 0;
                    rawOverall = tot >= 20 ? "มีปัญหา" : (tot >= 16 ? "กลุ่มเสี่ยง" : "ปกติ");
                }
                const sdqBadge = getThaiMentalBadge("SDQ", rawOverall);

                let rawPro = "ปกติ";
                if (proScore !== undefined && proScore !== null) {
                    rawPro = proScore <= 4 ? "มีปัญหา" : (proScore <= 5 ? "กลุ่มเสี่ยง" : "ปกติ");
                } else if (subs && subs.prosocial) {
                    rawPro = subs.prosocial.status;
                }
                const proBadge = getThaiMentalBadge("PROSOCIAL", rawPro);

                fromCloud.push({
                    student_id: String(d.student_id),
                    student_name: st ? (st.fullName || st.name) : (d.student_id || '-'),
                    grade: st ? st.grade : '-',
                    room: st ? st.room : '-',
                    no: st ? st.no : '-',
                    date: d.eval_date || (d.created_at ? d.created_at.split('T')[0] : ''),
                    eval_type: "SDQ",
                    total_score: d.total_score || 0,
                    sdq_result: sdqBadge.text,
                    prosocial_score: proScore,
                    emotional_score: emScore,
                    conduct_score: cdScore,
                    hyperactivity_score: hyScore,
                    peer_score: peScore,
                    subscales: subs,
                    answers: answersObj,
                    prosocial_result: proBadge.text,
                    risk_level: sdqBadge.text,
                    evaluator_name: d.recorder || '',
                    created_at: d.created_at || ''
                });
            });

            // 3. suicide_eval (หมวด 3)
            (suicideRes.data || []).forEach(d => {
                const st = stdList.find(s => String(s.studentId) === String(d.student_id));
                const matchLocal = localBackups.find(b => b.id === d.id || (b.student_id === d.student_id && b.eval_date === d.eval_date));
                const totScore = (d.total_score !== undefined && d.total_score !== null) ? d.total_score : (matchLocal ? matchLocal.total_score : 0);
                
                const rawRisk = d.risk_title || d.risk_level || (matchLocal ? (matchLocal.risk_title || matchLocal.risk_level) : "");
                let suicideBadge;
                if (rawRisk) {
                    suicideBadge = getThaiMentalBadge("SUICIDE", rawRisk);
                } else if (totScore >= 17) {
                    suicideBadge = getThaiMentalBadge("SUICIDE", "SEVERE");
                } else if (totScore >= 9) {
                    suicideBadge = getThaiMentalBadge("SUICIDE", "MEDIUM");
                } else if (totScore >= 1) {
                    suicideBadge = getThaiMentalBadge("SUICIDE", "LOW");
                } else {
                    suicideBadge = getThaiMentalBadge("SUICIDE", "NONE");
                }

                fromCloud.push({
                    student_id: String(d.student_id),
                    student_name: st ? (st.fullName || st.name) : (d.student_id || '-'),
                    grade: st ? st.grade : '-',
                    room: st ? st.room : '-',
                    no: st ? st.no : '-',
                    date: d.eval_date || (d.created_at ? d.created_at.split('T')[0] : ''),
                    eval_type: "SELF_HARM_8Q",
                    total_score: totScore,
                    risk_level: suicideBadge.text,
                    risk_title: suicideBadge.text,
                    evaluator_name: d.recorder || '',
                    created_at: d.created_at || ''
                });
            });

            fromCloud.sort((a, b) => new Date(b.created_at || b.date) - new Date(a.created_at || a.date));
            window.mentalEvalHistoryCache = fromCloud;
        } catch (err) {
            console.error("Error loading mental eval records from Supabase:", err);
        }
    }
}

window.reportActiveCategory = "SDQ";

window.setReportCategoryFilter = function(cat, btnEl) {
    window.reportActiveCategory = cat;
    document.querySelectorAll(".report-cat-pill").forEach(btn => {
        btn.classList.remove("active");
        btn.style.background = "#f8fafc";
        btn.style.color = "#475569";
        btn.style.borderColor = "#e2e8f0";
    });
    if (btnEl) {
        btnEl.classList.add("active");
        btnEl.style.background = "#4f46e5";
        btnEl.style.color = "white";
        btnEl.style.borderColor = "#c7d2fe";
    }
    renderReportDashboard();
};

window.renderReportDashboard = function() {
    const activeCat = window.reportActiveCategory || "SDQ";
    const gradeVal = document.getElementById("report-grade-select")?.value || "ALL";
    const roomVal = document.getElementById("report-room-select")?.value || "ALL";
    const riskVal = document.getElementById("report-risk-select")?.value || "ALL";
    const searchVal = (document.getElementById("report-search-input")?.value || "").trim().toLowerCase();

    const filtered = (window.mentalEvalHistoryCache || []).filter(r => {
        // กรองตามหมวดที่เลือก (SDQ, STRESS, SUICIDE)
        if (activeCat === "SDQ" && r.eval_type !== "SDQ") return false;
        if (activeCat === "STRESS" && r.eval_type !== "STRESS_DEPRESSION" && r.eval_type !== "STRESS") return false;
        if (activeCat === "SUICIDE" && r.eval_type !== "SELF_HARM_8Q" && r.eval_type !== "SUICIDE") return false;

        if (gradeVal !== "ALL" && !isGradeMatch(r.grade, gradeVal)) return false;
        if (roomVal !== "ALL" && !isRoomMatch(r.room, roomVal)) return false;
        if (riskVal !== "ALL") {
            if (activeCat === "SDQ") {
                const b = getThaiMentalBadge("SDQ", r.sdq_result || r.risk_level);
                if (riskVal === "NORMAL" && b.text !== "ปกติ") return false;
                if (riskVal === "RISK" && b.text !== "กลุ่มเสี่ยง") return false;
                if (riskVal === "PROBLEM" && b.text !== "มีปัญหา") return false;
            } else if (activeCat === "STRESS") {
                const bSt = getThaiMentalBadge("STRESS", r.st5_result);
                const bDep = getThaiMentalBadge("DEPRESSION", r.depression_result);
                const isProb = (bSt.text === "เครียดสูง" || bDep.text === "ซึมเศร้ารุนแรง");
                const isRk = (bSt.text === "เครียดปานกลาง" || bDep.text === "ซึมเศร้าปานกลาง");
                if (riskVal === "NORMAL" && (isProb || isRk)) return false;
                if (riskVal === "RISK" && !isRk) return false;
                if (riskVal === "PROBLEM" && !isProb) return false;
            } else if (activeCat === "SUICIDE") {
                const b = getThaiMentalBadge("SUICIDE", r.risk_level || r.risk_title);
                if (riskVal === "NORMAL" && b.text !== "ไม่มีความเสี่ยง") return false;
                if (riskVal === "RISK" && (b.text !== "เสี่ยงระดับน้อย" && b.text !== "เสี่ยงระดับปานกลาง")) return false;
                if (riskVal === "PROBLEM" && b.text !== "เสี่ยงระดับรุนแรง") return false;
            }
        }
        if (searchVal) {
            const matchName = (r.student_name || "").toLowerCase().includes(searchVal);
            const matchId = String(r.student_id || "").includes(searchVal);
            if (!matchName && !matchId) return false;
        }
        return true;
    });

    let totalCount = filtered.length;
    let normalCount = 0;
    let riskCount = 0;
    let problemCount = 0;

    filtered.forEach(r => {
        let isProblem = false;
        let isRisk = false;

        if (activeCat === "SDQ") {
            const b = getThaiMentalBadge("SDQ", r.sdq_result || r.risk_level);
            if (b.text === "มีปัญหา") isProblem = true;
            else if (b.text === "กลุ่มเสี่ยง") isRisk = true;
        } else if (activeCat === "STRESS") {
            const bSt = getThaiMentalBadge("STRESS", r.st5_result);
            const bDep = getThaiMentalBadge("DEPRESSION", r.depression_result);
            if (bSt.text === "เครียดสูง" || bDep.text === "ซึมเศร้ารุนแรง") isProblem = true;
            else if (bSt.text === "เครียดปานกลาง" || bDep.text === "ซึมเศร้าปานกลาง") isRisk = true;
        } else if (activeCat === "SUICIDE") {
            const b = getThaiMentalBadge("SUICIDE", r.risk_level || r.risk_title);
            if (b.text === "เสี่ยงระดับรุนแรง") isProblem = true;
            else if (b.text === "เสี่ยงระดับปานกลาง" || b.text === "เสี่ยงระดับน้อย") isRisk = true;
        }

        if (isProblem) problemCount++;
        else if (isRisk) riskCount++;
        else normalCount++;
    });

    if (document.getElementById("report-card-total-val")) document.getElementById("report-card-total-val").innerText = totalCount;
    if (document.getElementById("report-card-normal-val")) document.getElementById("report-card-normal-val").innerText = normalCount;
    if (document.getElementById("report-card-risk-val")) document.getElementById("report-card-risk-val").innerText = riskCount;
    if (document.getElementById("report-card-problem-val")) document.getElementById("report-card-problem-val").innerText = problemCount;

    const tbody = document.getElementById("report-table-tbody");
    if (!tbody) return;

    // อัปเดตหัวตารางให้ตรงกับหมวดที่เลือกแบบ 100% (ไม่มีคอลัมน์คะแนน แสดงเฉพาะเกณฑ์ภาษาไทย)
    const thead = document.getElementById("report-table-thead");
    if (thead) {
        if (activeCat === "SDQ") {
            thead.innerHTML = `
                <tr style="font-size: 12px; color: #475569; font-weight: 700; white-space: nowrap;">
                    <th style="padding: 12px 10px; text-align: center;">ลำดับ</th>
                    <th style="padding: 12px 10px;">วันที่ประเมิน</th>
                    <th style="padding: 12px 10px;">รหัส นร.</th>
                    <th style="padding: 12px 10px;">ชื่อ - นามสกุล</th>
                    <th style="padding: 12px 10px;">ชั้น/ห้อง</th>
                    <th style="padding: 12px 10px; text-align: center; background: #fff1f2; color: #9f1239; border-top: 3px solid #f43f5e;">ผลรวม 4 ด้าน</th>
                    <th style="padding: 12px 10px; text-align: center; border-top: 3px solid #f43f5e; background: #fffbfa;">🧠 อารมณ์</th>
                    <th style="padding: 12px 10px; text-align: center; border-top: 3px solid #f43f5e; background: #fffbfa;">🥊 พฤติกรรม</th>
                    <th style="padding: 12px 10px; text-align: center; border-top: 3px solid #f43f5e; background: #fffbfa;">⚡ สมาธิสั้น</th>
                    <th style="padding: 12px 10px; text-align: center; border-top: 3px solid #f43f5e; background: #fffbfa; border-right: 2px solid #e2e8f0;">👥 เพื่อน</th>
                    <th style="padding: 12px 10px; text-align: center; background: #f0fdf4; color: #166534; border-top: 3px solid #10b981;">🤝 ด้านสัมพันธภาพ</th>
                    <th style="padding: 12px 10px; text-align: center;">ดูประวัติ</th>
                </tr>
            `;
        } else if (activeCat === "STRESS") {
            thead.innerHTML = `
                <tr style="font-size: 12px; color: #475569; font-weight: 700; white-space: nowrap;">
                    <th style="padding: 12px 14px; text-align: center;">ลำดับ</th>
                    <th style="padding: 12px 14px;">วันที่ประเมิน</th>
                    <th style="padding: 12px 14px;">รหัส นร.</th>
                    <th style="padding: 12px 14px;">ชื่อ - นามสกุล</th>
                    <th style="padding: 12px 14px;">ชั้น/ห้อง</th>
                    <th style="padding: 12px 14px; text-align: center;">ระดับความเครียด (ST-5)</th>
                    <th style="padding: 12px 14px; text-align: center;">ระดับภาวะซึมเศร้า</th>
                    <th style="padding: 12px 14px; text-align: center;">ดูประวัติ</th>
                </tr>
            `;
        } else if (activeCat === "SUICIDE") {
            thead.innerHTML = `
                <tr style="font-size: 12px; color: #475569; font-weight: 700; white-space: nowrap;">
                    <th style="padding: 12px 14px; text-align: center;">ลำดับ</th>
                    <th style="padding: 12px 14px;">วันที่ประเมิน</th>
                    <th style="padding: 12px 14px;">รหัส นร.</th>
                    <th style="padding: 12px 14px;">ชื่อ - นามสกุล</th>
                    <th style="padding: 12px 14px;">ชั้น/ห้อง</th>
                    <th style="padding: 12px 14px; text-align: center;">ระดับความเสี่ยงทำร้ายตนเอง</th>
                    <th style="padding: 12px 14px; text-align: center;">ดูประวัติ</th>
                </tr>
            `;
        }
    }

    // อัปเดตกล่องสรุปการวิเคราะห์สัดส่วนรายด้าน (Dynamic Domain Breakdown Card)
    const breakdownCard = document.getElementById("report-subscale-breakdown-card");
    const breakdownContainer = document.getElementById("report-subscale-container");
    const breakdownTitle = document.getElementById("report-subscale-title");
    const breakdownSubtitle = document.getElementById("report-subscale-subtitle");

    if (breakdownCard && breakdownContainer) {
        if (activeCat === "SDQ" && filtered.length > 0) {
            breakdownCard.style.display = "block";
            breakdownTitle.innerHTML = `<i class="fa-solid fa-chart-pie" style="color: #6366f1;"></i> การวิเคราะห์ SDQ แยก 5 ด้าน (4 ด้านปัญหา + 1 ด้านสัมพันธภาพ)`;
            const uniqueStudentCount = new Set(filtered.map(r => String(r.student_id))).size;
            breakdownSubtitle.innerText = `นักเรียน ${uniqueStudentCount} คน (${filtered.length} ครั้งการประเมิน)`;

            let statEm = { normal: 0, risk: 0, problem: 0 };
            let statCd = { normal: 0, risk: 0, problem: 0 };
            let statHy = { normal: 0, risk: 0, problem: 0 };
            let statPe = { normal: 0, risk: 0, problem: 0 };
            let statPro = { normal: 0, risk: 0, problem: 0 };

            filtered.forEach(r => {
                const subs = getRecordSdqSubscales(r);
                if (subs) {
                    const addStat = (obj, status) => {
                        const st = (status || 'NORMAL').toLowerCase();
                        if (st.includes('prob') || st.includes('ปัญหา')) obj.problem++;
                        else if (st.includes('risk') || st.includes('เสี่ยง')) obj.risk++;
                        else obj.normal++;
                    };
                    addStat(statEm, subs.emotional.status);
                    addStat(statCd, subs.conduct.status);
                    addStat(statHy, subs.hyperactivity.status);
                    addStat(statPe, subs.peer.status);
                    addStat(statPro, subs.prosocial.status);
                }
            });

            const renderMiniCard = (icon, title, stat, isProsocial = false) => `
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px;">
                    <div style="font-weight: 700; font-size: 12px; color: #1e293b; margin-bottom: 6px; display: flex; align-items: center; gap: 5px;">
                        <span>${icon}</span> <span>${title}</span>
                    </div>
                    <div style="display: flex; gap: 4px; font-size: 11px;">
                        <span style="flex: 1; background: #dcfce7; color: #166534; padding: 3px 2px; border-radius: 6px; text-align: center; font-weight: 700;" title="${isProsocial ? 'ปกติ (จุดแข็ง)' : 'ปกติ'}">
                            ${isProsocial ? 'จุดแข็ง' : 'ปกติ'} ${stat.normal || 0}
                        </span>
                        <span style="flex: 1; background: #fef3c7; color: #92400e; padding: 3px 2px; border-radius: 6px; text-align: center; font-weight: 700;" title="เสี่ยง">
                            เสี่ยง ${stat.risk || 0}
                        </span>
                        <span style="flex: 1; background: #fee2e2; color: #991b1b; padding: 3px 2px; border-radius: 6px; text-align: center; font-weight: 700;" title="มีปัญหา">
                            ปัญหา ${stat.problem || 0}
                        </span>
                    </div>
                </div>
            `;

            breakdownContainer.innerHTML = `
                ${renderMiniCard("🧠", "ด้านอารมณ์", statEm)}
                ${renderMiniCard("🥊", "ด้านความประพฤติ", statCd)}
                ${renderMiniCard("⚡", "ด้านสมาธิสั้น", statHy)}
                ${renderMiniCard("👥", "ด้านเพื่อน", statPe)}
                ${renderMiniCard("🤝", "ด้านสัมพันธภาพ", statPro, true)}
            `;
        } else if (activeCat === "STRESS" && filtered.length > 0) {
            breakdownCard.style.display = "block";
            breakdownTitle.innerHTML = `<i class="fa-solid fa-chart-pie" style="color: #6366f1;"></i> การวิเคราะห์จำแนกระดับความเครียด ST-5 และโรคซึมเศร้า`;
            const uniqueStudentCount = new Set(filtered.map(r => String(r.student_id))).size;
            breakdownSubtitle.innerText = `นักเรียน ${uniqueStudentCount} คน (${filtered.length} ครั้งการประเมิน)`;

            let stLow = 0, stMed = 0, stHigh = 0;
            let depNorm = 0, depMed = 0, depSev = 0;

            filtered.forEach(r => {
                const st = (r.st5_result || '').toLowerCase();
                if (st.includes('ปานกลาง')) stMed++;
                else if (st.includes('สูง') || st.includes('มาก')) stHigh++;
                else stLow++;

                const dep = (r.depression_result || '').toLowerCase();
                if (dep.includes('รุนแรง')) depSev++;
                else if (dep.includes('ปานกลาง')) depMed++;
                else depNorm++;
            });

            breakdownContainer.innerHTML = `
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px;">
                    <div style="font-weight: 700; font-size: 12px; color: #1e293b; margin-bottom: 6px;">⚡ ความเครียด ST-5</div>
                    <div style="display: flex; gap: 4px; font-size: 11px;">
                        <span style="flex: 1; background: #dcfce7; color: #166534; padding: 3px 2px; border-radius: 6px; text-align: center; font-weight: 700;">ปกติ ${stLow}</span>
                        <span style="flex: 1; background: #fef3c7; color: #92400e; padding: 3px 2px; border-radius: 6px; text-align: center; font-weight: 700;">ปานกลาง ${stMed}</span>
                        <span style="flex: 1; background: #fee2e2; color: #991b1b; padding: 3px 2px; border-radius: 6px; text-align: center; font-weight: 700;">สูง ${stHigh}</span>
                    </div>
                </div>
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px;">
                    <div style="font-weight: 700; font-size: 12px; color: #1e293b; margin-bottom: 6px;">🌧️ ภาวะซึมเศร้า</div>
                    <div style="display: flex; gap: 4px; font-size: 11px;">
                        <span style="flex: 1; background: #dcfce7; color: #166534; padding: 3px 2px; border-radius: 6px; text-align: center; font-weight: 700;">ปกติ ${depNorm}</span>
                        <span style="flex: 1; background: #fef3c7; color: #92400e; padding: 3px 2px; border-radius: 6px; text-align: center; font-weight: 700;">ปานกลาง ${depMed}</span>
                        <span style="flex: 1; background: #fee2e2; color: #991b1b; padding: 3px 2px; border-radius: 6px; text-align: center; font-weight: 700;">รุนแรง ${depSev}</span>
                    </div>
                </div>
            `;
        } else if (activeCat === "SUICIDE" && filtered.length > 0) {
            breakdownCard.style.display = "block";
            breakdownTitle.innerHTML = `<i class="fa-solid fa-chart-pie" style="color: #6366f1;"></i> การวิเคราะห์ความเสี่ยงต่อการทำร้ายตนเอง (8Q)`;
            const uniqueStudentCount = new Set(filtered.map(r => String(r.student_id))).size;
            breakdownSubtitle.innerText = `นักเรียน ${uniqueStudentCount} คน (${filtered.length} ครั้งการประเมิน)`;

            let rNone = 0, rLow = 0, rMed = 0, rSev = 0;
            filtered.forEach(r => {
                const b = getThaiMentalBadge("SUICIDE", r.risk_level || r.risk_title);
                if (b.text === "เสี่ยงระดับรุนแรง") rSev++;
                else if (b.text === "เสี่ยงระดับปานกลาง") rMed++;
                else if (b.text === "เสี่ยงระดับน้อย") rLow++;
                else rNone++;
            });

            breakdownContainer.innerHTML = `
                <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 12px; padding: 10px 12px; text-align: center;">
                    <span style="color: #166534; font-size: 11px; display: block;">ไม่มีความเสี่ยง</span>
                    <strong style="font-size: 16px; color: #15803d;">${rNone} คน</strong>
                </div>
                <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 12px; padding: 10px 12px; text-align: center;">
                    <span style="color: #92400e; font-size: 11px; display: block;">เสี่ยงระดับน้อย</span>
                    <strong style="font-size: 16px; color: #b45309;">${rLow} คน</strong>
                </div>
                <div style="background: #fff7ed; border: 1px solid #fed7aa; border-radius: 12px; padding: 10px 12px; text-align: center;">
                    <span style="color: #9a3412; font-size: 11px; display: block;">เสี่ยงระดับปานกลาง</span>
                    <strong style="font-size: 16px; color: #c2410c;">${rMed} คน</strong>
                </div>
                <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 12px; padding: 10px 12px; text-align: center;">
                    <span style="color: #991b1b; font-size: 11px; display: block;">เสี่ยงระดับรุนแรง (วิกฤต)</span>
                    <strong style="font-size: 16px; color: #b91c1c;">${rSev} คน</strong>
                </div>
            `;
        } else {
            breakdownCard.style.display = "none";
        }
    }

    if (filtered.length === 0) {
        let colSpanCount = 8;
        if (activeCat === "SDQ") colSpanCount = 12;
        else if (activeCat === "SUICIDE") colSpanCount = 7;

        tbody.innerHTML = `
            <tr>
                <td colspan="${colSpanCount}" style="text-align: center; padding: 30px; color: #94a3b8; font-size: 13px;">
                    ไม่พบข้อมูลการประเมิน
                </td>
            </tr>
        `;
        return;
    }

    let html = "";
    filtered.forEach((r, idx) => {
        const cleanGrade = (function() {
            const g = String(r.grade || '').trim();
            if (g.startsWith('ม.') || g.startsWith('ม')) return `${g}/${r.room}`;
            return `ม.${g}/${r.room}`;
        })();

        if (activeCat === "SDQ") {
            const bTotal = getThaiMentalBadge("SDQ", r.sdq_result || r.risk_level);
            const subs = getRecordSdqSubscales(r);

            const renderDomainBadge = (item) => {
                if (!item) return `<span style="color: #94a3b8; font-size: 11px;">-</span>`;
                const b = getThaiMentalBadge("SDQ", item.status);
                return `<span style="background: ${b.bg}; color: ${b.color}; border: 1px solid ${b.border}; padding: 3px 8px; border-radius: 8px; font-weight: 700; font-size: 11px; white-space: nowrap;">${b.text}</span>`;
            };

            const bEmHtml = renderDomainBadge(subs ? subs.emotional : null);
            const bCdHtml = renderDomainBadge(subs ? subs.conduct : null);
            const bHyHtml = renderDomainBadge(subs ? subs.hyperactivity : null);
            const bPeHtml = renderDomainBadge(subs ? subs.peer : null);
            const bPro = getThaiMentalBadge("PROSOCIAL", r.prosocial_result || (subs ? subs.prosocial.status : "NORMAL"));
            const bProHtml = `<span style="background: ${bPro.bg}; color: ${bPro.color}; border: 1px solid ${bPro.border}; padding: 3px 8px; border-radius: 8px; font-weight: 700; font-size: 11px; white-space: nowrap;">${bPro.text}</span>`;

            html += `
                <tr style="border-bottom: 1px solid #f1f5f9; font-size: 13px;">
                    <td style="padding: 11px 8px; text-align: center; color: #64748b;">${idx + 1}</td>
                    <td style="padding: 11px 8px; color: #64748b; white-space: nowrap;"><i class="fa-regular fa-calendar" style="margin-right: 4px;"></i> ${r.date || '-'}</td>
                    <td style="padding: 11px 8px; font-weight: 700; color: #3b82f6;">${r.student_id}</td>
                    <td style="padding: 11px 8px; font-weight: 600; color: #1e293b; white-space: nowrap;">${r.student_name}</td>
                    <td style="padding: 11px 8px; color: #64748b; white-space: nowrap;">${cleanGrade}</td>
                    <td style="padding: 11px 8px; text-align: center; background: #fff8f8;">
                        <span style="background: ${bTotal.bg}; color: ${bTotal.color}; border: 1px solid ${bTotal.border}; padding: 4px 10px; border-radius: 12px; font-weight: 700; font-size: 12px; white-space: nowrap;">${bTotal.text}</span>
                    </td>
                    <td style="padding: 11px 8px; text-align: center;">${bEmHtml}</td>
                    <td style="padding: 11px 8px; text-align: center;">${bCdHtml}</td>
                    <td style="padding: 11px 8px; text-align: center;">${bHyHtml}</td>
                    <td style="padding: 11px 8px; text-align: center; border-right: 2px solid #e2e8f0;">${bPeHtml}</td>
                    <td style="padding: 11px 8px; text-align: center; background: #f0fdf4;">${bProHtml}</td>
                    <td style="padding: 11px 8px; text-align: center;">
                        <button type="button" onclick="viewSingleReportDetail('${r.student_id}')" style="background: #eff6ff; border: 1px solid #bfdbfe; color: #2563eb; width: 30px; height: 30px; border-radius: 8px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: all 0.2s;" title="ดูประวัติการประเมินรายบุคคล">
                            <i class="fa-regular fa-eye"></i>
                        </button>
                    </td>
                </tr>
            `;
        } else if (activeCat === "STRESS") {
            const bSt = getThaiMentalBadge("STRESS", r.st5_result);
            const bDep = getThaiMentalBadge("DEPRESSION", r.depression_result);

            html += `
                <tr style="border-bottom: 1px solid #f1f5f9; font-size: 13px;">
                    <td style="padding: 12px 14px; text-align: center; color: #64748b;">${idx + 1}</td>
                    <td style="padding: 12px 14px; color: #64748b; white-space: nowrap;"><i class="fa-regular fa-calendar" style="margin-right: 4px;"></i> ${r.date || '-'}</td>
                    <td style="padding: 12px 14px; font-weight: 700; color: #3b82f6;">${r.student_id}</td>
                    <td style="padding: 12px 14px; font-weight: 600; color: #1e293b; white-space: nowrap;">${r.student_name}</td>
                    <td style="padding: 12px 14px; color: #64748b; white-space: nowrap;">${cleanGrade}</td>
                    <td style="padding: 12px 14px; text-align: center;">
                        <span style="background: ${bSt.bg}; color: ${bSt.color}; border: 1px solid ${bSt.border}; padding: 4px 10px; border-radius: 12px; font-weight: 700; font-size: 12px; white-space: nowrap;">${bSt.text}</span>
                    </td>
                    <td style="padding: 12px 14px; text-align: center;">
                        <span style="background: ${bDep.bg}; color: ${bDep.color}; border: 1px solid ${bDep.border}; padding: 4px 10px; border-radius: 12px; font-weight: 700; font-size: 12px; white-space: nowrap;">${bDep.text}</span>
                    </td>
                    <td style="padding: 12px 14px; text-align: center;">
                        <button type="button" onclick="viewSingleReportDetail('${r.student_id}')" style="background: #eff6ff; border: 1px solid #bfdbfe; color: #2563eb; width: 30px; height: 30px; border-radius: 8px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: all 0.2s;" title="ดูประวัติการประเมินรายบุคคล">
                            <i class="fa-regular fa-eye"></i>
                        </button>
                    </td>
                </tr>
            `;
        } else if (activeCat === "SUICIDE") {
            const bS = getThaiMentalBadge("SUICIDE", r.risk_level || r.risk_title);
            html += `
                <tr style="border-bottom: 1px solid #f1f5f9; font-size: 13px;">
                    <td style="padding: 12px 14px; text-align: center; color: #64748b;">${idx + 1}</td>
                    <td style="padding: 12px 14px; color: #64748b; white-space: nowrap;"><i class="fa-regular fa-calendar" style="margin-right: 4px;"></i> ${r.date || '-'}</td>
                    <td style="padding: 12px 14px; font-weight: 700; color: #3b82f6;">${r.student_id}</td>
                    <td style="padding: 12px 14px; font-weight: 600; color: #1e293b; white-space: nowrap;">${r.student_name}</td>
                    <td style="padding: 12px 14px; color: #64748b; white-space: nowrap;">${cleanGrade}</td>
                    <td style="padding: 12px 14px; text-align: center;">
                        <span style="background: ${bS.bg}; color: ${bS.color}; border: 1px solid ${bS.border}; padding: 4px 10px; border-radius: 12px; font-weight: 700; font-size: 12px; white-space: nowrap;">${bS.text}</span>
                    </td>
                    <td style="padding: 12px 14px; text-align: center;">
                        <button type="button" onclick="viewSingleReportDetail('${r.student_id}')" style="background: #eff6ff; border: 1px solid #bfdbfe; color: #2563eb; width: 30px; height: 30px; border-radius: 8px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: all 0.2s;" title="ดูประวัติการประเมินรายบุคคล">
                            <i class="fa-regular fa-eye"></i>
                        </button>
                    </td>
                </tr>
            `;
        }
    });

    tbody.innerHTML = html;
};

window.viewSingleReportDetail = async function(studentId) {
    await selectMentalStudent(studentId);
    await openStudentHistoryModal();
};

// =========================================================================
// Quick Search & Certificate
// =========================================================================
window.openQuickStudentSearch = function() {
    const query = prompt("🔍 ค้นหาข้อมูลนักเรียน (พิมพ์ชื่อ, นามสกุล หรือ รหัสนักเรียน):");
    if (query && query.trim()) {
        getStudentsSafe().then(stdList => {
            const cleanQ = query.trim().toLowerCase();
            const found = stdList.filter(s => 
                (s.fullName && s.fullName.toLowerCase().includes(cleanQ)) ||
                (s.studentId && String(s.studentId).includes(cleanQ))
            );
            if (found.length === 0) {
                alert(`ไม่พบข้อมูลนักเรียนที่ตรงกับ "${query}"`);
            } else if (found.length === 1) {
                const s = found[0];
                selectMentalStudent(s.studentId);
                if (typeof switchMainTab === 'function') {
                    switchMainTab('eval');
                }
                if (typeof showToast === 'function') showToast(`เปิดข้อมูลของ ${s.fullName}`);
            } else {
                let msg = `พบข้อมูลนักเรียน ${found.length} คน:\n\n`;
                found.slice(0, 10).forEach((s, i) => {
                    const gDisp = String(s.grade || '').trim().startsWith('ม.') ? String(s.grade).trim() : `ม.${s.grade}`;
                    msg += `${i+1}. ${s.fullName} (${gDisp}/${s.room} รหัส ${s.studentId})\n`;
                });
                msg += `\nกรุณาพิมพ์รหัสนักเรียนที่ต้องการค้นหาอีกครั้ง`;
                alert(msg);
            }
        });
    }
};

window.openCertificateGenerator = function() {
    if (typeof showToast === 'function') {
        showToast("เปิดระบบเกียรติบัตรและรางวัลนักเรียน", "info");
    }
    if (typeof switchMainTab === 'function') {
        switchMainTab('report');
    }
};

// =========================================================================
// Mental Health Report Access Control (PIN Authentication Gate)
// =========================================================================
window.mentalPinDigits = "";

// ล้างค่าตกค้างใน localStorage เก่า เพื่อป้องกันการจำสิทธิ์หลอกโดยไม่ได้ล็อกอิน
try {
    localStorage.removeItem("sbwk_mental_report_auth");
    localStorage.removeItem("sbwk_mental_report_teacher");
    const rawLegacy = localStorage.getItem("sbwk_user_session");
    if (rawLegacy) {
        const parsedL = JSON.parse(rawLegacy);
        if (parsedL && (parsedL.name === "ครูผู้ประเมิน" || !parsedL.name || parsedL.name === "ผู้ใช้งาน")) {
            localStorage.removeItem("sbwk_user_session");
        }
    }
} catch (e) {}

// ดึงข้อมูลผู้ใช้ปัจจุบัน (เชื่อมโยงกับระบบกลาง SBWK_SESSION เพื่อ SSO 100%)
window.getMentalLoggedInUser = function() {
    if (typeof window.SBWK_SESSION !== "undefined" && window.SBWK_SESSION) {
        const u = window.SBWK_SESSION.getUser();
        if (u && u.name && u.name !== "ครูผู้ประเมิน" && u.name !== "ผู้ใช้งาน") {
            window.loggedInUser = u;
            return u;
        }
    }
    return null;
};

window.isMentalReportAuthorized = function() {
    // ยืนยันสิทธิ์จากระบบกลาง SBWK_SESSION เพียงแห่งเดียว (Single Source of Truth)
    if (typeof window.SBWK_SESSION !== "undefined" && window.SBWK_SESSION) {
        const u = window.SBWK_SESSION.getUser();
        if (u && u.name && u.name !== "ครูผู้ประเมิน" && u.name !== "ผู้ใช้งาน") {
            window.loggedInUser = u;
            window.mentalReportUnlocked = true;
            return true;
        }
    }

    // ถ้าไม่มีเซสชันใน SBWK_SESSION แสดงว่าออกจากระบบแล้ว หรือยังไม่ได้ล็อกอิน
    window.mentalReportUnlocked = false;
    window.loggedInUser = null;
    sessionStorage.removeItem("sbwk_mental_report_auth");
    sessionStorage.removeItem("sbwk_mental_report_teacher");
    return false;
};

window.mentalReportUnlocked = window.isMentalReportAuthorized();

// ซิงค์สถานะความปลอดภัยกับระบบหลักแบบเรียลไทม์ (เมื่อออกจากระบบจากหน้าแรก)
window.syncMentalAuthWithSystem = function() {
    const isAuthed = isMentalReportAuthorized();
    if (typeof updateTeacherBadgeUI === 'function') {
        updateTeacherBadgeUI();
    }

    if (!isAuthed) {
        // ถ้าหน้ารายงานกำลังเปิดอยู่ ให้ล็อคและเด้งกลับหน้าแบบประเมินทันที
        const secReport = document.getElementById('section-report-wrapper');
        if (secReport && secReport.style.display !== 'none') {
            if (typeof switchMainTab === 'function') {
                switchMainTab('eval');
            }
            if (typeof showToast === 'function') {
                showToast("ออกจากระบบแล้ว เนื่องจากมีการออกจากระบบจากหน้าหลัก", "info");
            }
        }
    }
};

// ดักจับการเปลี่ยนแปลงเซสชันข้ามแท็บและเหตุการณ์โฟกัสหน้าจอ
if (!window._sbwkStorageListenerBound) {
    window._sbwkStorageListenerBound = true;
    window.addEventListener('storage', (e) => {
        if (!e.key || e.key === 'sbwk_user_session' || e.key === 'sbwk_session_logout_sync' || e.key === 'sbwk_session_login_sync' || e.key === 'sbwk_mental_report_auth') {
            if (typeof syncMentalAuthWithSystem === 'function') {
                syncMentalAuthWithSystem();
            }
        }
    });

    window.addEventListener('focus', () => {
        if (typeof syncMentalAuthWithSystem === 'function') {
            syncMentalAuthWithSystem();
        }
    });

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && typeof syncMentalAuthWithSystem === 'function') {
            syncMentalAuthWithSystem();
        }
    });

    window.addEventListener('sbwk_session_change', () => {
        if (typeof syncMentalAuthWithSystem === 'function') {
            syncMentalAuthWithSystem();
        }
    });
}

window.updateTeacherBadgeUI = function() {
    const isAuthed = isMentalReportAuthorized();
    const u = isAuthed ? getMentalLoggedInUser() : null;
    const name = u ? u.name : null;

    // ป้ายในหน้ารายงาน
    const teacherBadge = document.getElementById("report-teacher-badge");
    const teacherName = document.getElementById("report-teacher-name");
    if (teacherBadge && teacherName) {
        if (isAuthed && name) {
            teacherName.innerText = name;
            teacherBadge.style.display = "inline-flex";
        } else {
            teacherBadge.style.display = "none";
        }
    }

    // ป้ายในแถบ Navbar ด้านบน
    const navBadge = document.getElementById("nav-user-badge");
    const navName = document.getElementById("nav-user-name");
    if (navBadge && navName) {
        if (isAuthed && name) {
            navName.innerText = name;
            navBadge.style.display = "inline-flex";
        } else {
            navBadge.style.display = "none";
        }
    }
};

window.openMentalPinModal = function() {
    window.mentalPinDigits = "";
    updateMentalPinDots();
    const errorEl = document.getElementById("mental-pin-error-message");
    if (errorEl) errorEl.innerText = "";
    const box = document.getElementById("mental-pin-box");
    if (box) box.classList.remove("pin-shake");
    
    const modal = document.getElementById("modal-mental-pin");
    if (modal) {
        modal.style.display = "flex";
        modal.classList.add("active");
    }
    window.removeEventListener("keydown", onMentalPinKeyDown);
    window.addEventListener("keydown", onMentalPinKeyDown);
};

window.closeMentalPinModal = function() {
    window.mentalPinDigits = "";
    updateMentalPinDots();
    const modal = document.getElementById("modal-mental-pin");
    if (modal) {
        modal.style.display = "none";
        modal.classList.remove("active");
    }
    window.removeEventListener("keydown", onMentalPinKeyDown);
};

function onMentalPinKeyDown(e) {
    const modal = document.getElementById("modal-mental-pin");
    if (!modal || (modal.style.display !== "flex" && !modal.classList.contains("active"))) return;

    if (e.key >= "0" && e.key <= "9") {
        e.preventDefault();
        handleMentalKeypadPress(e.key);
    } else if (e.key === "Backspace") {
        e.preventDefault();
        handleMentalKeypadPress("clear");
    } else if (e.key === "Escape") {
        e.preventDefault();
        closeMentalPinModal();
    }
}

window.handleMentalKeypadPress = function(key) {
    const errorEl = document.getElementById("mental-pin-error-message");
    if (errorEl) errorEl.innerText = "";

    if (key === "cancel") {
        closeMentalPinModal();
        return;
    }

    if (key === "clear") {
        if (window.mentalPinDigits.length > 0) {
            window.mentalPinDigits = window.mentalPinDigits.slice(0, -1);
            updateMentalPinDots();
        }
        return;
    }

    if (window.mentalPinDigits.length < 4) {
        window.mentalPinDigits += key;
        updateMentalPinDots();
    }

    if (window.mentalPinDigits.length === 4) {
        verifyMentalPinAndProceed();
    }
};

window.updateMentalPinDots = function() {
    for (let i = 0; i < 4; i++) {
        const dot = document.getElementById(`m-pin-dot-${i}`);
        if (dot) {
            if (i < window.mentalPinDigits.length) {
                dot.classList.add("active");
            } else {
                dot.classList.remove("active");
            }
        }
    }
};

window.verifyMentalPinAndProceed = async function() {
    const errorEl = document.getElementById("mental-pin-error-message");
    const box = document.getElementById("mental-pin-box");
    if (errorEl) errorEl.innerText = "กำลังตรวจสอบรหัส PIN...";

    try {
        const pinToCheck = window.mentalPinDigits;
        const res = await checkMentalTeacherPin(pinToCheck);
        if (res.valid) {
            const teacherUser = res.user || { name: "คุณครูผู้สอน", role: "TEACHER", pin: pinToCheck };
            window.loggedInUser = teacherUser;
            window.mentalReportUnlocked = true;
            // ซิงค์เข้า SBWK_SESSION กลาง เพื่อให้หน้าแรก (index.html) และทุกหน้าล็อกอินตามทันที
            if (typeof window.SBWK_SESSION !== "undefined" && window.SBWK_SESSION) {
                window.SBWK_SESSION.setUser(teacherUser);
            }
            closeMentalPinModal();
            if (typeof showToast === "function") {
                const name = teacherUser.name || "คุณครู";
                showToast(`เข้าสู่ระบบสำเร็จ: คุณครู ${name}`, "success");
            }
            updateTeacherBadgeUI();
            if (typeof switchMainTab === "function") {
                switchMainTab("report", true);
            }
        } else {
            if (box) {
                box.classList.remove("pin-shake");
                void box.offsetWidth;
                box.classList.add("pin-shake");
            }
            if (errorEl) errorEl.innerText = "รหัส PIN ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง";
            window.mentalPinDigits = "";
            updateMentalPinDots();
        }
    } catch (err) {
        console.error("PIN verification error:", err);
        if (errorEl) errorEl.innerText = "เกิดข้อผิดพลาดในการตรวจสอบรหัส";
        window.mentalPinDigits = "";
        updateMentalPinDots();
    }
};

window.checkMentalTeacherPin = async function(pin) {
    const p = String(pin).trim();

    // 1. ตรวจสอบจากรายชื่อครูในตาราง usr ใน Supabase หรือ window.users ก่อนเสมอ
    if (typeof window.users !== "undefined" && Array.isArray(window.users) && window.users.length > 0) {
        const matched = window.users.find(u => String(u.pin || "").trim() === p);
        if (matched) return { valid: true, user: matched };
    }

    if (typeof window.getUsersSafe === "function") {
        try {
            const list = await window.getUsersSafe();
            if (Array.isArray(list) && list.length > 0) {
                const matched = list.find(u => String(u.pin || "").trim() === p);
                if (matched) return { valid: true, user: matched };
            }
        } catch (e) {
            console.warn("getUsersSafe check error:", e);
        }
    }

    let hasUsersInDb = (typeof window.users !== "undefined" && Array.isArray(window.users) && window.users.length > 0);
    const db = (typeof getSupabaseSafe === "function") ? getSupabaseSafe() : (typeof getSupabase === "function" ? getSupabase() : null);
    if (db) {
        try {
            let { data, error } = await db.from("usr").select("*");
            if (error || !data || data.length === 0) {
                const fallback = await db.from("users").select("*");
                data = fallback.data;
            }
            if (data && Array.isArray(data) && data.length > 0) {
                hasUsersInDb = true;
                window.users = data;
                const matched = data.find(u => String(u.pin || "").trim() === p);
                if (matched) return { valid: true, user: matched };
            }
        } catch (err) {
            console.warn("Supabase usr check error:", err);
        }
    }

    // 2. อนุญาตให้ใช้รหัส 9999 เฉพาะกรณีที่ฐานข้อมูลยังไม่มีรายชื่อครูในตาราง usr เท่านั้น
    if (!hasUsersInDb && p === "9999") {
        return {
            valid: true,
            user: { name: "ผู้ดูแลระบบ (Setup)", role: "ADMIN", pin: p }
        };
    }

    return { valid: false };
};

window.lockMentalReport = function() {
    window.mentalReportUnlocked = false;
    window.loggedInUser = null;
    if (typeof window.SBWK_SESSION !== "undefined" && window.SBWK_SESSION) {
        window.SBWK_SESSION.clearUser();
    }
    localStorage.removeItem("sbwk_mental_report_auth");
    localStorage.removeItem("sbwk_mental_report_teacher");
    localStorage.removeItem("sbwk_user_session");
    sessionStorage.removeItem("sbwk_mental_report_auth");
    sessionStorage.removeItem("sbwk_mental_report_teacher");
    sessionStorage.removeItem("sbwk_user_session");
    sessionStorage.removeItem("sbwk_admin_auth");
    sessionStorage.removeItem("sbwk_admin_user");
    sessionStorage.removeItem("sbwk_academic_auth");
    if (typeof updateTeacherBadgeUI === "function") {
        updateTeacherBadgeUI();
    }
    if (typeof switchMainTab === "function") {
        switchMainTab("eval");
    }
    if (typeof showToast === "function") {
        showToast("ออกจากระบบรายงานเรียบร้อยแล้ว", "info");
    }
};

// ตรวจสอบและดึงสถานะเข้าสู่ระบบเดิมขึ้นมาทันทีเมื่อโหลดหน้า (ถ้าล็อกอินจริงมาจากหน้าแรก)
if (window.isMentalReportAuthorized()) {
    window.mentalReportUnlocked = true;
    setTimeout(() => {
        if (typeof updateTeacherBadgeUI === 'function') updateTeacherBadgeUI();
    }, 100);
} else {
    window.mentalReportUnlocked = false;
}

// โหลดรายชื่อนักเรียนล่วงหน้าเข้าแคชหน่วยความจำทันที เพื่อให้พิมพ์ค้นหาได้รวดเร็วไม่หน่วง
setTimeout(() => {
    if (typeof getStudentsSafe === 'function') getStudentsSafe();
}, 150);

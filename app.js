/**
 * Frontend JavaScript - ระบบเช็คชื่อนักเรียนออนไลน์
 * เชื่อมต่อและทำงานผ่าน Supabase Cloud Database 100%
 */

function getIndexAppConfig() {
    if (typeof window !== "undefined") {
        if (window.GLOBAL_CONFIG) return window.GLOBAL_CONFIG;
        if (window.config) return window.config;
    }
    if (typeof GLOBAL_CONFIG !== "undefined") return GLOBAL_CONFIG;
    return {};
}

let config = {
    supabaseUrl: getIndexAppConfig().supabaseUrl || "https://lkpgexffxxyczxfevqkc.supabase.co",
    supabaseKey: getIndexAppConfig().supabaseKey || "eyJhbGciOiJIUzI1NiIsInJlZiI6ImxrcGdleGZmeHh5Y3p4ZmV2cWtjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc0NzA4ODgsImV4cCI6MjEwMzA0Njg4OH0.nZe6-3Hzw2ogcM_akBIK_w-JC9okXvp0r7GSjVj5YSM",
    schoolName: getIndexAppConfig().schoolName || "โรงเรียนซับบอนวิทยาคม",
    workGroup: getIndexAppConfig().workGroup || "กลุ่มงานบริหารทั่วไป",
    semester: getIndexAppConfig().semester || "ภาคเรียนที่ 1",
    academicYear: getIndexAppConfig().academicYear || "ปีการศึกษา 2569"
};

// Supabase Instance Getter (แชร์ instance เดียวกับ config.js ถ้ามี)
let _supabaseInstance = null;
function getSupabase() {
    loadConfig();
    if (typeof window !== "undefined" && window._supabaseInstance) {
        return window._supabaseInstance;
    }
    if (!_supabaseInstance && typeof window.supabase !== "undefined" && config.supabaseUrl && config.supabaseKey) {
        try {
            _supabaseInstance = window.supabase.createClient(config.supabaseUrl, config.supabaseKey);
            if (typeof window !== "undefined") window._supabaseInstance = _supabaseInstance;
        } catch (e) {
            console.warn("Could not create Supabase client:", e);
        }
    }
    return _supabaseInstance;
}

// สถานะการทำงานของระบบ (Global State)
let students = [];       // รายชื่อนักเรียนทั้งหมด
let rooms = [];          // ห้องเรียนทั้งหมดแยกเป็นกลุ่ม
let holidays = [];       // รายการวันหยุด
let users = [];          // รายชื่อครู
let usersDbLoaded = false; // ยืนยันว่าโหลดตาราง usr สำเร็จจริง (ป้องกัน bypass 9999 ตอนเน็ตล่ม)
let todayLogs = {};      // บันทึกเช็คชื่อของวันนี้แยกตามห้อง (ภาพรวม)
let todayLogsDetails = {}; // บันทึกเช็คชื่อของวันนี้แยกรายคนเพื่อใช้คงสถานะ: { studentId: status }
let loggedInUser = null; // ผู้ใช้งานที่เข้าสู่ระบบ
let loginPinDigits = ""; // รหัส PIN ที่กำลังกรอกในหน้าล็อกอิน
let currentView = "home";
let activeGradeFilter = "ALL";
let activeStatusFilter = "ALL"; // ALL, CHECKED, UNCHECKED
let activeStatsTab = "accumulated";
let currentCheckingDate = (function () {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})(); // วันที่กำลังดำเนินการเช็คชื่อเริ่มต้นเป็นวันปัจจุบัน
let activeDateSwitchSeq = 0;
let activeRoomLoadSeq = 0;
let isSavingAttendance = false;
let isVerifyingPin = false;
let isExportingSummary = false;
let allStatsData = null; // โหลดสถิติทั้งหมดมาเก็บไว้ในแรมครั้งเดียวตอนเริ่มต้น
let accumulatedStatsMap = {}; // สถิติสะสมสำเร็จรูปรายคนจากชีท Web_สถิติสะสม
let documentsData = []; // ประวัติเอกสารและลายเซ็น
let atRiskTeachersCache = {}; // ข้อมูลครูที่รับผิดชอบเอกสารและลายเซ็น
let exemptionsCache = {}; // ข้อมูลการผ่อนผันรายนักเรียน
let signaturePad = null; // ออบเจกต์ลายเซ็นอิเล็กทรอนิกส์

// ตัวแปรควบคุมการเช็คชื่อของห้องที่เลือก
let selectedRoom = null; // { grade, room }
let attendanceRecords = []; // [{ studentId, name, gender, status }]

// ตัวแปรควบคุมแป้นกดรหัส PIN
let pinDigits = "";
let pinCallback = null; // ฟังก์ชันที่จะรันเมื่อกรอก PIN ถูกต้อง
let pinRequiredRole = null; // บทบาทที่ต้องการ ("ADMIN" หรือ "STUDENT_AFFAIRS" หรือ "ANY")
let authenticatedAdminPin = null; // เก็บ PIN ของแอดมินชั่วคราวขณะเข้าเมนูจัดการ
// ตัวแปรบันทึกความประพฤติ
let misconductLogs = [];
let selectedMisconductStudent = null; // นักเรียนที่กำลังจะเพิ่มบันทึกความประพฤติ

function escapeHtml(text) {
    if (text === null || text === undefined) return '';
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function normalizeStudentId5(rawId) {
    const trimmed = String(rawId === null || rawId === undefined ? '' : rawId).trim();
    if (!trimmed) return '';
    if (/^\d{1,4}$/.test(trimmed)) {
        return trimmed.padStart(5, '0');
    }
    return trimmed;
}

function normalizeGradeLabel(rawGrade) {
    const trimmed = String(rawGrade === null || rawGrade === undefined ? '' : rawGrade).trim();
    if (!trimmed) return '';
    const cleaned = trimmed
        .replace(/^มัธยมศึกษาปีที่\s*/i, '')
        .replace(/^ม\.?\s*/, '')
        .trim();
    return cleaned ? ('ม.' + cleaned) : '';
}

function normalizeRoleUpper(role) {
    return String(role || '').trim().toUpperCase();
}

function isReasonTextStr(s) {
    if (!s) return false;
    const str = String(s).trim();
    const keywords = ["แจ้งว่า", "ลาออก", "ตื่นสาย", "ป่วย", "ลากิจ", "ฝนตก", "เนื่องจาก", "เพราะ", "ติดธุระ", "ย้าย", "ไม่มา", "ขาดเรียน", "รับรองแพทย์", "อุบัติเหตุ", "ไปต่างจังหวัด", "ธุระ"];
    return keywords.some(kw => str.includes(kw));
}

function getSafeImageSrc(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return trimmed;
    return '';
}

function isStudentExempted(studentId, targetDocOrType = 'ALL') {
    const normId = normalizeStudentId5(studentId);
    const ex = exemptionsCache && (exemptionsCache[normId] || exemptionsCache[studentId]);
    if (!ex) return false;
    if (!targetDocOrType || targetDocOrType === 'ALL') return true;
    const types = Array.isArray(ex.types) ? ex.types : [String(ex.type || 'ทั้งหมด')];
    if (types.includes('ทั้งหมด')) return true;
    if (targetDocOrType === 'ป.ค.8' || targetDocOrType === 'สาย') {
        return types.some(t => t === 'สาย' || t.includes('สาย') || t.includes('8'));
    }
    if (targetDocOrType === 'ป.ค.9' || targetDocOrType === 'ขาด') {
        return types.some(t => t === 'ขาด' || t.includes('ขาด') || t.includes('9'));
    }
    return true;
}

// โหลดการตั้งค่าเมื่อเริ่มต้น
function loadConfig() {
    const cfg = getIndexAppConfig();
    if (cfg.supabaseUrl) config.supabaseUrl = cfg.supabaseUrl;
    if (cfg.supabaseKey) config.supabaseKey = cfg.supabaseKey;
    if (cfg.schoolName) config.schoolName = cfg.schoolName;
    if (cfg.workGroup) config.workGroup = cfg.workGroup;
    if (cfg.semester) config.semester = cfg.semester;
    if (cfg.academicYear) config.academicYear = cfg.academicYear;
}

/**
 * อัปเดตข้อมูลของโรงเรียนในหน้าจอ UI ตามไฟล์ config.js
 */
function applyMetadataToUI() {
    loadConfig();
    const elSchoolName = document.getElementById("sidebar-school-name");
    const elWorkGroup = document.getElementById("sidebar-work-group");
    const elPreviewSchool = document.getElementById("preview-school-name");
    const elPreviewSem = document.getElementById("preview-semester");
    const elPreviewYear = document.getElementById("preview-academic-year");
    const elHeaderSchool = document.getElementById("header-school-name");
    
    if (elSchoolName) elSchoolName.innerText = config.schoolName;
    if (elWorkGroup) elWorkGroup.innerText = config.workGroup;
    if (elPreviewSchool) elPreviewSchool.innerText = config.schoolName;
    if (elPreviewSem) elPreviewSem.innerText = config.semester;
    if (elPreviewYear) elPreviewYear.innerText = config.academicYear;
    if (elHeaderSchool) elHeaderSchool.innerText = config.schoolName;
    
    // ตั้งค่า Document Title ของหน้าเว็บ
    document.title = `${config.schoolName} - ระบบเช็คชื่อนักเรียนออนไลน์`;
}

// ดึงวันที่ปัจจุบัน YYYY-MM-DD (รองรับส่ง dateObj เข้ามาเหมือน config.js)
function getLocalDateString(dateObj = new Date()) {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    const year = d.getFullYear();
    const month = ("0" + (d.getMonth() + 1)).slice(-2);
    const day = ("0" + d.getDate()).slice(-2);
    return `${year}-${month}-${day}`;
}

/**
 * แปลงรูปแบบวันที่ YYYY-MM-DD เป็นรูปแบบภาษาไทยที่เป็นมิตร เช่น "6 ก.ค. 2569"
 */
function formatThaiFriendlyDate(dateStr) {
    if (!dateStr) return "";
    const parts = String(dateStr).trim().split("-");
    if (parts.length !== 3) return String(dateStr);
    const day = parseInt(parts[2], 10);
    const monthIndex = parseInt(parts[1], 10) - 1;
    const rawYear = parseInt(parts[0], 10);
    if (isNaN(day) || isNaN(monthIndex) || isNaN(rawYear)) return String(dateStr);
    const year = rawYear > 2400 ? rawYear : rawYear + 543;
    
    const thaiMonths = [
        "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
        "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
    ];
    
    const monthName = thaiMonths[monthIndex] || parts[1];
    return `${day} ${monthName} ${year}`;
}

// แสดงข้อความแจ้งเตือน Toast
function showToast(message, type = "success") {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const toast = document.createElement("div");
    const normType = (type === "warn" || type === "warning") ? "warning" : (type === "info" ? "info" : (type === "error" ? "error" : "success"));
    toast.className = `toast ${normType}`;
    let icon = "fa-circle-check";
    if (normType === "error") icon = "fa-circle-exclamation";
    else if (normType === "warning") icon = "fa-triangle-exclamation";
    else if (normType === "info") icon = "fa-circle-info";
    toast.innerHTML = `
        <i class="fa-solid ${icon}"></i>
        <span>${escapeHtml(message)}</span>
    `;
    container.appendChild(toast);
    
    // หายไปใน 4 วินาที
    setTimeout(() => {
        toast.style.animation = "slideIn 0.3s ease-out reverse";
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

// แสดง/ซ่อน Loader (มีเอฟเฟกต์เบลอกึ่งโปร่งใส ป้องกันจอกระพริบ)
function setLoader(show) {
    const loader = document.getElementById("app-loading");
    if (!loader) return;
    if (show) {
        loader.classList.remove("hidden");
    } else {
        loader.classList.add("hidden");
    }
}

/**
 * ฟังก์ชันประมวลผลข้อมูลแยกเพศ คำนำหน้า และชื่อ-นามสกุล ของนักเรียน
 */
function processStudentData(student) {
    let fullName = student.fullName || "";
    let prefix = student.prefix || "";
    let firstName = student.firstName || "";
    let lastName = student.lastName || "";
    let gender = student.gender ? String(student.gender) : "";
    
    fullName = fullName.replace(/\s+/g, ' ').trim();
    
    const prefixes = [
        { p: "เด็กหญิง", g: "2" },
        { p: "เด็กชาย", g: "1" },
        { p: "นางสาว", g: "2" },
        { p: "น.ส.", g: "2" },
        { p: "ด.ญ.", g: "2" },
        { p: "ด.ญ ", g: "2" },
        { p: "ด.ช.", g: "1" },
        { p: "ด.ช ", g: "1" },
        { p: "นาย", g: "1" },
        { p: "นาง", g: "2" }
    ];
    
    for (let item of prefixes) {
        if (fullName.startsWith(item.p)) {
            prefix = item.p.trim();
            gender = item.g;
            let rest = fullName.substring(item.p.length).trim();
            let nameParts = rest.split(' ');
            firstName = nameParts[0] || "";
            lastName = nameParts.slice(1).join(' ') || "";
            break;
        }
    }
    
    if (!prefix) {
        let nameParts = fullName.split(' ');
        firstName = nameParts[0] || "";
        lastName = nameParts.slice(1).join(' ') || "";
        if (!gender) gender = "1";
    }
    
    student.gender = gender;
    student.prefix = prefix;
    student.firstName = firstName;
    student.lastName = lastName;
    student.fullName = fullName;
    return student;
}

/**
 * แปลงอักษรย่อสถานะเช็คชื่อเป็นคำเต็มสำหรับการประมวลผลบนหน้าจอ
 */
function translateAbbreviationToStatus(abbr) {
    if (!abbr) return "มา";
    const clean = String(abbr).trim();
    const map = {
        "ม": "มา", "ล": "ลา", "ข": "ขาด", "ส": "สาย", "ด": "โดด",
        "มา": "มา", "ลา": "ลา", "ขาด": "ขาด", "สาย": "สาย", "โดด": "โดด"
    };
    return map[clean] || "มา";
}

/**
 * แปลงคำเต็มของสถานะเช็คชื่อเป็นอักษรย่อ เพื่อจัดเก็บลงฐานข้อมูลอย่างกระชับ
 */
function translateStatusToAbbreviation(st) {
    if (!st) return "ม";
    const clean = String(st).trim();
    const map = {
        "มา": "ม", "ลา": "ล", "ขาด": "ข", "สาย": "ส", "โดด": "ด",
        "ม": "ม", "ล": "ล", "ข": "ข", "ส": "ส", "ด": "ด"
    };
    return map[clean] || "ม";
}

// Dynamic Script Loader (Lazy Loading Heavy Libraries)
const loadedScripts = {};
function loadScriptAsync(src) {
    if (loadedScripts[src]) return loadedScripts[src];
    loadedScripts[src] = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = src;
        script.onload = () => resolve(true);
        script.onerror = () => {
            delete loadedScripts[src];
            reject(new Error(`Failed to load script: ${src}`));
        };
        document.head.appendChild(script);
    });
    return loadedScripts[src];
}

async function ensureApexChartsLoaded() {
    if (typeof ApexCharts !== "undefined") return true;
    try {
        await loadScriptAsync("https://cdn.jsdelivr.net/npm/apexcharts");
        return true;
    } catch (err) {
        console.warn("Failed to load ApexCharts lazily:", err);
        return false;
    }
}

async function ensurePdfLibrariesLoaded() {
    if (typeof html2canvas !== "undefined" && typeof jspdf !== "undefined") return true;
    try {
        await Promise.all([
            loadScriptAsync("https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"),
            loadScriptAsync("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js")
        ]);
        return true;
    } catch (err) {
        console.warn("Failed to load PDF libraries lazily:", err);
        return false;
    }
}

function applyTrackingAndExemptionCaches(pk8Rows, pk9Rows, exmRows) {
    const combinedTrackingRows = [
        ...(pk8Rows || []).map(r => ({ ...r, doc_type: 'ป.ค.8' })),
        ...(pk9Rows || []).map(r => ({ ...r, doc_type: 'ป.ค.9' }))
    ];
    atRiskTeachersCache = {};
    documentsData = combinedTrackingRows.map(t => ({
        studentId: normalizeStudentId5(t.student_id),
        documentType: `${t.doc_type}_ครั้งที่${t.notice_count}`,
        signatureBase64: t.parent_sign || ''
    }));

    combinedTrackingRows.forEach(t => {
        const hrTeacher = (typeof users !== 'undefined' && users) ? users.find(u => u.code === t.hr_name || u.name === t.hr_name) : null;
        const saTeacher = (typeof users !== 'undefined' && users) ? users.find(u => u.code === t.sa_name || u.name === t.sa_name) : null;
        const sId = normalizeStudentId5(t.student_id);
        const dType = String(t.doc_type || '').trim();
        const nCount = parseInt(t.notice_count, 10) || 1;
        const cacheItem = {
            studentId: sId,
            docType: dType,
            noticeCount: nCount,
            hr: hrTeacher ? hrTeacher.name : (t.hr_name || ''),
            sa: saTeacher ? saTeacher.name : (t.sa_name || ''),
            parentName: t.parent_name || '',
            docDate: t.doc_date || '',
            reason: t.reason || '',
            hrSign: t.hr_sign || '',
            saSign: t.sa_sign || '',
            parentSign: t.parent_sign || '',
            signatureBase64: t.parent_sign || ''
        };
        atRiskTeachersCache[`${sId}|${dType}|ครั้งที่${nCount}`] = cacheItem;
        atRiskTeachersCache[`${sId}|${dType}|${nCount}`] = cacheItem;
        atRiskTeachersCache[`${sId}|${dType}_ครั้งที่${nCount}`] = cacheItem;
    });

    exemptionsCache = {};
    (exmRows || []).forEach(e => {
        const normId = normalizeStudentId5(e.student_id);
        if (!normId) return;
        const st = (typeof students !== 'undefined' && students)
            ? students.find(s => normalizeStudentId5(s.studentId) === normId)
            : null;
        const rowType = String(e.type || 'ทั้งหมด').trim() || 'ทั้งหมด';
        const rowReason = String(e.reason || '').trim();
        const rowDate = e.created_at || e.updated_at || e.date || '';
        const prev = exemptionsCache[normId];
        if (!prev) {
            exemptionsCache[normId] = {
                studentId: normId,
                studentName: st ? st.fullName : normId,
                fullName: st ? st.fullName : normId,
                gradeRoom: st ? `${st.grade}/${st.room}` : '-',
                type: rowType,
                types: [rowType],
                reason: rowReason,
                date: rowDate
            };
        } else {
            if (!prev.types.includes(rowType)) prev.types.push(rowType);
            prev.type = prev.types.includes('ทั้งหมด') ? 'ทั้งหมด' : prev.types.join(', ');
            if (rowReason && (!prev.reason || !prev.reason.includes(rowReason))) {
                prev.reason = prev.reason ? `${prev.reason} | ${rowReason}` : rowReason;
            }
            if (!prev.date && rowDate) prev.date = rowDate;
        }
    });
}

/**
 * ประมวลผลสถานะเช็คชื่อประจำวันแบบ Sparse (room_checks + att)
 */
function populateTodayAttendance(roomChecksList, attendanceList) {
    todayLogs = {};
    todayLogsDetails = {};
    const checkedRooms = new Set();

    // 1. ระบุห้องที่ได้รับการเช็คชื่อแล้วจาก room_checks
    (roomChecksList || []).forEach(rc => {
        const normGrade = normalizeGradeLabel(rc.grade);
        const normRoom = String(rc.room || '').trim();
        if (!normGrade || !normRoom) return;
        const rKey = `${normGrade}/${normRoom}`;
        checkedRooms.add(rKey);
        todayLogs[rKey] = { Present: 0, Leave: 0, Absent: 0, Late: 0, Cut: 0, Total: 0, checkedBy: rc.checked_by || '' };
    });

    // 2. เตรียม Set ของนักเรียนที่ยังศึกษาอยู่ต่อห้อง เพื่อกันข้อมูลเด็กที่ย้ายออกแล้วทำยอดเพี้ยน
    const activeByRoom = {};
    (typeof students !== 'undefined' && students ? students : []).forEach(s => {
        if (String(s.status || '').trim() === 'ออก' || Number(s.no) === 99) return;
        const rKey = `${s.grade}/${s.room}`;
        if (!activeByRoom[rKey]) activeByRoom[rKey] = new Set();
        activeByRoom[rKey].add(normalizeStudentId5(s.studentId));
    });

    // 3. นำข้อมูล ข ล ส ด (รวมถึง ม กรณีประวัติเดิม) จากตาราง att มานับ
    const nonPresentIdsByRoom = {};
    (attendanceList || []).forEach(r => {
        const normGrade = normalizeGradeLabel(r.grade);
        const normRoom = String(r.room || '').trim();
        const sId = normalizeStudentId5(r.student_id);
        if (!normGrade || !normRoom || !sId) return;
        const roomKey = `${normGrade}/${normRoom}`;
        if (!todayLogs[roomKey]) {
            todayLogs[roomKey] = { Present: 0, Leave: 0, Absent: 0, Late: 0, Cut: 0, Total: 0 };
            checkedRooms.add(roomKey);
        }
        const st = translateAbbreviationToStatus(r.status);
        todayLogsDetails[sId] = st;

        const roomSet = activeByRoom[roomKey];
        if (roomSet && roomSet.size > 0 && !roomSet.has(sId)) return;

        if (st === 'ลา') todayLogs[roomKey].Leave++;
        else if (st === 'ขาด') todayLogs[roomKey].Absent++;
        else if (st === 'สาย') todayLogs[roomKey].Late++;
        else if (st === 'โดด') todayLogs[roomKey].Cut++;
        else if (st === 'มา') todayLogs[roomKey].Present++;

        if (st !== 'มา') {
            if (!nonPresentIdsByRoom[roomKey]) nonPresentIdsByRoom[roomKey] = new Set();
            nonPresentIdsByRoom[roomKey].add(sId);
        }
    });

    // 4. สำหรับทุกห้องที่ถูกเช็คแล้ว คำนวณยอด "มา" (Present) อัตโนมัติ: จำนวนเด็กทั้งหมด - ยอดที่ไม่มาจริง
    checkedRooms.forEach(roomKey => {
        const parts = roomKey.split('/');
        const g = parts[0];
        const rm = parts[1];
        const roomStudents = (typeof students !== 'undefined' && students)
            ? students.filter(s => s.grade === g && s.room === rm && String(s.status || '').trim() !== 'ออก' && Number(s.no) !== 99)
            : [];
        const totalInRoom = roomStudents.length;

        const nonPresentCount = nonPresentIdsByRoom[roomKey]
            ? nonPresentIdsByRoom[roomKey].size
            : ((todayLogs[roomKey].Leave || 0) + (todayLogs[roomKey].Absent || 0) +
               (todayLogs[roomKey].Late || 0) + (todayLogs[roomKey].Cut || 0));

        if (totalInRoom > 0) {
            todayLogs[roomKey].Present = Math.max(0, totalInRoom - nonPresentCount);
        }
        todayLogs[roomKey].Total = totalInRoom;

        // เติมสถานะ "มา" ให้เด็กในห้องนี้ที่ไม่มีบันทึก ข ล ส ด
        roomStudents.forEach(s => {
            if (!todayLogsDetails[s.studentId]) {
                todayLogsDetails[s.studentId] = 'มา';
            }
        });
    });
}

/**
 * 1. โหลดข้อมูลเริ่มต้นทั้งหมดจาก Supabase Real-time Database
 */
async function loadInitialData() {
    setLoader(true);
    const db = getSupabase();
    if (!db) {
        setLoader(false);
        showToast("ไม่พบการเชื่อมต่อฐานข้อมูล Supabase", "error");
        return;
    }
    
    try {
        const [
            stdRows,
            holidaysRes,
            usersRes,
            roomChecksRes,
            attendanceRes,
            pk8Rows,
            pk9Rows,
            exmRows
        ] = await Promise.all([
            fetchAllSupabaseRows(db, 'std', 'student_id, grade, room, no, full_name, status', ['grade', 'room', 'no', 'student_id']),
            db.from('hol').select('*').order('date'),
            db.from('usr').select('*').order('name'),
            db.from('room_checks').select('*').eq('date', currentCheckingDate),
            db.from('att').select('*').eq('date', currentCheckingDate),
            fetchAllSupabaseRows(db, 'pk8', '*', ['student_id', 'notice_count']),
            fetchAllSupabaseRows(db, 'pk9', '*', ['student_id', 'notice_count']),
            fetchAllSupabaseRows(db, 'exm', '*', ['student_id', 'type'])
        ]);

        if (holidaysRes.error) throw holidaysRes.error;
        if (usersRes.error) throw usersRes.error;
        if (roomChecksRes.error) throw roomChecksRes.error;
        if (attendanceRes.error) throw attendanceRes.error;
        
        // 1. Students (std) - โครงสร้างสรุปห้องเรียนสำหรับหน้าแรก (คัดกรองเฉพาะเด็กที่ยังศึกษาอยู่ ไม่รวมคนที่ 'ออก')
        const activeData = (stdRows || []).filter(r => String(r.status || '').trim() !== 'ออก' && Number(r.no) !== 99);
        students = activeData.map(r => ({
            studentId: normalizeStudentId5(r.student_id),
            grade: normalizeGradeLabel(r.grade),
            room: String(r.room || '').trim(),
            no: (r.no === 0 || r.no === '0') ? 0 : (parseInt(r.no, 10) || r.no),
            fullName: r.full_name || "",
            gender: '1',
            status: r.status
        }));
        window.isAllStudentsLoaded = true;
        const allRooms = [...new Set(students.map(s => `${s.grade}/${s.room}`))];
        window.roomStudentsCache = {};
        allRooms.forEach(rk => { window.roomStudentsCache[rk] = true; });
        
        // 2. Holidays (hol)
        holidays = (holidaysRes.data || []).map(h => ({ date: h.date, name: h.name }));
        
        // 3. Users (usr)
        usersDbLoaded = true;
        users = (usersRes.data || []).map((u, idx) => ({
            code: u.code || ('T' + String(idx + 1).padStart(3, '0')),
            name: u.name,
            pin: u.pin,
            role: normalizeRoleUpper(u.role) || 'TEACHER',
            hasPin: !!u.pin
        }));
        
        // 4. Today Attendance Logs (room_checks + att)
        populateTodayAttendance(roomChecksRes.data || [], attendanceRes.data || []);
        
        // 5 & 6. At Risk Tracking & Exemptions Caches
        applyTrackingAndExemptionCaches(pk8Rows, pk9Rows, exmRows);
        
        // 7. PK11 Records (แยกไปจัดการที่หน้า pk11.html แล้ว เพื่อเพิ่มความเร็วหน้าแรก)
        window.pk11Records = window.pk11Records || [];
        
        isDeferredDataLoaded = true;
        if (typeof populateTeacherDropdowns === 'function') populateTeacherDropdowns();
        
        updateHeaderDate();
        checkTodayHoliday();
        renderRooms();
        calculateOverallStats();
        
        // ตรวจสอบพารามิเตอร์ view จาก URL (เช่น index.html?view=stats) เพื่อเปิดแท็บที่ส่งต่อมาโดยตรง
        const viewParam = new URLSearchParams(window.location.search).get('view');
        if (viewParam === 'stats') {
            switchView('stats');
        } else if (viewParam) {
            switchView(viewParam);
        }
        
        // Background prefetch stats data
        setTimeout(() => {
            fetchStatsDataOnce(false).then(() => {
                if (students && students.length > 0 && allStatsData) {
                    isAtRiskDataLoaded = true;
                    if (typeof updateAtRiskNoticeInTab === 'function') updateAtRiskNoticeInTab();
                }
            }).catch(err => console.warn("Prefetch stats skipped:", err));
        }, 100);
    } catch (dbErr) {
        console.error("Supabase loadInitialData error:", dbErr);
        showToast("เกิดข้อผิดพลาดในการโหลดข้อมูลจากฐานข้อมูล", "error");
    } finally {
        setLoader(false);
    }
}

// ระบบแคชและดึงเฉพาะรายชื่อนักเรียนของห้องที่กดเข้ามา (On-Demand Student Loading)
window.roomStudentsCache = window.roomStudentsCache || {};
window.isAllStudentsLoaded = false;

async function ensureRoomStudentsLoaded(grade, room) {
    const normGrade = normalizeGradeLabel(grade);
    const normRoom = String(room || '').trim();
    const rawGradeNum = normGrade.replace(/^ม\.?\s*/, '');
    const roomKey = `${normGrade}/${normRoom}`;
    const existingWithNames = students.filter(s => s.grade === normGrade && s.room === normRoom && String(s.status || '').trim() !== 'ออก' && Number(s.no) !== 99 && s.fullName && s.fullName.trim().length > 0);
    if (window.roomStudentsCache[roomKey] && existingWithNames.length > 0) {
        return existingWithNames;
    }

    const db = getSupabase();
    if (!db) return existingWithNames;

    try {
        const gradeVariants = rawGradeNum ? [normGrade, rawGradeNum] : [normGrade];
        const { data, error } = await db.from('std')
            .select('*')
            .in('grade', gradeVariants)
            .eq('room', normRoom)
            .order('no');

        if (error) throw error;

        if (data) {
            const activeData = data.filter(r => String(r.status || '').trim() !== 'ออก' && Number(r.no) !== 99);
            const loadedList = activeData.map(r => {
                let s = {
                    studentId: normalizeStudentId5(r.student_id),
                    grade: normalizeGradeLabel(r.grade),
                    room: String(r.room || '').trim(),
                    no: (r.no === 0 || r.no === '0') ? 0 : (parseInt(r.no, 10) || r.no),
                    fullName: r.full_name || "",
                    gender: r.gender || '1',
                    status: r.status
                };
                return processStudentData(s);
            });

            // ลบเด็กของห้องนี้ที่ไม่อยู่ใน activeData หรือมีสถานะ 'ออก' ออกจากตัวแปร students
            const activeIds = new Set(loadedList.map(s => String(s.studentId)));
            students = students.filter(s => {
                if (s.grade === normGrade && s.room === normRoom) {
                    return activeIds.has(String(s.studentId));
                }
                return true;
            });

            // ผสานรายชื่อจริงเข้ากับตัวแปร students กลาง
            loadedList.forEach(s => {
                const idx = students.findIndex(x => String(x.studentId) === String(s.studentId));
                if (idx !== -1) {
                    students[idx] = Object.assign(students[idx], s);
                } else {
                    students.push(s);
                }
            });

            window.roomStudentsCache[roomKey] = true;
            return loadedList;
        }
    } catch (err) {
        console.error(`Error loading students for room ${roomKey}:`, err);
    }
    return existingWithNames;
}

// ฟังก์ชันดึงรายชื่อนักเรียนทั้งหมดเฉพาะเมื่อจำเป็น (เช่น หน้าสถิติรวม หรือ หน้าติดตามกลุ่มเสี่ยง)
async function loadAllStudentsIfNeeded() {
    if (window.isAllStudentsLoaded && students.some(s => s.fullName)) return students;
    const db = getSupabase();
    if (db) {
        try {
            const data = await fetchAllSupabaseRows(db, 'std', '*', ['grade', 'room', 'no', 'student_id']);
            if (data && data.length > 0) {
                const activeData = data.filter(r => String(r.status || '').trim() !== 'ออก' && Number(r.no) !== 99);
                students = activeData.map(r => {
                    let s = {
                        studentId: normalizeStudentId5(r.student_id),
                        grade: normalizeGradeLabel(r.grade),
                        room: String(r.room || '').trim(),
                        no: (r.no === 0 || r.no === '0') ? 0 : (parseInt(r.no, 10) || r.no),
                        fullName: r.full_name || "",
                        gender: r.gender || '1',
                        status: r.status
                    };
                    return processStudentData(s);
                });
                window.isAllStudentsLoaded = true;
                const allRooms = [...new Set(students.map(s => `${s.grade}/${s.room}`))];
                allRooms.forEach(rk => { window.roomStudentsCache[rk] = true; });
            }
        } catch (e) {
            console.warn("loadAllStudentsIfNeeded error:", e);
        }
    }
    return students;
}

let isDeferredDataLoaded = false;
let deferredDataPromise = null;
async function fetchDeferredDataOnce(forceFresh = false) {
    if (isDeferredDataLoaded && !forceFresh) return;
    if (deferredDataPromise && !forceFresh) return deferredDataPromise;
    const db = getSupabase();
    if (!db) return;

    deferredDataPromise = (async () => {
        try {
            const [pk8Rows, pk9Rows, exmRows] = await Promise.all([
                fetchAllSupabaseRows(db, 'pk8', '*', ['student_id', 'notice_count']),
                fetchAllSupabaseRows(db, 'pk9', '*', ['student_id', 'notice_count']),
                fetchAllSupabaseRows(db, 'exm', '*', ['student_id', 'type'])
            ]);
            applyTrackingAndExemptionCaches(pk8Rows, pk9Rows, exmRows);
            isDeferredDataLoaded = true;
            populateTeacherDropdowns();
        } catch (e) {
            console.warn("Supabase deferred data warning:", e);
            throw e;
        } finally {
            deferredDataPromise = null;
        }
    })();
    return deferredDataPromise;
}

async function fetchAllSupabaseRows(db, table, select = '*', orderCols = ['date'], secondaryOrderCol = null) {
    let allRows = [];
    let from = 0;
    const pageSize = 1000;
    const cols = Array.isArray(orderCols) ? orderCols.filter(Boolean) : [orderCols].filter(Boolean);
    if (secondaryOrderCol) cols.push(secondaryOrderCol);

    while (true) {
        let query = db.from(table).select(select).range(from, from + pageSize - 1);
        cols.forEach(col => {
            query = query.order(col, { ascending: true });
        });
        const { data, error } = await query;
        if (error) throw error;
        if (!data || data.length === 0) break;
        allRows.push(...data);
        if (data.length < pageSize) break;
        from += pageSize;
    }
    return allRows;
}

async function fetchStatsDataOnce(forceFresh = false) {
    if (allStatsData && allStatsData.dates && !forceFresh) return;
    const db = getSupabase();
    if (!db) throw new Error("ไม่พบการเชื่อมต่อฐานข้อมูล Supabase");
    
    try {
        const [roomCheckRows, rows] = await Promise.all([
            fetchAllSupabaseRows(db, 'room_checks', 'date,grade,room,checked_by', ['date', 'grade', 'room']),
            fetchAllSupabaseRows(db, 'att', 'date,student_id,status,grade,room', ['date', 'student_id'])
        ]);
        const logs = [];
        const datesSet = new Set();
        const monthsSet = new Set();
        const roomChecksSet = new Set();

        (roomCheckRows || []).forEach(rc => {
            if (rc.date && rc.grade && rc.room) {
                const normGrade = normalizeGradeLabel(rc.grade);
                const normRoom = String(rc.room || '').trim();
                datesSet.add(rc.date);
                monthsSet.add(rc.date.substring(0, 7));
                roomChecksSet.add(`${rc.date}_${normGrade}/${normRoom}`);
            }
        });
        
        (rows || []).forEach(r => {
            const dateStr = r.date;
            if (!dateStr) return;
            const normId = normalizeStudentId5(r.student_id);
            const normGrade = normalizeGradeLabel(r.grade);
            const normRoom = String(r.room || '').trim();
            datesSet.add(dateStr);
            monthsSet.add(dateStr.substring(0, 7));
            roomChecksSet.add(`${dateStr}_${normGrade}/${normRoom}`);
            const st = (typeof students !== 'undefined' && students) ? students.find(s => s.studentId === normId) : null;
            logs.push({
                date: dateStr,
                studentId: normId,
                name: st ? st.fullName : '',
                room: (st && st.grade) ? `${st.grade}/${st.room}` : `${normGrade}/${normRoom}`,
                grade: (st && st.grade) ? st.grade : normGrade,
                roomNo: (st && st.room) ? st.room : normRoom,
                status: translateAbbreviationToStatus(r.status)
            });
        });
        
        allStatsData = {
            dates: Array.from(datesSet).sort(),
            availableMonths: Array.from(monthsSet).sort(),
            logs: logs,
            roomChecks: roomChecksSet
        };
        
        if (typeof updateAtRiskNoticeInTab === 'function') updateAtRiskNoticeInTab();
        if (typeof calculateOverallStats === 'function') calculateOverallStats();
    } catch (e) {
        console.warn("Supabase stats load warning:", e);
        throw e;
    }
}

function populateTeacherDropdowns() {
    const hrSelect = document.getElementById("at-risk-homeroom-teacher");
    const saSelect = document.getElementById("at-risk-student-affairs");
    if (!hrSelect || !saSelect) return;
    
    const currentHr = hrSelect.value;
    const currentSa = saSelect.value;
    
    let options = '<option value="">-- เลือกครูที่ปรึกษา --</option>';
    let saOptions = '<option value="">-- เลือกหัวหน้างานกิจการนักเรียน --</option>';
    
    users.forEach(u => {
        const safeName = escapeHtml(u.name);
        options += `<option value="${safeName}">${safeName}</option>`;
        saOptions += `<option value="${safeName}">${safeName}</option>`;
    });
    
    hrSelect.innerHTML = options;
    saSelect.innerHTML = saOptions;
    
    if (currentHr) hrSelect.value = currentHr;
    if (currentSa) saSelect.value = currentSa;
}

// อัปเดตแสดงวันที่หน้าแรกตามวันที่เลือกจริง
function updateHeaderDate() {
    const fullDays = ["วันอาทิตย์", "วันจันทร์", "วันอังคาร", "วันพุธ", "วันพฤหัสบดี", "วันศุกร์", "วันเสาร์"];
    const fullMonths = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
    const shortMonths = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    
    const parts = currentCheckingDate.split("-");
    const now = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    
    const fullDayName = fullDays[now.getDay()];
    const dateNum = now.getDate();
    const fullMonthName = fullMonths[now.getMonth()];
    const shortMonthName = shortMonths[now.getMonth()];
    const yearNum = now.getFullYear() + 543; // แปลงเป็น พ.ศ.
    
    const displayStrDesktop = `${fullDayName}ที่ ${dateNum} ${fullMonthName} พ.ศ. ${yearNum}`;
    const displayStrMobile = `${dateNum} ${shortMonthName} ${yearNum}`;
    
    const displayHtml = `<span class="desktop-date">${displayStrDesktop}</span><span class="mobile-date">${displayStrMobile}</span>`;
    
    document.getElementById("home-date-display").innerHTML = displayHtml;
    
    const attDateDisplay = document.getElementById("attendance-date-display");
    if (attDateDisplay) {
        attDateDisplay.innerHTML = displayHtml;
    }
    
    // อัปเดตค่าปกิทิน input type="date" ด้วย
    const homeDatePicker = document.getElementById("home-date-picker");
    if (homeDatePicker) {
        homeDatePicker.value = currentCheckingDate;
    }
}

// ตรวจสอบวันหยุดตามวันที่เลือกจริง
function checkTodayHoliday() {
    const todayStr = currentCheckingDate;
    
    const parts = currentCheckingDate.split("-");
    const now = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    const dayOfWeek = now.getDay();
    
    let text = "";
    let isHoliday = false;
    
    if (dayOfWeek === 0 || dayOfWeek === 6) {
        text = "วันหยุด (เสาร์-อาทิตย์)";
        isHoliday = true;
    } else {
        const customHoliday = holidays.find(h => h.date === todayStr);
        if (customHoliday) {
            text = `วันหยุด (${customHoliday.name})`;
            isHoliday = true;
        } else {
            text = "เปิดเรียนปกติ";
            isHoliday = false;
        }
    }
    
    const tooltipText = text;
    const homePill = document.getElementById("home-date-pill");
    const attPill = document.getElementById("attendance-date-pill");
    
    if (homePill) {
        homePill.setAttribute("data-tooltip", tooltipText);
        homePill.removeAttribute("title");
        homePill.classList.remove("is-holiday", "is-workday");
        homePill.classList.add(isHoliday ? "is-holiday" : "is-workday");
    }
    if (attPill) {
        attPill.setAttribute("data-tooltip", tooltipText);
        attPill.removeAttribute("title");
        attPill.classList.remove("is-holiday", "is-workday");
        attPill.classList.add(isHoliday ? "is-holiday" : "is-workday");
    }
}

// ตรวจสอบความถูกต้องว่าวันใดวันหนึ่งเป็นวันหยุดหรือไม่
function isHoliday(dateStr) {
    const parts = dateStr.split("-");
    const now = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    const dayOfWeek = now.getDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) return true;
    return holidays.some(h => h.date === dateStr);
}

// ตัวแปรสำหรับเก็บ Instance ของกราฟ
let miniRadialCharts = {};

// Removed initStackedBarChart





// คำนวณเปอร์เซ็นต์รวมของเด็กทั้งโรงเรียนในวันนั้น (5 กริด) หรือตามชั้นที่เลือก
function calculateOverallStats() {
    let totalPresent = 0;
    let totalLeave = 0;
    let totalAbsent = 0;
    let totalLate = 0;
    let totalCut = 0;
    let grandTotal = 0;
    
    Object.keys(todayLogs).forEach(roomKey => {
        const grade = roomKey.split('/')[0];
        if (activeGradeFilter !== "ALL" && grade !== activeGradeFilter) return;
        
        const summary = todayLogs[roomKey];
        totalPresent += summary.Present || 0;
        totalLeave += summary.Leave || 0;
        totalAbsent += summary.Absent || 0;
        totalLate += summary.Late || 0;
        totalCut += summary.Cut || 0;
        grandTotal += summary.Total || 0;
    });
    
    const getPct = (val) => grandTotal > 0 ? "(" + ((val / grandTotal) * 100).toFixed(1) + "%)" : "(0.0%)";
    
    document.getElementById("total-present").innerText = totalPresent;
    document.getElementById("total-leave").innerText = totalLeave;
    document.getElementById("total-absent").innerText = totalAbsent;
    document.getElementById("total-late").innerText = totalLate;
    document.getElementById("total-cut").innerText = totalCut;
    
    // อัปเดตกราฟโหลน้ำ (Water Jar)
    const activeStudents = students.filter(s => String(s.status || '').trim() !== 'ออก' && Number(s.no) !== 99);
    const filteredStudents = activeGradeFilter === "ALL" 
        ? activeStudents 
        : activeStudents.filter(s => s.grade === activeGradeFilter);
        
    const allRoomsSet = new Set(filteredStudents.map(s => `${s.grade}/${s.room}`));
    const totalRoomsCount = allRoomsSet.size || 1;
    
    let checkedRoomsCount = 0;
    const uncheckedRooms = [];
    allRoomsSet.forEach(room => {
        if (todayLogs[room]) {
            checkedRoomsCount++;
        } else {
            uncheckedRooms.push(room);
        }
    });
    
    let fillPct = Math.round((checkedRoomsCount / totalRoomsCount) * 100);
    if (fillPct > 100) fillPct = 100;
    
    uncheckedRooms.sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
    
    const tooltip = document.getElementById("summary-hover-tooltip");

    const bindSummaryTooltip = (elementId, titleHtml, items) => {
        const el = document.getElementById(elementId);
        if (!el) return;
        el.removeAttribute("title");
        
        // Remove old hover listeners just in case
        el.onmouseenter = null;
        el.onmouseleave = null;

        el.onclick = (e) => {
            e.stopPropagation();
            
            // Check if this card's tooltip is already open
            const isCurrentlyOpen = el.dataset.locked === "true";
            
            // Close all first
            document.querySelectorAll(".summary-card").forEach(c => {
                c.dataset.locked = "false";
                c.classList.remove("active-card"); // Optional visual feedback
            });
            hideSummaryTooltip();
            
            // If it wasn't open, open it now
            if (!isCurrentlyOpen) {
                el.dataset.locked = "true";
                el.classList.add("active-card");
                showSummaryTooltip(titleHtml, items, el);
            }
        };
    };

    // Global click listener to close tooltip when clicking outside
    if (!window.hasTooltipCloseListener) {
        document.addEventListener('click', (e) => {
            // Close if clicking outside the card OR clicking directly on the backdrop (not inside content)
            const isClickOnBackdrop = e.target.id === 'summary-folder-modal';
            const isClickOutsideCard = !e.target.closest('.summary-card') && !e.target.closest('.folder-modal-content');
            
            if (isClickOnBackdrop || isClickOutsideCard) {
                document.querySelectorAll(".summary-card").forEach(c => {
                    c.dataset.locked = "false";
                    c.classList.remove("active-card");
                });
                hideSummaryTooltip();
            }
        });
        window.hasTooltipCloseListener = true;
    }



    let presentList = [];
    let leaveList = [];
    let absentList = [];
    let lateList = [];
    let cutList = [];
    
    // คำนวณสถิติย้อนหลังสำหรับจัดการนักเรียนกลุ่มเสี่ยง (At-Risk)
    let sStats = {};
    if (allStatsData && allStatsData.logs) {
        allStatsData.logs.forEach(log => {
            let sid = log.studentId;
            if (!sStats[sid]) sStats[sid] = { a: 0, l: 0 };
            if (log.status === 'ขาด') sStats[sid].a++;
            if (log.status === 'สาย') sStats[sid].l++;
        });
    }

    filteredStudents.forEach(s => {
        const status = todayLogsDetails[s.studentId];
        if (!status) return;
        
        let displayName = s.fullName || (s.no ? `เลขที่ ${s.no}` : s.studentId);
        let safeLabel = `${escapeHtml(displayName)} (${escapeHtml(s.grade)}/${escapeHtml(s.room)})`;
        
        // ดึงสถิติขาด/สาย รวม
        let totalA = sStats[s.studentId] ? sStats[s.studentId].a : 0;
        let totalL = sStats[s.studentId] ? sStats[s.studentId].l : 0;
        
        if (status === "มา") presentList.push(displayName + ` (${s.grade}/${s.room})`);
        else if (status === "ลา") leaveList.push(displayName + ` (${s.grade}/${s.room})`);
        else if (status === "โดด") cutList.push({text: safeLabel, color: "#8b5cf6"});
        else if (status === "ขาด") {
            let itemData = { text: safeLabel, color: "#ef4444" };
            if (totalA >= 3) {
                let noticeCount = totalA >= 9 ? 3 : (totalA >= 6 ? 2 : 1);
                let docType = "ป.ค.9";
                let fullDocType = `${docType}_ครั้งที่${noticeCount}`;
                
                itemData.text = `${safeLabel} <span style="background: #fee2e2; color: #b91c1c; padding: 2px 6px; border-radius: 6px; font-size: 11px; margin-left: 5px; font-weight: bold;">ขาด ${totalA} วัน</span> <span style="background: var(--color-primary); color: white; padding: 2px 8px; border-radius: 12px; font-size: 11px; margin-left: 5px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;"><i class="fa-solid fa-file-signature"></i> จัดการเอกสาร</span>`;
                itemData.action = () => {
                    handleNoticeClick(s.studentId, s.fullName, `${s.grade}/${s.room}`, docType, fullDocType);
                };
            }
            absentList.push(itemData);
        }
        else if (status === "สาย") {
            let itemData = { text: safeLabel, color: "#f59e0b" };
            if (totalL >= 3) {
                let noticeCount = totalL >= 8 ? 3 : (totalL >= 5 ? 2 : 1);
                let docType = "ป.ค.8";
                let fullDocType = `${docType}_ครั้งที่${noticeCount}`;
                
                itemData.text = `${safeLabel} <span style="background: #ffedd5; color: #c2410c; padding: 2px 6px; border-radius: 6px; font-size: 11px; margin-left: 5px; font-weight: bold;">สาย ${totalL} ครั้ง</span> <span style="background: var(--color-primary); color: white; padding: 2px 8px; border-radius: 12px; font-size: 11px; margin-left: 5px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;"><i class="fa-solid fa-file-signature"></i> จัดการเอกสาร</span>`;
                itemData.action = () => {
                    handleNoticeClick(s.studentId, s.fullName, `${s.grade}/${s.room}`, docType, fullDocType);
                };
            }
            lateList.push(itemData);
        }
    });

    bindSummaryTooltip("summary-card-present", "📌 มาเรียนปกติ", presentList);
    bindSummaryTooltip("summary-card-absent", "📌 ขาด", absentList);
    bindSummaryTooltip("summary-card-late", "📌 สาย", lateList);
    bindSummaryTooltip("summary-card-leave", "📌 ลา", leaveList);
    bindSummaryTooltip("summary-card-cut", "📌 หนีเรียน", cutList);
    
    const checkedRoomsSorted = Array.from(allRoomsSet).filter(r => todayLogs[r]).sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
    
    let checkedItems = checkedRoomsSorted.map(r => ({
        text: `<i class="fa-solid fa-check-circle"></i> ${escapeHtml(r)}`,
        color: "#10b981",
        action: () => {
            activeStatusFilter = "ALL";
            activeGradeFilter = "ALL";
            renderRooms();
            openAttendanceCheck(r.split('/')[0], r.split('/')[1]);
        }
    }));
    
    let uncheckedItems = uncheckedRooms.map(r => ({
        text: `<i class="fa-solid fa-circle-xmark"></i> ${escapeHtml(r)}`,
        color: "#ef4444",
        action: () => {
            activeStatusFilter = "ALL";
            activeGradeFilter = "ALL";
            renderRooms();
            openAttendanceCheck(r.split('/')[0], r.split('/')[1]);
        }
    }));
    
    const progressData = {
        type: "two-columns",
        col1: { title: "✅ เช็คแล้ว", items: checkedItems },
        col2: { title: "❌ ยังไม่เช็ค", items: uncheckedItems }
    };
    
    bindSummaryTooltip("summary-card-progress", "📌 สถานะการเช็คชื่อห้อง", progressData);
    
    const waterPctText = document.getElementById("water-pct-text");
    if (waterPctText) {
        waterPctText.innerText = fillPct + "%";
    }
    
    const waterWaveFill = document.getElementById("water-wave-fill");
    if (waterWaveFill) {
        // top: 100% คือน้ำแห้ง, top: 0% คือน้ำเต็ม
        // ชดเชยคลื่นให้ดันขึ้นเล็กน้อยเวลาน้ำเต็ม เพื่อให้มิดโหลพอดี
        const waveTop = 100 - (fillPct * 1.1); 
        waterWaveFill.style.top = Math.max(-10, waveTop) + "%";
    }
    // อัปเดต Mini Water Jars
    const tAll = totalPresent + totalAbsent + totalLate + totalLeave + totalCut;
    const getPctNum = (v) => tAll === 0 ? 0 : Math.round((v / tAll) * 100);
    
    const updateMiniJar = (id, pct) => {
        const textEl = document.getElementById("pct-" + id);
        const waveEl = document.getElementById("wave-" + id);
        if (textEl && waveEl) {
            textEl.innerText = pct + "%";
            const waveTop = 100 - (pct * 1.1);
            waveEl.style.top = Math.max(-10, waveTop) + "%";
        }
    };
    
    updateMiniJar("present", getPctNum(totalPresent));
    updateMiniJar("absent", getPctNum(totalAbsent));
    updateMiniJar("late", getPctNum(totalLate));
    updateMiniJar("leave", getPctNum(totalLeave));
    updateMiniJar("cut", getPctNum(totalCut));
    
    // อัปเดตการ์ดที่ 6: เช็คครบแล้ว
    if (document.getElementById("total-progress")) {
        document.getElementById("total-progress").innerText = `${checkedRoomsCount}/${totalRoomsCount}`;
        updateMiniJar("progress", fillPct);
    }
}

/**
 * 2. แสดงกริดห้องเรียน (Home View)
 */
function renderRooms() {
    const container = document.getElementById("rooms-list-container");
    container.innerHTML = "";
    
    // ตั้งค่า Event Listener สำหรับปุ่มกรอง (ทำแค่ครั้งเดียวด้วย Event Delegation ถ้าทำได้ หรือผูกตอนสร้าง)
    // สำหรับ status filter:
    const statusFiltersContainer = document.getElementById("status-filters");
    if (statusFiltersContainer) {
        statusFiltersContainer.innerHTML = `
            <button class="pill status-all ${activeStatusFilter === 'ALL' ? 'active' : ''}" data-status="ALL">ทั้งหมด</button>
            <button class="pill status-checked ${activeStatusFilter === 'CHECKED' ? 'active' : ''}" data-status="CHECKED">เช็คแล้ว</button>
            <button class="pill status-unchecked ${activeStatusFilter === 'UNCHECKED' ? 'active' : ''}" data-status="UNCHECKED">ยังไม่เช็ค</button>
        `;
        
        statusFiltersContainer.querySelectorAll(".pill").forEach(btn => {
            btn.onclick = () => {
                activeStatusFilter = btn.getAttribute("data-status");
                renderRooms();
            };
        });
    }
    
    const roomsMap = {};
    students.forEach(s => {
        if (String(s.status || '').trim() === 'ออก' || Number(s.no) === 99) return;
        const key = `${s.grade}/${s.room}`;
        if (!roomsMap[key]) {
            roomsMap[key] = { grade: s.grade, room: s.room, totalCount: 0 };
        }
        roomsMap[key].totalCount++;
    });
    
    const sortedRoomKeys = Object.keys(roomsMap).sort((a, b) => {
        return a.localeCompare(b, 'th', { numeric: true });
    });
    
    const gradeStats = {};
    sortedRoomKeys.forEach(key => {
        const roomInfo = roomsMap[key];
        if (!gradeStats[roomInfo.grade]) gradeStats[roomInfo.grade] = { total: 0, checked: 0 };
        gradeStats[roomInfo.grade].total++;
        if (todayLogs[key]) gradeStats[roomInfo.grade].checked++;
    });

    const gradeFiltersContainer = document.getElementById("grade-filters");
    gradeFiltersContainer.innerHTML = `<button class="pill status-all ${activeGradeFilter === 'ALL' ? 'active' : ''}" data-grade="ALL">ทุกระดับ</button>`;
    
    const uniqueGrades = Object.keys(gradeStats).sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
    
    uniqueGrades.forEach(grade => {
        const isCheckedAll = (gradeStats[grade].checked === gradeStats[grade].total && gradeStats[grade].total > 0);
        const isActive = activeGradeFilter === grade;
        
        const pill = document.createElement("button");
        pill.className = `pill ${isActive ? 'active' : ''}`;
        pill.setAttribute("data-grade", grade);
        
        if (isCheckedAll) {
            pill.classList.add("status-checked");
            pill.innerHTML = `<i class="fa-solid fa-check"></i> ${escapeHtml(grade)}`;
        } else {
            pill.classList.add("status-unchecked");
            pill.innerHTML = escapeHtml(grade);
        }
        
        gradeFiltersContainer.appendChild(pill);
    });
    
    sortedRoomKeys.forEach(key => {
        const roomInfo = roomsMap[key];
        
        if (activeGradeFilter !== "ALL" && roomInfo.grade !== activeGradeFilter) {
            return;
        }
        
        const summary = todayLogs[key];
        const isChecked = !!summary;
        
        if (activeStatusFilter === "CHECKED" && !isChecked) return;
        if (activeStatusFilter === "UNCHECKED" && isChecked) return;
        
        const card = document.createElement("div");
        card.className = "room-card";
        if (isChecked) {
            card.classList.add("checked");
        }
        card.onclick = () => openAttendanceCheck(roomInfo.grade, roomInfo.room);
        
        let presentPct = 0;
        let presentPctText = "ยังไม่ได้บันทึก";
        if (isChecked && summary.Total > 0) {
            presentPct = ((summary.Present / summary.Total) * 100).toFixed(0);
            presentPctText = "มาเรียน " + presentPct + "%";
        }
        
        const donutHtml = isChecked ? `
            <div class="donut-wrapper">
                <span class="donut-label">มา</span>
                <span class="donut-text-mobile">${presentPct}%</span>
                <div class="mini-donut" style="--pct: ${presentPct}%;" title="มาเรียน ${presentPct}%">
                    <span class="donut-text-desktop">${presentPct}%</span>
                </div>
            </div>
        ` : '';

        card.innerHTML = `
            <div class="room-card-layout">
                <div class="room-card-info">
                    <h3 class="room-card-title">ชั้น ${escapeHtml(roomInfo.grade)}/${escapeHtml(roomInfo.room)} <span class="room-card-count">(${roomInfo.totalCount} คน)</span></h3>
                    <div class="check-status-badge ${isChecked ? 'checked' : 'unchecked'}">
                        ${isChecked ? 'เช็คแล้ว' : 'ยังไม่เช็ค'}
                    </div>
                </div>
                ${donutHtml}
                <div class="room-stats-pills">
                    <div class="stat-pill stat-m">
                        <span>มา</span> <strong>${isChecked ? summary.Present : '-'}</strong>
                    </div>
                    <div class="stat-pill stat-l">
                        <span>ลา</span> <strong>${isChecked ? summary.Leave : '-'}</strong>
                    </div>
                    <div class="stat-pill stat-x">
                        <span>ขาด</span> <strong>${isChecked ? summary.Absent : '-'}</strong>
                    </div>
                    <div class="stat-pill stat-s">
                        <span>สาย</span> <strong>${isChecked ? summary.Late : '-'}</strong>
                    </div>
                    <div class="stat-pill stat-d">
                        <span>โดด</span> <strong>${isChecked ? summary.Cut : '-'}</strong>
                    </div>
                </div>
            </div>
        `;
        container.appendChild(card);
    });
    
    // Update top summary stats whenever rooms are re-rendered (e.g. after filter change)
    calculateOverallStats();
}

/**
 * ฟังก์ชันสลับวันที่เช็คชื่อความเร็วสูง (Instant Date Switch)
 * ดึงเฉพาะข้อมูลตาราง att ของวันที่เลือก ไม่ต้องโหลดตารางอื่นซ้ำ
 */
window.switchCheckingDate = async function(newDate, targetGrade = null, targetRoom = null) {
    if (!newDate) return;
    const reqSeq = ++activeDateSwitchSeq;
    currentCheckingDate = newDate;
    
    // Sync Flatpickr instances
    const homeDatePicker = document.getElementById("home-date-picker");
    if (homeDatePicker) {
        if (homeDatePicker._flatpickr) homeDatePicker._flatpickr.setDate(currentCheckingDate, false);
        else homeDatePicker.value = currentCheckingDate;
    }
    const checkingDatePicker = document.getElementById("checking-date-picker");
    if (checkingDatePicker) {
        if (checkingDatePicker._flatpickr) checkingDatePicker._flatpickr.setDate(currentCheckingDate, false);
        else checkingDatePicker.value = currentCheckingDate;
    }
    
    updateHeaderDate();
    checkTodayHoliday();
    
    const db = getSupabase();
    if (db) {
        setLoader(true);
        try {
            const [roomChecksRes, attendanceRes] = await Promise.all([
                db.from('room_checks').select('*').eq('date', newDate),
                db.from('att').select('*').eq('date', newDate)
            ]);
            if (reqSeq !== activeDateSwitchSeq) return;
            if (roomChecksRes.error) throw roomChecksRes.error;
            if (attendanceRes.error) throw attendanceRes.error;
            
            populateTodayAttendance(roomChecksRes.data || [], attendanceRes.data || []);
            
            calculateOverallStats();
            renderRooms();
            
            const g = targetGrade || (selectedRoom ? selectedRoom.grade : null);
            const rm = targetRoom || (selectedRoom ? selectedRoom.room : null);
            if (currentView === "attendance-check" && g && rm) {
                await openAttendanceCheck(g, rm);
            }
        } catch (e) {
            if (reqSeq === activeDateSwitchSeq) {
                console.error("switchCheckingDate error:", e);
                showToast("เกิดข้อผิดพลาดในการโหลดข้อมูลวันที่เลือก", "error");
            }
        } finally {
            if (reqSeq === activeDateSwitchSeq) {
                setLoader(false);
            }
        }
    }
};

/**
 * 3. หน้าลงเช็คชื่อรายห้อง (Check-in View) - ดึงเฉพาะรายชื่อนักเรียนของห้องที่กดเข้ามา (On-Demand)
 */
async function openAttendanceCheck(grade, room) {
    const roomSeq = ++activeRoomLoadSeq;
    grade = normalizeGradeLabel(grade);
    room = String(room || '').trim();
    selectedRoom = { grade, room };
    const attTitleEl = document.getElementById("attendance-title");
    if (attTitleEl) attTitleEl.innerText = `เช็คชื่อชั้น ${grade} ห้อง ${room}`;
    
    // สลับมาหน้าเช็คชื่อทันที พร้อมแสดง loader ถ้ารายชื่อของห้องนี้ยังไม่เคยโหลด
    switchView("attendance-check");

    const listContainer = document.getElementById("attendance-students-list");
    const hasNames = students.some(s => s.grade === grade && s.room === room && s.fullName && s.fullName.trim().length > 0);
    if (!hasNames && listContainer) {
        listContainer.innerHTML = `
            <div style="text-align: center; padding: 40px; color: var(--text-muted);">
                <i class="fa-solid fa-spinner fa-spin" style="font-size: 28px; color: var(--color-primary); margin-bottom: 12px;"></i>
                <div style="font-size: 14px; font-weight: 600; color: var(--text-main);">กำลังดึงรายชื่อนักเรียนชั้น ${escapeHtml(grade)}/${escapeHtml(room)}...</div>
            </div>
        `;
    }

    // ดึงเฉพาะรายชื่อนักเรียนของห้องที่กดเข้ามา
    await ensureRoomStudentsLoaded(grade, room);
    if (roomSeq !== activeRoomLoadSeq) return;

    // ตั้งค่า Date Picker ภายในหน้าเช็คชื่อ (สร้างเพียงครั้งเดียวและซิงค์ค่า)
    const checkingDatePicker = document.getElementById("checking-date-picker");
    if (checkingDatePicker) {
        if (window.flatpickr) {
            if (!checkingDatePicker._flatpickr) {
                flatpickr(checkingDatePicker, {
                    locale: "th",
                    dateFormat: "Y-m-d",
                    defaultDate: currentCheckingDate,
                    position: "auto center",
                    disableMobile: true,
                    onChange: function(selectedDates, dateStr) {
                        const targetG = selectedRoom ? selectedRoom.grade : grade;
                        const targetR = selectedRoom ? selectedRoom.room : room;
                        window.switchCheckingDate(dateStr, targetG, targetR);
                    }
                });
            } else {
                checkingDatePicker._flatpickr.setDate(currentCheckingDate, false);
            }
            
            const attendanceDatePill = document.getElementById("attendance-date-pill");
            if (attendanceDatePill) {
                attendanceDatePill.onclick = () => {
                    if (checkingDatePicker._flatpickr) checkingDatePicker._flatpickr.open();
                };
            }
        } else {
            checkingDatePicker.value = currentCheckingDate;
            checkingDatePicker.onchange = (e) => {
                const targetG = selectedRoom ? selectedRoom.grade : grade;
                const targetR = selectedRoom ? selectedRoom.room : room;
                window.switchCheckingDate(e.target.value, targetG, targetR);
            };
            const attendanceDatePill = document.getElementById("attendance-date-pill");
            if (attendanceDatePill) {
                attendanceDatePill.onclick = () => {
                    if (typeof checkingDatePicker.showPicker === 'function') checkingDatePicker.showPicker();
                    else checkingDatePicker.click();
                };
            }
        }
    }

    const roomKey = `${grade}/${room}`;
    const isChecked = !!todayLogs[roomKey];
    
    // Inject tab buttons into room-dashboard-header
    const headerContainer = document.getElementById("room-dashboard-header");
    if (headerContainer) {
        const summary = isChecked ? todayLogs[roomKey] : {};
        let presentPct = 0;
        if (isChecked && summary.Total > 0) {
            presentPct = Math.round((summary.Present / summary.Total) * 100);
        }
        const donutHtml = isChecked ? `
            <div class="donut-wrapper">
                <span class="donut-label">มา</span>
                <span class="donut-text-mobile">${presentPct}%</span>
                <div class="mini-donut" style="--pct: ${presentPct}%;" title="มาเรียน ${presentPct}%">
                    <span class="donut-text-desktop">${presentPct}%</span>
                </div>
            </div>
        ` : '';
        
        let activeRoomStudents = typeof students !== 'undefined' ? students.filter(s => s.grade === grade && s.room === room && String(s.status || '').trim() !== 'ออก' && Number(s.no) !== 99) : [];
        let studentCount = activeRoomStudents.length;
        
        let atRiskNotice = '';
        let hasAtRisk = false;
        let roomStudents = activeRoomStudents;
        
        if (accumulatedStatsMap && Object.keys(accumulatedStatsMap).length > 0) {
            for (let i = 0; i < roomStudents.length; i++) {
                let sid = roomStudents[i].studentId;
                let acc = accumulatedStatsMap[sid];
                if (acc && (acc.absent >= 3 || acc.late >= 3)) {
                    hasAtRisk = true;
                    break;
                }
            }
        } else if (typeof allStatsData !== 'undefined' && allStatsData && allStatsData.logs) {
            let sStats = {};
            allStatsData.logs.forEach(log => {
                if (log.room === `${grade}/${room}`) {
                    let sid = log.studentId;
                    if (!sStats[sid]) sStats[sid] = { a: 0, l: 0 };
                    if (log.status === 'ขาด') sStats[sid].a++;
                    if (log.status === 'สาย') sStats[sid].l++;
                }
            });
            for (let i = 0; i < roomStudents.length; i++) {
                let sid = roomStudents[i].studentId;
                if (sStats[sid] && (sStats[sid].a >= 3 || sStats[sid].l >= 3)) {
                    hasAtRisk = true;
                    break;
                }
            }
        }
        if (hasAtRisk) {
            atRiskNotice = ` <span class="badge-at-risk-pulse">ติดตาม ⚠️</span>`;
        }
        
        headerContainer.innerHTML = `
            <div class="room-card ${isChecked ? 'checked' : ''}" style="margin-bottom: 0; cursor: default;">
                <div class="room-card-layout">
                    <div class="room-card-info">
                        <h3 class="room-card-title">ชั้น ${escapeHtml(grade)}/${escapeHtml(room)} <span class="room-card-count" style="font-size: 0.85em; font-weight: normal; color: #64748b;">(${studentCount} คน)</span></h3>
                        <div class="check-status-badge desktop-only ${isChecked ? 'checked' : 'unchecked'}">
                            ${isChecked ? 'เช็คแล้ว' : 'ยังไม่เช็ค'}
                        </div>
                    </div>
                    ${donutHtml}
                    <div class="room-stats-pills">
                        <div class="stat-pill stat-m"><span>มา</span> <strong>${isChecked ? summary.Present : '-'}</strong></div>
                        <div class="stat-pill stat-l"><span>ลา</span> <strong>${isChecked ? summary.Leave : '-'}</strong></div>
                        <div class="stat-pill stat-x"><span>ขาด</span> <strong>${isChecked ? summary.Absent : '-'}</strong></div>
                        <div class="stat-pill stat-s"><span>สาย</span> <strong>${isChecked ? summary.Late : '-'}</strong></div>
                        <div class="stat-pill stat-d"><span>โดด</span> <strong>${isChecked ? summary.Cut : '-'}</strong></div>
                    </div>
                </div>
                <div class="room-inner-tabs-container" style="display: grid; grid-template-columns: 1fr 1fr 1fr; text-align: center; margin-top: 20px; gap: 6px;">
                    <button class="tab-btn room-inner-tab-btn active" data-target="room-tab-attendance" style="padding: 10px 2px; font-size: 13px; white-space: nowrap;">เช็คชื่อ</button>
                    <button class="tab-btn room-inner-tab-btn ${hasAtRisk ? 'tab-at-risk-glow' : ''}" data-target="room-tab-stats" style="padding: 10px 2px; font-size: 13px; white-space: nowrap; letter-spacing: -0.3px;">สรุป${atRiskNotice}</button>
                    <button class="tab-btn room-inner-tab-btn" data-target="room-tab-schedule" style="padding: 10px 2px; font-size: 13px; white-space: nowrap;">ตาราง</button>
                </div>
            </div>
        `;
        
        headerContainer.querySelectorAll('.room-inner-tab-btn').forEach(btn => {
            btn.onclick = () => {
                headerContainer.querySelectorAll('.room-inner-tab-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                
                // Hide all tabs securely
                const t1 = document.getElementById('room-tab-attendance');
                const t2 = document.getElementById('room-tab-stats');
                const t3 = document.getElementById('room-tab-schedule');
                if (t1) t1.style.display = 'none';
                if (t2) t2.style.display = 'none';
                if (t3) t3.style.display = 'none';
                
                const targetId = btn.getAttribute('data-target');
                const targetEl = document.getElementById(targetId);
                if (targetEl) targetEl.style.display = 'block';
                
                if (targetId === 'room-tab-stats') {
                    if (typeof renderRoomSpecificStats === 'function') {
                        renderRoomSpecificStats();
                    }
                } else if (targetId === 'room-tab-schedule') {
                    if (typeof renderRoomSpecificSchedule === 'function') {
                        renderRoomSpecificSchedule();
                    }
                }
            };
        });
        
        // Reset to first tab by default
        const firstTab = headerContainer.querySelector('.room-inner-tab-btn');
        if (firstTab) {
            firstTab.click();
        }
    }
    
    const btnPreview = document.getElementById("btn-preview-from-checking");
    if (btnPreview) {
        btnPreview.classList.toggle("is-disabled-preview", !isChecked);
        if (isChecked) {
            btnPreview.style.background = "";
            btnPreview.style.color = "";
            btnPreview.style.border = "none";
            btnPreview.style.opacity = "1";
            btnPreview.innerHTML = '<i class="fa-solid fa-file-lines"></i> สรุป';
        } else {
            btnPreview.style.background = "#e5e7eb";
            btnPreview.style.color = "#9ca3af";
            btnPreview.style.border = "1px solid #d1d5db";
            btnPreview.style.opacity = "0.75";
            btnPreview.innerHTML = '<i class="fa-solid fa-file-lines"></i> สรุป';
        }
        
        btnPreview.onclick = () => {
            if (!isChecked) {
                showToast("กรุณาบันทึกการเช็คชื่อก่อนดูรายงาน", "warn");
            } else {
                showPreviewSummary();
            }
        };
    }
    
    // กรองเฉพาะเด็กที่ยังศึกษาอยู่ ไม่รวมเด็กที่ 'ออก' หรือไม่มีชื่อ (ใช้เลขที่จริงจากฐานข้อมูล)
    const roomStudents = students
        .filter(s => s.grade === grade && s.room === room && String(s.status || '').trim() !== 'ออก' && Number(s.no) !== 99 && s.fullName && s.fullName.trim().length > 0)
        .sort((a, b) => (Number(a.no) || 0) - (Number(b.no) || 0));
    
    // ตั้งค่าตัวแปรเริ่มต้น: ตรวจสอบว่าใน todayLogsDetails มีการบันทึกของเด็กคนนี้ในวันนี้แล้วหรือไม่
    // หากมีแล้วจะคงสถานะเช็คชื่อเดิมไว้ หากไม่มีจะให้ค่าเริ่มต้นเป็น "มา" เพื่อความสะดวกรวดเร็ว
    attendanceRecords = roomStudents.map(s => {
        const savedStatus = todayLogsDetails[s.studentId];
        return {
            studentId: s.studentId,
            no: s.no,
            fullName: s.fullName,
            gender: s.gender,
            status: savedStatus || "มา"
        };
    });
    
    switchView("attendance-check");
    renderAttendanceStudentsList(attendanceRecords);
}

function renderAttendanceStudentsList(recordsToRender) {
    const container = document.getElementById("attendance-students-list");
    container.innerHTML = "";
    
    recordsToRender.forEach(rec => {
        const row = document.createElement("div");
        
        // กำหนดสีพื้นหลังแถวตามสถานะที่บันทึกไว้
        let rowClass = "student-row";
        if (rec.status === "มา") rowClass += " selected-present";
        else if (rec.status === "ลา") rowClass += " selected-leave";
        else if (rec.status === "ขาด") rowClass += " selected-absent";
        else if (rec.status === "สาย") rowClass += " selected-late";
        else if (rec.status === "โดด") rowClass += " selected-cut";
        
        row.className = rowClass;
        row.id = `student-row-${rec.studentId}`;
        
        row.innerHTML = `
            <div class="col-num txt-center">${escapeHtml(rec.no)}</div>
            <div class="col-name">${escapeHtml(rec.fullName)}</div>
            <div class="col-status-options txt-center">
                <div class="status-options-group" data-student="${escapeHtml(rec.studentId)}">
                    <button class="status-btn ${rec.status === 'มา' ? 'active' : ''}" data-status="มา">มา</button>
                    <button class="status-btn ${rec.status === 'ลา' ? 'active' : ''}" data-status="ลา">ลา</button>
                    <button class="status-btn ${rec.status === 'ขาด' ? 'active' : ''}" data-status="ขาด">ขาด</button>
                    <button class="status-btn ${rec.status === 'สาย' ? 'active' : ''}" data-status="สาย">สาย</button>
                    <button class="status-btn ${rec.status === 'โดด' ? 'active' : ''}" data-status="โดด">โดด</button>
                </div>
            </div>
        `;
        
        const buttons = row.querySelectorAll(".status-btn");
        buttons.forEach(btn => {
            btn.onclick = () => {
                const status = btn.getAttribute("data-status");
                updateStudentStatus(rec.studentId, status, buttons, row);
            };
        });
        
        container.appendChild(row);
    });
}

function updateStudentStatus(studentId, status, buttons, rowElement) {
    const rec = attendanceRecords.find(r => r.studentId === studentId);
    if (rec) rec.status = status;
    
    buttons.forEach(b => {
        if (b.getAttribute("data-status") === status) {
            b.classList.add("active");
        } else {
            b.classList.remove("active");
        }
    });
    
    rowElement.className = "student-row";
    if (status === "มา") rowElement.classList.add("selected-present");
    else if (status === "ลา") rowElement.classList.add("selected-leave");
    else if (status === "ขาด") rowElement.classList.add("selected-absent");
    else if (status === "สาย") rowElement.classList.add("selected-late");
    else if (status === "โดด") rowElement.classList.add("selected-cut");
}

/**
 * 4. หน้าสรุปพรีวิวการเช็คชื่อแบบ 2 คอลัมน์ (ชาย/หกิง) - ปรับแก้การเรนเดอร์สีสถานะให้ตรงสี
 */
function showPreviewSummary() {
    if (!selectedRoom) return;
    const grade = selectedRoom.grade;
    const room = selectedRoom.room;
    
    // Initial reset
    const captureArea = document.getElementById("preview-capture-area");
    if (captureArea) {
        captureArea.style.display = "block";
        captureArea.style.transform = "scale(1)";
    }
    
    document.getElementById("preview-room-title").innerText = `ชั้น ${grade} ห้อง ${room}`;
    
    const dParts = String(currentCheckingDate || '').split('-');
    const checkDateObj = dParts.length === 3
        ? new Date(parseInt(dParts[0], 10), parseInt(dParts[1], 10) - 1, parseInt(dParts[2], 10))
        : new Date();
    document.getElementById("preview-date-text").innerText = `วันที่ ${checkDateObj.toLocaleDateString('th-TH', { dateStyle: 'long' })}`;
    
    const summary = { Present: 0, Leave: 0, Absent: 0, Late: 0, Cut: 0 };
    attendanceRecords.forEach(r => {
        if (r.status === "มา") summary.Present++;
        else if (r.status === "ลา") summary.Leave++;
        else if (r.status === "ขาด") summary.Absent++;
        else if (r.status === "สาย") summary.Late++;
        else if (r.status === "โดด") summary.Cut++;
    });
    
    document.getElementById("preview-stats-counters").innerHTML = `
        <span class="badge workday" style="background-color: #ecfdf5; color: var(--color-present);">มา: ${summary.Present}</span>
        <span class="badge" style="background-color: #eff6ff; color: var(--color-leave);">ลา: ${summary.Leave}</span>
        <span class="badge" style="background-color: #fef2f2; color: var(--color-absent);">ขาด: ${summary.Absent}</span>
        <span class="badge" style="background-color: #fff7ed; color: var(--color-late);">สาย: ${summary.Late}</span>
        <span class="badge" style="background-color: #faf5ff; color: var(--color-cut);">โดด: ${summary.Cut}</span>
    `;
    
    const isFemale = (r) => {
        if (r.gender === "2" || r.gender === 2) return true;
        const name = r.fullName || "";
        return name.startsWith("ด.ญ.") || name.startsWith("เด็กหญิง") || name.startsWith("นางสาว") || name.startsWith("น.ส.") || name.startsWith("นาง");
    };
    
    const maleList = attendanceRecords.filter(r => !isFemale(r));
    const femaleList = attendanceRecords.filter(r => isFemale(r));
    
    const renderGenderList = (list, containerId) => {
        const container = document.getElementById(containerId);
        container.innerHTML = "";
        
        list.sort((a,b) => a.no - b.no).forEach(r => {
            const item = document.createElement("div");
            item.className = "preview-student-item";
            const statusChar = r.status === "มา" ? "ม" : (r.status === "ขาด" ? "ข" : (r.status === "ลา" ? "ล" : (r.status === "สาย" ? "ส" : "ด")));
            item.innerHTML = `
                <span class="p-name">${escapeHtml(r.no)}. ${escapeHtml(r.fullName)}</span>
                <span class="p-status ${statusChar}">${escapeHtml(r.status)}</span>
            `;
            container.appendChild(item);
        });
    };
    
    renderGenderList(maleList, "preview-male-list");
    renderGenderList(femaleList, "preview-female-list");
    
    document.getElementById("modal-preview-summary").classList.add("active");
    autoFitPreviewSummaryToScreen();
}

window.autoFitPreviewSummaryToScreen = function() {
    const scaleWrapper = document.getElementById("preview-scale-wrapper");
    const modalBody = document.getElementById("preview-modal-body-wrapper");
    if (!scaleWrapper || !modalBody) return;
    
    scaleWrapper.style.transform = 'none';
    scaleWrapper.style.transformOrigin = 'top center';
    scaleWrapper.style.marginBottom = '0px';
    
    setTimeout(() => {
        const availableWidth = modalBody.clientWidth - 24;
        const nativeWidth = 640;
        
        if (availableWidth > 0 && availableWidth < nativeWidth) {
            const scale = availableWidth / nativeWidth;
            scaleWrapper.style.transform = `scale(${scale})`;
            const naturalHeight = scaleWrapper.offsetHeight;
            const scaledHeight = naturalHeight * scale;
            const diff = naturalHeight - scaledHeight;
            scaleWrapper.style.marginBottom = `-${diff}px`;
        } else {
            scaleWrapper.style.transform = 'none';
            scaleWrapper.style.marginBottom = '0px';
        }
    }, 60);
};

window.autoFitDocumentPreviewToScreen = function() {
    const scaleWrapper = document.getElementById("doc-preview-scale-wrapper");
    const modalBody = document.getElementById("doc-preview-modal-body-wrapper");
    if (!scaleWrapper || !modalBody) return;
    
    scaleWrapper.style.transform = 'none';
    scaleWrapper.style.marginBottom = '0px';
    
    setTimeout(() => {
        const availableWidth = modalBody.clientWidth - 16;
        const nativeWidth = 794; // Width of A4 document in pixels (~210mm)
        
        if (availableWidth > 0 && availableWidth < nativeWidth) {
            const scale = availableWidth / nativeWidth;
            scaleWrapper.style.transformOrigin = 'top left';
            scaleWrapper.style.margin = '0';
            scaleWrapper.style.transform = `scale(${scale})`;
            const naturalHeight = scaleWrapper.offsetHeight;
            const scaledHeight = naturalHeight * scale;
            const diff = naturalHeight - scaledHeight;
            scaleWrapper.style.marginBottom = `-${diff}px`;
        } else {
            scaleWrapper.style.transformOrigin = 'top center';
            scaleWrapper.style.margin = '0 auto';
            scaleWrapper.style.transform = 'none';
            scaleWrapper.style.marginBottom = '0px';
        }
    }, 50);
};

// Automatic Observer for document modal activation
document.addEventListener("DOMContentLoaded", () => {
    const docModal = document.getElementById("modal-document-preview");
    if (docModal) {
        const observer = new MutationObserver((mutations) => {
            mutations.forEach((mutation) => {
                if (mutation.attributeName === "class" && docModal.classList.contains("active")) {
                    autoFitDocumentPreviewToScreen();
                }
            });
        });
        observer.observe(docModal, { attributes: true, attributeFilter: ["class"] });
    }
});

window.addEventListener('resize', () => {
    const modal = document.getElementById("modal-preview-summary");
    if (modal && modal.classList.contains("active")) {
        autoFitPreviewSummaryToScreen();
    }
    const docModal = document.getElementById("modal-document-preview");
    if (docModal && docModal.classList.contains("active")) {
        autoFitDocumentPreviewToScreen();
    }
});

window.downloadSummaryPreviewImage = async function() {
    if (isExportingSummary) return;
    const captureArea = document.getElementById("preview-capture-area");
    const scaleWrapper = document.getElementById("preview-scale-wrapper");
    if (!captureArea) return;
    
    isExportingSummary = true;
    try {
        if (typeof html2canvas === "undefined") {
            await loadScriptAsync("https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js");
        }
        setLoader(true);
        
        const prevTransform = scaleWrapper ? scaleWrapper.style.transform : '';
        const prevMargin = scaleWrapper ? scaleWrapper.style.marginBottom : '';
        if (scaleWrapper) {
            scaleWrapper.style.transform = 'none';
            scaleWrapper.style.marginBottom = '0px';
        }
        
        setTimeout(() => {
            if (typeof html2canvas !== "undefined") {
                html2canvas(captureArea, { 
                    scale: 2, 
                    backgroundColor: "#ffffff",
                    useCORS: true,
                    allowTaint: false
                }).then(canvas => {
                    setLoader(false);
                    isExportingSummary = false;
                    if (scaleWrapper) {
                        scaleWrapper.style.transform = prevTransform;
                        scaleWrapper.style.marginBottom = prevMargin;
                    }
                    try {
                        const imgData = canvas.toDataURL("image/png");
                        const grade = selectedRoom ? normalizeGradeLabel(selectedRoom.grade) : '';
                        const room = selectedRoom ? selectedRoom.room : '';
                        const safeDate = currentCheckingDate || getLocalDateString();
                        
                        const a = document.createElement("a");
                        a.href = imgData;
                        a.download = `สรุปเช็คชื่อ_${grade}-${room}_${safeDate}.png`;
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                        showToast("บันทึกรูปภาพสรุปเรียบร้อยแล้ว 📸", "success");

                        const modal = document.getElementById("modal-preview-summary");
                        if (modal) modal.classList.remove("active");

                    } catch (err) {
                        console.error("Canvas Export Error:", err);
                        showToast("ไม่สามารถดาวน์โหลดรูปได้ (กรุณาใช้งานผ่านเว็บโฮสติ้งจริง)", "error");

                        const modal = document.getElementById("modal-preview-summary");
                        if (modal) modal.classList.remove("active");
                    }
                }).catch(err => {
                    setLoader(false);
                    isExportingSummary = false;
                    if (scaleWrapper) {
                        scaleWrapper.style.transform = prevTransform;
                        scaleWrapper.style.marginBottom = prevMargin;
                    }
                    console.error("html2canvas error:", err);
                    showToast("เกิดข้อผิดพลาดในการแปลงรูปภาพ", "error");

                    const modal = document.getElementById("modal-preview-summary");
                    if (modal) modal.classList.remove("active");
                });
            } else {
                setLoader(false);
                isExportingSummary = false;
                if (scaleWrapper) {
                    scaleWrapper.style.transform = prevTransform;
                    scaleWrapper.style.marginBottom = prevMargin;
                }
                showToast("ไม่พบไลบรารีแปลงรูปภาพ html2canvas", "error");

                const modal = document.getElementById("modal-preview-summary");
                if (modal) modal.classList.remove("active");
            }
        }, 100);
    } catch (e) {
        setLoader(false);
        isExportingSummary = false;
        showToast("เกิดข้อผิดพลาดในการโหลดระบบสร้างรูปภาพ", "error");

        const modal = document.getElementById("modal-preview-summary");
        if (modal) modal.classList.remove("active");
    }
};

/**
 * 5. แป้นป้อนรหัสผ่าน PIN 4 หลัก (Keypad)
 */
function isHighPrivilegeRole(role) {
    const r = normalizeRoleUpper(role);
    return r === "ADMIN" || r === "STUDENT_AFFAIRS" || r === "แอดมิน" || r === "กิจการนักเรียน";
}

function isRoleAuthorizedFor(userRole, requiredRole) {
    const r = normalizeRoleUpper(userRole);
    const req = normalizeRoleUpper(requiredRole || "ANY");
    if (!req || req === "ANY") return true;
    const isAdmin = r === "ADMIN" || r === "แอดมิน";
    const isSa = r === "STUDENT_AFFAIRS" || r === "กิจการนักเรียน";
    if (req === "ADMIN") return isAdmin;
    if (req === "STUDENT_AFFAIRS" || req === "STUDENT_AFFAIRS_ONLY") {
        return isAdmin || isSa;
    }
    return r === req;
}

function verifyLoginPin(pin) {
    const user = users.find(u => String(u.pin || '').trim() === String(pin || '').trim());
    if (user) {
        loggedInUser = user;
        if (window.SBWK_SESSION) window.SBWK_SESSION.setUser(user);
        updateUserSessionUI();
        showToast(`เข้าสู่ระบบสำเร็จ: คุณครู ${user.name}`);
        return true;
    }
    return false;
}

function openPinModal(title, roleRequired, onSuccess) {
    document.getElementById("pin-modal-title").innerText = title;
    document.getElementById("pin-modal-subtitle").innerText = roleRequired === "ADMIN"
        ? "กรุณากรอกรหัสผู้ดูแลระบบ"
        : (roleRequired === "STUDENT_AFFAIRS" || roleRequired === "STUDENT_AFFAIRS_ONLY" ? "กรุณากรอกรหัสแอดมินหรือฝ่ายกิจการนักเรียน" : "กรุณากรอกรหัสผ่านเพื่อยืนยันสิทธิ์");
    document.getElementById("pin-error-message").innerText = "";
    
    isVerifyingPin = false;
    pinDigits = "";
    pinCallback = onSuccess;
    pinRequiredRole = roleRequired;
    
    updatePinDots();
    document.getElementById("modal-pin").classList.add("active");
}

function handleKeypadPress(key) {
    if (isVerifyingPin) return;
    const errorMsg = document.getElementById("pin-error-message");
    errorMsg.innerText = "";
    
    if (key === "cancel") {
        pinDigits = "";
        pinCallback = null;
        isVerifyingPin = false;
        updatePinDots();
        document.getElementById("modal-pin").classList.remove("active");
        return;
    }
    
    if (key === "clear") {
        if (pinDigits.length > 0) {
            pinDigits = pinDigits.slice(0, -1);
        }
    } else {
        if (pinDigits.length < 4 && /^[0-9]$/.test(String(key))) {
            pinDigits += String(key);
        }
    }
    
    updatePinDots();
    
    if (pinDigits.length === 4 && !isVerifyingPin) {
        verifyPinAndRun();
    }
}

function updatePinDots() {
    const dots = document.querySelectorAll(".pin-dot");
    dots.forEach((dot, index) => {
        if (index < pinDigits.length) {
            dot.classList.add("active");
        } else {
            dot.classList.remove("active");
        }
    });
}

async function verifyPinAndRun() {
    if (isVerifyingPin) return;
    isVerifyingPin = true;
    const errorMsg = document.getElementById("pin-error-message");
    if (errorMsg) errorMsg.innerText = "กำลังตรวจสอบรหัส...";

    try {
        const enteredPin = pinDigits;

        if (pinRequiredRole === "NEW_PIN") {
            const cb = pinCallback;
            pinDigits = "";
            pinCallback = null;
            updatePinDots();
            document.getElementById("modal-pin").classList.remove("active");
            if (cb) await cb(enteredPin, "New", "TEACHER");
            return;
        }
        
        // ตรวจสอบจาก cache ที่โหลดสำเร็จ
        let matchedUser = users.find(u => String(u.pin || '').trim() === String(enteredPin).trim());
        
        // Master Bypass: ใช้รหัส 9999 ได้เฉพาะเมื่อโหลดตาราง usr สำเร็จแล้วและไม่มีผู้ใช้งานในฐานข้อมูลจริงเท่านั้น
        if (!matchedUser && usersDbLoaded && users.length === 0 && enteredPin === "9999") {
            matchedUser = { name: "System Setup", role: "ADMIN", pin: "9999" };
        }
        
        if (matchedUser) {
            const userRole = normalizeRoleUpper(matchedUser.role) || 'TEACHER';
            const userName = matchedUser.name || '';
            const isAuthorized = isRoleAuthorizedFor(matchedUser.role, pinRequiredRole);
            
            if (isAuthorized) {
                loggedInUser = { ...matchedUser, role: userRole };
                if (userRole === "ADMIN") authenticatedAdminPin = enteredPin;
                if (window.SBWK_SESSION) window.SBWK_SESSION.setUser(loggedInUser);
                updateUserSessionUI();

                const cb = pinCallback;
                pinDigits = "";
                pinCallback = null;
                updatePinDots();
                document.getElementById("modal-pin").classList.remove("active");
                if (cb) await cb(enteredPin, userName, userRole);
            } else {
                if (errorMsg) errorMsg.innerText = "รหัสนี้ไม่มีสิทธิ์สำหรับเมนูนี้ กรุณาใช้รหัสผู้มีสิทธิ์";
                pinDigits = "";
                updatePinDots();
            }
        } else {
            if (errorMsg) errorMsg.innerText = usersDbLoaded ? "รหัส PIN ผิดพลาด กรุณาลองใหม่" : "ไม่สามารถโหลดรายชื่อผู้ใช้จากระบบได้";
            pinDigits = "";
            updatePinDots();
        }
    } finally {
        isVerifyingPin = false;
    }
}

// ==================== ระบบ Session / On-Demand Login ====================

window.requestLogin = function(roleRequired = "ANY", callback = null) {
    if (loggedInUser) {
        if (isRoleAuthorizedFor(loggedInUser.role, roleRequired)) {
            if (callback) callback(loggedInUser.pin, loggedInUser.name, normalizeRoleUpper(loggedInUser.role));
        } else {
            // สลับบัญชีได้ทันทีโดยไม่ต้องกดออกจากระบบก่อน เพิ่มความสะดวกในการใช้เครื่องร่วมกัน
            openPinModal("สลับผู้ใช้ / ยืนยันสิทธิ์", roleRequired, callback);
        }
    } else {
        openPinModal("กรุณาเข้าสู่ระบบ", roleRequired, callback);
    }
};

window.updateUserSessionUI = function() {
    const loggedOutSpan = document.getElementById('session-logged-out');
    const loggedInSpan = document.getElementById('session-logged-in');
    if (loggedInUser) {
        if (loggedOutSpan) loggedOutSpan.style.display = 'none';
        if (loggedInSpan) {
            loggedInSpan.style.display = 'inline-flex';
            let shortName = String(loggedInUser.name || 'ผู้ใช้งาน');
            shortName = shortName.replace(/^(นาย|นางสาว|นาง|ด\.ช\.|ด\.ญ\.|คุณครู|ครู)\s*/, '');
            shortName = shortName.split(/\s+/)[0] || shortName;
            const nameEl = document.getElementById('user-session-name');
            if (nameEl) nameEl.innerText = shortName;
        }
    } else {
        if (loggedOutSpan) loggedOutSpan.style.display = 'inline-flex';
        if (loggedInSpan) loggedInSpan.style.display = 'none';
    }
};

window.logout = function() {
    loggedInUser = null;
    authenticatedAdminPin = null;
    if (window.SBWK_SESSION) window.SBWK_SESSION.clearUser();
    sessionStorage.removeItem("sbwk_admin_auth");
    sessionStorage.removeItem("sbwk_admin_user");
    sessionStorage.removeItem("sbwk_admin_pin");
    updateUserSessionUI();
    showToast("ออกจากระบบเรียบร้อยแล้ว");
};

window.triggerAdminFlow = function(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    requestLogin("ADMIN", (pinCode, userName) => {
        authenticatedAdminPin = pinCode;
        if (window.SBWK_SESSION) window.SBWK_SESSION.setUser({ name: userName || "Admin", role: "ADMIN", pin: pinCode });
        sessionStorage.setItem("sbwk_admin_auth", "true");
        sessionStorage.setItem("sbwk_admin_user", userName || "Admin");
        sessionStorage.setItem("sbwk_admin_pin", pinCode || "");
        window.location.href = "admin.html";
    });
};

/**
 * 6. บันทึกเช็คชื่อไปยัง Supabase Database และ Google Sheets
 */
async function saveAttendanceToSheet(pinCode, teacherName) {
    if (isSavingAttendance) return;
    if (!selectedRoom) {
        showToast("กรุณาเลือกห้องเรียนก่อนบันทึก", "error");
        return;
    }

    const db = getSupabase();
    if (!db) {
        showToast("ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาลองใหม่", "error");
        return;
    }

    const targetRoom = { grade: normalizeGradeLabel(selectedRoom.grade), room: String(selectedRoom.room || '').trim() };
    const targetDate = currentCheckingDate;
    const recordsSnapshot = (attendanceRecords || []).map(r => ({
        ...r,
        studentId: normalizeStudentId5(r.studentId)
    }));
    const checkerName = teacherName || (loggedInUser ? loggedInUser.name : '');

    isSavingAttendance = true;
    setLoader(true);

    try {
        // 1. เตรียมข้อมูล Sparse (บันทึกเฉพาะ ข ล ส ด ส่วนคนที่เป็น 'มา' ลบแถวเดิมของวันนี้ออก)
        const nonPresentRows = recordsSnapshot
            .filter(r => r.status !== 'มา' && r.status !== 'ม')
            .map(r => ({
                date: targetDate,
                grade: targetRoom.grade,
                room: targetRoom.room,
                student_id: r.studentId,
                status: translateStatusToAbbreviation(r.status)
            }));

        const presentStudentIds = recordsSnapshot
            .filter(r => r.status === 'มา' || r.status === 'ม')
            .map(r => r.studentId)
            .filter(Boolean);

        // Upsert ข้อมูลคนไม่มา (ข ล ส ด) ก่อน เพื่อไม่ให้ข้อมูลหายระหว่างทาง
        if (nonPresentRows.length > 0) {
            const { error: upsertAttErr } = await db.from('att').upsert(nonPresentRows, { onConflict: 'date,student_id' });
            if (upsertAttErr) throw upsertAttErr;
        }

        // ลบเฉพาะแถวของนักเรียนที่เปลี่ยนสถานะกลับมาเป็น 'มา'
        if (presentStudentIds.length > 0) {
            const chunkSize = 100;
            for (let i = 0; i < presentStudentIds.length; i += chunkSize) {
                const chunk = presentStudentIds.slice(i, i + chunkSize);
                const { error: delPresentErr } = await db.from('att')
                    .delete()
                    .eq('date', targetDate)
                    .in('student_id', chunk);
                if (delPresentErr) throw delPresentErr;
            }
        }

        // บันทึกสถานะห้องใน room_checks หลัง att สำเร็จแล้ว
        const roomCheckData = {
            date: targetDate,
            grade: targetRoom.grade,
            room: targetRoom.room,
            checked_by: checkerName,
            updated_at: new Date().toISOString()
        };
        const { error: rcErr } = await db.from('room_checks').upsert(roomCheckData, { onConflict: 'date,grade,room' });
        if (rcErr) throw rcErr;

        // 2. เมื่อ DB บันทึกสำเร็จ 100% จึงอัปเดต State ในหน้าจอ
        const summary = { Present: 0, Leave: 0, Absent: 0, Late: 0, Cut: 0, Total: recordsSnapshot.length };
        const fullRoom = `${targetRoom.grade}/${targetRoom.room}`;
        const presentIdSet = new Set(presentStudentIds);

        if (allStatsData && Array.isArray(allStatsData.logs)) {
            allStatsData.logs = allStatsData.logs.filter(log => !(log.date === targetDate && presentIdSet.has(log.studentId)));
        }

        recordsSnapshot.forEach(r => {
            if (r.status === "มา") summary.Present++;
            else if (r.status === "ลา") summary.Leave++;
            else if (r.status === "ขาด") summary.Absent++;
            else if (r.status === "สาย") summary.Late++;
            else if (r.status === "โดด") summary.Cut++;

            todayLogsDetails[r.studentId] = r.status;
            isAtRiskDataLoaded = false;

            if (allStatsData && r.status !== 'มา' && r.status !== 'ม') {
                let existing = allStatsData.logs.find(log => log.studentId === r.studentId && log.date === targetDate);
                if (existing) {
                    existing.status = r.status;
                    existing.room = fullRoom;
                    existing.grade = targetRoom.grade;
                    existing.roomNo = targetRoom.room;
                } else {
                    allStatsData.logs.push({
                        date: targetDate,
                        studentId: r.studentId,
                        name: r.fullName,
                        room: fullRoom,
                        grade: targetRoom.grade,
                        roomNo: targetRoom.room,
                        status: r.status
                    });
                }
            }
        });

        if (allStatsData) {
            if (!allStatsData.roomChecks) allStatsData.roomChecks = new Set();
            allStatsData.roomChecks.add(`${targetDate}_${fullRoom}`);
            if (!allStatsData.dates.includes(targetDate)) {
                allStatsData.dates.push(targetDate);
                allStatsData.dates.sort();
            }
            const monthStr = targetDate.substring(0, 7);
            if (allStatsData.availableMonths && !allStatsData.availableMonths.includes(monthStr)) {
                allStatsData.availableMonths.push(monthStr);
                allStatsData.availableMonths.sort();
            }
        }

        todayLogs[fullRoom] = summary;

        calculateOverallStats();
        renderRooms();
        showToast(`บันทึกการเช็คชื่อห้อง ${fullRoom} เรียบร้อย ⚡`, "success");
        showPreviewSummary();
    } catch (dbErr) {
        console.error("Supabase attendance sparse save error:", dbErr);
        showToast("บันทึกการเช็คชื่อไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่", "error");
    } finally {
        setLoader(false);
        isSavingAttendance = false;
    }
}


/**
 * 7. ส่วนสถิติย้อนหลัง (Statistics View)
 */
function computeStudentAttendanceCounts(logsList, targetRoom = "ALL", selectedMonth = "ALL") {
    const activeStudents = students.filter(s => String(s.status || '').trim() !== 'ออก' && Number(s.no) !== 99 && s.fullName && s.fullName.trim().length > 0);
    const targetStudents = targetRoom === "ALL"
        ? activeStudents
        : activeStudents.filter(s => `${s.grade}/${s.room}` === targetRoom);

    const countsMap = {};
    const explicitDatesByStudent = {};
    targetStudents.forEach(s => {
        countsMap[s.studentId] = {
            no: s.no,
            name: s.fullName,
            room: `${s.grade}/${s.room}`,
            Present: 0, Leave: 0, Absent: 0, Late: 0, Cut: 0, Total: 0
        };
        explicitDatesByStudent[s.studentId] = new Set();
    });

    (logsList || []).forEach(log => {
        if (!countsMap[log.studentId]) return;
        const st = translateAbbreviationToStatus(log.status);
        if (st === "มา") countsMap[log.studentId].Present++;
        else if (st === "ลา") countsMap[log.studentId].Leave++;
        else if (st === "ขาด") countsMap[log.studentId].Absent++;
        else if (st === "สาย") countsMap[log.studentId].Late++;
        else if (st === "โดด") countsMap[log.studentId].Cut++;
        if (log.date) explicitDatesByStudent[log.studentId].add(log.date);
    });

    // นับวันมาเรียนอัตโนมัติสำหรับทุกวันที่ห้องถูกเช็คชื่อ (roomChecks) แล้วนักเรียนคนนั้นไม่มีรายการ ข/ล/ส/ด/ม ใน att ของวันดังกล่าว
    const roomCheckedDays = {};
    if (allStatsData && allStatsData.roomChecks) {
        allStatsData.roomChecks.forEach(entry => {
            const sepIdx = entry.indexOf('_');
            if (sepIdx <= 0) return;
            const dateStr = entry.substring(0, sepIdx);
            const rKey = entry.substring(sepIdx + 1);
            const logMonth = dateStr.substring(0, 7);
            if (selectedMonth === "ALL" || logMonth === selectedMonth) {
                if (!roomCheckedDays[rKey]) roomCheckedDays[rKey] = new Set();
                roomCheckedDays[rKey].add(dateStr);
            }
        });
    }

    Object.keys(countsMap).forEach(id => {
        const item = countsMap[id];
        const checkedSet = roomCheckedDays[item.room];
        if (checkedSet) {
            const explicitSet = explicitDatesByStudent[id];
            checkedSet.forEach(dStr => {
                if (!explicitSet.has(dStr)) {
                    item.Present++;
                }
            });
        }
        item.Total = item.Present + item.Leave + item.Absent + item.Late + item.Cut;
    });

    return countsMap;
}

async function fetchAndRenderStats() {
    // โหลดประวัติทั้งหมดมาไว้ในแรมหากยังไม่มี หรือหากข้อมูลโครงสร้างสถิติล่าสุดยังไม่ครบ
    if (!allStatsData || !allStatsData.dates || !allStatsData.availableMonths) {
        setLoader(true);
        try {
            await fetchStatsDataOnce(true);
        } catch (e) {
            showToast("ข้อผิดพลาดในการเชื่อมต่อดึงสถิติ", "error");
            setLoader(false);
            return false;
        }
        setLoader(false);
    }
    
    if (!allStatsData || !allStatsData.dates) {
        const chartContainer = document.getElementById("stats-school-chart");
        if (chartContainer) chartContainer.innerHTML = '<div style="text-align:center; padding:30px; color:var(--text-muted);">ไม่มีข้อมูลสถิติประวัติการมาเรียน</div>';
        return false;
    }
    
    const selectedMonthEl = document.getElementById("stats-month-select");
    const selectedRoomEl = document.getElementById("stats-room-select");
    const selectedMonth = selectedMonthEl ? selectedMonthEl.value : "ALL";
    const selectedRoom = selectedRoomEl ? selectedRoomEl.value : "ALL";
    
    // อัปเดต Dropdown เดือนจากข้อมูลที่มีในแรม
    updateMonthDropdown(allStatsData.availableMonths, selectedMonth);
    
    const filteredLogs = [];
    const roomDatesWithActivity = new Set();
    allStatsData.logs.forEach(log => {
        const logMonth = log.date.substring(0, 7);
        const matchMonth = (selectedMonth === "ALL" || logMonth === selectedMonth);
        const matchRoom = (selectedRoom === "ALL" || log.room === selectedRoom);
        if (matchMonth && matchRoom) {
            filteredLogs.push(log);
            roomDatesWithActivity.add(log.date);
        }
    });

    if (selectedRoom !== "ALL" && allStatsData.roomChecks) {
        allStatsData.roomChecks.forEach(entry => {
            const sepIdx = entry.indexOf('_');
            if (sepIdx <= 0) return;
            const dStr = entry.substring(0, sepIdx);
            const rKey = entry.substring(sepIdx + 1);
            if (rKey === selectedRoom && (selectedMonth === "ALL" || dStr.substring(0, 7) === selectedMonth)) {
                roomDatesWithActivity.add(dStr);
            }
        });
    }
    
    const filteredDates = [];
    allStatsData.dates.forEach(date => {
        const logMonth = date.substring(0, 7);
        const matchMonth = (selectedMonth === "ALL" || logMonth === selectedMonth);
        const matchRoomDate = (selectedRoom === "ALL" || roomDatesWithActivity.has(date));
        if (matchMonth && matchRoomDate) {
            filteredDates.push(date);
        }
    });
    
    if (typeof renderSchoolTrendChart === 'function') {
        renderSchoolTrendChart(filteredLogs, filteredDates);
    }
    
    if (activeStatsTab === "accumulated") {
        renderAccumulatedStats(filteredLogs, selectedRoom);
    } else {
        renderDailyGridStats(filteredLogs, filteredDates, selectedRoom);
    }
    return true;
}

let schoolTrendChart = null;
async function renderSchoolTrendChart(logs, datesList) {
    const chartEl = document.getElementById("stats-school-chart");
    if (!chartEl) return;
    
    if (typeof ApexCharts === "undefined") {
        const loaded = await ensureApexChartsLoaded();
        if (!loaded || typeof ApexCharts === "undefined") {
            chartEl.innerHTML = '<div style="text-align: center; color: var(--color-absent); padding-top: 80px;">ไม่สามารถโหลดกราฟสถิติได้ (กรุณาตรวจสอบอินเทอร์เน็ต)</div>';
            return;
        }
    }
    
    if (datesList.length === 0) {
        chartEl.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding-top: 100px;">ไม่พบข้อมูลสถิติในช่วงเวลาที่เลือก</div>';
        if (schoolTrendChart) {
            schoolTrendChart.destroy();
            schoolTrendChart = null;
        }
        return;
    }
    
    const sortedDates = datesList.slice().sort();
    const seriesPresent = [];
    const seriesLeave = [];
    const seriesAbsent = [];
    const seriesLate = [];
    const seriesCut = [];
    
    const selectedRoomFilter = document.getElementById("stats-room-select") ? document.getElementById("stats-room-select").value : "ALL";
    sortedDates.forEach(date => {
        let pCount = 0, lCount = 0, aCount = 0, lateCount = 0, cutCount = 0;
        const perRoomCounts = {};

        logs.forEach(log => {
            if (log.date === date) {
                const rKey = log.room || `${log.grade}/${log.roomNo}`;
                if (!perRoomCounts[rKey]) perRoomCounts[rKey] = { explicitPresent: 0, nonPresentIds: new Set() };
                const st = translateAbbreviationToStatus(log.status);
                if (st === "มา") {
                    perRoomCounts[rKey].explicitPresent++;
                } else {
                    perRoomCounts[rKey].nonPresentIds.add(log.studentId);
                    if (st === "ลา") lCount++;
                    else if (st === "ขาด") aCount++;
                    else if (st === "สาย") lateCount++;
                    else if (st === "โดด") cutCount++;
                }
            }
        });

        // คำนวณยอด "มา" แยกตามแต่ละห้องที่เช็คชื่อ (รองรับทั้งข้อมูลแบบ Sparse และห้องที่มีข้อมูล "มา" เดิมปนอยู่)
        const activeRoomsCounted = new Set();
        if (allStatsData && allStatsData.roomChecks && typeof students !== 'undefined' && students.length > 0) {
            allStatsData.roomChecks.forEach(entry => {
                if (!entry.startsWith(date + '_')) return;
                const rKey = entry.substring(date.length + 1);
                if (selectedRoomFilter !== "ALL" && rKey !== selectedRoomFilter) return;
                activeRoomsCounted.add(rKey);
                const [g, rm] = rKey.split('/');
                const totalInRoom = students.filter(s => s.grade === g && s.room === rm && String(s.status || '').trim() !== 'ออก' && Number(s.no) !== 99).length;
                const rcInfo = perRoomCounts[rKey];
                const nonPresentInRoom = rcInfo ? rcInfo.nonPresentIds.size : 0;
                const explicitP = rcInfo ? rcInfo.explicitPresent : 0;
                if (explicitP > 0 && explicitP >= (totalInRoom - nonPresentInRoom)) {
                    pCount += explicitP;
                } else {
                    pCount += Math.max(explicitP, totalInRoom - nonPresentInRoom);
                }
            });
        }
        Object.keys(perRoomCounts).forEach(rKey => {
            if (!activeRoomsCounted.has(rKey)) {
                pCount += perRoomCounts[rKey].explicitPresent;
            }
        });

        seriesPresent.push(pCount);
        seriesLeave.push(lCount);
        seriesAbsent.push(aCount);
        seriesLate.push(lateCount);
        seriesCut.push(cutCount);
    });
    
    const thMonthsAbbr = {
        "01": "ม.ค.", "02": "ก.พ.", "03": "มี.ค.", "04": "เม.ย.", "05": "พ.ค.", "06": "มิ.ย.",
        "07": "ก.ค.", "08": "ส.ค.", "09": "ก.ย.", "10": "ต.ค.", "11": "พ.ย.", "12": "ธ.ค."
    };
    
    const categories = sortedDates.map(date => {
        const parts = date.split("-");
        const mKey = String(parts[1] || '').padStart(2, '0');
        return `${parseInt(parts[2], 10) || parts[2]} ${thMonthsAbbr[mKey] || parts[1]}`;
    });
    
    const options = {
        series: [
            { name: 'มา', data: seriesPresent },
            { name: 'ลา', data: seriesLeave },
            { name: 'สาย', data: seriesLate },
            { name: 'ขาด', data: seriesAbsent },
            { name: 'โดด', data: seriesCut }
        ],
        chart: {
            type: 'area',
            height: 300,
            toolbar: { show: true, tools: { download: false, selection: true, zoom: true, zoomin: true, zoomout: true, pan: true, reset: true } },
            zoom: { enabled: true },
            fontFamily: 'Sarabun, sans-serif',
            animations: { enabled: true, easing: 'easeinout', speed: 800 }
        },
        colors: ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6'],
        dataLabels: { enabled: false },
        stroke: { curve: 'smooth', width: 2 },
        xaxis: {
            categories: categories,
            tooltip: { enabled: false }
        },
        yaxis: {
            title: { text: 'จำนวน (คน)' },
            labels: { formatter: function (val) { return val.toFixed(0); } }
        },
        fill: {
            type: 'gradient',
            gradient: { shadeIntensity: 1, opacityFrom: 0.4, opacityTo: 0.05, stops: [0, 100] }
        },
        legend: { position: 'top', horizontalAlign: 'center' },
        tooltip: { theme: 'light' }
    };
    
    chartEl.innerHTML = "";
    if (schoolTrendChart) {
        schoolTrendChart.destroy();
    }
    try {
        schoolTrendChart = new ApexCharts(chartEl, options);
        schoolTrendChart.render();
    } catch (e) {
        console.error("ApexCharts error:", e);
    }
}

function updateMonthDropdown(monthsList, currentValue) {
    const select = document.getElementById("stats-month-select");
    if (!select) return;
    select.innerHTML = '<option value="ALL">ทั้งภาคเรียน</option>';
    
    const thMonths = {
        "01": "มกราคม", "02": "กุมภาพันธ์", "03": "มีนาคม", "04": "เมษายน", "05": "พฤษภาคม", "06": "มิถุนายน",
        "07": "กรกฎาคม", "08": "สิงหาคม", "09": "กันยายน", "10": "ตุลาคม", "11": "พฤศจิกายน", "12": "ธันวาคม"
    };
    
    monthsList.forEach(m => {
        const parts = m.split("-");
        const rawYr = parseInt(parts[0], 10);
        const yr = !isNaN(rawYr) ? (rawYr > 2400 ? rawYr : rawYr + 543) : parts[0];
        const mKey = String(parts[1] || '').padStart(2, '0');
        const moName = thMonths[mKey] || parts[1];
        
        const option = document.createElement("option");
        option.value = m;
        option.innerText = `${moName} ${yr}`;
        
        if (m === currentValue) option.selected = true;
        select.appendChild(option);
    });
}

function renderAccumulatedStats(logs, targetRoom) {
    const tbody = document.getElementById("stats-accumulated-tbody");
    if (!tbody) return;
    tbody.innerHTML = "";

    const selectedMonth = document.getElementById("stats-month-select") ? document.getElementById("stats-month-select").value : "ALL";
    const countsMap = computeStudentAttendanceCounts(logs, targetRoom, selectedMonth);
    
    const statusFilter = document.getElementById("stats-status-select") ? document.getElementById("stats-status-select").value : "ALL";
    
    const sortedStudentIds = Object.keys(countsMap).sort((a,b) => {
        const roomA = countsMap[a].room;
        const roomB = countsMap[b].room;
        if (roomA !== roomB) return roomA.localeCompare(roomB, 'th', { numeric: true });
        return (Number(countsMap[a].no) || 0) - (Number(countsMap[b].no) || 0);
    });
    
    let renderedCount = 0;
    
    sortedStudentIds.forEach(id => {
        const item = countsMap[id];
        let shouldShow = false;
        
        if (statusFilter === "ALL") {
            shouldShow = true;
        } else if (statusFilter === "ABSENT" && item.Absent > 0) {
            shouldShow = true;
        } else if (statusFilter === "LEAVE" && item.Leave > 0) {
            shouldShow = true;
        } else if (statusFilter === "LATE" && item.Late > 0) {
            shouldShow = true;
        } else if (statusFilter === "CUT" && item.Cut > 0) {
            shouldShow = true;
        }
        
        if (!shouldShow) return;
        
        renderedCount++;
        const tr = document.createElement("tr");
        const totalDays = item.Present + item.Leave + item.Absent + item.Late + item.Cut;
        let percent = 0;
        if (totalDays > 0) {
            const totalPresent = item.Present + item.Late + item.Cut;
            percent = Math.round((totalPresent / totalDays) * 100);
        }
        
        tr.innerHTML = `
            <td style="text-align: center; padding: 10px 8px;">${escapeHtml(item.no || renderedCount)}</td>
            <td style="padding: 10px 8px;">
                <div style="font-weight: 500; color: var(--text-main); margin-bottom: 4px; line-height: 1.3;">
                    ${escapeHtml(item.name)} <span class="mobile-only-inline" style="color: var(--text-muted); font-size: 12px; margin-left: 4px; white-space: nowrap;">(ชั้น ${escapeHtml(item.room)})</span>
                </div>
                <div class="mobile-only-flex" style="font-size: 12px; gap: 6px; flex-wrap: wrap;">
                    <span style="color: var(--color-present); white-space: nowrap;">ม.${item.Present}</span>
                    <span style="color: var(--color-leave); white-space: nowrap;">ล.${item.Leave}</span>
                    <span style="color: var(--color-absent); white-space: nowrap;">ข.${item.Absent}</span>
                    <span style="color: var(--color-late); white-space: nowrap;">ส.${item.Late}</span>
                    <span style="color: var(--color-cut); white-space: nowrap;">ด.${item.Cut}</span>
                </div>
            </td>
            <td class="desktop-only" style="text-align: center; padding: 10px 8px;">${escapeHtml(item.room)}</td>
            <td class="desktop-only" style="text-align: center; padding: 10px 8px; color: var(--color-present); font-weight: 600;">${item.Present}</td>
            <td class="desktop-only" style="text-align: center; padding: 10px 8px; color: var(--color-leave); font-weight: 600;">${item.Leave}</td>
            <td class="desktop-only" style="text-align: center; padding: 10px 8px; color: var(--color-absent); font-weight: 600;">${item.Absent}</td>
            <td class="desktop-only" style="text-align: center; padding: 10px 8px; color: var(--color-late); font-weight: 600;">${item.Late}</td>
            <td class="desktop-only" style="text-align: center; padding: 10px 8px; color: var(--color-cut); font-weight: 600;">${item.Cut}</td>
            <td style="text-align: center; padding: 10px 8px;">
                <strong style="color: ${percent >= 80 ? 'var(--color-present)' : (percent >= 60 ? 'var(--color-late)' : 'var(--color-absent)')};">${percent}%</strong>
            </td>
        `;
        tbody.appendChild(tr);
    });
    
    if (renderedCount === 0) {
        tbody.innerHTML = '<tr><td colspan="9" class="txt-center" style="color: var(--text-muted); padding: 30px;">ไม่พบข้อมูลสถิตินักเรียนตามเงื่อนไขที่เลือก</td></tr>';
    }
}

function renderDailyGridStats(logs, datesList, targetRoom, tableId = "stats-daily-grid-table") {
    const table = document.getElementById(tableId);
    if (!table) return;
    table.innerHTML = "";
    
    const infoText = document.getElementById("daily-stats-info-text");
    if (infoText) {
        if (targetRoom === "ALL") {
            infoText.innerHTML = '<i class="fa-solid fa-info-circle"></i> ตารางแสดงข้อมูลสถิติของทุกระดับชั้น';
        } else {
            infoText.innerHTML = `<i class="fa-solid fa-info-circle"></i> ตารางแสดงข้อมูลสถิติของห้อง: <strong>ชั้น ${escapeHtml(targetRoom)}</strong>`;
        }
    }
    
    const sortedDates = datesList.slice().sort();
    
    const activeStudents = students.filter(s => String(s.status || '').trim() !== 'ออก' && Number(s.no) !== 99 && s.fullName && s.fullName.trim().length > 0);
    let roomStudents = [];
    if (targetRoom === "ALL") {
        roomStudents = activeStudents.slice().sort((a, b) => {
            const roomA = `${a.grade}/${a.room}`;
            const roomB = `${b.grade}/${b.room}`;
            if (roomA !== roomB) return roomA.localeCompare(roomB, 'th', { numeric: true });
            return (Number(a.no) || 0) - (Number(b.no) || 0);
        });
    } else {
        roomStudents = activeStudents.filter(s => `${s.grade}/${s.room}` === targetRoom).sort((a,b) => (Number(a.no) || 0) - (Number(b.no) || 0));
    }
    
    const topScrollContainer = document.getElementById('stats-daily-top-scroll-container');
    if (roomStudents.length === 0) {
        table.innerHTML = '<tr><td style="padding: 30px; color: var(--text-muted);">ไม่พบรายชื่อนักเรียนในห้องเรียนนี้</td></tr>';
        if (tableId === "stats-daily-grid-table" && topScrollContainer) topScrollContainer.style.display = 'none';
        return;
    }
    
    if (sortedDates.length === 0) {
        table.innerHTML = '<tr><td style="padding: 30px; color: var(--text-muted);">ไม่พบประวัติการเช็คชื่อของห้องนี้ในรอบเดือนที่เลือก</td></tr>';
        if (tableId === "stats-daily-grid-table" && topScrollContainer) topScrollContainer.style.display = 'none';
        return;
    }
    
    let headerHtml = `<tr>
        <th class="col-student-name" style="vertical-align: bottom; padding-bottom: 12px;">เลขที่ / รายชื่อนักเรียน</th>
    `;
    
    const thMonthsAbbr = {
        "01": "ม.ค.", "02": "ก.พ.", "03": "มี.ค.", "04": "เม.ย.", "05": "พ.ค.", "06": "มิ.ย.",
        "07": "ก.ค.", "08": "ส.ค.", "09": "ก.ย.", "10": "ต.ค.", "11": "พ.ย.", "12": "ธ.ค."
    };
    
    sortedDates.forEach(date => {
        const parts = date.split("-");
        const d = parseInt(parts[2], 10);
        const mKey = String(parts[1] || '').padStart(2, '0');
        let m = thMonthsAbbr[mKey] || "";
        const rawY = parseInt(parts[0], 10);
        const yBE = !isNaN(rawY) ? (rawY > 2400 ? rawY : rawY + 543) : parts[0];
        const y = String(yBE).slice(-2);
        const displayDate = `${d}<br>${m}<br>${y}`;
        headerHtml += `<th style="text-align: center; vertical-align: middle; line-height: 1.2; font-size: 11px; padding: 12px 5px; color: var(--text-main);">${displayDate}</th>`;
    });
    headerHtml += "</tr>";
    
    const logsLookup = {};
    logs.forEach(log => {
        logsLookup[`${log.studentId}_${log.date}`] = log.status;
    });

    const roomChecksSet = (allStatsData && allStatsData.roomChecks) ? allStatsData.roomChecks : new Set();
    
    let bodyHtml = "";
    roomStudents.forEach((s, index) => {
        bodyHtml += `<tr>
            <td class="col-student-name">${escapeHtml(s.no || (index + 1))}. ${escapeHtml(s.fullName)} ${targetRoom === "ALL" ? `<span style="font-size: 0.85em; color: var(--text-muted);">(${escapeHtml(s.grade)}/${escapeHtml(s.room)})</span>` : ""}</td>
        `;
        
        sortedDates.forEach(date => {
            const status = logsLookup[`${s.studentId}_${date}`] || "";
            const isRoomChecked = roomChecksSet.has(`${date}_${s.grade}/${s.room}`);
            let statusChar = "";
            let classStyle = "";
            
            if (status) {
                const st = translateAbbreviationToStatus(status);
                if (st === "มา") { statusChar = "ม"; classStyle = "status-present"; }
                else if (st === "ลา") { statusChar = "ล"; classStyle = "status-leave"; }
                else if (st === "ขาด") { statusChar = "ข"; classStyle = "status-absent"; }
                else if (st === "สาย") { statusChar = "ส"; classStyle = "status-late"; }
                else if (st === "โดด") { statusChar = "ด"; classStyle = "status-cut"; }
            } else if (isRoomChecked) {
                statusChar = "ม";
                classStyle = "status-present";
            } else {
                statusChar = "-";
                classStyle = "status-none";
            }
            
            bodyHtml += `<td class="txt-center"><span class="status-badge ${classStyle}">${statusChar}</span></td>`;
        });
        
        bodyHtml += `</tr>`;
    });
    
    table.innerHTML = `
        <thead>${headerHtml}</thead>
        <tbody>${bodyHtml}</tbody>
    `;

    if (tableId === "stats-daily-grid-table") {
        syncTopScrollbar('stats-daily-table-wrap', 'stats-daily-top-scroll-wrap', 'stats-daily-top-scroll-inner', 'stats-daily-top-scroll-container');
    }
}

// ฟังก์ชันเลื่อนดูตารางแนวนอนและซิงค์สกอร์บาร์ด้านบน
window.scrollDailyTable = function(delta, tableWrapId) {
    const tableWrap = document.getElementById(tableWrapId);
    if (tableWrap) {
        tableWrap.scrollBy({ left: delta, behavior: 'smooth' });
    }
};

window.syncTopScrollbar = function(tableWrapId, topScrollWrapId, topInnerId, containerId) {
    const tableWrap = document.getElementById(tableWrapId);
    const topScrollWrap = document.getElementById(topScrollWrapId);
    const topInner = document.getElementById(topInnerId);
    const container = document.getElementById(containerId);
    if (!tableWrap || !topScrollWrap || !topInner || !container) return;

    bindTwoWayScroll(tableWrapId, topScrollWrapId);

    const updateWidth = () => {
        const table = tableWrap.querySelector('table');
        if (!table) return;
        const scrollWidth = table.scrollWidth || tableWrap.scrollWidth;
        const clientWidth = tableWrap.clientWidth;

        if (scrollWidth > clientWidth + 10) {
            container.style.display = 'block';
            const overflowPx = scrollWidth - clientWidth;
            topInner.style.width = (topScrollWrap.clientWidth + overflowPx) + 'px';
            if (Math.abs(topScrollWrap.scrollLeft - tableWrap.scrollLeft) > 1) {
                topScrollWrap.scrollLeft = tableWrap.scrollLeft;
            }
        } else {
            container.style.display = 'none';
        }
    };

    requestAnimationFrame(() => {
        updateWidth();
        setTimeout(updateWidth, 120);
    });
};

function bindTwoWayScroll(tableWrapId, topScrollWrapId) {
    const tableWrap = document.getElementById(tableWrapId);
    const topScrollWrap = document.getElementById(topScrollWrapId);
    if (!tableWrap || !topScrollWrap) return;
    if (tableWrap._topScrollBound) return;
    tableWrap._topScrollBound = true;

    let isSyncing = false;

    topScrollWrap.addEventListener('scroll', () => {
        if (isSyncing) return;
        isSyncing = true;
        tableWrap.scrollLeft = topScrollWrap.scrollLeft;
        requestAnimationFrame(() => { isSyncing = false; });
    }, { passive: true });

    tableWrap.addEventListener('scroll', () => {
        if (isSyncing) return;
        isSyncing = true;
        topScrollWrap.scrollLeft = tableWrap.scrollLeft;
        requestAnimationFrame(() => { isSyncing = false; });
    }, { passive: true });

    if (window.ResizeObserver) {
        const ro = new ResizeObserver(() => {
            const table = tableWrap.querySelector('table');
            if (!table) return;
            const scrollWidth = table.scrollWidth || tableWrap.scrollWidth;
            const clientWidth = tableWrap.clientWidth;
            const topInner = topScrollWrap.firstElementChild;
            const container = topScrollWrap.parentElement;
            if (scrollWidth > clientWidth + 10) {
                if (container) container.style.display = 'block';
                const overflowPx = scrollWidth - clientWidth;
                if (topInner) topInner.style.width = (topScrollWrap.clientWidth + overflowPx) + 'px';
            } else {
                if (container) container.style.display = 'none';
            }
        });
        ro.observe(tableWrap);
    }
}

/**
 * 8. เมนูบันทึกความประพฤติ (Misconduct View) - ย้ายไปจัดการที่ misconduct.html แล้ว
 */

/**
 * 9. หน้าลงทะเบียนผู้ใช้งาน (Register Modal) - นำ เพิ่มครูใหม่ ไปไว้ล่างสุด
 */
function openRegisterModal() {
    const select = document.getElementById("reg-teacher-select");
    select.innerHTML = '<option value="">-- กรุณาเลือก --</option>';
    
    // แสดงรายชื่อครูทั่วไปและครูวิชาการเพื่อให้ตั้ง/แก้ PIN ได้สะดวก แต่ซ่อนบัญชี ADMIN และฝ่ายกิจการฯ ไว้ป้องกันการสวมสิทธิ์
    users.forEach(u => {
        const lowerName = String(u.name || "").trim().toLowerCase();
        if (!isHighPrivilegeRole(u.role) && lowerName !== "admin") {
            const option = document.createElement("option");
            option.value = u.name;
            option.innerText = `${u.name} ${u.code ? '(' + u.code + ')' : ''} ${u.hasPin ? '✅' : '❌'}`;
            select.appendChild(option);
        }
    });
    
    // เอาตัวเลือก "เพิ่มครูใหม่" ไปไว้ล่างสุดของตัวเลือก
    const newOption = document.createElement("option");
    newOption.value = "NEW_TEACHER";
    newOption.innerText = "** เพิ่มครูคนใหม่ **";
    select.appendChild(newOption);
    
    document.getElementById("reg-new-teacher-wrapper").classList.add("hidden");
    document.getElementById("reg-new-teacher-name").value = "";
    document.getElementById("reg-teacher-pin").value = ""; // ล้างรหัส PIN
    document.getElementById("modal-pin").classList.remove("active"); // ปิดหน้าจอ PIN
    document.getElementById("modal-register").classList.add("active");
}

function getNextAvailableTeacherCode() {
    let maxNum = 0;
    (users || []).forEach(u => {
        const m = String(u.code || "").trim().match(/^T(\d+)$/i);
        if (m) {
            const num = parseInt(m[1], 10);
            if (num > maxNum) maxNum = num;
        }
    });
    return 'T' + String(maxNum + 1).padStart(3, '0');
}

async function handleRegisterSubmit() {
    const selectVal = document.getElementById("reg-teacher-select").value;
    const pinVal = document.getElementById("reg-teacher-pin").value.trim();
    let name = selectVal;
    
    if (selectVal === "NEW_TEACHER") {
        name = document.getElementById("reg-new-teacher-name").value.trim();
        if (!name) {
            showToast("กรุณาระบุชื่อ-นามสกุลครูท่านใหม่", "error");
            return;
        }
    }
    
    if (!selectVal) {
        showToast("กรุณาเลือกรายชื่อผู้ต้องการลงทะเบียน", "error");
        return;
    }

    const existingUser = users.find(u => String(u.name || "").trim().toLowerCase() === name.trim().toLowerCase());
    if (name.trim().toLowerCase() === "admin" || (existingUser && isHighPrivilegeRole(existingUser.role))) {
        showToast("บัญชีผู้ดูแลระบบและฝ่ายกิจการฯ สงวนสิทธิ์แก้ไขจากหน้าแอดมินเท่านั้น", "error");
        return;
    }
    
    if (!/^[0-9]{4}$/.test(pinVal)) {
        showToast("กรุณากรอกรหัส PIN เป็นตัวเลข 4 หลัก (0-9 เท่านั้น)", "error");
        return;
    }

    if (pinVal === "9999") {
        showToast("ไม่อนุญาตให้ใช้รหัส 9999 กรุณาตั้งรหัส 4 หลักอื่น", "error");
        return;
    }
    
    // ตรวจสอบว่า PIN ซ้ำกับผู้ใช้งานคนอื่นหรือไม่
    const duplicateUser = users.find(u => String(u.pin || "").trim() === String(pinVal).trim() && String(u.name || "").trim() !== (existingUser ? existingUser.name : name));
    if (duplicateUser) {
        showToast("รหัส PIN นี้ถูกใช้งานโดยคุณครูท่านอื่นแล้ว กรุณาตั้งรหัสอื่น", "error");
        return;
    }

    // ถ้าครูคนนี้มี PIN อยู่แล้ว ให้ถามยืนยันสั้นๆ เพื่อกันกดเลือกชื่อเพื่อนผิดคน (ยังคงตั้งใหม่ได้สะดวกกรณีลืม PIN)
    if (existingUser && existingUser.hasPin && String(existingUser.pin || "").trim().length === 4) {
        if (!confirm(`คุณครู "${existingUser.name}" มีรหัส PIN อยู่แล้ว\nต้องการตั้งรหัส PIN ใหม่แทนของเดิมหรือไม่?`)) {
            return;
        }
    }
    
    const targetName = existingUser ? existingUser.name : name;
    const existingRole = existingUser ? (normalizeRoleUpper(existingUser.role) || 'TEACHER') : 'TEACHER';
    const existingCode = existingUser ? (existingUser.code || '') : '';
    const saved = await saveUserRegistration(targetName, existingCode, pinVal, existingRole);
    if (saved) {
        document.getElementById("modal-register").classList.remove("active");
    }
}

async function saveUserRegistration(name, code, pinCode, role) {
    setLoader(true);
    const assignedCode = code || getNextAvailableTeacherCode();
    
    const db = getSupabase();
    if (db) {
        try {
            // ตรวจสอบ PIN ซ้ำในฐานข้อมูลจริงก่อน upsert ป้องกันชนกับบัญชีที่เพิ่งเพิ่มใหม่
            const { data: dupRows, error: dupErr } = await db.from('usr').select('name').eq('pin', pinCode);
            if (!dupErr && dupRows && dupRows.some(r => r.name !== name)) {
                showToast("รหัส PIN นี้ถูกใช้งานในระบบแล้ว กรุณาตั้งรหัสอื่น", "error");
                return false;
            }

            const { error } = await db.from('usr').upsert({
                code: assignedCode,
                name: name,
                pin: pinCode,
                role: role || 'TEACHER'
            }, { onConflict: 'name' });
            if (error) throw error;
            
            showToast(`ลงทะเบียนคุณครู ${name} (${assignedCode}) เรียบร้อย ⚡`);
            let existingUser = users.find(u => u.name === name);
            if (existingUser) {
                existingUser.code = assignedCode;
                existingUser.pin = pinCode;
                existingUser.hasPin = true;
            } else {
                users.push({
                    code: assignedCode,
                    name: name,
                    role: role || 'TEACHER',
                    pin: pinCode,
                    hasPin: true
                });
            }
            if (typeof populateTeacherDropdowns === 'function') populateTeacherDropdowns();
            return true;
        } catch (dbErr) {
            console.error("Supabase saveUserRegistration error:", dbErr);
            showToast("เกิดข้อผิดพลาดในการลงทะเบียน", "error");
            return false;
        } finally {
            setLoader(false);
        }
    } else {
        setLoader(false);
        showToast("ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาลองใหม่", "error");
        return false;
    }
}

/**
 * เรนเดอร์ตารางรายชื่อครูในส่วนแก้ไขสถานะของหน้าแอดมิน
 */
function renderAdminTeachers() {
    const tbody = document.getElementById("admin-teacher-list-tbody");
    tbody.innerHTML = "";
    document.getElementById("admin-teacher-unsaved-msg").style.display = "none";
    
    if (users.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="txt-center" style="color: var(--text-muted);">ไม่มีรายการข้อมูลผู้ใช้งานครู</td></tr>';
        return;
    }
    
    users.forEach(u => {
        const tr = document.createElement("tr");
        const safeNameAttr = escapeHtml(u.name);
        const safeCode = escapeHtml(u.code || '-');
        const safePinAttr = escapeHtml(u.pin || '');
        const normRole = normalizeRoleUpper(u.role);
        
        const roleSelectHtml = `
            <select class="admin-role-select" data-name="${safeNameAttr}">
                <option value="TEACHER" ${normRole === 'TEACHER' ? 'selected' : ''}>TEACHER</option>
                <option value="ACADEMIC" ${normRole === 'ACADEMIC' ? 'selected' : ''}>ACADEMIC (ครูวิชาการ)</option>
                <option value="STUDENT_AFFAIRS" ${normRole === 'STUDENT_AFFAIRS' || u.role === 'กิจการนักเรียน' ? 'selected' : ''}>STUDENT_AFFAIRS</option>
                <option value="ADMIN" ${normRole === 'ADMIN' ? 'selected' : ''}>ADMIN</option>
            </select>
        `;
        
        const isSelfAdmin = u.name === "Admin";
        
        tr.innerHTML = `
            <td style="text-align: center; font-family: monospace; font-weight: 700; color: #2563eb;">${safeCode}</td>
            <td><strong>${safeNameAttr}</strong></td>
            <td>
                <input type="text" class="admin-pin-input form-control" data-name="${safeNameAttr}" value="${safePinAttr}" placeholder="ยังไม่ตั้ง" maxlength="4" style="font-family: monospace; letter-spacing: 2px; width: 85px; text-align: center; padding: 4px; display: inline-block; font-size: 0.9rem;" pattern="[0-9]{4}">
            </td>
            <td>${roleSelectHtml}</td>
            <td class="txt-center">
                <button class="delete-btn btn-delete-teacher" data-name="${safeNameAttr}" title="ลบครูผู้ใช้" ${isSelfAdmin ? 'disabled style="opacity: 0.5; cursor: not-allowed;"' : ''}>
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </td>
        `;
        
        // เมื่อมีการเปลี่ยนบทบาท หรือแก้ไขรหัสผ่าน จะโชว์ข้อความเตือนให้กดบันทึก
        const select = tr.querySelector(".admin-role-select");
        select.onchange = () => {
            document.getElementById("admin-teacher-unsaved-msg").style.display = "inline-block";
        };
        
        const pinInput = tr.querySelector(".admin-pin-input");
        if (pinInput) {
            pinInput.oninput = () => {
                document.getElementById("admin-teacher-unsaved-msg").style.display = "inline-block";
            };
        }
        
        // จัดการลบบัญชีครู
        const delBtn = tr.querySelector(".btn-delete-teacher");
        if (delBtn && !isSelfAdmin) {
            delBtn.onclick = () => {
                const modal = document.getElementById("modal-confirm-delete-user");
                document.getElementById("delete-user-target-name").innerText = u.name;
                modal.classList.add("active");
                
                document.getElementById("btn-cancel-delete-user-modal").onclick = () => {
                    modal.classList.remove("active");
                };
                
                document.getElementById("btn-confirm-delete-user-modal").onclick = () => {
                    modal.classList.remove("active");
                    requestLogin("ADMIN", async (pin) => {
                        authenticatedAdminPin = pin;
                        setLoader(true);
                        const db = getSupabase();
                        if (db) {
                            try {
                                const { error } = await db.from('usr').delete().eq('name', u.name);
                                if (error) throw error;
                                showToast(`ลบบัญชีผู้ใช้ของ ${u.name} สำเร็จ ⚡`);
                                users = users.filter(usr => usr.name !== u.name);
                                renderAdminTeachers();
                                if (typeof populateTeacherDropdowns === 'function') populateTeacherDropdowns();
                            } catch (dbErr) {
                                console.error("Supabase deleteUser error:", dbErr);
                                showToast("เกิดข้อผิดพลาดในการลบผู้ใช้", "error");
                            } finally {
                                setLoader(false);
                            }
                        } else {
                            setLoader(false);
                        }
                    });
                };
            };
        }
        
        tbody.appendChild(tr);
    });
}

/**
 * บันทึกบทบาทครูทั้งหมด (Batch Save)
 */
document.getElementById("btn-save-all-teachers").onclick = () => {
    const selects = document.querySelectorAll(".admin-role-select");
    const updates = [];
    let invalidPinUser = null;
    
    selects.forEach(sel => {
        const name = sel.getAttribute("data-name");
        const rowEl = sel.closest("tr");
        const pinInput = rowEl ? rowEl.querySelector(".admin-pin-input") : null;
        const pinVal = pinInput ? pinInput.value.trim() : "";
        
        if (pinVal && (pinVal.length !== 4 || !/^\d{4}$/.test(pinVal))) {
            invalidPinUser = name;
            return;
        }
        
        updates.push({
            name: name,
            role: sel.value,
            pin: pinVal
        });
    });
    
    if (invalidPinUser) {
        showToast(`รหัส PIN ของ ${invalidPinUser} ต้องเป็นตัวเลข 4 หลัก (หรือเว้นว่างไว้ให้ครูตั้งเอง)`, "error");
        return;
    }
    
    const pinsSeen = {};
    for (let u of updates) {
        if (u.pin) {
            if (pinsSeen[u.pin]) {
                showToast(`พบรหัส PIN (${u.pin}) ซ้ำกันสำหรับ ${pinsSeen[u.pin]} และ ${u.name}`, "error");
                return;
            }
            pinsSeen[u.pin] = u.name;
        }
    }
    
    if (updates.length === 0) return;

    requestLogin("ADMIN", async (pin) => {
        authenticatedAdminPin = pin;
        setLoader(true);
        const db = getSupabase();
        if (db) {
            try {
                const payload = updates.map(u => {
                    const userObj = users.find(usr => usr.name === u.name);
                    const assignedCode = (userObj && userObj.code) ? userObj.code : getNextAvailableTeacherCode();
                    return {
                        code: assignedCode,
                        name: u.name,
                        pin: u.pin,
                        role: u.role
                    };
                });
                const { error } = await db.from('usr').upsert(payload, { onConflict: 'name' });
                if (error) throw error;
                showToast("บันทึกข้อมูลครูและรหัสผ่านทั้งหมดสำเร็จ ⚡");
                document.getElementById("admin-teacher-unsaved-msg").style.display = "none";
                updates.forEach(u => {
                    const userObj = users.find(usr => usr.name === u.name);
                    if (userObj) {
                        userObj.role = normalizeRoleUpper(u.role) || 'TEACHER';
                        userObj.pin = u.pin;
                        userObj.hasPin = !!u.pin;
                    }
                });
                if (typeof populateTeacherDropdowns === 'function') populateTeacherDropdowns();
            } catch (dbErr) {
                console.error("Supabase updateAllUserRoles error:", dbErr);
                showToast("เกิดข้อผิดพลาดในการบันทึกข้อมูลครู", "error");
            } finally {
                setLoader(false);
            }
        } else {
            setLoader(false);
        }
    });
};

/**
 * 10. หน้าแอดมิน (Admin Control Panel)
 */
window.loadHolidaysInAdmin = async function() {
    const tbody = document.getElementById("holiday-list-tbody");
    if (!tbody) return;
    tbody.innerHTML = "";
    
    if (holidays.length === 0) {
        tbody.innerHTML = '<tr><td colspan="3" class="txt-center" style="color: var(--text-muted);">ไม่มีรายการวันหยุดที่บันทึกไว้</td></tr>';
        return;
    }
    
    holidays.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))).forEach(h => {
        const tr = document.createElement("tr");
        const thDateDisplay = formatThaiFriendlyDate(h.date);
        const safeHolidayName = escapeHtml(h.name);
        const safeHolidayDate = escapeHtml(h.date);
        
        tr.innerHTML = `
            <td>${escapeHtml(thDateDisplay)}</td>
            <td><strong>${safeHolidayName}</strong></td>
            <td class="txt-center">
                <button class="delete-btn btn-delete-holiday" data-date="${safeHolidayDate}" title="ลบวันหยุด">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </td>
        `;
        
        const delBtn = tr.querySelector(".btn-delete-holiday");
        if (delBtn) {
            delBtn.onclick = async () => {
                const executeDelete = async (pin) => {
                    setLoader(true);
                    
                    const db = getSupabase();
                    if (db) {
                        try {
                            const { error } = await db.from('hol').delete().eq('date', h.date);
                            if (error) throw error;
                            showToast("ลบวันหยุดเรียบร้อย ⚡");
                            holidays = holidays.filter(item => item.date !== h.date);
                            loadHolidaysInAdmin();
                            checkTodayHoliday();
                        } catch (dbErr) {
                            console.error("Supabase deleteHoliday error:", dbErr);
                            showToast("เกิดข้อผิดพลาดในการลบวันหยุด", "error");
                        } finally {
                            setLoader(false);
                        }
                    } else {
                        setLoader(false);
                    }
                };
                
                if (authenticatedAdminPin) {
                    executeDelete(authenticatedAdminPin);
                } else {
                    requestLogin("ADMIN", (pin) => {
                        authenticatedAdminPin = pin;
                        executeDelete(pin);
                    });
                }
            };
        }
        
        tbody.appendChild(tr);
    });
};

window.addHoliday = async function() {
    const dateInput = document.getElementById("holiday-date-input") ? document.getElementById("holiday-date-input").value : "";
    const nameInput = document.getElementById("holiday-name-input") ? document.getElementById("holiday-name-input").value.trim() : "";
    
    if (!dateInput || !nameInput) {
        showToast("กรุณากรอกวันที่และระบุชื่อวันหยุด", "error");
        return;
    }
    
    const executeAdd = async (pin) => {
        setLoader(true);
        
        const db = getSupabase();
        if (db) {
            try {
                const { error } = await db.from('hol').upsert({
                    date: dateInput,
                    name: nameInput
                });
                if (error) throw error;
                showToast("เพิ่มวันหยุดสำเร็จ ⚡");
                const dateEl = document.getElementById("holiday-date-input");
                const nameEl = document.getElementById("holiday-name-input");
                if (dateEl) dateEl.value = "";
                if (nameEl) nameEl.value = "";
                
                const existingIdx = holidays.findIndex(h => h.date === dateInput);
                if (existingIdx >= 0) {
                    holidays[existingIdx].name = nameInput;
                } else {
                    holidays.push({ date: dateInput, name: nameInput });
                }
                holidays.sort((a, b) => String(a.date).localeCompare(String(b.date)));
                loadHolidaysInAdmin();
                checkTodayHoliday();
            } catch (dbErr) {
                console.error("Supabase addHoliday error:", dbErr);
                showToast("เกิดข้อผิดพลาดในการเพิ่มวันหยุด", "error");
            } finally {
                setLoader(false);
            }
        } else {
            setLoader(false);
        }
    };
    
    if (authenticatedAdminPin) {
        executeAdd(authenticatedAdminPin);
    } else {
        requestLogin("ADMIN", (pin) => {
            authenticatedAdminPin = pin;
            executeAdd(pin);
        });
    }
};

/**
 * 11. ฟังก์ชันเปลี่ยนหน้า (SPA View Switcher)
 */
function extractNoticeCount(str, fallback = 1) {
    if (str === null || str === undefined) return fallback;
    if (typeof str === 'number') return isNaN(str) ? fallback : str;
    const s = String(str).trim();
    if (!s) return fallback;
    
    // 1. ตรวจหา "ครั้งที่ X" เช่น "ป.ค.9_ครั้งที่2" หรือ "ครั้งที่ 3"
    const countMatch = s.match(/ครั้งที่\s*(\d+)/);
    if (countMatch && countMatch[1]) return parseInt(countMatch[1], 10);
    
    // 2. ตรวจหาในวงเล็บ เช่น "ป.ค.9 (2)" หรือ "(3)"
    const parenMatch = s.match(/\((\d+)\)/);
    if (parenMatch && parenMatch[1]) return parseInt(parenMatch[1], 10);
    
    // 3. ตรวจหาหลังขีดล่างหรือขีดตั้ง เช่น "04309|ป.ค.9|2" (ต้องไม่ใช่ช่วงท้ายที่เป็นรหัสนักเรียน)
    const parts = s.split(/[|_]/);
    if (parts.length > 1) {
        const last = parts[parts.length - 1].trim();
        if (/^\d{1,2}$/.test(last)) {
            return parseInt(last, 10);
        }
    }
    
    // 4. กรณีเป็นตัวเลขสั้นๆ 1-2 หลักตรงๆ (ไม่จับรหัสนักเรียน 3-5 หลัก)
    if (/^\d{1,2}$/.test(s)) {
        return parseInt(s, 10);
    }
    
    return fallback;
}

window.handleNoticeClick = function(studentId, fullName, gradeRoom, docType, fullDocType, explicitCount) {
    // 1. Check if already logged in (Admin or Teacher)
    let currentRole = null;
    let currentName = "";
    
    if (authenticatedAdminPin) {
        // Admin or SA logged in
        currentRole = "ADMIN";
    } else if (loggedInUser) {
        // Teacher logged in (from checking attendance)
        currentRole = loggedInUser.role;
        currentName = loggedInUser.name;
    }
    
    // 2. If logged in, proceed directly
    if (currentRole) {
        processNoticeClick(studentId, fullName, gradeRoom, docType, fullDocType, currentRole, currentName, explicitCount);
    } else {
        // 3. If not logged in, request login
        requestLogin("ANY", (pin, name, role) => {
            processNoticeClick(studentId, fullName, gradeRoom, docType, fullDocType, role, name, explicitCount);
        });
    }
};

function processNoticeClick(studentId, fullName, gradeRoom, docType, fullDocType, role, name, explicitCount) {
    studentId = normalizeStudentId5(studentId);
    if (!fullName) {
        const found = (typeof students !== 'undefined' && students) ? students.find(s => s.studentId === studentId) : null;
        if (found && found.fullName) fullName = found.fullName;
    }
    const parsedNoticeCount = explicitCount ? parseInt(explicitCount, 10) : extractNoticeCount(fullDocType, 1);
    const backendKey = `${studentId}|${docType}|ครั้งที่${parsedNoticeCount}`;
    
    let savedHr = "";
    let savedSa = "";
    let savedParentName = "";
    let savedDocDate = "";
    let savedReason = "";
    let savedHrSign = "";
    let savedSaSign = "";
    let savedParentSign = "";
    
    if (atRiskTeachersCache && atRiskTeachersCache[backendKey]) {
        const item = atRiskTeachersCache[backendKey];
        savedHr = item.hr || "";
        savedSa = item.sa || "";
        savedParentName = item.parentName || "";
        if (typeof isReasonTextStr === 'function' && isReasonTextStr(savedParentName)) {
            savedParentName = "";
        }
        savedDocDate = item.docDate || "";
        savedReason = item.reason || "";
        savedHrSign = item.hrSign || "";
        savedSaSign = item.saSign || "";
        savedParentSign = item.parentSign || item.signatureBase64 || "";
    }

    if (!savedParentSign && typeof documentsData !== 'undefined' && documentsData.length > 0) {
        const existingDoc = documentsData.find(d => d.studentId === studentId && d.documentType === fullDocType) ||
                            documentsData.find(d => d.studentId === studentId && d.documentType === docType);
        if (existingDoc && existingDoc.signatureBase64) {
            savedParentSign = existingDoc.signatureBase64;
        }
    }

    // ข้ามไปพรีวิวทันที ถ้ามีชื่อครูที่ปรึกษาแล้ว
    if (savedHr) {
        currentSigningStudent = {
            studentId: studentId,
            fullName: fullName,
            gradeRoom: gradeRoom,
            docType: docType,
            fullDocType: fullDocType,
            documentType: fullDocType,
            noticeCount: parsedNoticeCount,
            backendKey: backendKey,
            homeroomTeacher: savedHr,
            headOfStudentAffairs: savedSa,
            parentName: savedParentName,
            reason: savedReason,
            hrSign: savedHrSign,
            saSign: savedSaSign,
            parentSign: savedParentSign,
            signatureBase64: savedParentSign,
            docDate: savedDocDate
        };
        openDocumentPreview(currentSigningStudent);
    } else {
        // เปิดหน้าเลือกครู
        openNoticeActionModal(studentId, fullName, gradeRoom, docType, fullDocType, role, backendKey, parsedNoticeCount);
    }
}

window.handleTeacherSelectChange = function(role) {
    const selectEl = document.getElementById(`action-${role}-select`);
    if (!selectEl) return;
    const teacherName = selectEl.value;
    if (!teacherName) {
        if (role === 'hr') {
            window.tempHrSign = "";
            document.getElementById("hr-signature-preview-container").style.display = "none";
            document.getElementById("hr-signature-preview").src = "";
        } else {
            window.tempSaSign = "";
            document.getElementById("sa-signature-preview-container").style.display = "none";
            document.getElementById("sa-signature-preview").src = "";
        }
        return;
    }

    let foundSignature = "";
    if (atRiskTeachersCache) {
        for (const key in atRiskTeachersCache) {
            const item = atRiskTeachersCache[key];
            if (role === 'hr' && item.hr === teacherName && item.hrSign) {
                foundSignature = item.hrSign;
                break;
            }
            if (role === 'sa' && item.sa === teacherName && item.saSign) {
                foundSignature = item.saSign;
                break;
            }
        }
    }

    if (foundSignature) {
        if (role === 'hr') {
            window.tempHrSign = foundSignature;
            document.getElementById("hr-signature-preview").src = foundSignature;
            document.getElementById("hr-signature-preview-container").style.display = "block";
        } else {
            window.tempSaSign = foundSignature;
            document.getElementById("sa-signature-preview").src = foundSignature;
            document.getElementById("sa-signature-preview-container").style.display = "block";
        }
    } else {
        if (role === 'hr') {
            window.tempHrSign = "";
            document.getElementById("hr-signature-preview-container").style.display = "none";
            document.getElementById("hr-signature-preview").src = "";
        } else {
            window.tempSaSign = "";
            document.getElementById("sa-signature-preview-container").style.display = "none";
            document.getElementById("sa-signature-preview").src = "";
        }
    }
};

window.openNoticeActionModal = function(studentId, fullName, gradeRoom, docType, fullDocType, role, backendKey, explicitCount) {
    const normSid = normalizeStudentId5(studentId);
    const parsedNoticeCount = explicitCount ? parseInt(explicitCount, 10) : extractNoticeCount(fullDocType, 1);
    const activeBackendKey = backendKey || `${normSid}|${docType}|ครั้งที่${parsedNoticeCount}`;
    currentSigningStudent = { 
        studentId: normSid, 
        fullName, 
        gradeRoom, 
        docType, 
        fullDocType, 
        documentType: fullDocType, 
        noticeCount: parsedNoticeCount, 
        backendKey: activeBackendKey 
    };
    
    document.getElementById("at-risk-action-title").innerText = `รายชื่อลงนาม`;
    document.getElementById("at-risk-action-subtitle").style.display = "none";
    document.getElementById("at-risk-action-subtitle").innerText = ``;
    
    // แสดงทั้ง 2 Dropdown
    document.getElementById("group-action-hr").style.display = "block";
    document.getElementById("group-action-sa").style.display = "block";
    
    let teacherOptions = '<option value="">- เลือกครู -</option>';
    const teacherNameSet = new Set();
    if (typeof users !== 'undefined') {
        users.forEach(u => {
            const safeName = String(u.name || "").trim();
            if (!safeName) return;
            teacherNameSet.add(safeName);
            const escName = escapeHtml(safeName);
            teacherOptions += `<option value="${escName}">${escName}</option>`;
        });
    }
    
    const hrSelect = document.getElementById("action-hr-select");
    const saSelect = document.getElementById("action-sa-select");
    hrSelect.innerHTML = teacherOptions;
    saSelect.innerHTML = teacherOptions;
    
    let savedHr = "";
    let savedSa = "";
    let savedParentName = "";
    let savedDocDate = "";
    let savedReason = "";
    window.tempHrSign = "";
    window.tempSaSign = "";
    window.tempParentSign = "";
    
    const cachedRecord = atRiskTeachersCache ? (
        atRiskTeachersCache[activeBackendKey] ||
        atRiskTeachersCache[`${normSid}|${docType}|ครั้งที่${parsedNoticeCount}`] ||
        atRiskTeachersCache[`${normSid}|${docType}|${parsedNoticeCount}`] ||
        atRiskTeachersCache[`${normSid}|${docType}_ครั้งที่${parsedNoticeCount}`]
    ) : null;
    if (cachedRecord) {
        savedHr = cachedRecord.hr || "";
        savedSa = cachedRecord.sa || "";
        savedParentName = cachedRecord.parentName || "";
        window.tempHrSign = cachedRecord.hrSign || "";
        window.tempSaSign = cachedRecord.saSign || "";
        window.tempParentSign = cachedRecord.parentSign || cachedRecord.signatureBase64 || "";
        savedDocDate = cachedRecord.docDate || "";
        savedReason = cachedRecord.reason || "";
    }

    if (!window.tempParentSign && typeof documentsData !== 'undefined' && documentsData.length > 0) {
        const existingDoc = documentsData.find(d => normalizeStudentId5(d.studentId) === normSid && (d.documentType === fullDocType || d.documentType === docType));
        if (existingDoc && existingDoc.signatureBase64) {
            window.tempParentSign = existingDoc.signatureBase64;
        }
    }

    const parentNameInput = document.getElementById("action-parent-name-input");
    if (parentNameInput) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(savedParentName) || /^\d{8}$/.test(savedParentName) || isReasonTextStr(savedParentName)) {
            parentNameInput.value = "";
        } else {
            parentNameInput.value = savedParentName;
        }
    }
    
    const reasonInput = document.getElementById("action-reason-input");
    if (reasonInput) {
        reasonInput.value = savedReason;
    }
    
    // ตั้งค่าช่องวันที่: ถ้ามีวันที่เคยบันทึกไว้ให้ใช้วันที่นั้น ถ้าไม่มีให้ใช้วันนี้ (YYYY-MM-DD local)
    const docDateInput = document.getElementById("action-doc-date");
    if (docDateInput) {
        docDateInput.value = savedDocDate || getLocalDateString();
    }
    
    if (savedHr && !teacherNameSet.has(savedHr)) {
        const opt = document.createElement("option");
        opt.value = savedHr;
        opt.textContent = savedHr;
        hrSelect.appendChild(opt);
    }
    if (savedSa && !teacherNameSet.has(savedSa)) {
        const opt = document.createElement("option");
        opt.value = savedSa;
        opt.textContent = savedSa;
        saSelect.appendChild(opt);
    }
    if (savedHr) hrSelect.value = savedHr;
    if (savedSa) saSelect.value = savedSa;
    
    // เปิดให้เลือก/สลับชื่อหัวหน้ากิจการนักเรียนได้เพื่อความสะดวกของครูหลายคน
    saSelect.disabled = false;
    saSelect.title = "";
    
    // แสดงลายเซ็นถ้ามี
    const hrPreview = document.getElementById("hr-signature-preview");
    const hrContainer = document.getElementById("hr-signature-preview-container");
    const safeHrSign = getSafeImageSrc(window.tempHrSign);
    if (safeHrSign) {
        hrPreview.src = safeHrSign;
        hrContainer.style.display = "block";
    } else {
        hrContainer.style.display = "none";
        hrPreview.removeAttribute("src");
    }
    
    const saPreview = document.getElementById("sa-signature-preview");
    const saContainer = document.getElementById("sa-signature-preview-container");
    const safeSaSign = getSafeImageSrc(window.tempSaSign);
    if (safeSaSign) {
        saPreview.src = safeSaSign;
        saContainer.style.display = "block";
    } else {
        saContainer.style.display = "none";
        saPreview.removeAttribute("src");
    }
    
    const parentPreview = document.getElementById("parent-signature-preview");
    const parentContainer = document.getElementById("parent-signature-preview-container");
    const safeParentSign = getSafeImageSrc(window.tempParentSign);
    if (safeParentSign) {
        parentPreview.src = safeParentSign;
        parentContainer.style.display = "block";
    } else {
        parentContainer.style.display = "none";
        parentPreview.removeAttribute("src");
    }
    
    if (!window.tempHrSign && hrSelect.value) handleTeacherSelectChange('hr');
    if (!window.tempSaSign && saSelect.value) handleTeacherSelectChange('sa');
    
    document.getElementById("modal-at-risk-action").classList.add("active");
};

function switchView(viewName) {
    const popup = document.getElementById("dock-popup-student-affairs");
    if (popup) popup.style.display = "none";
    const sidebarBackdrop = document.getElementById("sidebar-backdrop");
    if (sidebarBackdrop) sidebarBackdrop.style.display = "none";

    // Redirect views immediately
    if (viewName === "misconduct") {
        window.location.href = "misconduct.html";
        return;
    } else if (viewName === "at-risk") {
        window.location.href = "at-risk.html";
        return;
    } else if (viewName === "pk11") {
        window.location.href = "pk11.html";
        return;
    } else if (viewName === "clean5s") {
        window.location.href = "clean5s.html";
        return;
    } else if (viewName === "haircut") {
        window.location.href = "haircut.html";
        return;
    } else if (viewName === "mental-eval") {
        window.location.href = "mental.html?tab=eval";
        return;
    } else if (viewName === "eval-report") {
        window.location.href = "mental.html?tab=report";
        return;
    }

    // Fallback cleanly if target view doesn't exist or attendance-check requested without room
    if (viewName === "attendance-check" && !selectedRoom) {
        viewName = "home";
    }
    const targetViewEl = document.getElementById(`view-${viewName}`);
    if (!targetViewEl) {
        viewName = "home";
    }

    currentView = viewName;
    window.scrollTo(0, 0);
    
    // ปิด Start Menu อัตโนมัติเมื่อเลือกเมนู
    const sidebar = document.querySelector(".sidebar");
    const startMenuBtn = document.getElementById("start-menu-btn");
    if (sidebar) sidebar.classList.remove("active");
    if (startMenuBtn) startMenuBtn.classList.remove("active");
    
    // อัปเดตหัวข้อแถบด้านบนสุดตามหน้าจอที่กำลังเปิดทำงาน
    const pageTitleEl = document.getElementById("header-page-title");
    if (pageTitleEl) {
        if (viewName === "home") {
            pageTitleEl.innerText = "หน้าแรก";
        } else if (viewName === "stats") {
            pageTitleEl.innerText = "สถิติเข้าเรียน";
        } else if (viewName === "attendance-check") {
            pageTitleEl.innerText = `เช็คชื่อห้อง ${selectedRoom ? selectedRoom.grade + '/' + selectedRoom.room : ''}`;
        }
    }
    
    document.querySelectorAll(".menu-item").forEach(item => {
        item.classList.remove("active");
    });
    
    document.querySelectorAll(".dock-item").forEach(btn => {
        btn.classList.remove("active");
    });
    const activeShortcut = document.getElementById(`shortcut-${viewName}`);
    if (activeShortcut) activeShortcut.classList.add("active");
    
    document.querySelectorAll(".content-view").forEach(view => {
        view.classList.remove("active");
    });
    
    // จัดการการแสดงผลของปุ่มย้อนกลับและเส้นคั่น
    const backBtn = document.getElementById("shortcut-back");
    const backSep = document.getElementById("mobile-back-separator");
    if (backBtn && backSep) {
        if (viewName === "attendance-check" || viewName === "stats") {
            backBtn.style.setProperty("display", "flex", "important");
            backSep.style.setProperty("display", "block", "important");
            backBtn.classList.add("show-on-mobile");
            backSep.classList.add("show-on-mobile");
            if (!activeShortcut) {
                document.querySelectorAll(".dock-item").forEach(btn => btn.classList.remove("active"));
            }
        } else {
            backBtn.style.setProperty("display", "none", "important");
            backSep.style.setProperty("display", "none", "important");
            backBtn.classList.remove("show-on-mobile");
            backSep.classList.remove("show-on-mobile");
        }
    }
    
    if (viewName === "home") {
        document.getElementById("menu-home")?.classList.add("active");
        document.getElementById("view-home")?.classList.add("active");
        renderRooms();
    } else if (viewName === "stats") {
        document.getElementById("menu-stats")?.classList.add("active");
        document.getElementById("view-stats")?.classList.add("active");
        
        loadAllStudentsIfNeeded().then(() => {
            populateStatsRoomDropdown();
            fetchAndRenderStats();
        });
    } else if (viewName === "attendance-check") {
        document.getElementById("view-attendance-check")?.classList.add("active");
    }
}

/**
 * ฟังก์ชันเปิด/ปิดเมนูย่อย (Accordion)
 */
window.toggleSubMenu = function(headerElement) {
    const parent = headerElement.parentElement;
    const subMenu = parent.querySelector(".menu-sub-items");
    const chevron = headerElement.querySelector(".menu-chevron");
    
    if (subMenu.style.display === "none") {
        subMenu.style.display = "block";
        chevron.style.transform = "rotate(180deg)";
        headerElement.classList.add("expanded");
    } else {
        subMenu.style.display = "none";
        chevron.style.transform = "rotate(0deg)";
        headerElement.classList.remove("expanded");
    }
};

let isAtRiskDataLoaded = false;

/**
 * ดึงและแสดงข้อมูลนักเรียนกลุ่มเสี่ยง
 */
window.renderAtRiskStudents = async function() {
    const container = document.getElementById("at-risk-container");
    const badge = document.getElementById("at-risk-badge");
    
    if (!container) return; // Add null check
    
    if (students && students.length > 0 && allStatsData) {
        isAtRiskDataLoaded = true;
    }
    
    // ดึงข้อมูลสถิติล่าสุดสดๆ จากเซิร์ฟเวอร์เฉพาะกรณีที่ยังไม่มีข้อมูลในแรม
    if (!isAtRiskDataLoaded && (!allStatsData || !students || students.length === 0)) {
        container.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 40px; background: white; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.05);"><div class="empty-state" style="color: var(--text-muted);"><i class="fa-solid fa-spinner fa-spin" style="font-size: 30px; margin-bottom: 10px; color: var(--color-primary);"></i><p>กำลังดึงข้อมูลสถิติล่าสุดจากเซิร์ฟเวอร์...</p></div></div>';
        
        try {
            await Promise.all([
                fetchStatsDataOnce(false),
                fetchDeferredDataOnce(false)
            ]);
            if (students && students.length > 0 && allStatsData) {
                isAtRiskDataLoaded = true;
            }
        } catch (e) {
            console.warn("Error fetching fresh at-risk data:", e);
        }
    }
    
    // 2. คำนวณสถิติ
    const countsMap = {};
    students.forEach(s => {
        if (String(s.status || '').trim() === 'ออก' || Number(s.no) === 99) return;
        const acc = accumulatedStatsMap[s.studentId] || {};
        countsMap[s.studentId] = {
            studentId: s.studentId,
            fullName: s.fullName,
            grade: s.grade,
            room: s.room,
            absent: acc.absent !== undefined ? acc.absent : (acc.Absent || 0),
            late: acc.late !== undefined ? acc.late : (acc.Late || 0)
        };
    });
    
    // ถ้ามีข้อมูลประวัติรายละเอียด allStatsData ให้อัปเดตจำนวนขาด/สายเพิ่มเติม (ไม่ล้างค่าสะสมเดิม)
    if (allStatsData && allStatsData.logs && allStatsData.logs.length > 0) {
        const logCounts = {};
        allStatsData.logs.forEach(log => {
            if (!logCounts[log.studentId]) logCounts[log.studentId] = { absent: 0, late: 0 };
            if (log.status === "ขาด") logCounts[log.studentId].absent++;
            if (log.status === "สาย") logCounts[log.studentId].late++;
        });
        
        students.forEach(s => {
            if (countsMap[s.studentId] && logCounts[s.studentId]) {
                countsMap[s.studentId].absent = Math.max(countsMap[s.studentId].absent, logCounts[s.studentId].absent);
                countsMap[s.studentId].late = Math.max(countsMap[s.studentId].late, logCounts[s.studentId].late);
            }
        });
    }
    
    // 3. กรองเฉพาะคนที่เกินเกณฑ์ (สาย >= 3 หรือ ขาด >= 3)
    const atRiskList = [];
    Object.values(countsMap).forEach(s => {
        if (s.absent >= 3 || s.late >= 3) {
            atRiskList.push(s);
        }
    });
    
    // อัปเดตตัวเลขแจ้งเตือน
    if (badge) {
        if (atRiskList.length > 0) {
            badge.innerText = atRiskList.length;
            badge.style.display = "inline-block";
        } else {
            badge.style.display = "none";
        }
    }
    
    // 4. แสดงผล
    if (atRiskList.length === 0) {
        container.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 50px; background: white; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.05);"><div class="empty-state"><i class="fa-solid fa-circle-check" style="font-size: 40px; color: var(--color-present); margin-bottom: 10px;"></i><p>ไม่มีนักเรียนกลุ่มเสี่ยงที่ค้างดำเนินการ<br>ยอดเยี่ยมมากครับ!</p></div></div>';
        return;
    }
    
    const filterValue = document.getElementById('at-risk-filter') ? document.getElementById('at-risk-filter').value : 'all';
    const roomFilterSelect = document.getElementById('at-risk-room-filter');
    
    // Populate room filter options if needed (อัปเดตใหม่หากรอบแรก students ยังโหลดไม่ครบ)
    if (roomFilterSelect) {
        const savedValue = roomFilterSelect.value;
        const hasFullStudentsNow = !!(students && students.length > 0);
        const needsPopulate = !roomFilterSelect.getAttribute('data-populated') ||
            roomFilterSelect.options.length <= 1 ||
            (hasFullStudentsNow && roomFilterSelect.dataset.hadStudents !== 'true');
        if (needsPopulate) {
            roomFilterSelect.setAttribute('data-populated', 'true');
            roomFilterSelect.dataset.hadStudents = hasFullStudentsNow ? 'true' : 'false';
            
            while (roomFilterSelect.options.length > 1) {
                roomFilterSelect.remove(1);
            }
            
            const allSchoolRooms = hasFullStudentsNow ? 
                [...new Set(students.map(s => `${s.grade}/${s.room}`))].sort((a, b) => a.localeCompare(b, 'th', { numeric: true })) :
                [...new Set(atRiskList.map(s => `${s.grade}/${s.room}`))].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
                
            allSchoolRooms.forEach(room => {
                const opt = document.createElement('option');
                opt.value = room;
                opt.text = 'ชั้น ' + room;
                roomFilterSelect.appendChild(opt);
            });
            
            if (savedValue && Array.from(roomFilterSelect.options).some(o => o.value === savedValue)) {
                roomFilterSelect.value = savedValue;
            }
        }
    }
    
    const roomFilterValue = (roomFilterSelect && roomFilterSelect.value) ? roomFilterSelect.value : 'ALL';
    
    let filteredList = atRiskList;
    if (roomFilterValue !== 'ALL') {
        filteredList = filteredList.filter(s => `${s.grade}/${s.room}` === roomFilterValue);
    }
    
    if (filterValue === 'active') {
        filteredList = filteredList.filter(s => !isStudentExempted(s.studentId, 'ALL'));
    } else if (filterValue === 'exempted') {
        filteredList = filteredList.filter(s => isStudentExempted(s.studentId, 'ALL'));
    } else if (filterValue === 'absent') {
        filteredList = filteredList.filter(s => s.absent >= 3);
    } else if (filterValue === 'late') {
        filteredList = filteredList.filter(s => s.late >= 3);
    }
    
    // จัดเรียงตามชั้น/ห้อง
    filteredList.sort((a, b) => {
        const roomA = `${a.grade}/${a.room}`;
        const roomB = `${b.grade}/${b.room}`;
        if (roomA !== roomB) return roomA.localeCompare(roomB, 'th', { numeric: true });
        return a.studentId.localeCompare(b.studentId);
    });
    
    container.innerHTML = "";
    
    if (filteredList.length === 0) {
        container.innerHTML = `
            <div style="grid-column: 1 / -1; text-align: center; padding: 45px 20px; background: white; border-radius: 16px; box-shadow: 0 2px 10px rgba(0,0,0,0.03); border: 1px dashed #cbd5e1;">
                <div class="empty-state" style="color: var(--text-muted);">
                    <i class="fa-solid fa-circle-check" style="font-size: 38px; color: #10b981; margin-bottom: 10px;"></i>
                    <p style="margin: 0; font-weight: 700; font-size: 15px; color: #1e293b;">ไม่พบรายการนักเรียนตามเงื่อนไขที่เลือก</p>
                    <span style="font-size: 13px; color: #64748b;">(ลองปรับเปลี่ยนตัวเลือกห้องเรียน หรือตัวกรองสถานะด้านบน)</span>
                </div>
            </div>
        `;
        return;
    }
    
    filteredList.forEach((s, index) => {
        let statsText = "";
        
        if (s.absent >= 9) statsText += `<div class="at-risk-stat-badge" style="border: 1px solid #fee2e2; color: #b91c1c;"><span>ขาด</span> <strong>${s.absent}</strong></div>`;
        else if (s.absent >= 6) statsText += `<div class="at-risk-stat-badge" style="border: 1px solid #ffedd5; color: #c2410c;"><span>ขาด</span> <strong>${s.absent}</strong></div>`;
        else if (s.absent >= 3) statsText += `<div class="at-risk-stat-badge" style="border: 1px solid #fef9c3; color: #a16207;"><span>ขาด</span> <strong>${s.absent}</strong></div>`;
        
        if (s.late >= 8) statsText += `<div class="at-risk-stat-badge" style="border: 1px solid #f3e8ff; color: #7e22ce;"><span>สาย</span> <strong>${s.late}</strong></div>`;
        else if (s.late >= 5) statsText += `<div class="at-risk-stat-badge" style="border: 1px solid #e0f2fe; color: #0369a1;"><span>สาย</span> <strong>${s.late}</strong></div>`;
        else if (s.late >= 3) statsText += `<div class="at-risk-stat-badge" style="border: 1px solid #f1f5f9; color: #475569;"><span>สาย</span> <strong>${s.late}</strong></div>`;

        let eligibleDocs = [];
        if (s.absent >= 3 && !isStudentExempted(s.studentId, 'ป.ค.9')) eligibleDocs.push({ type: "ป.ค.9", count: 1 });
        if (s.absent >= 6 && !isStudentExempted(s.studentId, 'ป.ค.9')) eligibleDocs.push({ type: "ป.ค.9", count: 2 });
        if (s.absent >= 9 && !isStudentExempted(s.studentId, 'ป.ค.9')) eligibleDocs.push({ type: "ป.ค.9", count: 3 });
        
        if (s.late >= 3 && !isStudentExempted(s.studentId, 'ป.ค.8')) eligibleDocs.push({ type: "ป.ค.8", count: 1 });
        if (s.late >= 5 && !isStudentExempted(s.studentId, 'ป.ค.8')) eligibleDocs.push({ type: "ป.ค.8", count: 2 });
        if (s.late >= 8 && !isStudentExempted(s.studentId, 'ป.ค.8')) eligibleDocs.push({ type: "ป.ค.8", count: 3 });

        let buttonsHtmlInner = '';
        
        eligibleDocs.forEach(doc => {
            const docType = doc.type;
            const noticeCount = doc.count;
            const fullDocType = `${docType}_ครั้งที่${noticeCount}`;
            const backendKey = `${s.studentId}|${docType}|ครั้งที่${noticeCount}`;
            
            // เช็คสถานะครูลงชื่อ และ ผปค เซ็น
            let savedHr = "";
            let savedSa = "";
            let cachedParentSign = "";
            if (atRiskTeachersCache && atRiskTeachersCache[backendKey]) {
                savedHr = atRiskTeachersCache[backendKey].hr || "";
                savedSa = atRiskTeachersCache[backendKey].sa || "";
                cachedParentSign = atRiskTeachersCache[backendKey].parentSign || atRiskTeachersCache[backendKey].signatureBase64 || "";
            }
            
            // เช็คสถานะผู้ปกครองเซ็น (จับคู่แบบเจาะจงครั้งที่ก่อน)
            const existingDoc = (typeof documentsData !== 'undefined' && documentsData)
                ? (documentsData.find(d => d.studentId === s.studentId && d.documentType === fullDocType) ||
                   documentsData.find(d => d.studentId === s.studentId && d.documentType === docType))
                : null;
            const docParentSign = (existingDoc && existingDoc.signatureBase64) ? existingDoc.signatureBase64 : "";
            const isParentSigned = (cachedParentSign && cachedParentSign.length > 50) || (docParentSign && docParentSign.length > 50);
            
            // ลอจิกสีแบบพาสเทลเรียงตามสถานะการเซ็น
            let btnStyle = "";
            let btnClass = "btn at-risk-pill-btn";
            const docPrefix = docType === "ป.ค.9" ? "ป.ค.9" : "ป.ค.8";
            let btnText = `${docPrefix} (${noticeCount})`;
            let icon = docType === "ป.ค.9" ? "fa-user-slash" : "fa-clock";
            
            if (isParentSigned) {
                btnStyle += " background-color: #bae6fd; color: #0369a1; border: 1px solid #7dd3fc; box-shadow: 0 2px 6px rgba(56,189,248,0.25);";
                icon = "fa-circle-check";
            } else if (savedHr && savedSa) {
                btnStyle += " background-color: #bbf7d0; color: #15803d; border: 1px solid #86efac; box-shadow: 0 2px 6px rgba(74,222,128,0.25);";
                icon = "fa-user-check";
            } else if (savedHr || savedSa) {
                btnStyle += " background-color: #e9d5ff; color: #6b21a8; border: 1px solid #d8b4fe; box-shadow: 0 2px 6px rgba(192,132,252,0.25);";
                icon = savedHr ? "fa-user-shield" : "fa-pen-fancy";
            } else {
                if (docType === "ป.ค.9") {
                    btnStyle += " background-color: #ffe4e6; color: #9f1239; border: 1px solid #fecdd3;";
                } else {
                    btnStyle += " background-color: #ffedd5; color: #c2410c; border: 1px solid #fed7aa;";
                }
            }
            
            buttonsHtmlInner += `<button class="${btnClass}" style="${btnStyle}" data-sid="${escapeHtml(s.studentId)}" data-name="${escapeHtml(s.fullName)}" data-room="${escapeHtml(s.grade + '/' + s.room)}" data-doctype="${escapeHtml(docType)}" data-fulldoc="${escapeHtml(fullDocType)}" data-count="${noticeCount}" onclick="handleNoticeClick(this.dataset.sid, this.dataset.name, this.dataset.room, this.dataset.doctype, this.dataset.fulldoc, Number(this.dataset.count))">
                <i class="fa-solid ${icon}"></i> ${btnText}
            </button>`;
        });

        const normId = normalizeStudentId5(s.studentId);
        const ex = (exemptionsCache && (exemptionsCache[normId] || exemptionsCache[s.studentId])) ? (exemptionsCache[normId] || exemptionsCache[s.studentId]) : null;
        let exBannerHtml = "";
        if (ex) {
            exBannerHtml = `<div data-sid="${escapeHtml(normId)}" onclick="openExemptionDetailModal(this.dataset.sid)" style="display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 6px 12px; border-radius: 8px; font-size: 13px; font-weight: 600; background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.background='#d1fae5';" onmouseout="this.style.background='#ecfdf5';" title="คลิกเพื่อดูรายละเอียดและประวัติเอกสารย้อนหลัง">
                <span style="display: flex; align-items: center; gap: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 0;">
                    <i class="fa-solid fa-user-shield" style="font-size: 14px; flex-shrink: 0;"></i>
                    <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;"><strong>ผ่อนผัน (${escapeHtml(ex.type || 'ทั้งหมด')}):</strong> ${escapeHtml(ex.reason || 'ผ่อนผันการติดตาม')}</span>
                </span>
                <span style="font-size: 11px; font-weight: 600; flex-shrink: 0; display: inline-flex; align-items: center; gap: 4px; background: rgba(4, 120, 87, 0.12); color: #047857; padding: 3px 10px; border-radius: 12px; margin-left: 8px;">
                    <i class="fa-solid fa-circle-info"></i> รายละเอียด
                </span>
            </div>`;
        }
        const actionsHtml = exBannerHtml + buttonsHtmlInner;

        const card = document.createElement("div");
        card.className = "room-card";
        card.style.marginBottom = "0";
        card.style.cursor = "default";
        if (ex && !buttonsHtmlInner) {
            card.style.background = "linear-gradient(135deg, rgba(16, 185, 129, 0.05) 0%, rgba(255, 255, 255, 0.8) 100%)";
            card.style.border = "1px solid rgba(16, 185, 129, 0.3)";
        } else {
            card.style.background = "linear-gradient(135deg, rgba(239, 68, 68, 0.05) 0%, rgba(255, 255, 255, 0.6) 100%)";
            card.style.border = "1px solid rgba(239, 68, 68, 0.2)";
        }
        card.style.boxShadow = "0 4px 12px rgba(0,0,0,0.03)";
        card.style.padding = "10px 14px";
        
        card.innerHTML = `
            <div class="at-risk-card-layout">
                
                <!-- แถว 1: ข้อมูลนักเรียน และ ป้ายสรุปขาด/สาย -->
                <div class="at-risk-card-top">
                    <div style="display: flex; align-items: center; gap: 8px; flex: 1 1 auto; min-width: 0; overflow: hidden;">
                        <div style="display: flex; align-items: center; justify-content: center; min-width: 26px; height: 26px; background: ${(ex && !buttonsHtmlInner) ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.12)'}; border-radius: 50%; color: ${(ex && !buttonsHtmlInner) ? '#047857' : '#dc2626'}; font-size: 12px; font-weight: 700; flex-shrink: 0;">
                            ${index + 1}
                        </div>
                        <h3 class="room-card-title" style="margin: 0; white-space: nowrap; flex-shrink: 0;">${escapeHtml(s.grade)}/${escapeHtml(s.room)}</h3>
                        <div class="room-card-count desktop-only" style="color: var(--text-muted); flex-shrink: 0;">${escapeHtml(s.studentId)}</div>
                        <div class="at-risk-student-name">
                            ${escapeHtml(s.fullName)}
                        </div>
                    </div>
                    
                    <div style="display: inline-flex; flex: 0 0 auto; gap: 6px; justify-content: flex-end; align-items: center;">
                        ${statsText}
                    </div>
                </div>
                
                <!-- แถว 2: ปุ่มเอกสาร (ขยายเต็ม 100% ความกว้างการ์ด) -->
                <div style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: space-between; align-items: center; width: 100%;">
                    ${actionsHtml}
                </div>
            </div>
        `;
        container.appendChild(card);
    });
};

window.openPreviewDirectly = async function(studentId, fullName, gradeRoom, docType, fullDocType, explicitCount) {
    studentId = normalizeStudentId5(studentId);
    const parsedNoticeCount = explicitCount ? parseInt(explicitCount, 10) : extractNoticeCount(fullDocType, 1);
    currentSigningStudent = {
        studentId: studentId,
        fullName: fullName,
        gradeRoom: gradeRoom,
        docType: docType,
        fullDocType: fullDocType,
        documentType: fullDocType,
        noticeCount: parsedNoticeCount,
        backendKey: `${studentId}|${docType}|ครั้งที่${parsedNoticeCount}`
    };
    
    const backendKey = currentSigningStudent.backendKey;
    let saved = { hr: "", sa: "", hrSign: "", saSign: "" };
    if (atRiskTeachersCache && atRiskTeachersCache[backendKey]) {
        saved = { ...atRiskTeachersCache[backendKey] };
    }
    
    // โหลดลายเซ็นผู้ปกครองจาก documentsData (จับคู่แบบเจาะจงครั้งที่ก่อน)
    if (typeof documentsData !== 'undefined' && documentsData.length > 0) {
        const existingDoc = documentsData.find(d => d.studentId === studentId && d.documentType === fullDocType) ||
                            documentsData.find(d => d.studentId === studentId && d.documentType === docType);
        if (existingDoc && existingDoc.signatureBase64) {
            if (!saved.parentSign) saved.parentSign = existingDoc.signatureBase64;
        }
    }
    
    let cleanParentName = saved.parentName || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(cleanParentName) || /^\d{8}$/.test(cleanParentName) || isReasonTextStr(cleanParentName)) {
        cleanParentName = '';
    }
    currentSigningStudent.homeroomTeacher = saved.hr || '...........................................';
    currentSigningStudent.headOfStudentAffairs = saved.sa || '...........................................';
    currentSigningStudent.hrSign = saved.hrSign;
    currentSigningStudent.saSign = saved.saSign;
    currentSigningStudent.parentName = cleanParentName;
    currentSigningStudent.parentSign = saved.parentSign || saved.signatureBase64;
    currentSigningStudent.signatureBase64 = saved.parentSign || saved.signatureBase64;
    currentSigningStudent.reason = saved.reason || "";
    currentSigningStudent.docDate = saved.docDate || "";
    
    const docToPrint = { ...currentSigningStudent, documentType: currentSigningStudent.fullDocType };
    document.getElementById("modal-at-risk-action").classList.remove("active");
    await openDocumentPreview(docToPrint);
};

window.closeAtRiskActionModal = function() {
    document.getElementById("modal-at-risk-action").classList.remove("active");
};

window.saveAtRiskTeachers = async function() {
    if (!currentSigningStudent) return false;
    
    const hrSelect = document.getElementById("action-hr-select").value;
    const saSelect = document.getElementById("action-sa-select").value;
    const parentNameInput = document.getElementById("action-parent-name-input");
    const parentNameVal = parentNameInput ? parentNameInput.value.trim() : "";
    const reasonInput = document.getElementById("action-reason-input");
    const reasonVal = reasonInput ? reasonInput.value.trim() : "";
    const docDateInput = document.getElementById("action-doc-date");
    const docDateVal = docDateInput && docDateInput.value ? docDateInput.value : "";
    
    const sId = normalizeStudentId5(currentSigningStudent.studentId);
    const dType = currentSigningStudent.docType;
    
    let nCount = currentSigningStudent.noticeCount;
    if (!nCount && currentSigningStudent.fullDocType) {
        nCount = extractNoticeCount(currentSigningStudent.fullDocType);
    }
    if (!nCount && currentSigningStudent.backendKey) {
        nCount = extractNoticeCount(currentSigningStudent.backendKey);
    }
    nCount = parseInt(nCount, 10) || 1;
    currentSigningStudent.noticeCount = nCount;
    
    const backendKey = currentSigningStudent.backendKey || `${sId}|${dType}|ครั้งที่${nCount}`;
    
    let saved = { hr: "", sa: "", hrSign: "", saSign: "", parentName: "", parentSign: "", docDate: "", reason: "" };
    if (atRiskTeachersCache && atRiskTeachersCache[backendKey]) {
        saved = { ...atRiskTeachersCache[backendKey] };
    }
    
    saved.hr = hrSelect;
    saved.sa = saSelect;
    saved.parentName = parentNameVal;
    saved.reason = reasonVal;
    
    if (window.tempHrSign === "CLEARED") {
        saved.hrSign = "";
    } else if (window.tempHrSign && window.tempHrSign.length > 50) {
        saved.hrSign = window.tempHrSign;
    }
    
    if (window.tempSaSign === "CLEARED") {
        saved.saSign = "";
    } else if (window.tempSaSign && window.tempSaSign.length > 50) {
        saved.saSign = window.tempSaSign;
    }
    
    if (window.tempParentSign === "CLEARED") {
        saved.parentSign = "";
        saved.signatureBase64 = "";
    } else if (window.tempParentSign && window.tempParentSign.length > 50) {
        saved.parentSign = window.tempParentSign;
        saved.signatureBase64 = window.tempParentSign;
    } else if (!saved.parentSign && saved.signatureBase64) {
        saved.parentSign = saved.signatureBase64;
    }
    
    if (docDateVal) {
        saved.docDate = docDateVal;
    }
    
    // บันทึกลง Supabase Database ก่อน จึงค่อยอัปเดต Cache และปิดหน้าต่าง
    const db = getSupabase();
    if (!db) {
        showToast("ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาลองใหม่", "error");
        return false;
    }

    setLoader(true);
    try {
        const hrTeacher = (typeof users !== 'undefined' && users) ? users.find(u => u.name === saved.hr || u.code === saved.hr) : null;
        const saTeacher = (typeof users !== 'undefined' && users) ? users.find(u => u.name === saved.sa || u.code === saved.sa) : null;
        const hrCode = hrTeacher ? (hrTeacher.code || hrTeacher.name) : (saved.hr || '');
        const saCode = saTeacher ? (saTeacher.code || saTeacher.name) : (saved.sa || '');

        const isPk8 = String(dType).includes('8');
        const targetTable = isPk8 ? 'pk8' : 'pk9';
        const hrSignUrl = await uploadSignatureToSupabase(saved.hrSign, targetTable, `${sId}_${nCount}_hr`);
        const saSignUrl = await uploadSignatureToSupabase(saved.saSign, targetTable, `${sId}_${nCount}_sa`);
        const parentSignUrl = await uploadSignatureToSupabase(saved.parentSign, targetTable, `${sId}_${nCount}_parent`);

        saved.hrSign = hrSignUrl;
        saved.saSign = saSignUrl;
        saved.parentSign = parentSignUrl;
        saved.signatureBase64 = parentSignUrl;

        const { error: dbErr } = await db.from(targetTable).upsert({
            student_id: sId,
            notice_count: nCount,
            hr_name: hrCode,
            sa_name: saCode,
            parent_name: saved.parentName || '',
            doc_date: saved.docDate || '',
            reason: saved.reason || '',
            hr_sign: hrSignUrl,
            sa_sign: saSignUrl,
            parent_sign: parentSignUrl,
            updated_at: new Date().toISOString()
        }, { onConflict: 'student_id,notice_count' });
        if (dbErr) throw dbErr;

        currentSigningStudent.parentSign = saved.parentSign;
        currentSigningStudent.signatureBase64 = saved.parentSign;
        currentSigningStudent.hrSign = saved.hrSign;
        currentSigningStudent.saSign = saved.saSign;
        currentSigningStudent.parentName = saved.parentName;
        currentSigningStudent.reason = saved.reason;
        currentSigningStudent.docDate = saved.docDate;

        if (!atRiskTeachersCache) atRiskTeachersCache = {};
        atRiskTeachersCache[backendKey] = saved;
        atRiskTeachersCache[`${sId}|${dType}|ครั้งที่${nCount}`] = saved;
        atRiskTeachersCache[`${sId}|${dType}|${nCount}`] = saved;
        atRiskTeachersCache[`${sId}|${dType}_ครั้งที่${nCount}`] = saved;

        if (typeof documentsData !== 'undefined' && documentsData) {
            const fullDocType = currentSigningStudent.fullDocType || `${dType}_ครั้งที่${nCount}`;
            const docIdx = documentsData.findIndex(d => d.studentId === sId && d.documentType === fullDocType);
            if (saved.parentSign && saved.parentSign.length > 50) {
                if (docIdx >= 0) {
                    documentsData[docIdx].signatureBase64 = saved.parentSign;
                } else {
                    documentsData.push({
                        studentId: sId,
                        documentType: fullDocType,
                        signatureBase64: saved.parentSign
                    });
                }
            } else if (saved.parentSign === "" && docIdx >= 0) {
                documentsData[docIdx].signatureBase64 = "";
            }
        }

        if (typeof renderAtRiskStudents === 'function') renderAtRiskStudents();
        showToast(`บันทึกข้อมูล ${dType} (ครั้งที่ ${nCount}) ลงฐานข้อมูลสำเร็จ ⚡`, "success");
        closeAtRiskActionModal();
        return true;
    } catch (err) {
        console.error("Supabase pk8/pk9 save error:", err);
        showToast("เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่", "error");
        return false;
    } finally {
        setLoader(false);
    }
};

/**
 * อัปโหลดรูปลายเซ็นขึ้น Supabase Storage (Bucket: signatures) และคืนค่าเป็น Public URL
 */
async function uploadSignatureToSupabase(dataUrl, folder = 'misc', filename = '') {
    if (!dataUrl) return '';
    if (typeof dataUrl === 'string' && (dataUrl.startsWith('http://') || dataUrl.startsWith('https://'))) {
        return dataUrl;
    }
    if (typeof dataUrl !== 'string' || !/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(dataUrl)) {
        return '';
    }
    const db = getSupabase();
    if (!db || !db.storage) return dataUrl;
    
    try {
        const parts = dataUrl.split(';base64,');
        if (parts.length < 2) return dataUrl;
        const contentType = parts[0].split(':')[1] || 'image/png';
        const raw = window.atob(parts[1]);
        const rawLength = raw.length;
        const uInt8Array = new Uint8Array(rawLength);
        for (let i = 0; i < rawLength; ++i) {
            uInt8Array[i] = raw.charCodeAt(i);
        }
        const blob = new Blob([uInt8Array], { type: contentType });
        
        const extMap = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/png': 'png' };
        const ext = extMap[contentType.toLowerCase()] || 'png';
        const cleanName = (filename || `sig_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`).replace(/[^a-zA-Z0-9_\-\.]/g, '_');
        const filePath = `${folder}/${cleanName}.${ext}`;
        
        const { error } = await db.storage
            .from('signatures')
            .upload(filePath, blob, {
                cacheControl: '3600',
                upsert: true,
                contentType: contentType
            });
            
        if (error) {
            console.warn("Storage upload warning (fallback to Base64):", error);
            return dataUrl;
        }
        
        const { data: publicData } = db.storage.from('signatures').getPublicUrl(filePath);
        return (publicData && publicData.publicUrl) ? `${publicData.publicUrl}?t=${Date.now()}` : dataUrl;
    } catch (err) {
        console.error("uploadSignatureToSupabase error:", err);
        return dataUrl;
    }
}

/**
 * สคริปต์ย้ายลายเซ็น Base64 เก่าในฐานข้อมูลขึ้น Supabase Storage (One-Time Migration)
 */
window.migrateExistingSignaturesToStorage = async function() {
    const db = getSupabase();
    if (!db) {
        showToast("ไม่สามารถเชื่อมต่อฐานข้อมูลได้", "error");
        return;
    }
    setLoader(true);
    let convertedCount = 0;
    try {
        // 1. แปลงใน pk8 และ pk9
        for (const tbl of ['pk8', 'pk9']) {
            const pkRows = await fetchAllSupabaseRows(db, tbl, '*', ['student_id', 'notice_count']);
            for (const row of (pkRows || [])) {
                let updated = false;
                let hrSign = row.hr_sign;
                let saSign = row.sa_sign;
                let parentSign = row.parent_sign;

                if (hrSign && hrSign.startsWith('data:image')) {
                    const url = await uploadSignatureToSupabase(hrSign, tbl, `${row.student_id}_${row.notice_count}_hr`);
                    if (url && url.startsWith('http')) { hrSign = url; updated = true; }
                }
                if (saSign && saSign.startsWith('data:image')) {
                    const url = await uploadSignatureToSupabase(saSign, tbl, `${row.student_id}_${row.notice_count}_sa`);
                    if (url && url.startsWith('http')) { saSign = url; updated = true; }
                }
                if (parentSign && parentSign.startsWith('data:image')) {
                    const url = await uploadSignatureToSupabase(parentSign, tbl, `${row.student_id}_${row.notice_count}_parent`);
                    if (url && url.startsWith('http')) { parentSign = url; updated = true; }
                }

                if (updated) {
                    const { error: upErr } = await db.from(tbl).update({
                        hr_sign: hrSign,
                        sa_sign: saSign,
                        parent_sign: parentSign
                    }).match({
                        student_id: row.student_id,
                        notice_count: row.notice_count
                    });
                    if (upErr) throw upErr;
                    convertedCount++;
                }
            }
        }

        // 2. แปลงใน pk11
        const pk11Rows = await fetchAllSupabaseRows(db, 'pk11', '*', ['id']);
        for (const row of (pk11Rows || [])) {
            let updated = false;
            let stdSign = row.student_signature;
            let parSign = row.parent_signature;
            let hrSign = row.hr_signature;
            let saSign = row.sa_signature;

            if (stdSign && stdSign.startsWith('data:image')) {
                const url = await uploadSignatureToSupabase(stdSign, 'pk11', `${row.id}_student`);
                if (url && url.startsWith('http')) { stdSign = url; updated = true; }
            }
            if (parSign && parSign.startsWith('data:image')) {
                const url = await uploadSignatureToSupabase(parSign, 'pk11', `${row.id}_parent`);
                if (url && url.startsWith('http')) { parSign = url; updated = true; }
            }
            if (hrSign && hrSign.startsWith('data:image')) {
                const url = await uploadSignatureToSupabase(hrSign, 'pk11', `${row.id}_hr`);
                if (url && url.startsWith('http')) { hrSign = url; updated = true; }
            }
            if (saSign && saSign.startsWith('data:image')) {
                const url = await uploadSignatureToSupabase(saSign, 'pk11', `${row.id}_sa`);
                if (url && url.startsWith('http')) { saSign = url; updated = true; }
            }

            if (updated) {
                const { error: up11Err } = await db.from('pk11').update({
                    student_signature: stdSign,
                    parent_signature: parSign,
                    hr_signature: hrSign,
                    sa_signature: saSign
                }).eq('id', row.id);
                if (up11Err) throw up11Err;
                convertedCount++;
            }
        }

        showToast(`ย้ายลายเซ็นขึ้น Cloud Storage สำเร็จ ${convertedCount} รายการ ⚡`, "success");
        await loadInitialData();
    } catch (e) {
        console.error("Migration error:", e);
        showToast("เกิดข้อผิดพลาดในการแปลงข้อมูลลายเซ็น", "error");
    } finally {
        setLoader(false);
    }
};

window.previewAtRiskDocument = async function() {
    if (!currentSigningStudent) return;
    const savedOk = await saveAtRiskTeachers(); // รอให้บันทึกสำเร็จก่อนพรีวิว
    if (!savedOk) return;
    
    const backendKey = currentSigningStudent.backendKey;
    let saved = { hr: "", sa: "", hrSign: "", saSign: "", parentName: "", parentSign: "", docDate: "", reason: "" };
    if (atRiskTeachersCache && atRiskTeachersCache[backendKey]) {
        saved = { ...atRiskTeachersCache[backendKey] };
    }
    
    if (typeof documentsData !== 'undefined' && documentsData.length > 0 && currentSigningStudent) {
        const fullDocType = currentSigningStudent.fullDocType;
        const docType = currentSigningStudent.docType;
        const studentId = currentSigningStudent.studentId;
        const existingDoc = documentsData.find(d => d.studentId === studentId && d.documentType === fullDocType) ||
                            documentsData.find(d => d.studentId === studentId && d.documentType === docType);
        if (existingDoc && existingDoc.signatureBase64) {
            if (!saved.parentSign) saved.parentSign = existingDoc.signatureBase64;
        }
    }
    
    currentSigningStudent.homeroomTeacher = saved.hr;
    currentSigningStudent.headOfStudentAffairs = saved.sa;
    currentSigningStudent.parentName = saved.parentName;
    currentSigningStudent.reason = saved.reason || "";
    currentSigningStudent.hrSign = saved.hrSign;
    currentSigningStudent.saSign = saved.saSign;
    currentSigningStudent.parentSign = saved.parentSign || saved.signatureBase64;
    currentSigningStudent.signatureBase64 = saved.parentSign || saved.signatureBase64;
    currentSigningStudent.docDate = saved.docDate || "";
    
    const docToPrint = { ...currentSigningStudent, documentType: currentSigningStudent.fullDocType };
    
    closeAtRiskActionModal();
    await openDocumentPreview(docToPrint);
};

/* =========================================================
 * 13. ระบบ E-Signature และออกเอกสารอัตโนมัติ
 * ========================================================= */
let signaturePadCanvas = null;
let signaturePadCtx = null;
let isDrawingSignature = false;
let currentSigningStudent = null;

function getCanvasPoint(e) {
    if (!signaturePadCanvas) return { x: 0, y: 0 };
    const rect = signaturePadCanvas.getBoundingClientRect();
    const clientX = (e.touches && e.touches.length > 0) ? e.touches[0].clientX : e.clientX;
    const clientY = (e.touches && e.touches.length > 0) ? e.touches[0].clientY : e.clientY;
    
    // คำนวณ scale factor ป้องกันปัญหานิ้วจิ้มไม่ตรงจุดบนหน้าจอมือถือ/แท็บเล็ต
    const scaleX = rect.width > 0 ? (signaturePadCanvas.width / rect.width) : 1;
    const scaleY = rect.height > 0 ? (signaturePadCanvas.height / rect.height) : 1;
    
    return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY
    };
}

function initSignaturePad() {
    signaturePadCanvas = document.getElementById("signature-pad");
    if (!signaturePadCanvas) return;
    
    signaturePadCtx = signaturePadCanvas.getContext("2d");
    signaturePadCtx.lineWidth = 3;
    signaturePadCtx.lineCap = "round";
    signaturePadCtx.lineJoin = "round";
    signaturePadCtx.strokeStyle = "#000080"; // หมึกน้ำเงินเข้ม
    
    if (signaturePadCanvas.dataset.bound === 'true') return;
    signaturePadCanvas.dataset.bound = 'true';
    
    // Mouse events
    signaturePadCanvas.addEventListener("mousedown", (e) => {
        isDrawingSignature = true;
        const pt = getCanvasPoint(e);
        signaturePadCtx.beginPath();
        signaturePadCtx.moveTo(pt.x, pt.y);
    });
    
    signaturePadCanvas.addEventListener("mousemove", (e) => {
        if (!isDrawingSignature) return;
        const pt = getCanvasPoint(e);
        signaturePadCtx.lineTo(pt.x, pt.y);
        signaturePadCtx.stroke();
    });
    
    signaturePadCanvas.addEventListener("mouseup", () => isDrawingSignature = false);
    signaturePadCanvas.addEventListener("mouseleave", () => isDrawingSignature = false);
    
    // Touch events for Mobile/Tablet
    signaturePadCanvas.addEventListener("touchstart", (e) => {
        e.preventDefault();
        isDrawingSignature = true;
        const pt = getCanvasPoint(e);
        signaturePadCtx.beginPath();
        signaturePadCtx.moveTo(pt.x, pt.y);
    }, {passive: false});
    
    signaturePadCanvas.addEventListener("touchmove", (e) => {
        e.preventDefault();
        if (!isDrawingSignature) return;
        const pt = getCanvasPoint(e);
        signaturePadCtx.lineTo(pt.x, pt.y);
        signaturePadCtx.stroke();
    }, {passive: false});
    
    signaturePadCanvas.addEventListener("touchend", (e) => {
        e.preventDefault();
        isDrawingSignature = false;
    }, {passive: false});
    signaturePadCanvas.addEventListener("touchcancel", (e) => {
        e.preventDefault();
        isDrawingSignature = false;
    }, {passive: false});
}

window.openSignatureFor = function(studentId, fullName, gradeRoom, docType) {
    const hrSelect = document.getElementById(`hr-${studentId}`);
    const saSelect = document.getElementById(`sa-${studentId}`);
    
    const homeroomTeacher = hrSelect ? hrSelect.value : "";
    const headOfStudentAffairs = saSelect ? saSelect.value : "";
    
    currentSigningStudent = { studentId, fullName, gradeRoom, docType, homeroomTeacher, headOfStudentAffairs };
    openDocumentPreview(currentSigningStudent);
};

function formatThaiDateString(dateInput) {
    if (!dateInput) return "";
    const thaiMonths = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
    
    let str = String(dateInput).trim();
    if (str.includes('T')) str = str.split('T')[0];
    let y, m, d;
    
    if (str.includes('-')) {
        const parts = str.split('-');
        if (parts.length === 3) {
            if (parseInt(parts[0], 10) > 1000) {
                y = parseInt(parts[0], 10);
                m = parseInt(parts[1], 10) - 1;
                d = parseInt(parts[2], 10);
            } else {
                d = parseInt(parts[0], 10);
                m = parseInt(parts[1], 10) - 1;
                y = parseInt(parts[2], 10);
            }
        }
    } else if (str.includes('/')) {
        const parts = str.split('/');
        if (parts.length === 3) {
            if (parseInt(parts[0], 10) > 1000) {
                y = parseInt(parts[0], 10);
                m = parseInt(parts[1], 10) - 1;
                d = parseInt(parts[2], 10);
            } else {
                d = parseInt(parts[0], 10);
                m = parseInt(parts[1], 10) - 1;
                y = parseInt(parts[2], 10);
            }
        }
    } else if (str.length === 8 && !isNaN(str)) {
        y = parseInt(str.substring(0, 4), 10);
        m = parseInt(str.substring(4, 6), 10) - 1;
        d = parseInt(str.substring(6, 8), 10);
    } else {
        const dt = new Date(str);
        if (!isNaN(dt.getTime())) {
            y = dt.getFullYear();
            m = dt.getMonth();
            d = dt.getDate();
        }
    }
    
    if (y && m !== undefined && !isNaN(m) && d && thaiMonths[m]) {
        const yearBE = y > 2400 ? y : y + 543;
        return `${d} ${thaiMonths[m]} ${yearBE}`;
    }
    return str;
}

window.openDocumentPreview = async function(studentInfo) {
    if (studentInfo) studentInfo.studentId = normalizeStudentId5(studentInfo.studentId);
    // ถ้ายังไม่มีสถิติรายละเอียดประวัติวันขาด/สาย ให้หมุนโหลดสั้นๆ เพื่อดึงวันที่ย้อนหลังมาแสดง
    if (!allStatsData) {
        setLoader(true);
        try {
            await fetchStatsDataOnce();
        } catch (e) {
            console.warn("Could not fetch stats data for document:", e);
        } finally {
            setLoader(false);
        }
    }

    const thaiMonths = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
    
    let formattedDate = "";
    let targetDateStr = studentInfo.docDate || studentInfo.targetDate || studentInfo.date || studentInfo.createdAt;
    if (!targetDateStr && studentInfo.backendKey && atRiskTeachersCache && atRiskTeachersCache[studentInfo.backendKey]) {
        targetDateStr = atRiskTeachersCache[studentInfo.backendKey].docDate;
    }
    
    if (targetDateStr) {
        formattedDate = formatThaiDateString(targetDateStr);
    }
    
    if (!formattedDate) {
        const today = new Date();
        formattedDate = `${today.getDate()} ${thaiMonths[today.getMonth()]} ${today.getFullYear() + 543}`;
    }
    
    // ตรวจสอบหมายเลขครั้งที่ (noticeCount)
    let noticeCount = extractNoticeCount(studentInfo.noticeCount || studentInfo.documentType || studentInfo.fullDocType, 1);
    studentInfo.noticeCount = noticeCount;

    // ดึงวันที่ขาดและสายจาก allStatsData เรียงลำดับจากวันแรกสุดไปหาวันล่าสุด (Ascending)
    if (allStatsData && allStatsData.logs) {
        const studentLogs = allStatsData.logs
            .filter(log => log.studentId === studentInfo.studentId)
            .sort((a, b) => String(a.date).localeCompare(String(b.date)));

        const allAbsentDates = studentLogs
            .filter(log => log.status === 'ขาด')
            .map(log => formatThaiDateString(log.date));
            
        const allLateDates = studentLogs
            .filter(log => log.status === 'สาย')
            .map(log => formatThaiDateString(log.date));

        studentInfo.allAbsentDates = allAbsentDates;
        studentInfo.allLateDates = allLateDates;

        if (noticeCount === 1) {
            studentInfo.lateDates = allLateDates.slice(0, 3);
            studentInfo.absentDates = allAbsentDates.slice(0, 3);
        } else if (noticeCount === 2) {
            studentInfo.lateDates = allLateDates.slice(0, 5);
            studentInfo.absentDates = allAbsentDates.slice(0, 6);
        } else {
            studentInfo.lateDates = allLateDates;
            studentInfo.absentDates = allAbsentDates;
        }
    }

    const btnOpenSig = document.getElementById("btn-open-signature");
    const btnSaveSig = document.getElementById("btn-save-signature");
    
    if (btnOpenSig) btnOpenSig.style.display = "inline-flex";
    if (btnSaveSig) btnSaveSig.style.display = studentInfo.tempSignature ? "inline-flex" : "none";

    const safeSigSrc = getSafeImageSrc(studentInfo.tempSignature || studentInfo.parentSign || studentInfo.signatureBase64);
    let signatureHtml = "";
    if (safeSigSrc) {
        signatureHtml = `<img src="${escapeHtml(safeSigSrc)}" style="max-height: 80px;" alt="ลายเซ็นผู้ปกครอง"><br>`;
    } else {
        signatureHtml = `<div style="height: 80px;"></div>`;
    }
    
    // เรียกใช้งานเทมเพลตจาก documents.js
    const htmlContent = generateDocumentHtml(studentInfo, signatureHtml, formattedDate);
    
    const dock = document.querySelector('.mac-dock');
    if (dock) dock.style.zIndex = '100';
    
    document.getElementById("document-print-area").innerHTML = htmlContent;
    if (typeof tintAllSignatures === 'function') {
        tintAllSignatures().then(() => {
            document.getElementById("modal-document-preview").classList.add("active");
        });
    } else {
        document.getElementById("modal-document-preview").classList.add("active");
    }
};

window.closeDocumentPreview = function() {
    const dock = document.querySelector('.mac-dock');
    if (dock) dock.style.zIndex = '';
    
    document.getElementById("modal-document-preview").classList.remove("active");
};

window.openSignatureFromPreview = function() {
    openTeacherSignature(null);
};

window.openTeacherModalFromPreview = function() {
    closeDocumentPreview();
    if (!currentSigningStudent) {
        console.warn("No currentSigningStudent found in openTeacherModalFromPreview");
        return;
    }
    const role = (loggedInUser && loggedInUser.role) ? loggedInUser.role : 
                 (authenticatedAdminPin ? "ADMIN" : "ANY");
    
    openNoticeActionModal(
        currentSigningStudent.studentId, 
        currentSigningStudent.fullName, 
        currentSigningStudent.gradeRoom, 
        currentSigningStudent.docType, 
        currentSigningStudent.fullDocType, 
        role, 
        currentSigningStudent.backendKey,
        currentSigningStudent.noticeCount
    );
};

window.currentSigningTeacherRole = null;

window.openTeacherSignature = function(targetRoleOrId) {
    let roleName = 'ลายเซ็น';
    if (targetRoleOrId === 'hr') {
        window.currentSigningTeacherRole = 'hr';
        window.pk11SignatureTarget = '';
        roleName = 'ครูที่ปรึกษา';
    } else if (targetRoleOrId === 'sa') {
        window.currentSigningTeacherRole = 'sa';
        window.pk11SignatureTarget = '';
        roleName = 'หัวหน้ากิจการนักเรียน';
    } else if (targetRoleOrId === 'parent') {
        window.currentSigningTeacherRole = 'parent';
        window.pk11SignatureTarget = '';
        roleName = 'ผู้ปกครองนักเรียน';
    } else if (typeof targetRoleOrId === 'string' && targetRoleOrId.startsWith('pk11-')) {
        window.pk11SignatureTarget = targetRoleOrId;
        window.currentSigningTeacherRole = null;
        if (targetRoleOrId === 'pk11-student') roleName = 'นักเรียน (ป.ค.11)';
        else if (targetRoleOrId === 'pk11-parent') roleName = 'ผู้ปกครอง (ป.ค.11)';
        else if (targetRoleOrId === 'pk11-hr') roleName = 'ครูที่ปรึกษา (ป.ค.11)';
        else if (targetRoleOrId === 'pk11-sa') roleName = 'หัวหน้ากิจการนักเรียน (ป.ค.11)';
    } else {
        window.currentSigningTeacherRole = null;
        window.pk11SignatureTarget = '';
        roleName = (currentSigningStudent && currentSigningStudent.fullName) ? `ผู้ปกครอง: ${currentSigningStudent.fullName}` : 'ผู้ปกครอง';
    }

    const titleEl = document.getElementById("signature-modal-title");
    if (titleEl) titleEl.innerText = `เซ็นชื่อ: ${roleName}`;

    const modal = document.getElementById("modal-signature");
    if (modal) modal.classList.add("active");

    const canvas = document.getElementById('signature-pad');
    if (canvas) {
        if (!signaturePad && typeof SignaturePad !== 'undefined') {
            signaturePad = new SignaturePad(canvas, {
                backgroundColor: 'rgba(255, 255, 255, 0)',
                penColor: '#000080'
            });
        }
        setTimeout(() => {
            if (canvas.offsetWidth > 0) {
                const ratio = Math.max(window.devicePixelRatio || 1, 1);
                canvas.width = canvas.offsetWidth * ratio;
                canvas.height = canvas.offsetHeight * ratio;
                const ctx = canvas.getContext("2d");
                if (ctx) ctx.scale(ratio, ratio);
            }
            if (signaturePad) {
                signaturePad.clear();
            } else if (signaturePadCtx) {
                signaturePadCtx.clearRect(0, 0, canvas.width, canvas.height);
            }
        }, 50);
    }
};

window.clearTeacherSignature = function(targetRoleOrId) {
    if (targetRoleOrId === 'hr') {
        window.tempHrSign = "CLEARED";
        const img = document.getElementById("hr-signature-preview");
        const container = document.getElementById("hr-signature-preview-container");
        if (img) img.src = "";
        if (container) container.style.display = "none";
    } else if (targetRoleOrId === 'sa') {
        window.tempSaSign = "CLEARED";
        const img = document.getElementById("sa-signature-preview");
        const container = document.getElementById("sa-signature-preview-container");
        if (img) img.src = "";
        if (container) container.style.display = "none";
    } else if (targetRoleOrId === 'parent') {
        window.tempParentSign = "CLEARED";
        const img = document.getElementById("parent-signature-preview");
        const container = document.getElementById("parent-signature-preview-container");
        if (img) img.src = "";
        if (container) container.style.display = "none";
    } else if (typeof targetRoleOrId === 'string') {
        const img = document.getElementById(`${targetRoleOrId}-signature-preview`);
        const container = document.getElementById(`${targetRoleOrId}-signature-preview-container`);
        if (img) img.src = '';
        if (container) container.style.display = 'none';
    }
};

window.clearSignature = function() {
    if (typeof signaturePad !== 'undefined' && signaturePad) {
        signaturePad.clear();
    } else {
        const canvas = document.getElementById('signature-pad');
        if (canvas) {
            const ctx = canvas.getContext('2d');
            if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
    }
};

window.triggerSignatureUpload = function() {
    const input = document.getElementById("signature-upload-input");
    if (input) input.click();
};

window.handleSignatureFileUpload = function(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
        showToast("กรุณาเลือกไฟล์รูปภาพที่ถูกต้อง", "error");
        return;
    }

    const reader = new FileReader();
    reader.onload = function(evt) {
        const dataUrl = evt.target.result;
        const img = new Image();
        img.onload = function() {
            const canvas = document.getElementById('signature-pad');
            if (!canvas) return;

            // 1. สร้าง Offscreen Canvas เพื่อวิเคราะห์และตัดขอบว่างรอบลายเซ็น (Auto-Crop / Auto-Trim)
            const offCanvas = document.createElement('canvas');
            offCanvas.width = img.naturalWidth || img.width;
            offCanvas.height = img.naturalHeight || img.height;
            const offCtx = offCanvas.getContext('2d');
            offCtx.drawImage(img, 0, 0);

            let minX = offCanvas.width, minY = offCanvas.height, maxX = 0, maxY = 0;
            let hasVisiblePixel = false;

            try {
                const imgData = offCtx.getImageData(0, 0, offCanvas.width, offCanvas.height);
                const d = imgData.data;
                const w = offCanvas.width;
                const h = offCanvas.height;

                for (let y = 0; y < h; y++) {
                    for (let x = 0; x < w; x++) {
                        const idx = (y * w + x) * 4;
                        const r = d[idx];
                        const g = d[idx + 1];
                        const b = d[idx + 2];
                        const a = d[idx + 3];

                        // ตรวจจับพิกเซลที่ไม่ใช่พื้นหลังโปร่งใส และไม่ใช่สีขาวล้วน
                        const isVisible = a > 25 && (r < 240 || g < 240 || b < 240);
                        if (isVisible) {
                            if (x < minX) minX = x;
                            if (x > maxX) maxX = x;
                            if (y < minY) minY = y;
                            if (y > maxY) maxY = y;
                            hasVisiblePixel = true;
                        }
                    }
                }
            } catch (cropErr) {
                console.warn("Auto-crop fallback to full image:", cropErr);
            }

            if (!hasVisiblePixel) {
                minX = 0; minY = 0; maxX = offCanvas.width; maxY = offCanvas.height;
            }

            const cropW = Math.max(maxX - minX + 1, 1);
            const cropH = Math.max(maxY - minY + 1, 1);

            // 2. เคลียร์ Canvas และรีเซ็ต Transform เพื่อวาดในพิกัดจริง
            if (typeof signaturePad !== 'undefined' && signaturePad) {
                signaturePad.clear();
            }

            const ctx = canvas.getContext('2d');
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0); // รีเซ็ตการซูม retina ให้วาดตรงพิกัดจริง
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            // 3. ปรับขนาดสัดส่วนมาตรฐานให้อยู่กึ่งกลางกรอบอย่างสมส่วน
            const maxAllowedW = canvas.width * 0.76;
            const maxAllowedH = canvas.height * 0.68;
            const scale = Math.min(maxAllowedW / cropW, maxAllowedH / cropH, 2.0);

            const finalW = cropW * scale;
            const finalH = cropH * scale;
            const finalX = (canvas.width - finalW) / 2;
            const finalY = (canvas.height - finalH) / 2;

            // 4. วาดเฉพาะส่วนของลายเซ็นที่ตัดขอบแล้วให้อยู่ตรงกลาง
            ctx.drawImage(offCanvas, minX, minY, cropW, cropH, finalX, finalY, finalW, finalH);
            ctx.restore();

            if (typeof signaturePad !== 'undefined' && signaturePad) {
                signaturePad._isEmpty = false;
            }

            showToast("เพิ่มรูปภาพลายเซ็น (ตัดขอบและจัดกึ่งกลางอัตโนมัติ) เรียบร้อยแล้ว ⚡", "success");
        };
        img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
};

window.closeSignatureModal = function() {
    const modal = document.getElementById("modal-signature");
    if (modal) modal.classList.remove("active");
};

function getTrimmedSignatureDataUrl(sourceCanvas) {
    if (!sourceCanvas) return "";
    if (typeof signaturePad !== 'undefined' && signaturePad && !signaturePad.isEmpty()) {
        return signaturePad.toDataURL('image/png');
    }
    return sourceCanvas.toDataURL('image/png');
}

window.saveSignature = function() {
    const canvas = document.getElementById('signature-pad');
    if (!canvas) return;

    if (!signaturePad || signaturePad.isEmpty()) {
        if (typeof showToast === 'function') showToast("กรุณาวาดลายเซ็นก่อนกดยืนยัน", "warning");
        return;
    }

    // บันทึกภาพลายเซ็นตามขนาดสเกลที่ผู้ใช้ปรับไว้ใน Canvas อย่างแม่นยำ
    const dataUrl = getTrimmedSignatureDataUrl(canvas);

    if (!dataUrl || dataUrl.length < 100) {
        if (typeof showToast === 'function') showToast("กรุณาวาดลายเซ็นก่อนกดยืนยัน", "warning");
        return;
    }

    closeSignatureModal();

    if (window.pk11SignatureTarget) {
        const target = window.pk11SignatureTarget;
        const img = document.getElementById(`${target}-signature-preview`);
        const container = document.getElementById(`${target}-signature-preview-container`);
        if (img) img.src = dataUrl;
        if (container) container.style.display = 'block';
        window.pk11SignatureTarget = '';
    } else if (window.currentSigningTeacherRole === 'hr') {
        window.tempHrSign = dataUrl;
        const img = document.getElementById("hr-signature-preview");
        const container = document.getElementById("hr-signature-preview-container");
        if (img) img.src = dataUrl;
        if (container) container.style.display = 'block';
        window.currentSigningTeacherRole = null;
    } else if (window.currentSigningTeacherRole === 'sa') {
        window.tempSaSign = dataUrl;
        const img = document.getElementById("sa-signature-preview");
        const container = document.getElementById("sa-signature-preview-container");
        if (img) img.src = dataUrl;
        if (container) container.style.display = 'block';
        window.currentSigningTeacherRole = null;
    } else if (window.currentSigningTeacherRole === 'parent') {
        window.tempParentSign = dataUrl;
        const img = document.getElementById("parent-signature-preview");
        const container = document.getElementById("parent-signature-preview-container");
        if (img) img.src = dataUrl;
        if (container) container.style.display = 'block';
        if (currentSigningStudent) {
            currentSigningStudent.parentSign = dataUrl;
            currentSigningStudent.signatureBase64 = dataUrl;
            currentSigningStudent.tempSignature = dataUrl;
        }
        window.currentSigningTeacherRole = null;
    } else if (currentSigningStudent) {
        currentSigningStudent.tempSignature = dataUrl;
        currentSigningStudent.parentSign = dataUrl;
        currentSigningStudent.signatureBase64 = dataUrl;
        openDocumentPreview(currentSigningStudent);
    }
};

window.saveDocumentData = async function() {
    if (!currentSigningStudent || !currentSigningStudent.tempSignature) return;
    setLoader(true);
    
    const actualDocTypeForSave = currentSigningStudent.fullDocType || currentSigningStudent.documentType || currentSigningStudent.docType;
    const studentId = normalizeStudentId5(currentSigningStudent.studentId);
    const sig = currentSigningStudent.tempSignature;
    
    let docType = currentSigningStudent.docType || '';
    if (!docType && actualDocTypeForSave) {
        docType = actualDocTypeForSave.includes('ป.ค.8') ? 'ป.ค.8' : (actualDocTypeForSave.includes('ป.ค.9') ? 'ป.ค.9' : '');
    }
    
    let noticeCount = currentSigningStudent.noticeCount;
    if (!noticeCount && actualDocTypeForSave) {
        noticeCount = extractNoticeCount(actualDocTypeForSave);
    }
    if (!noticeCount && currentSigningStudent.backendKey) {
        noticeCount = extractNoticeCount(currentSigningStudent.backendKey);
    }
    noticeCount = parseInt(noticeCount) || 1;
    
    const db = getSupabase();
    if (db) {
        try {
            const isPk8 = docType.includes('8');
            const targetTable = isPk8 ? 'pk8' : 'pk9';
            const uploadedSigUrl = await uploadSignatureToSupabase(sig, targetTable, `${studentId}_${noticeCount}_parent`);

            const { error: dbErr } = await db.from(targetTable).upsert({
                student_id: studentId,
                notice_count: noticeCount,
                parent_sign: uploadedSigUrl,
                updated_at: new Date().toISOString()
            }, { onConflict: 'student_id,notice_count' });
            if (dbErr) throw dbErr;
            
            showToast(`บันทึกลายเซ็นผู้ปกครอง ${docType} (ครั้งที่ ${noticeCount}) สำเร็จ ⚡`, "success");
            const btnSaveSig = document.getElementById("btn-save-signature");
            if (btnSaveSig) btnSaveSig.style.display = "none";
            
            // อัปเดต Cache ให้ครบทุกคีย์
            const backendKey = currentSigningStudent.backendKey || `${studentId}|${docType}|ครั้งที่${noticeCount}`;
            if (!atRiskTeachersCache) atRiskTeachersCache = {};
            if (!atRiskTeachersCache[backendKey]) {
                atRiskTeachersCache[backendKey] = { hr: "", sa: "", hrSign: "", saSign: "", parentName: "", parentSign: "", docDate: "", reason: "" };
            }
            atRiskTeachersCache[backendKey].parentSign = uploadedSigUrl;
            atRiskTeachersCache[backendKey].signatureBase64 = uploadedSigUrl;
            atRiskTeachersCache[`${studentId}|${docType}|ครั้งที่${noticeCount}`] = atRiskTeachersCache[backendKey];
            atRiskTeachersCache[`${studentId}|${docType}|${noticeCount}`] = atRiskTeachersCache[backendKey];
            atRiskTeachersCache[`${studentId}|${docType}_ครั้งที่${noticeCount}`] = atRiskTeachersCache[backendKey];

            currentSigningStudent.parentSign = uploadedSigUrl;
            currentSigningStudent.signatureBase64 = uploadedSigUrl;
            delete currentSigningStudent.tempSignature;

            const docKey = `${docType}_ครั้งที่${noticeCount}`;
            const existingDocIdx = documentsData.findIndex(d =>
                normalizeStudentId5(d.studentId) === studentId &&
                (d.documentType === docKey || d.documentType === actualDocTypeForSave)
            );
            if (existingDocIdx >= 0) {
                documentsData[existingDocIdx].signatureBase64 = uploadedSigUrl;
                documentsData[existingDocIdx].documentType = docKey;
            } else {
                documentsData.push({
                    studentId: studentId,
                    documentType: docKey,
                    signatureBase64: uploadedSigUrl
                });
            }
            if (typeof renderAtRiskStudents === 'function') {
                renderAtRiskStudents();
            }
        } catch (err) {
            console.error("Supabase saveDocumentData error:", err);
            showToast("เกิดข้อผิดพลาดในการบันทึกลายเซ็น", "error");
        } finally {
            setLoader(false);
        }
    } else {
        setLoader(false);
    }
};

window.exportDocumentToPdf = async function() {
    const element = document.getElementById("document-print-area");
    const scaleWrapper = document.getElementById("doc-preview-scale-wrapper");
    if (!element) {
        if (typeof showToast === 'function') showToast("ไม่พบข้อมูลเอกสาร", "error");
        return;
    }
    
    // ตั้งชื่อไฟล์
    let docTypeStr = 'เอกสาร';
    let studentNameStr = 'นักเรียน';
    
    if (typeof currentSigningStudent !== 'undefined' && currentSigningStudent) {
        docTypeStr = currentSigningStudent.fullDocType || currentSigningStudent.documentType || currentSigningStudent.docType || 'เอกสาร';
        studentNameStr = (currentSigningStudent.fullName || 'นักเรียน').replace(/\s+/g, '_');
    } else if (window.currentPk11Student) {
        docTypeStr = 'ป.ค.11';
        studentNameStr = (window.currentPk11Student.fullName || 'นักเรียน').replace(/\s+/g, '_');
    }
    
    const fileName = `${docTypeStr}_${studentNameStr}.pdf`;
    
    if (typeof showToast === 'function') {
        showToast("กำลังสร้างไฟล์ PDF กรุณารอสักครู่...", "info");
    }
    if (typeof setLoader === 'function') {
        setLoader(true);
    }
    
    try {
        if (typeof ensurePdfLibrariesLoaded === 'function') {
            await ensurePdfLibrariesLoaded();
        }
        
        if (!window.html2canvas) {
            throw new Error("html2canvas ไม่พร้อมใช้งาน");
        }
        
        const jsPdfLib = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
        if (!jsPdfLib) {
            throw new Error("jsPDF ไม่พร้อมใช้งาน");
        }
        
        // Reset scale wrapper ชั่วคราวเพื่อให้ html2canvas จับภาพขนาดเต็ม A4 คมชัดสูง
        const prevTransform = scaleWrapper ? scaleWrapper.style.transform : '';
        const prevMargin = scaleWrapper ? scaleWrapper.style.margin : '';
        const prevMarginBottom = scaleWrapper ? scaleWrapper.style.marginBottom : '';
        const prevTransformOrigin = scaleWrapper ? scaleWrapper.style.transformOrigin : '';
        
        if (scaleWrapper) {
            scaleWrapper.style.transform = 'none';
            scaleWrapper.style.margin = '0 auto';
            scaleWrapper.style.marginBottom = '0px';
        }
        
        // รอรูปภาพทั้งหมดโหลดเสร็จสมบูรณ์ก่อน
        const images = element.querySelectorAll('img');
        const imgPromises = Array.from(images).map(img => {
            if (img.complete) return Promise.resolve();
            return new Promise(resolve => {
                img.onload = resolve;
                img.onerror = resolve;
            });
        });
        await Promise.all(imgPromises);

        // รอเล็กน้อยให้ DOM render รูปแบบไม่ scale
        await new Promise(r => setTimeout(r, 100));

        const canvas = await window.html2canvas(element, {
            scale: 2, // 2x scale คมชัดสูงมากสำหรับเอกสารราชการ
            useCORS: true,
            allowTaint: false,
            logging: false,
            backgroundColor: '#ffffff'
        });
        
        // คืนค่า scale wrapper กลับเป็นแบบ Auto-Fit สำหรับมือถือ
        if (typeof autoFitDocumentPreviewToScreen === 'function') {
            autoFitDocumentPreviewToScreen();
        } else if (scaleWrapper) {
            scaleWrapper.style.transform = prevTransform;
            scaleWrapper.style.margin = prevMargin;
            scaleWrapper.style.marginBottom = prevMarginBottom;
            scaleWrapper.style.transformOrigin = prevTransformOrigin;
        }
        
        const imgData = canvas.toDataURL('image/jpeg', 0.95);
        
        const pdf = new jsPdfLib({
            orientation: 'portrait',
            unit: 'mm',
            format: 'a4',
            compress: true
        });
        
        const pageWidth = 210;
        const pageHeight = 297;
        
        const canvasWidth = canvas.width;
        const canvasHeight = canvas.height;
        const imgHeightInMm = (canvasHeight * pageWidth) / canvasWidth;
        
        let heightLeft = imgHeightInMm;
        let position = 0;
        pdf.addImage(imgData, 'JPEG', 0, position, pageWidth, imgHeightInMm, undefined, 'FAST');
        heightLeft -= pageHeight;
        while (heightLeft > 1.5) {
            position -= pageHeight;
            pdf.addPage();
            pdf.addImage(imgData, 'JPEG', 0, position, pageWidth, imgHeightInMm, undefined, 'FAST');
            heightLeft -= pageHeight;
        }
        
        pdf.save(fileName);
        
        if (typeof showToast === 'function') {
            showToast("บันทึกไฟล์ PDF เรียบร้อยแล้ว 📄", "success");
        }
    } catch (err) {
        console.error("Error exporting PDF:", err);
        if (typeof autoFitDocumentPreviewToScreen === 'function') {
            autoFitDocumentPreviewToScreen();
        }
        if (typeof showToast === 'function') {
            showToast("เกิดข้อผิดพลาด: " + (err.message || "กรุณาลองใหม่อีกครั้ง"), "error");
        }
    } finally {
        if (typeof setLoader === 'function') {
            setLoader(false);
        }
    }
};

window.tintAllSignatures = async function() {
    const container = document.getElementById('document-print-area');
    if (!container) return;
    
    const images = container.querySelectorAll('img');
    const promises = Array.from(images).map(img => {
        const alt = img.getAttribute('alt') || '';
        if (alt.includes('โลโก้') || img.src === (typeof SCHOOL_LOGO_BASE64 !== 'undefined' ? SCHOOL_LOGO_BASE64 : '')) {
            return Promise.resolve();
        }
        if (img.src && (img.src.startsWith('data:image') || img.src.startsWith('https://'))) {
            return new Promise((resolve) => {
                const tempImg = new Image();
                tempImg.crossOrigin = "Anonymous";
                tempImg.onload = function() {
                    try {
                        const canvas = document.createElement('canvas');
                        canvas.width = tempImg.width;
                        canvas.height = tempImg.height;
                        const ctx = canvas.getContext('2d', { willReadFrequently: true });
                        ctx.drawImage(tempImg, 0, 0);
                        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                        const data = imageData.data;
                        
                        for (let i = 0; i < data.length; i += 4) {
                            if (data[i + 3] > 0) {
                                const r = data[i], g = data[i+1], b = data[i+2];
                                const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
                                if (luminance < 150) {
                                    data[i] = 0;
                                    data[i + 1] = 0;
                                    data[i + 2] = 255;
                                }
                            }
                        }
                        ctx.putImageData(imageData, 0, 0);
                        img.src = canvas.toDataURL('image/png');
                    } catch (tintErr) {
                        console.warn("Signature tint skipped:", tintErr);
                    } finally {
                        resolve();
                    }
                };
                tempImg.onerror = () => resolve();
                tempImg.src = img.src;
            });
        }
        return Promise.resolve();
    });
    
    await Promise.all(promises);
};

window.printDocument = function() {
    const printContents = document.getElementById("document-print-area")?.innerHTML;
    if (!printContents) return;
    
    // สร้าง div ชั่วคราวเพื่อใช้ปริ้นท์โดยเฉพาะ
    const printWrapper = document.createElement('div');
    printWrapper.className = 'print-only-wrapper';
    printWrapper.id = 'temporary-print-wrapper';
    printWrapper.innerHTML = printContents;
    
    // ยัด div ใส่ body
    document.body.appendChild(printWrapper);
    
    // ซ่อน mac-dock ชั่วคราวด้วย JS เพื่อป้องกันบั๊กเบราว์เซอร์มือถือบางรุ่น
    const dock = document.querySelector('.mac-dock');
    const originalDockDisplay = dock ? dock.style.display : '';
    if (dock) dock.style.display = 'none';
    
    const cleanup = () => {
        const temp = document.getElementById('temporary-print-wrapper');
        if (temp) temp.remove();
        if (dock) dock.style.display = originalDockDisplay;
        window.removeEventListener('afterprint', cleanup);
    };

    window.addEventListener('afterprint', cleanup);

    // สั่งปริ้นท์
    setTimeout(() => {
        window.print();
        // Fallback cleanup หลัง 2.5 วินาที สำหรับอุปกรณ์ที่ไม่ส่ง afterprint event
        setTimeout(cleanup, 2500);
    }, 200);
};

function populateStatsRoomDropdown() {
    const select = document.getElementById("stats-room-select");
    
    const roomsList = [];
    students.forEach(s => {
        const key = `${s.grade}/${s.room}`;
        if (!roomsList.includes(key)) roomsList.push(key);
    });
    roomsList.sort();
    
    select.innerHTML = '<option value="ALL">ทุกระดับชั้น</option>';
    
    roomsList.forEach(r => {
        const option = document.createElement("option");
        option.value = r;
        option.innerText = `ชั้น ${r}`;
        select.appendChild(option);
    });
}

/**
 * 12. กำหนดจุดเชื่อมต่อ Event Listeners และการโหลดตั้งค่า
 */
document.addEventListener("DOMContentLoaded", () => {
    loadConfig();
    applyMetadataToUI();
    
    // จัดการเปิด/ปิด Start Menu (FAB) ทั้งบนคอมและมือถือ
    const startMenuBtn = document.getElementById("start-menu-btn");
    const mobileSidebarClose = document.getElementById("mobile-sidebar-close");
    const sidebarBackdrop = document.getElementById("sidebar-backdrop");
    const sidebar = document.querySelector(".sidebar");
    
    const mobileMenuBtn = document.getElementById("mobile-menu-btn");
    
    const openStartMenu = () => {
        if (sidebar) sidebar.classList.add("active");
        if (startMenuBtn) startMenuBtn.classList.add("active");
        if (sidebarBackdrop) sidebarBackdrop.style.display = "block";
    };
    
    const closeStartMenu = () => {
        if (sidebar) sidebar.classList.remove("active");
        if (startMenuBtn) startMenuBtn.classList.remove("active");
        if (sidebarBackdrop) sidebarBackdrop.style.display = "none";
        const popup = document.getElementById("dock-popup-student-affairs");
        if (popup) popup.style.display = "none";
    };
    
    const toggleStartMenu = () => {
        if (sidebar && sidebar.classList.contains("active")) {
            closeStartMenu();
        } else {
            openStartMenu();
        }
    };
    
    if (startMenuBtn) startMenuBtn.onclick = toggleStartMenu;
    if (mobileMenuBtn) mobileMenuBtn.onclick = toggleStartMenu;
    if (mobileSidebarClose) mobileSidebarClose.onclick = closeStartMenu;
    if (sidebarBackdrop) sidebarBackdrop.onclick = closeStartMenu;
    
    // สวิตซ์เมนู Sidebar
    document.getElementById("menu-home").onclick = (e) => { e.preventDefault(); switchView("home"); };
    document.getElementById("menu-stats").onclick = (e) => { e.preventDefault(); switchView("stats"); };
    document.getElementById("menu-misconduct").onclick = (e) => { e.preventDefault(); switchView("misconduct"); };
    if (document.getElementById("menu-at-risk")) {
        document.getElementById("menu-at-risk").onclick = (e) => { e.preventDefault(); switchView("at-risk"); };
    }
    
    // สวิตซ์เมนูจาก Taskbar Shortcuts ด้านล่าง
    const bindShortcut = (id, view) => {
        const btn = document.getElementById(id);
        if (btn) btn.onclick = (e) => { e.preventDefault(); switchView(view); };
    };
    bindShortcut("shortcut-home", "home");
    bindShortcut("shortcut-stats", "stats");
    bindShortcut("shortcut-misconduct", "misconduct");
    bindShortcut("shortcut-at-risk", "at-risk");
    
    // สวิตซ์แท็บย่อยในหน้าสถิติ
    document.getElementById("tab-btn-accumulated").onclick = () => {
        document.getElementById("tab-btn-accumulated").classList.add("active");
        document.getElementById("tab-btn-daily").classList.remove("active");
        document.getElementById("tab-content-accumulated").classList.add("active");
        document.getElementById("tab-content-daily").classList.remove("active");
        activeStatsTab = "accumulated";
        fetchAndRenderStats();
    };
    
    document.getElementById("tab-btn-daily").onclick = () => {
        document.getElementById("tab-btn-daily").classList.add("active");
        document.getElementById("tab-btn-accumulated").classList.remove("active");
        document.getElementById("tab-content-daily").classList.add("active");
        document.getElementById("tab-content-accumulated").classList.remove("active");
        activeStatsTab = "daily";
        fetchAndRenderStats();
        syncTopScrollbar('stats-daily-table-wrap', 'stats-daily-top-scroll-wrap', 'stats-daily-top-scroll-inner', 'stats-daily-top-scroll-container');
    };
    
    document.getElementById("stats-month-select").onchange = () => fetchAndRenderStats();
    document.getElementById("stats-room-select").onchange = () => fetchAndRenderStats();
    const statusSelect = document.getElementById("stats-status-select");
    if (statusSelect) statusSelect.onchange = () => fetchAndRenderStats();
    
    // จัดการเปลี่ยนวันที่ของปกิทินหน้าแรก
    // จัดการเปลี่ยนวันที่ของปกิทินหน้าแรก
    const homeDateInput = document.getElementById("home-date-picker");
    if (homeDateInput) {
        if (window.flatpickr) {
            flatpickr(homeDateInput, {
                locale: "th",
                dateFormat: "Y-m-d",
                defaultDate: currentCheckingDate,
                position: "auto center",
                disableMobile: true,
                onChange: function(selectedDates, dateStr, instance) {
                    window.switchCheckingDate(dateStr);
                }
            });
            
            const homeDatePill = document.getElementById("home-date-pill");
            if (homeDatePill) {
                homeDatePill.onclick = () => {
                    homeDateInput._flatpickr.open();
                };
            }
        } else {
            homeDateInput.onchange = (e) => {
                window.switchCheckingDate(e.target.value);
            };
            const homeDatePill = document.getElementById("home-date-pill");
            if (homeDatePill) {
                homeDatePill.onclick = () => {
                    if (typeof homeDateInput.showPicker === 'function') homeDateInput.showPicker();
                    else homeDateInput.click();
                };
            }
        }
    }
    
    const btnBackHome = document.getElementById("btn-back-home");
    if (btnBackHome) {
        btnBackHome.onclick = () => { switchView("home"); };
    }
    const shortcutBack = document.getElementById("shortcut-back");
    if (shortcutBack) {
        shortcutBack.onclick = () => { switchView("home"); };
    }
    
    document.getElementById("grade-filters").addEventListener("click", (e) => {
        const pill = e.target.closest(".pill");
        if (pill) {
            document.querySelectorAll("#grade-filters .pill").forEach(p => p.classList.remove("active"));
            pill.classList.add("active");
            activeGradeFilter = pill.getAttribute("data-grade");
            renderRooms();
        }
    });
    
    document.getElementById("btn-select-all-present").onclick = () => {
        attendanceRecords.forEach(rec => {
            rec.status = "มา";
        });
        
        const rows = document.querySelectorAll(".student-row");
        rows.forEach(row => {
            row.className = "student-row selected-present";
            const buttons = row.querySelectorAll(".status-btn");
            buttons.forEach(b => {
                if (b.getAttribute("data-status") === "มา") {
                    b.classList.add("active");
                } else {
                    b.classList.remove("active");
                }
            });
        });
        showToast("เปลี่ยนสถานะนักเรียนทั้งหมดเป็น 'มาเรียน'");
    };
    
    document.querySelectorAll("#modal-pin .key-btn").forEach(btn => {
        btn.onclick = () => {
            const key = btn.getAttribute("data-key");
            handleKeypadPress(key);
        };
    });
    
    document.getElementById("btn-save-attendance").onclick = () => {
        if (isHoliday(currentCheckingDate)) {
            showToast("วันนี้เป็นวันหยุด ไม่สามารถบันทึกเวลาเรียนได้", "error");
            return;
        }
        requestLogin("ANY", (pin, name, role) => {
            saveAttendanceToSheet(pin, name);
        });
    };
    
    const closePreviewAction = () => {
        document.getElementById("modal-preview-summary").classList.remove("active");
        switchView("home");
    };
    const btnClosePreview = document.getElementById("btn-close-preview");
    if (btnClosePreview) btnClosePreview.onclick = closePreviewAction;
    
    document.querySelectorAll(".close-modal-trigger").forEach(trigger => {
        trigger.onclick = () => {
            const parentModal = trigger.closest(".modal-overlay");
            if (parentModal) {
                parentModal.classList.remove("active");
                if (parentModal.id === "modal-admin") {
                    authenticatedAdminPin = null; // ล้างรหัสผ่านแอดมินเมื่อปิดโมดอลแอดมิน
                }
            } else {
                document.querySelectorAll(".modal-overlay").forEach(m => m.classList.remove("active"));
                authenticatedAdminPin = null;
            }
            const dd = document.getElementById("misconduct-student-dropdown");
            if (dd) dd.classList.remove("active");
        };
    });
    
    // ตั้งค่าสลับแท็บในโมดอลแอดมิน
    document.querySelectorAll(".admin-tab-btn").forEach(btn => {
        btn.onclick = () => {
            // ลบ active ออกจากทุกปุ่ม
            document.querySelectorAll(".admin-tab-btn").forEach(b => b.classList.remove("active"));
            document.querySelectorAll(".admin-tab-content").forEach(c => c.classList.remove("active"));
            
            // เพิ่ม active ให้ปุ่มและเนื้อหาที่เลือก
            const tabId = btn.getAttribute("data-tab");
            btn.classList.add("active");
            document.getElementById(`admin-content-${tabId}`).classList.add("active");
            
            if (tabId === "teachers") {
                renderAdminTeachers();
            } else if (tabId === "holidays") {
                loadHolidaysInAdmin();
            }
        };
    });
    
    // ปิดการใช้ปุ่มบันทึกการตั้งค่า เนื่องจากยึดตามไฟล์ config.js เป็นหลัก สำหรับโฮสติ้งกบบกังลิงก์ถาวร
    
    
    document.getElementById("reg-teacher-select").onchange = (e) => {
        const wrapper = document.getElementById("reg-new-teacher-wrapper");
        const codeInput = document.getElementById("reg-teacher-code");
        
        // ค้นหาข้อมูลรหัสครูที่มีอยู่เดิมมาใส่ช่องให้หากไม่ใช่ครูใหม่
        if (e.target.value === "NEW_TEACHER") {
            wrapper.classList.remove("hidden");
            if (codeInput) codeInput.value = "";
        } else {
            wrapper.classList.add("hidden");
            const selectedUser = users.find(u => u.name === e.target.value);
            if (codeInput) codeInput.value = (selectedUser && selectedUser.code) ? selectedUser.code : "";
        }
    };
    
    document.getElementById("btn-submit-registration").onclick = () => {
        handleRegisterSubmit();
    };
    
    const triggerAdminFlow = (e) => {
        if (e) e.preventDefault();
        requestLogin("ADMIN", (pinCode, userName, role) => {
            authenticatedAdminPin = pinCode;
            if (window.SBWK_SESSION) window.SBWK_SESSION.setUser({ name: userName || "Admin", role: "ADMIN", pin: pinCode });
            sessionStorage.setItem("sbwk_admin_auth", "true");
            sessionStorage.setItem("sbwk_admin_user", userName || "Admin");
            sessionStorage.setItem("sbwk_admin_pin", pinCode || "9999");
            window.location.href = "admin.html";
        });
    };
    window.triggerAdminFlow = triggerAdminFlow;
    
    document.getElementById("menu-admin").onclick = triggerAdminFlow;
    if (document.getElementById("shortcut-admin")) {
        const scAdmin = document.getElementById("shortcut-admin");
        if (scAdmin) scAdmin.onclick = triggerAdminFlow;
    }
    
    const btnAddHoliday = document.getElementById("btn-add-holiday");
    if (btnAddHoliday) {
        btnAddHoliday.onclick = () => { addHoliday(); };
    }
    
    document.getElementById("btn-clear-attendance").onclick = () => {
        document.getElementById("modal-confirm-clear").classList.add("active");
    };
    
    document.getElementById("btn-cancel-clear-modal").onclick = () => {
        document.getElementById("modal-confirm-clear").classList.remove("active");
    };
    
    document.getElementById("btn-confirm-clear-modal").onclick = () => {
        document.getElementById("modal-confirm-clear").classList.remove("active");
        
        requestLogin("ADMIN", async (pinCode) => {
            setLoader(true);
            const db = getSupabase();
            if (db) {
                try {
                    const [attDelRes, rcDelRes] = await Promise.all([
                        db.from('att').delete().neq('id', 0),
                        db.from('room_checks').delete().neq('date', '')
                    ]);
                    if (attDelRes.error) throw attDelRes.error;
                    if (rcDelRes.error) throw rcDelRes.error;

                    allStatsData = null;
                    accumulatedStatsMap = {};
                    todayLogs = {};
                    todayLogsDetails = {};
                    isAtRiskDataLoaded = false;

                    showToast("ล้างประวัติเวลาเรียนทั้งหมดเรียบร้อยแล้ว ⚡");
                    document.getElementById("modal-admin").classList.remove("active");
                    await loadInitialData();
                } catch (dbErr) {
                    console.error("Supabase clear attendance error:", dbErr);
                    showToast("เกิดข้อผิดพลาดในการล้างข้อมูล", "error");
                } finally {
                    setLoader(false);
                }
            } else {
                setLoader(false);
            }
        });
    };


    
    const btnOpenMisconduct = document.getElementById("btn-open-add-misconduct");
    if (btnOpenMisconduct) {
        btnOpenMisconduct.onclick = () => {
            if (document.getElementById("misconduct-date-input")) document.getElementById("misconduct-date-input").value = getLocalDateString();
            if (document.getElementById("modal-add-misconduct")) document.getElementById("modal-add-misconduct").classList.add("active");
        };
    }
    
    if (document.getElementById("misconduct-filter-select")) {
        document.getElementById("misconduct-filter-select").onchange = () => {
            if (typeof renderMisconductTable === "function") renderMisconductTable();
        };
    }
    
    const misconductSearchInput = document.getElementById("misconduct-student-search");
    if (misconductSearchInput) {
        misconductSearchInput.oninput = (e) => {
            if (typeof handleMisconductSearch === "function") handleMisconductSearch(e.target.value);
        };
        misconductSearchInput.onfocus = (e) => {
            if (e.target.value.trim() && typeof handleMisconductSearch === "function") {
                handleMisconductSearch(e.target.value);
            }
        };
    }
    
    const btnSubmitMisconduct = document.getElementById("btn-submit-misconduct");
    if (btnSubmitMisconduct) {
        btnSubmitMisconduct.onclick = () => {
            const dateInput = document.getElementById("misconduct-date-input")?.value;
            const descInput = document.getElementById("misconduct-desc-input")?.value.trim();
            const searchInput = document.getElementById("misconduct-student-search")?.value.trim();

            if (!dateInput || !searchInput || !descInput) {
                showToast("กรุณากรอกข้อมูลบันทึกความประพฤติให้ครบถ้วน", "error");
                return;
            }

            if (!selectedMisconductStudent || !selectedMisconductStudent.studentId) {
                showToast("กรุณาคลิกเลือกรายชื่อนักเรียนจากรายการค้นหา", "warning");
                return;
            }

            requestLogin("ANY", (pinCode, userName, role) => {
                if (typeof submitMisconduct === "function") submitMisconduct(pinCode, userName);
            });
        };
    }
    
    document.addEventListener("click", (e) => {
        const container = document.querySelector(".searchable-select-container");
        if (container && !container.contains(e.target)) {
            const dropdown = document.getElementById("misconduct-student-dropdown");
            if (dropdown) dropdown.classList.remove("active");
        }
    });

    // รองรับการกดแป้นพิมพ์ตัวเลข (Physical Keyboard)
    document.addEventListener("keydown", (e) => {
        const pinModal = document.getElementById("modal-pin");
        
        if (pinModal && pinModal.classList.contains("active")) {
            if (/^[0-9]$/.test(e.key)) {
                handleKeypadPress(e.key);
            } else if (e.key === "Backspace") {
                handleKeypadPress("clear");
            } else if (e.key === "Escape") {
                handleKeypadPress("cancel");
            }
        }
    });

    if (!loggedInUser && window.SBWK_SESSION) {
        const saved = window.SBWK_SESSION.getUser();
        if (saved) {
            loggedInUser = saved;
            const loginSec = document.getElementById("login-section");
            const mainApp = document.getElementById("main-app");
            if (loginSec && mainApp) {
                loginSec.classList.add("hidden");
                mainApp.classList.remove("hidden");
            }
        }
    }
    updateUserSessionUI();
    loadInitialData();

    // ซิงค์สถานะล็อกอิน/ล็อกเอาต์ข้ามแท็บกับหน้าระบบอื่นๆ และรีเฟรชวันที่อัตโนมัติเมื่อขึ้นวันใหม่
    let lastAutoTodayDate = getLocalDateString();
    const syncIndexSessionState = () => {
        const saved = window.SBWK_SESSION ? window.SBWK_SESSION.getUser() : null;
        loggedInUser = saved ? { ...saved, role: normalizeRoleUpper(saved.role) || 'TEACHER' } : null;
        if (!loggedInUser) {
            authenticatedAdminPin = null;
        }
        const loginSec = document.getElementById("login-section");
        const mainApp = document.getElementById("main-app");
        if (saved) {
            if (loginSec) loginSec.classList.add("hidden");
            if (mainApp) mainApp.classList.remove("hidden");
        } else {
            if (loginSec) loginSec.classList.remove("hidden");
            if (mainApp) mainApp.classList.add("hidden");
        }
        if (typeof updateUserSessionUI === "function") updateUserSessionUI();

        const realToday = getLocalDateString();
        if (realToday !== lastAutoTodayDate) {
            const wasViewingAutoToday = (currentCheckingDate === lastAutoTodayDate);
            lastAutoTodayDate = realToday;
            if (wasViewingAutoToday && typeof window.switchCheckingDate === "function") {
                window.switchCheckingDate(realToday);
            }
        }
    };

    window.addEventListener("storage", (e) => {
        if (!e.key || e.key === "sbwk_user_session" || e.key === "sbwk_session_logout_sync" || e.key === "sbwk_session_login_sync") {
            syncIndexSessionState();
        }
    });
    window.addEventListener("focus", syncIndexSessionState);
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) syncIndexSessionState();
    });
    window.addEventListener("sbwk_session_change", syncIndexSessionState);
});

window.updateAtRiskNoticeInTab = function() {
    const headerContainer = document.getElementById("room-dashboard-header");
    if (!headerContainer) return;
    const statsTab = headerContainer.querySelector('[data-target="room-tab-stats"]');
    if (!statsTab) return;
    
    if (typeof allStatsData !== 'undefined' && allStatsData && allStatsData.logs && typeof students !== 'undefined' && typeof selectedRoom !== 'undefined' && selectedRoom) {
        let sStats = {};
        allStatsData.logs.forEach(log => {
            if (log.room === `${selectedRoom.grade}/${selectedRoom.room}`) {
                let sid = log.studentId;
                let st = translateAbbreviationToStatus(log.status);
                if (!sStats[sid]) sStats[sid] = { a: 0, l: 0 };
                if (st === 'ขาด') sStats[sid].a++;
                if (st === 'สาย') sStats[sid].l++;
            }
        });
        let hasAtRisk = false;
        let roomStudents = students.filter(s => s.grade === selectedRoom.grade && s.room === selectedRoom.room && String(s.status || '').trim() !== 'ออก' && Number(s.no) !== 99 && s.fullName && s.fullName.trim().length > 0);
        for (let i = 0; i < roomStudents.length; i++) {
            let sid = roomStudents[i].studentId;
            if (sStats[sid] && (sStats[sid].a >= 3 || sStats[sid].l >= 3)) {
                hasAtRisk = true;
                break;
            }
        }
        
        let atRiskNotice = hasAtRisk ? ` <span class="badge-at-risk-pulse">ติดตาม ⚠️</span>` : '';
        statsTab.innerHTML = `สรุป${atRiskNotice}`;
        if (hasAtRisk) {
            statsTab.classList.add('tab-at-risk-glow');
        } else {
            statsTab.classList.remove('tab-at-risk-glow');
        }
    }
};

// ==========================================
// Glassmorphism Tooltip Functions
// ==========================================
function showSummaryTooltip(titleHtml, items, cardElement) {
    const modal = document.getElementById("summary-folder-modal");
    const titleContainer = document.getElementById("summary-folder-title");
    const list = document.getElementById("summary-folder-list");
    if (!modal || !titleContainer || !list) return;
    
    // Clear previous title
    titleContainer.innerHTML = "";
    
    // Clone the clicked card to act as the header!
    if (cardElement) {
        const clonedCard = cardElement.cloneNode(true);
        // Remove IDs to avoid duplicates in DOM
        clonedCard.removeAttribute("id");
        clonedCard.querySelectorAll("[id]").forEach(el => el.removeAttribute("id"));
        // Remove active state classes
        clonedCard.classList.remove("active-card");
        clonedCard.dataset.locked = "false";
        
        titleContainer.appendChild(clonedCard);
    } else {
        titleContainer.innerHTML = `<h4 style="margin:0;font-size:18px;color:#1e293b;">${escapeHtml(titleHtml)}</h4>`;
    }
    
    list.innerHTML = "";
    
    list.className = "folder-modal-list";
    
    const createPill = (r) => {
        const pill = document.createElement("div");
        pill.className = "unchecked-room-pill";
        if (typeof r === 'object') {
            pill.innerHTML = r.text;
            if (r.color) pill.style.color = r.color;
            if (r.action) {
                pill.classList.add("clickable-pill");
                pill.onclick = (e) => {
                    e.stopPropagation();
                    hideSummaryTooltip();
                    document.querySelectorAll(".summary-card").forEach(c => {
                        c.dataset.locked = "false";
                        c.classList.remove("active-card");
                    });
                    r.action();
                };
            }
        } else {
            pill.innerText = r;
        }
        return pill;
    };

    if (items.type === "two-columns") {
        list.classList.add("two-cols");
        
        const col1 = document.createElement("div");
        col1.className = "tooltip-col";
        col1.innerHTML = `<div class="tooltip-col-title">${items.col1.title}</div>`;
        if (items.col1.items.length === 0) col1.innerHTML += `<div class="empty-col">ไม่มีข้อมูล</div>`;
        else items.col1.items.forEach(r => col1.appendChild(createPill(r)));
        
        const col2 = document.createElement("div");
        col2.className = "tooltip-col";
        col2.innerHTML = `<div class="tooltip-col-title">${items.col2.title}</div>`;
        if (items.col2.items.length === 0) col2.innerHTML += `<div class="empty-col">ไม่มีข้อมูล</div>`;
        else items.col2.items.forEach(r => col2.appendChild(createPill(r)));
        
        list.appendChild(col1);
        list.appendChild(col2);
    } else if (items.length === 0) {
        list.innerHTML = `<div style="color: var(--text-muted); font-size: 13px; text-align: center; padding: 10px 0;">ไม่มีข้อมูล</div>`;
    } else {
        items.forEach(r => list.appendChild(createPill(r)));
    }
    
    modal.classList.add("show");
    document.body.style.overflow = "hidden"; // Lock background scroll
}

function hideSummaryTooltip() {
    const modal = document.getElementById("summary-folder-modal");
    if (modal) {
        modal.classList.remove("show");
        document.body.style.overflow = ""; // Restore background scroll
    }
}

window.renderRoomSpecificStats = function() {
    const tbody = document.getElementById('room-stats-tbody');
    if (!tbody || !selectedRoom) return;
    if (!allStatsData || !allStatsData.logs) {
        if (tbody.dataset.statsFetching === '1') return;
        tbody.dataset.statsFetching = '1';
        tbody.innerHTML = '<tr><td colspan="8" class="txt-center">กำลังโหลดข้อมูล...</td></tr>';
        fetchStatsDataOnce(true).then(() => {
            tbody.dataset.statsFetching = '0';
            if (document.getElementById('room-tab-stats')?.style.display !== 'none') {
                renderRoomSpecificStats();
            }
        }).catch(() => {
            tbody.dataset.statsFetching = '0';
            tbody.innerHTML = '<tr><td colspan="8" class="txt-center" style="color: var(--color-absent);">ไม่สามารถโหลดสถิติได้ กรุณาลองใหม่</td></tr>';
        });
        return;
    }

    const targetRoom = `${selectedRoom.grade}/${selectedRoom.room}`;
    const countsMap = computeStudentAttendanceCounts(allStatsData.logs, targetRoom, "ALL");
    let roomStudents = students
        .filter(s => s.grade === selectedRoom.grade && s.room === selectedRoom.room && String(s.status || '').trim() !== 'ออก' && Number(s.no) !== 99 && s.fullName && s.fullName.trim().length > 0)
        .sort((a, b) => (Number(a.no) || 0) - (Number(b.no) || 0));
    
    const summaryContainer = document.getElementById('room-tab-stats-summary');
    if (summaryContainer) {
        const atRiskStudents = [];
        roomStudents.forEach(st => {
            let sid = st.studentId;
            let a = countsMap[sid] ? countsMap[sid].Absent : 0;
            let s = countsMap[sid] ? countsMap[sid].Late : 0;
            if (a >= 3 || s >= 3) {
                atRiskStudents.push({ ...st, absent: a, late: s });
            }
        });

        if (atRiskStudents.length === 0) {
            summaryContainer.innerHTML = `
                <div style="width: 100%; background: rgba(255, 255, 255, 0.5); backdrop-filter: blur(8px); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: 16px; padding: 20px; text-align: center; color: var(--color-present); margin-bottom: 20px; box-shadow: 0 4px 15px rgba(0,0,0,0.02);">
                    <i class="fa-solid fa-circle-check" style="font-size: 28px; margin-bottom: 10px;"></i>
                    <p style="margin: 0; font-weight: bold; font-size: 16px;">ไม่มีนักเรียนขาดหรือสายเกินเกณฑ์</p>
                </div>
            `;
        } else {
            let pillsHtml = atRiskStudents.map(st => {
                let badge = '';
                if (st.absent >= 3 && st.late >= 3) badge = `<span style="background: #fee2e2; color: #b91c1c; padding: 2px 6px; border-radius: 6px; font-size: 11px; margin-left: 5px; font-weight: bold;">ขาดสะสม ${st.absent} | สายสะสม ${st.late}</span>`;
                else if (st.absent >= 3) badge = `<span style="background: #fee2e2; color: #b91c1c; padding: 2px 6px; border-radius: 6px; font-size: 11px; margin-left: 5px; font-weight: bold;">ขาดสะสม ${st.absent}</span>`;
                else if (st.late >= 3) badge = `<span style="background: #ffedd5; color: #c2410c; padding: 2px 6px; border-radius: 6px; font-size: 11px; margin-left: 5px; font-weight: bold;">สายสะสม ${st.late}</span>`;
                return `<div data-room="${escapeHtml(targetRoom)}" onclick="if(typeof jumpToTracking === 'function') jumpToTracking(this.dataset.room);" style="background: white; border: 1px solid #e2e8f0; border-radius: 20px; padding: 6px 14px; font-size: 13px; display: inline-flex; align-items: center; cursor: pointer; box-shadow: 0 2px 6px rgba(0,0,0,0.04); transition: all 0.2s;">
                    <i class="fa-solid fa-user" style="color: #64748b; margin-right: 6px;"></i> ${escapeHtml(st.fullName)} ${badge}
                </div>`;
            }).join('');
            
            summaryContainer.innerHTML = `
                <div style="width: 100%; background: rgba(255, 255, 255, 0.6); backdrop-filter: blur(8px); border: 1px solid rgba(239, 68, 68, 0.2); border-radius: 16px; padding: 15px; margin-bottom: 20px; box-shadow: 0 4px 15px rgba(239, 68, 68, 0.05);">
                    <div style="display: flex; align-items: center; margin-bottom: 12px; color: #b91c1c;">
                        <i class="fa-solid fa-triangle-exclamation" style="margin-right: 8px; font-size: 16px;"></i>
                        <strong style="font-size: 15px;">นักเรียนที่ขาดหรือสายเกินเกณฑ์</strong>
                    </div>
                    <div style="display: flex; flex-wrap: wrap; gap: 8px;">
                        ${pillsHtml}
                    </div>
                </div>
            `;
        }
    }
    
    if (roomStudents.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="txt-center">ไม่มีข้อมูลนักเรียน</td></tr>';
        return;
    }
    
    tbody.innerHTML = '';
    roomStudents.forEach(st => {
        let sid = st.studentId;
        let stats = countsMap[sid] || { Present: 0, Leave: 0, Absent: 0, Late: 0, Cut: 0, Total: 0 };
        let p = stats.Present;
        let l = stats.Leave;
        let a = stats.Absent;
        let s = stats.Late;
        let c = stats.Cut;
        let t = stats.Total;
        
        let isAtRisk = (a >= 3 || s >= 3);
        let nameIcon = isAtRisk ? '<i class="fa-solid fa-triangle-exclamation" style="color: #ef4444; margin-right: 6px;"></i>' : '';
        
        let totalPresent = p + s + c;
        let percent = t > 0 ? Math.round((totalPresent / t) * 100) : 0;
        let percentColor = percent >= 80 ? 'var(--color-present)' : (percent >= 60 ? 'var(--color-late)' : 'var(--color-absent)');

        let row = document.createElement('tr');
        const safeNo = escapeHtml(st.no);
        const safeFullName = escapeHtml(st.fullName);
        if (isAtRisk) {
            row.style.backgroundColor = '#fef2f2';
            row.style.cursor = 'pointer';
            row.title = 'คลิกเพื่อติดตามนักเรียน (ขาดสะสม ' + a + ' / สายสะสม ' + s + ')';
            row.onclick = () => { if (typeof jumpToTracking === 'function') jumpToTracking(targetRoom); };
            
            row.innerHTML = `
                <td class="txt-center" style="border-left: 4px solid #ef4444; vertical-align: middle;">${safeNo}</td>
                <td style="padding: 10px 15px;">
                    <div style="color: #b91c1c; font-weight: 500; margin-bottom: 6px;">${nameIcon}${safeFullName} <span style="font-size: 11px; font-weight: normal; color: #ef4444;">(สะสม: ข.${a} ส.${s})</span></div>
                    <div class="mobile-only-flex" style="gap: 12px; font-size: 12px; font-weight: 600;">
                        <span style="color:var(--color-present);">ม.${p}</span>
                        <span style="color:var(--color-leave);">ล.${l}</span>
                        <span style="color:var(--color-absent);">ข.${a}</span>
                        <span style="color:var(--color-late);">ส.${s}</span>
                        <span style="color:var(--color-cut);">ด.${c}</span>
                    </div>
                </td>
                <td class="txt-center desktop-only" style="color:var(--color-present); vertical-align: middle;">${p}</td>
                <td class="txt-center desktop-only" style="color:var(--color-leave); vertical-align: middle;">${l}</td>
                <td class="txt-center desktop-only" style="color:var(--color-absent); vertical-align: middle;">${a}</td>
                <td class="txt-center desktop-only" style="color:var(--color-late); vertical-align: middle;">${s}</td>
                <td class="txt-center desktop-only" style="color:var(--color-cut); vertical-align: middle;">${c}</td>
                <td class="txt-center fw-bold" style="vertical-align: middle; color: ${percentColor};">${percent}%</td>
            `;
        } else {
            row.innerHTML = `
                <td class="txt-center" style="vertical-align: middle;">${safeNo}</td>
                <td style="padding: 10px 15px;">
                    <div style="font-weight: 500; margin-bottom: 6px;">${safeFullName}</div>
                    <div class="mobile-only-flex" style="gap: 12px; font-size: 12px; font-weight: 600;">
                        <span style="color:var(--color-present);">ม.${p}</span>
                        <span style="color:var(--color-leave);">ล.${l}</span>
                        <span style="color:var(--color-absent);">ข.${a}</span>
                        <span style="color:var(--color-late);">ส.${s}</span>
                        <span style="color:var(--color-cut);">ด.${c}</span>
                    </div>
                </td>
                <td class="txt-center desktop-only" style="color:var(--color-present); vertical-align: middle;">${p}</td>
                <td class="txt-center desktop-only" style="color:var(--color-leave); vertical-align: middle;">${l}</td>
                <td class="txt-center desktop-only" style="color:var(--color-absent); vertical-align: middle;">${a}</td>
                <td class="txt-center desktop-only" style="color:var(--color-late); vertical-align: middle;">${s}</td>
                <td class="txt-center desktop-only" style="color:var(--color-cut); vertical-align: middle;">${c}</td>
                <td class="txt-center fw-bold" style="vertical-align: middle; color: ${percentColor};">${percent}%</td>
            `;
        }
        tbody.appendChild(row);
    });
};


function renderRoomSpecificSchedule() {
    const table = document.getElementById('room-daily-grid-table');
    if (!table || !selectedRoom) return;
    const topScrollContainer = document.getElementById('room-daily-top-scroll-container');
    
    if (!allStatsData || !allStatsData.logs || !allStatsData.dates) {
        if (table.dataset.schedFetching === '1') return;
        table.dataset.schedFetching = '1';
        table.innerHTML = '<tr><td style="padding: 30px; text-align: center; color: var(--text-muted);">กำลังโหลดข้อมูล...</td></tr>';
        if (typeof fetchStatsDataOnce === 'function') {
            fetchStatsDataOnce(true).then(() => {
                table.dataset.schedFetching = '0';
                if (document.getElementById('room-tab-schedule')?.style.display !== 'none') renderRoomSpecificSchedule();
            }).catch(() => {
                table.dataset.schedFetching = '0';
                table.innerHTML = '<tr><td style="padding: 30px; text-align: center; color: var(--color-absent);">ไม่สามารถโหลดตารางได้ กรุณาลองใหม่</td></tr>';
            });
        }
        return;
    }
    
    const targetRoom = `${selectedRoom.grade}/${selectedRoom.room}`;
    
    table.innerHTML = "";
    const roomActivityDates = new Set();
    if (allStatsData.roomChecks) {
        allStatsData.roomChecks.forEach(entry => {
            const sepIdx = entry.indexOf('_');
            if (sepIdx > 0 && entry.substring(sepIdx + 1) === targetRoom) {
                roomActivityDates.add(entry.substring(0, sepIdx));
            }
        });
    }
    (allStatsData.logs || []).forEach(log => {
        if (log.room === targetRoom && log.date) roomActivityDates.add(log.date);
    });
    const sortedDates = Array.from(roomActivityDates).sort();
    
    let roomStudents = students
        .filter(s => `${s.grade}/${s.room}` === targetRoom && String(s.status || '').trim() !== 'ออก' && Number(s.no) !== 99 && s.fullName && s.fullName.trim().length > 0)
        .sort((a,b) => (Number(a.no) || 0) - (Number(b.no) || 0));
    
    if (roomStudents.length === 0) {
        table.innerHTML = '<tr><td style="padding: 30px; color: var(--text-muted);">ไม่มีรายชื่อนักเรียนในห้องนี้</td></tr>';
        if (topScrollContainer) topScrollContainer.style.display = 'none';
        return;
    }

    if (sortedDates.length === 0) {
        table.innerHTML = '<tr><td style="padding: 30px; color: var(--text-muted);">ยังไม่มีประวัติการเช็คชื่อของห้องนี้</td></tr>';
        if (topScrollContainer) topScrollContainer.style.display = 'none';
        return;
    }
    
    const thaiMonths = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    
    let headerHtml = `<tr>
        <th class="col-student-name">เลขที่ / รายชื่อนักเรียน</th>
    `;
    sortedDates.forEach(date => {
        const parts = date.split("-");
        const rawY = parseInt(parts[0], 10);
        const y = !isNaN(rawY) ? (rawY > 2400 ? rawY : rawY + 543) : parts[0];
        const m = parseInt(parts[1], 10) - 1;
        const d = parseInt(parts[2], 10);
        const displayDate = `${d}<br>${thaiMonths[m] || parts[1]}<br>${String(y).slice(-2)}`;
        headerHtml += `<th style="text-align: center; vertical-align: middle; line-height: 1.2; font-size: 11px;">${displayDate}</th>`;
    });
    headerHtml += "</tr>";
    
    const logsLookup = {};
    if (allStatsData && allStatsData.logs) {
        allStatsData.logs.forEach(log => {
            logsLookup[`${log.studentId}_${log.date}`] = log.status;
        });
    }
    
    let bodyHtml = "";
    roomStudents.forEach(s => {
        bodyHtml += `<tr>
            <td class="col-student-name">${escapeHtml(s.no)}. ${escapeHtml(s.fullName)}</td>
        `;
        
        const roomChecksSet = (allStatsData && allStatsData.roomChecks) ? allStatsData.roomChecks : new Set();
        sortedDates.forEach(date => {
            const status = logsLookup[`${s.studentId}_${date}`] || "";
            const isRoomChecked = roomChecksSet.has(`${date}_${targetRoom}`);
            let statusChar = "";
            let classStyle = "";
            
            if (status) {
                const st = translateAbbreviationToStatus(status);
                if (st === "มา") { statusChar = "ม"; classStyle = "status-present"; }
                else if (st === "ลา") { statusChar = "ล"; classStyle = "status-leave"; }
                else if (st === "ขาด") { statusChar = "ข"; classStyle = "status-absent"; }
                else if (st === "สาย") { statusChar = "ส"; classStyle = "status-late"; }
                else if (st === "โดด") { statusChar = "ด"; classStyle = "status-cut"; }
            } else if (isRoomChecked) {
                statusChar = "ม";
                classStyle = "status-present";
            } else {
                statusChar = "-";
                classStyle = "status-none";
            }
            bodyHtml += `<td class="txt-center ${classStyle}">${statusChar}</td>`;
        });
        
        bodyHtml += `</tr>`;
    });
    
    table.innerHTML = headerHtml + bodyHtml;
    syncTopScrollbar('room-daily-table-wrap', 'room-daily-top-scroll-wrap', 'room-daily-top-scroll-inner', 'room-daily-top-scroll-container');
}

window.jumpToTracking = function(roomKey) {
    if (roomKey) {
        window.location.href = `at-risk.html?room=${encodeURIComponent(roomKey)}`;
    } else {
        window.location.href = "at-risk.html";
    }
};

/* =========================================================
 * 14. ระบบผ่อนผันนักเรียนกลุ่มเสี่ยง (Exemption System)
 * ========================================================= */
window.openExemptionModal = function(targetStudentId) {
    let currentRole = null;
    if (authenticatedAdminPin) {
        currentRole = "ADMIN";
    } else if (loggedInUser) {
        currentRole = normalizeRoleUpper(loggedInUser.role);
    }
    
    if (currentRole === "ADMIN" || currentRole === "STUDENT_AFFAIRS" || currentRole === "กิจการนักเรียน") {
        openExemptionModalInner(targetStudentId);
    } else {
        // ให้สลับรหัสผู้มีสิทธิ์ได้ทันทีโดยไม่ต้องออกจากระบบก่อน
        requestLogin("STUDENT_AFFAIRS_ONLY", (pin, name, role) => {
            if (isRoleAuthorizedFor(role, "STUDENT_AFFAIRS_ONLY")) {
                openExemptionModalInner(targetStudentId);
            } else {
                showToast("คุณไม่มีสิทธิ์ในการดำเนินรายการนี้ (เฉพาะแอดมินหรือฝ่ายกิจการฯ เท่านั้น)", "error");
            }
        });
    }
};

function openExemptionModalInner(targetStudentId) {
    const studentSelect = document.getElementById("exemption-student-select");
    const reasonInput = document.getElementById("exemption-reason-input");
    if (reasonInput) reasonInput.value = "";
    
    if (studentSelect) {
        let optionsHtml = '<option value="">-- เลือกรายชื่อนักเรียน --</option>';
        if (students && students.length > 0) {
            const atRiskStudents = students.filter(s => {
                if (String(s.status || '').trim() === 'ออก' || Number(s.no) === 99) return false;
                const acc = (accumulatedStatsMap && accumulatedStatsMap[s.studentId]) ? accumulatedStatsMap[s.studentId] : {};
                let absent = acc.absent || 0;
                let late = acc.late || 0;
                if (allStatsData && allStatsData.logs) {
                    absent = 0; late = 0;
                    allStatsData.logs.forEach(log => {
                        if (log.studentId === s.studentId) {
                            const st = translateAbbreviationToStatus(log.status);
                            if (st === "ขาด") absent++;
                            if (st === "สาย") late++;
                        }
                    });
                }
                return absent >= 3 || late >= 3;
            }).sort((a, b) => {
                const rA = `${a.grade}/${a.room}`;
                const rB = `${b.grade}/${b.room}`;
                if (rA !== rB) return rA.localeCompare(rB, 'th', { numeric: true });
                return a.studentId.localeCompare(b.studentId);
            });

            optionsHtml += atRiskStudents.map(st => `<option value="${escapeHtml(st.studentId)}">${escapeHtml(st.grade)}/${escapeHtml(st.room)} - ${escapeHtml(st.fullName)}</option>`).join("");
        }
        studentSelect.innerHTML = optionsHtml;
        if (targetStudentId) studentSelect.value = normalizeStudentId5(targetStudentId);
    }
    
    renderActiveExemptionsInModal();
    document.getElementById("modal-exemption").classList.add("active");
}

function renderActiveExemptionsInModal() {
    const listContainer = document.getElementById("exemption-list-modal-container");
    const countBadge = document.getElementById("exemption-count-badge");
    if (!listContainer) return;
    
    listContainer.innerHTML = "";
    const activeKeys = Object.keys(exemptionsCache || {});
    if (countBadge) countBadge.innerText = `${activeKeys.length} รายการ`;
    
    if (activeKeys.length === 0) {
        listContainer.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding: 15px; font-size: 13px;">ยังไม่มีรายการนักเรียนที่ได้รับการผ่อนผัน</div>';
        return;
    }
    
    activeKeys.forEach(stId => {
        const item = exemptionsCache[stId];
        const studentObj = students.find(s => s.studentId === stId) || {};
        const stName = studentObj.fullName || item.studentName || stId;
        const stRoom = studentObj.grade ? `${studentObj.grade}/${studentObj.room}` : (item.gradeRoom || '');
        
        const row = document.createElement("div");
        row.style.cssText = "display: flex; align-items: center; justify-content: space-between; padding: 8px 12px; background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 13px;";
        row.innerHTML = `
            <div style="display: flex; flex-direction: column; gap: 2px; overflow: hidden; min-width: 0; flex: 1; padding-right: 8px;">
                <div style="font-weight: 700; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(stRoom)} ${escapeHtml(stName)}</div>
                <div style="font-size: 11px; color: #047857; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    <i class="fa-solid fa-user-shield"></i> <strong>ผ่อนผัน (${escapeHtml(item.type || 'ทั้งหมด')}):</strong> ${escapeHtml(item.reason || '-')}
                </div>
            </div>
            <button data-sid="${escapeHtml(stId)}" onclick="deleteExemptionRecord(this.dataset.sid)" class="btn btn-sm btn-danger" style="background: #ef4444; border: none; color: #fff; font-size: 11px; padding: 4px 10px; border-radius: 6px; flex-shrink: 0; font-weight: 600; cursor: pointer;" title="ยกเลิกการผ่อนผัน">
                <i class="fa-solid fa-trash-can"></i> ลบ
            </button>
        `;
        listContainer.appendChild(row);
    });
}

window.closeExemptionModal = function() {
    document.getElementById("modal-exemption").classList.remove("active");
};

window.saveExemptionRecord = async function() {
    const studentSelect = document.getElementById("exemption-student-select");
    const typeSelect = document.getElementById("exemption-type-select");
    const reasonInput = document.getElementById("exemption-reason-input");
    
    if (!studentSelect || !studentSelect.value) {
        showToast("กรุณาเลือกนักเรียนที่ต้องการผ่อนผัน", "error");
        return;
    }
    
    const studentId = normalizeStudentId5(studentSelect.value);
    const type = typeSelect ? typeSelect.value : "ทั้งหมด";
    const reason = reasonInput ? reasonInput.value.trim() : "";
    
    await executeSaveExemption(studentId, type, reason);
};

async function executeSaveExemption(studentId, type, reason) {
    studentId = normalizeStudentId5(studentId);
    const studentObj = students.find(s => s.studentId === studentId) || {};
    const studentName = studentObj.fullName || "";
    const gradeRoom = studentObj.grade ? `${studentObj.grade}/${studentObj.room}` : "";
    
    setLoader(true);
    const db = getSupabase();
    if (db) {
        try {
            const { error: delErr } = await db.from('exm').delete().eq('student_id', studentId);
            if (delErr) throw delErr;
            const { error: dbErr } = await db.from('exm').upsert({
                student_id: studentId,
                type: type,
                reason: reason
            });
            if (dbErr) throw dbErr;
            showToast("บันทึกข้อมูลการผ่อนผันเรียบร้อยแล้ว!", "success");
            if (!exemptionsCache) exemptionsCache = {};
            const localToday = getLocalDateString();
            exemptionsCache[studentId] = { studentId, studentName, fullName: studentName, gradeRoom, type, types: [type], reason, date: localToday };
            renderActiveExemptionsInModal();
            renderAtRiskStudents();
        } catch (err) {
            console.error("Supabase exemptions save error:", err);
            showToast("เกิดข้อผิดพลาดในการบันทึกการผ่อนผัน", "error");
        } finally {
            setLoader(false);
        }
    } else {
        setLoader(false);
    }
}

window.deleteExemptionRecord = async function(studentId) {
    studentId = normalizeStudentId5(studentId);
    if (!confirm("คุณต้องการยกเลิกรายการผ่อนผันของนักเรียนคนนี้ใช่หรือไม่?")) return;
    
    let currentRole = null;
    if (authenticatedAdminPin) {
        currentRole = "ADMIN";
    } else if (loggedInUser) {
        currentRole = loggedInUser.role;
    }
    
    if (currentRole) {
        executeDeleteExemption(studentId);
    } else {
        requestLogin("ANY", (pin, name, role) => {
            executeDeleteExemption(studentId);
        });
    }
};

async function executeDeleteExemption(studentId) {
    studentId = normalizeStudentId5(studentId);
    setLoader(true);
    const db = getSupabase();
    if (db) {
        try {
            const { error: dbErr } = await db.from('exm').delete().eq('student_id', studentId);
            if (dbErr) throw dbErr;
            showToast("ยกเลิกการผ่อนผันเรียบร้อยแล้ว", "success");
            if (exemptionsCache) delete exemptionsCache[studentId];
            renderActiveExemptionsInModal();
            renderAtRiskStudents();
        } catch (err) {
            console.error("Supabase exemptions delete error:", err);
            showToast("เกิดข้อผิดพลาดในการยกเลิกการผ่อนผัน", "error");
        } finally {
            setLoader(false);
        }
    } else {
        setLoader(false);
    }
}

function formatThaiShortDate(dateStr) {
    if (!dateStr) return "-";
    const thMonths = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    let str = String(dateStr).trim();
    if (str.includes('T')) str = str.split('T')[0];
    let y, m, d;
    
    if (str.includes('-')) {
        const parts = str.split('-');
        if (parts.length === 3) {
            y = parseInt(parts[0], 10);
            m = parseInt(parts[1], 10) - 1;
            d = parseInt(parts[2], 10);
        }
    } else if (str.length === 8 && !isNaN(str)) {
        y = parseInt(str.substring(0, 4), 10);
        m = parseInt(str.substring(4, 6), 10) - 1;
        d = parseInt(str.substring(6, 8), 10);
    }
    
    if (y && m >= 0 && m < 12 && d) {
        const yearBE = y > 2400 ? y : y + 543;
        return `${d} ${thMonths[m]} ${yearBE}`;
    }
    return dateStr;
}

window.openExemptionDetailModal = function(studentId) {
    const body = document.getElementById("exemption-detail-body");
    const modal = document.getElementById("modal-exemption-detail");
    if (!body || !modal) return;
    
    try {
        studentId = normalizeStudentId5(studentId);
        const ex = (exemptionsCache && exemptionsCache[studentId]) ? exemptionsCache[studentId] : {};
        const studentObj = students.find(s => s.studentId === studentId) || {};
        const fullName = studentObj.fullName || ex.studentName || studentId;
        const gradeRoom = studentObj.grade ? `${studentObj.grade}/${studentObj.room}` : (ex.gradeRoom || '-');
        
        const issuedDocs = [];
        const seenDocs = new Set();
        Object.keys(atRiskTeachersCache || {}).forEach(backendKey => {
            if (backendKey.startsWith(`${studentId}|`) && backendKey.includes('|ครั้งที่')) {
                const parts = backendKey.split('|');
                const docType = parts[1] || '';
                const countStr = parts[2] || '';
                const uniqueKey = `${docType}_${countStr}`;
                if (seenDocs.has(uniqueKey)) return;
                seenDocs.add(uniqueKey);

                const item = atRiskTeachersCache[backendKey];
                if (item && (item.hr || item.sa || item.parentName || item.reason || item.docDate)) {
                    issuedDocs.push({
                        backendKey: backendKey,
                        docType: docType,
                        countStr: countStr,
                        fullDocType: `${docType}_${countStr}`,
                        item: item
                    });
                }
            }
        });
        
        let docsListHtml = '';
        if (issuedDocs.length === 0) {
            docsListHtml = `
                <div style="text-align: center; color: var(--text-muted); padding: 16px; background: #f8fafc; border-radius: 8px; font-size: 13px; border: 1px dashed #cbd5e1;">
                    <i class="fa-solid fa-folder-open" style="font-size: 22px; display: block; margin-bottom: 6px; color: #94a3b8;"></i>
                    ยังไม่มีประวัติการออกเอกสารติดตามย้อนหลัง (ผ่อนผันการติดตามก่อนออกเอกสาร)
                </div>
            `;
        } else {
            docsListHtml = issuedDocs.map((doc) => {
                const item = doc.item;
                const docDateText = item.docDate ? formatThaiShortDate(item.docDate) : '-';
                
                return `
                    <div style="display: flex; flex-direction: row; align-items: center; justify-content: space-between; padding: 10px 12px; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; gap: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.03); flex-wrap: wrap;">
                        <div style="display: flex; flex-direction: column; gap: 2px; flex: 1 1 130px; min-width: 0;">
                            <div style="font-weight: 700; color: #1e293b; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: flex; align-items: center; gap: 6px;">
                                <i class="fa-solid fa-file-contract" style="color: #3b82f6; flex-shrink: 0;"></i>
                                <span>เอกสาร ${escapeHtml(doc.docType)} (${escapeHtml(doc.countStr)})</span>
                            </div>
                            <div style="font-size: 11.5px; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                                <i class="fa-regular fa-calendar-check" style="color: #10b981;"></i> วันที่ออก: ${escapeHtml(docDateText)}
                            </div>
                        </div>
                        <button class="btn btn-outline" data-sid="${escapeHtml(studentId)}" data-name="${escapeHtml(fullName)}" data-room="${escapeHtml(gradeRoom)}" data-doctype="${escapeHtml(doc.docType)}" data-fulldoc="${escapeHtml(doc.fullDocType)}" onclick="closeExemptionDetailModal(); openPreviewDirectly(this.dataset.sid, this.dataset.name, this.dataset.room, this.dataset.doctype, this.dataset.fulldoc);" style="height: 34px; padding: 0 10px; border-radius: 8px; font-size: 12px; font-weight: 600; flex: 0 0 auto; color: #2563eb; border-color: #bfdbfe; background: #eff6ff; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; white-space: nowrap;">
                            <i class="fa-solid fa-eye"></i> เปิดดูเอกสาร
                        </button>
                    </div>
                `;
            }).join('');
        }
        
        const dateDisplay = ex.date ? formatThaiShortDate(ex.date) : '';
        
        body.innerHTML = `
            <!-- การ์ดสรุปข้อมูลผ่อนผัน -->
            <div style="background: linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%); border: 1px solid #6ee7b7; border-radius: 12px; padding: 14px; margin-bottom: 16px;">
                <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 8px;">
                    <div style="width: 34px; height: 34px; background: #047857; color: white; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 700; flex-shrink: 0;">
                        <i class="fa-solid fa-user-check"></i>
                    </div>
                    <div>
                        <h4 style="margin: 0; font-size: 15px; font-weight: 700; color: #065f46;">${escapeHtml(gradeRoom)} ${escapeHtml(fullName)}</h4>
                        <span style="font-size: 11px; color: #047857;">รหัสนักเรียน: ${escapeHtml(studentId)}</span>
                    </div>
                </div>
                
                <div style="background: rgba(255, 255, 255, 0.75); border-radius: 8px; padding: 10px; margin-top: 8px; font-size: 12px; display: flex; flex-direction: column; gap: 4px; color: #064e3b;">
                    <div><strong>ประเภทการผ่อนผัน:</strong> ผ่อนผัน${escapeHtml(ex.type || 'ทั้งหมด')}</div>
                    <div><strong>เหตุผลการผ่อนผัน:</strong> ${escapeHtml(ex.reason || 'ผ่านการอนุมัติผ่อนผันการติดตามเรียบร้อยแล้ว')}</div>
                    ${dateDisplay ? `<div><strong>วันที่บันทึกผ่อนผัน:</strong> ${escapeHtml(dateDisplay)}</div>` : ''}
                </div>
            </div>
            
            <!-- รายการเอกสารย้อนหลัง -->
            <div>
                <div style="font-weight: 700; color: #1e293b; font-size: 13px; margin-bottom: 8px; display: flex; align-items: center; gap: 6px;">
                    <i class="fa-solid fa-clock-rotate-left" style="color: #6366f1;"></i> ประวัติเอกสารติดตามที่เคยออก (${issuedDocs.length} ฉบับ)
                </div>
                <div style="display: flex; flex-direction: column; gap: 8px; max-height: 220px; overflow-y: auto; padding-right: 4px;">
                    ${docsListHtml}
                </div>
            </div>
        `;
        
        modal.classList.add("active");
    } catch (err) {
        console.error("openExemptionDetailModal error:", err);
        showToast("เกิดข้อผิดพลาดในการดึงข้อมูลผ่อนผัน", "error");
    }
};

window.closeExemptionDetailModal = function() {
    const modal = document.getElementById("modal-exemption-detail");
    if (modal) modal.classList.remove("active");
};


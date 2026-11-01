/**
 * =========================================================
 * at-risk.js - ระบบติดตามนักเรียนกลุ่มเสี่ยง (ป.ค.8 / ป.ค.9) และผ่อนผัน
 * โรงเรียนซับบอนวิทยาคม
 * =========================================================
 */

// ==================== STATE VARIABLES ====================
let students = [];
let users = [];
let allStatsData = null;
let atRiskTeachersCache = {};
let documentsData = [];
let exemptionsCache = {};
let loggedInUser = null;
let authenticatedAdminPin = null;
let currentAtRiskTab = "absent"; // 'absent' (ป.ค. 9) | 'late' (ป.ค. 8)
let currentPreviewMode = "individual"; // "individual" | "report"
let currentReportConfig = {
    reportType: "absent",
    room: "ALL",
    status: "all",
    docDate: ""
};

let currentSigningStudent = null;
let currentSigningTeacherRole = null;
let signaturePad = null;

let tempHrSign = "";
let tempSaSign = "";
let tempParentSign = "";

let pinDigits = "";
let pinRoleRequired = "ANY";
let pinSuccessCallback = null;

// ==================== CORE UTILITIES & HELPERS ====================

window.getSupabase = function() {
    if (!window._supabaseInstance && typeof window.supabase !== "undefined" && typeof GLOBAL_CONFIG !== "undefined") {
        window._supabaseInstance = window.supabase.createClient(GLOBAL_CONFIG.supabaseUrl, GLOBAL_CONFIG.supabaseKey);
    }
    return window._supabaseInstance;
};

window.setLoader = function(isLoading) {
    const el = document.getElementById("app-loader");
    if (el) el.style.display = isLoading ? "flex" : "none";
};

window.showToast = function(message, type = "success") {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    let icon = "fa-circle-check";
    if (type === "error") icon = "fa-circle-exclamation";
    else if (type === "warning") icon = "fa-triangle-exclamation";
    else if (type === "info") icon = "fa-circle-info";

    toast.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transform = "translateY(10px)";
        toast.style.transition = "all 0.3s ease";
        setTimeout(() => toast.remove(), 300);
    }, 3500);
};

async function fetchAllSupabaseRows(db, table, select = '*', orderCol = null, secondaryOrderCol = null) {
    let allRows = [];
    let from = 0;
    const pageSize = 1000;
    while (true) {
        let query = db.from(table).select(select).range(from, from + pageSize - 1);
        if (orderCol) query = query.order(orderCol, { ascending: true });
        if (secondaryOrderCol) query = query.order(secondaryOrderCol, { ascending: true });
        const { data, error } = await query;
        if (error) throw error;
        if (!data || data.length === 0) break;
        allRows.push(...data);
        if (data.length < pageSize) break;
        from += pageSize;
    }
    return allRows;
}

function translateAbbreviationToStatus(val) {
    if (!val) return "มา";
    const str = String(val).trim();
    if (str === "ม" || str === "มา" || str === "Present") return "มา";
    if (str === "ข" || str === "ขาด" || str === "Absent") return "ขาด";
    if (str === "ส" || str === "สาย" || str === "Late") return "สาย";
    if (str === "ล" || str === "ลา" || str === "Leave") return "ลา";
    if (str === "ด" || str === "โดด") return "โดด";
    if (str === "ก" || str === "กิจกรรม") return "กิจกรรม";
    return str;
}

function extractNoticeCount(str, fallback = 1) {
    if (str === null || str === undefined) return fallback;
    if (typeof str === 'number') return isNaN(str) ? fallback : str;
    const s = String(str).trim();
    if (!s) return fallback;
    
    const countMatch = s.match(/ครั้งที่\s*(\d+)/);
    if (countMatch && countMatch[1]) return parseInt(countMatch[1], 10);
    
    const parenMatch = s.match(/\((\d+)\)/);
    if (parenMatch && parenMatch[1]) return parseInt(parenMatch[1], 10);
    
    const parts = s.split(/[|_]/);
    for (let i = parts.length - 1; i >= 0; i--) {
        const num = parseInt(parts[i], 10);
        if (!isNaN(num) && num > 0 && num <= 10) return num;
    }
    return fallback;
}

function formatThaiDateString(dateInput) {
    if (!dateInput) return "";
    const thaiMonths = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
    
    let str = String(dateInput).trim();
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
    } else {
        const dt = new Date(str);
        if (!isNaN(dt.getTime())) {
            y = dt.getFullYear();
            m = dt.getMonth();
            d = dt.getDate();
        }
    }
    
    if (y && m !== undefined && !isNaN(m) && d && thaiMonths[m]) {
        return `${d} ${thaiMonths[m]} ${y + 543}`;
    }
    return str;
}

function formatThaiShortDate(dateInput) {
    if (!dateInput) return "-";
    const shortMonths = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    let str = String(dateInput).trim();
    let y, m, d;
    if (str.includes('-')) {
        const parts = str.split('-');
        if (parts.length === 3) {
            y = parseInt(parts[0], 10);
            m = parseInt(parts[1], 10) - 1;
            d = parseInt(parts[2], 10);
        }
    }
    if (y && m !== undefined && !isNaN(m) && d && shortMonths[m]) {
        const shortY = String(y + 543).slice(-2);
        return `${d} ${shortMonths[m]} ${shortY}`;
    }
    return str;
}

function isReasonTextStr(s) {
    if (!s) return false;
    const str = String(s).trim();
    const keywords = ["แจ้งว่า", "ลาออก", "ตื่นสาย", "ป่วย", "ลากิจ", "ฝนตก", "เนื่องจาก", "เพราะ", "ติดธุระ", "ย้าย", "ไม่มา", "ขาดเรียน", "รับรองแพทย์", "อุบัติเหตุ", "ไปต่างจังหวัด", "ธุระ"];
    return keywords.some(kw => str.includes(kw));
}

// ==================== AUTHENTICATION & SESSION ====================

function restoreUserSession() {
    if (window.SBWK_SESSION && window.SBWK_SESSION.getUser) {
        const user = window.SBWK_SESSION.getUser();
        if (user) {
            loggedInUser = user;
            if (user.role === 'ADMIN') authenticatedAdminPin = user.pin;
        }
    }
    if (!loggedInUser) {
        const saved = sessionStorage.getItem("sbwk_admin_user");
        if (saved) {
            try {
                loggedInUser = JSON.parse(saved);
                if (loggedInUser.role === 'ADMIN') authenticatedAdminPin = loggedInUser.pin;
            } catch (e) {}
        }
    }
    updateUserSessionUI();
}

function updateUserSessionUI() {
    const loggedOutSpan = document.getElementById('session-logged-out');
    const loggedInSpan = document.getElementById('session-logged-in');
    const nameEl = document.getElementById('user-session-name');
    
    if (loggedInUser) {
        if (loggedOutSpan) loggedOutSpan.style.display = 'none';
        if (loggedInSpan) {
            loggedInSpan.style.display = 'inline-flex';
            let shortName = loggedInUser.name || "ผู้ใช้งาน";
            shortName = shortName.replace(/^(นาย|นางสาว|นาง|ด\.ช\.|ด\.ญ\.|คุณครู|ครู)\s*/, '');
            shortName = shortName.split(/\s+/)[0];
            if (nameEl) nameEl.innerText = shortName;
        }
    } else {
        if (loggedOutSpan) loggedOutSpan.style.display = 'inline-flex';
        if (loggedInSpan) loggedInSpan.style.display = 'none';
    }
}

window.logout = function() {
    loggedInUser = null;
    authenticatedAdminPin = null;
    if (window.SBWK_SESSION && window.SBWK_SESSION.clearUser) {
        window.SBWK_SESSION.clearUser();
    }
    sessionStorage.removeItem("sbwk_admin_auth");
    sessionStorage.removeItem("sbwk_admin_user");
    updateUserSessionUI();
    showToast("ออกจากระบบเรียบร้อยแล้ว");
};

window.requestLogin = function(roleRequired = "ANY", callback = null) {
    if (loggedInUser) {
        let isAuthorized = false;
        const userRole = String(loggedInUser.role || "TEACHER").toUpperCase();
        if (roleRequired === "ANY") isAuthorized = true;
        else if (roleRequired === "ADMIN" && userRole === "ADMIN") isAuthorized = true;
        else if ((roleRequired === "STUDENT_AFFAIRS" || roleRequired === "STUDENT_AFFAIRS_ONLY") && 
                 (userRole === "ADMIN" || userRole === "STUDENT_AFFAIRS" || userRole === "กิจการนักเรียน")) {
            isAuthorized = true;
        }
        
        if (isAuthorized) {
            if (callback) callback(loggedInUser.pin, loggedInUser.name, loggedInUser.role);
            return;
        } else {
            showToast("คุณไม่มีสิทธิ์ในการดำเนินรายการนี้ (เฉพาะแอดมินหรือฝ่ายกิจการฯ เท่านั้น)", "error");
            return;
        }
    } else {
        openPinModal("กรุณาเข้าสู่ระบบ", roleRequired, callback);
    }
};

window.triggerAdminFlow = function(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (sessionStorage.getItem("sbwk_admin_auth") === "true") {
        window.location.href = "admin.html";
        return;
    }
    requestLogin("ADMIN", (pin, name) => {
        if (window.SBWK_SESSION) window.SBWK_SESSION.setUser({ name: name || "Admin", role: "ADMIN", pin: pin });
        sessionStorage.setItem("sbwk_admin_auth", "true");
        sessionStorage.setItem("sbwk_admin_user", JSON.stringify({ name: name || "Admin", role: "ADMIN", pin: pin }));
        window.location.href = "admin.html";
    });
};

function openPinModal(title = "กรอกรหัสผ่าน PIN 4 หลัก", roleRequired = "ANY", callback = null) {
    pinDigits = "";
    pinRoleRequired = roleRequired;
    pinSuccessCallback = callback;
    
    const titleEl = document.getElementById("pin-modal-title");
    const subTitleEl = document.getElementById("pin-modal-subtitle");
    const errorMsg = document.getElementById("pin-error-message");
    
    if (titleEl) titleEl.innerText = title;
    if (subTitleEl) {
        if (roleRequired === "STUDENT_AFFAIRS" || roleRequired === "STUDENT_AFFAIRS_ONLY") {
            subTitleEl.innerText = "เฉพาะคุณครูกิจการนักเรียน หรือ แอดมิน";
        } else {
            subTitleEl.innerText = "เพื่อยืนยันตัวตนครูผู้บันทึกข้อมูล";
        }
    }
    if (errorMsg) errorMsg.innerText = "";
    
    updatePinDots();
    document.getElementById("modal-pin").classList.add("active");
}

function updatePinDots() {
    const dots = document.querySelectorAll("#modal-pin .pin-dot");
    dots.forEach((dot, index) => {
        if (index < pinDigits.length) dot.classList.add("filled");
        else dot.classList.remove("filled");
    });
}

function handleKeypadPress(key) {
    const errorMsg = document.getElementById("pin-error-message");
    if (errorMsg) errorMsg.innerText = "";
    
    if (key === "cancel") {
        document.getElementById("modal-pin").classList.remove("active");
        pinDigits = "";
        updatePinDots();
        return;
    }
    
    if (key === "clear") {
        if (pinDigits.length > 0) {
            pinDigits = pinDigits.slice(0, -1);
            updatePinDots();
        }
        return;
    }
    
    if (pinDigits.length < 4 && /^[0-9]$/.test(key)) {
        pinDigits += key;
        updatePinDots();
        
        if (pinDigits.length === 4) {
            setTimeout(verifyEnteredPin, 150);
        }
    }
}

async function verifyEnteredPin() {
    const errorMsg = document.getElementById("pin-error-message");
    setLoader(true);
    
    try {
        let matchedUser = null;
        const enteredPin = pinDigits;
        
        // 1. ตรวจสอบในรายชื่อครูจากตาราง usr ก่อนเสมอ
        matchedUser = users.find(u => String(u.pin || "").trim() === String(enteredPin).trim());
        
        // 2. กรณีฐานข้อมูลยังไม่มีผู้ใช้เลย จึงอนุญาตให้ใช้รหัส 9999 ตั้งค่าเริ่มต้น
        if (!matchedUser && (!users || users.length === 0) && String(enteredPin).trim() === "9999") {
            matchedUser = { name: "Admin (Setup)", role: "ADMIN", pin: enteredPin };
        }
        
        if (!matchedUser) {
            errorMsg.innerText = "รหัส PIN ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง";
            pinDigits = "";
            updatePinDots();
            setLoader(false);
            return;
        }
        
        const userRole = String(matchedUser.role || "TEACHER").toUpperCase();
        let isAuthorized = false;
        
        if (pinRoleRequired === "ANY") isAuthorized = true;
        else if (pinRoleRequired === "ADMIN" && userRole === "ADMIN") isAuthorized = true;
        else if ((pinRoleRequired === "STUDENT_AFFAIRS" || pinRoleRequired === "STUDENT_AFFAIRS_ONLY") && 
                 (userRole === "ADMIN" || userRole === "STUDENT_AFFAIRS" || userRole === "กิจการนักเรียน")) {
            isAuthorized = true;
        }
        
        if (isAuthorized) {
            loggedInUser = matchedUser;
            if (matchedUser.role === 'ADMIN') authenticatedAdminPin = enteredPin;
            if (window.SBWK_SESSION && window.SBWK_SESSION.setUser) {
                window.SBWK_SESSION.setUser(matchedUser);
            }
            sessionStorage.setItem("sbwk_admin_user", JSON.stringify(matchedUser));
            updateUserSessionUI();
            
            document.getElementById("modal-pin").classList.remove("active");
            showToast(`เข้าสู่ระบบสำเร็จ: ${matchedUser.name}`);
            
            if (pinSuccessCallback) {
                pinSuccessCallback(enteredPin, matchedUser.name, matchedUser.role);
            }
        } else {
            errorMsg.innerText = "คุณไม่มีสิทธิ์ในการดำเนินรายการนี้ (เฉพาะฝ่ายกิจการนักเรียนหรือแอดมิน)";
            pinDigits = "";
            updatePinDots();
        }
    } catch (e) {
        console.error("PIN verification error:", e);
        errorMsg.innerText = "เกิดข้อผิดพลาดในการตรวจสอบ กรุณาลองใหม่";
    } finally {
        setLoader(false);
    }
}

// ==================== REGISTRATION MODAL ====================

window.openRegisterModal = function() {
    const modalPin = document.getElementById("modal-pin");
    if (modalPin) modalPin.classList.remove("active");
    
    const select = document.getElementById("reg-teacher-select");
    if (select) {
        select.innerHTML = '<option value="">-- กรุณาเลือก --</option>';
        users.forEach(u => {
            if (u.name !== "Admin") {
                const opt = document.createElement("option");
                opt.value = u.name;
                opt.innerText = `${u.name} ${u.code ? '(' + u.code + ')' : ''} ${u.pin ? '✅' : '❌'}`;
                select.appendChild(opt);
            }
        });
        const newOpt = document.createElement("option");
        newOpt.value = "NEW_TEACHER";
        newOpt.innerText = "** เพิ่มครูคนใหม่ **";
        select.appendChild(newOpt);
    }
    
    const wrapper = document.getElementById("reg-new-teacher-wrapper");
    if (wrapper) wrapper.style.display = "none";
    const nameInput = document.getElementById("reg-new-teacher-name");
    if (nameInput) nameInput.value = "";
    const pinInput = document.getElementById("reg-teacher-pin");
    if (pinInput) pinInput.value = "";
    
    document.getElementById("modal-register").classList.add("active");
};

async function submitTeacherRegistration() {
    const select = document.getElementById("reg-teacher-select");
    const nameInput = document.getElementById("reg-new-teacher-name");
    const pinInput = document.getElementById("reg-teacher-pin");
    
    if (!select || !pinInput) return;
    const selectedVal = select.value;
    const pin = pinInput.value.trim();
    
    if (!selectedVal) {
        showToast("กรุณาเลือกรายชื่อครู", "warning");
        return;
    }
    if (!/^[0-9]{4}$/.test(pin)) {
        showToast("กรุณาตั้งรหัส PIN เป็นตัวเลข 4 หลัก", "warning");
        return;
    }
    
    let teacherName = selectedVal;
    if (selectedVal === "NEW_TEACHER") {
        teacherName = nameInput ? nameInput.value.trim() : "";
        if (!teacherName) {
            showToast("กรุณากรอกชื่อ-นามสกุล ครูท่านใหม่", "warning");
            return;
        }
    }
    
    setLoader(true);
    const db = getSupabase();
    if (!db) {
        showToast("ไม่สามารถเชื่อมต่อฐานข้อมูลได้", "error");
        setLoader(false);
        return;
    }
    
    try {
        const { error } = await db.from('usr').upsert({
            name: teacherName,
            pin: pin,
            role: 'ครูผู้สอน'
        }, { onConflict: 'name' });
        
        if (error) throw error;
        
        showToast(`บันทึกรหัส PIN สำหรับ ${teacherName} เรียบร้อยแล้ว ⚡`, "success");
        document.getElementById("modal-register").classList.remove("active");
        
        // Refresh users
        const { data: refreshedUsers } = await db.from('usr').select('*');
        if (refreshedUsers) users = refreshedUsers;
        
        // Auto login
        const loggedUser = users.find(u => u.name === teacherName) || { name: teacherName, pin: pin, role: 'ครูผู้สอน' };
        loggedInUser = loggedUser;
        if (window.SBWK_SESSION && window.SBWK_SESSION.setUser) {
            window.SBWK_SESSION.setUser(loggedUser);
        }
        updateUserSessionUI();
    } catch (err) {
        console.error("Register error:", err);
        showToast("เกิดข้อผิดพลาดในการลงทะเบียน", "error");
    } finally {
        setLoader(false);
    }
}

// ==================== DATA LOADING & COMPUTATION ====================

async function loadAtRiskData() {
    setLoader(true);
    const db = getSupabase();
    if (!db) {
        showToast("ไม่สามารถเชื่อมต่อฐานข้อมูลได้", "error");
        setLoader(false);
        return;
    }
    
    try {
        // 1. Query std, usr, att, pk8, pk9, exm in parallel
        const [stdRes, usrRes, attRows, pk8Res, pk9Res, exmRes] = await Promise.all([
            db.from('std').select('student_id, grade, room, no, full_name, status').order('no', { ascending: true }),
            db.from('usr').select('*').order('name'),
            fetchAllSupabaseRows(db, 'att', 'date,student_id,status,grade,room', 'date', 'student_id'),
            db.from('pk8').select('*'),
            db.from('pk9').select('*'),
            db.from('exm').select('*')
        ]);

        const exmRows = Array.isArray(exmRes.data) ? exmRes.data : (exmRes.data || []);
        
        // Students (Exclude inactive or withdrawn students)
        students = (stdRes.data || [])
            .filter(r => String(r.status || '').trim() !== 'ออก' && Number(r.no) !== 99 && r.full_name && r.full_name.trim().length > 0)
            .map(r => ({
                studentId: String(r.student_id).trim(),
                grade: String(r.grade || '').trim().startsWith('ม.') ? String(r.grade).trim() : 'ม.' + String(r.grade || '').trim(),
                room: r.room,
                no: r.no,
                fullName: r.full_name,
                status: r.status
            }));
            
        // Users
        users = usrRes.data || [];
        
        // 2. Process Attendance Logs
        const logs = [];
        const studentStatsMap = {};
        students.forEach(s => {
            studentStatsMap[s.studentId] = {
                studentId: s.studentId,
                fullName: s.fullName,
                grade: s.grade,
                room: s.room,
                absent: 0,
                late: 0,
                absentDates: [],
                lateDates: []
            };
        });
        
        (attRows || []).forEach(r => {
            const dateStr = r.date;
            if (!dateStr) return;
            const sId = String(r.student_id).trim();
            const status = translateAbbreviationToStatus(r.status);
            
            if (studentStatsMap[sId]) {
                if (status === "ขาด") {
                    if (!studentStatsMap[sId].absentDates.includes(dateStr)) {
                        studentStatsMap[sId].absent++;
                        studentStatsMap[sId].absentDates.push(dateStr);
                    }
                } else if (status === "สาย") {
                    if (!studentStatsMap[sId].lateDates.includes(dateStr)) {
                        studentStatsMap[sId].late++;
                        studentStatsMap[sId].lateDates.push(dateStr);
                    }
                }
            }
            
            logs.push({
                date: dateStr,
                studentId: sId,
                status: status
            });
        });
        
        allStatsData = {
            logs: logs,
            studentStatsMap: studentStatsMap
        };
        
        // 3. Process pk8 & pk9 Records & Signatures Cache
        const combinedPkRows = [
            ...(pk8Res.data || []).map(r => ({ ...r, doc_type: 'ป.ค.8' })),
            ...(pk9Res.data || []).map(r => ({ ...r, doc_type: 'ป.ค.9' }))
        ];
        atRiskTeachersCache = {};
        documentsData = combinedPkRows.map(t => ({
            studentId: String(t.student_id).trim(),
            documentType: `${t.doc_type}_ครั้งที่${t.notice_count || 1}`,
            signatureBase64: t.parent_sign || ''
        }));
        
        combinedPkRows.forEach(t => {
            const hrTeacher = users.find(u => u.code === t.hr_name || u.name === t.hr_name);
            const saTeacher = users.find(u => u.code === t.sa_name || u.name === t.sa_name);
            const sId = String(t.student_id).trim();
            const dType = String(t.doc_type).trim();
            const nCount = parseInt(t.notice_count) || 1;
            
            const cacheItem = {
                studentId: sId,
                docType: dType,
                noticeCount: nCount,
                hr: hrTeacher ? hrTeacher.name : (t.hr_name || ''),
                sa: saTeacher ? saTeacher.name : (t.sa_name || ''),
                parentName: t.parent_name || '',
                docDate: t.doc_date || '',
                reason: t.reason || '',
                lateCount: t.late_count || 0,
                lateDates: t.late_dates || '',
                absentCount: t.absent_count || 0,
                absentDates: t.absent_dates || '',
                hrSign: t.hr_sign || '',
                saSign: t.sa_sign || '',
                parentSign: t.parent_sign || '',
                signatureBase64: t.parent_sign || ''
            };
            
            atRiskTeachersCache[`${sId}|${dType}|ครั้งที่${nCount}`] = cacheItem;
            atRiskTeachersCache[`${sId}|${dType}|${nCount}`] = cacheItem;
            atRiskTeachersCache[`${sId}|${dType}_ครั้งที่${nCount}`] = cacheItem;
        });
        
        // 5. Process Exemptions Cache
        exemptionsCache = {};
        const safeExmList = Array.isArray(exmRows) ? exmRows : (exmRows && exmRows.data ? exmRows.data : []);
        safeExmList.forEach(e => {
            const st = students.find(s => s.studentId === e.student_id);
            exemptionsCache[e.student_id] = {
                studentId: e.student_id,
                studentName: st ? st.fullName : e.student_id,
                fullName: st ? st.fullName : e.student_id,
                gradeRoom: st ? `${st.grade}/${st.room}` : '-',
                type: e.type || 'ทั้งหมด',
                reason: e.reason || '',
                date: e.created_at || ''
            };
        });
        
        // Populate room filter dropdown
        populateRoomFilterDropdown();
        
        // Check URL parameter for room filter and tab
        const urlParams = new URLSearchParams(window.location.search);
        const roomParam = urlParams.get('room');
        const roomFilterSelect = document.getElementById('at-risk-room-filter');
        if (roomParam && roomFilterSelect) {
            if (Array.from(roomFilterSelect.options).some(o => o.value === roomParam)) {
                roomFilterSelect.value = roomParam;
            }
        }
        
        const tabParam = urlParams.get('tab');
        if (tabParam === 'late' || tabParam === 'pk8') {
            switchAtRiskTab('late');
        } else {
            switchAtRiskTab('absent');
        }
    } catch (err) {
        console.error("loadAtRiskData error:", err);
        showToast("เกิดข้อผิดพลาดในการโหลดข้อมูลนักเรียนกลุ่มเสี่ยง", "error");
    } finally {
        setLoader(false);
    }
}

function populateRoomFilterDropdown() {
    const roomFilterSelect = document.getElementById('at-risk-room-filter');
    if (!roomFilterSelect) return;
    
    const savedVal = roomFilterSelect.value;
    roomFilterSelect.innerHTML = '<option value="ALL">ทุกห้อง</option>';
    
    const allRooms = [...new Set(students.map(s => `${s.grade}/${s.room}`))].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
    allRooms.forEach(room => {
        const opt = document.createElement('option');
        opt.value = room;
        opt.text = 'ชั้น ' + room;
        roomFilterSelect.appendChild(opt);
    });
    
    if (savedVal && Array.from(roomFilterSelect.options).some(o => o.value === savedVal)) {
        roomFilterSelect.value = savedVal;
    }
}

// ==================== TAB SWITCHING & AT-RISK CARDS ====================

function isStudentExemptedForTab(studentId, tab) {
    if (!exemptionsCache || !exemptionsCache[studentId]) return false;
    const ex = exemptionsCache[studentId];
    const type = String(ex.type || 'ทั้งหมด').trim();
    if (type === 'ทั้งหมด' || !type) return true;
    if (tab === 'absent') return type.includes('ขาด');
    if (tab === 'late') return type.includes('สาย');
    return false;
}

window.switchAtRiskTab = function(tabName) {
    currentAtRiskTab = tabName === 'late' ? 'late' : 'absent';
    const btnAbsent = document.getElementById('tab-btn-absent');
    const btnLate = document.getElementById('tab-btn-late');
    if (btnAbsent && btnLate) {
        if (currentAtRiskTab === 'absent') {
            btnAbsent.classList.add('active');
            btnLate.classList.remove('active');
        } else {
            btnLate.classList.add('active');
            btnAbsent.classList.remove('active');
        }
    }
    renderAtRiskStudents();
};

window.renderAtRiskStudents = function() {
    const container = document.getElementById("at-risk-container");
    if (!container) return;
    
    const statsMap = (allStatsData && allStatsData.studentStatsMap) ? allStatsData.studentStatsMap : {};
    
    const roomFilterSelect = document.getElementById('at-risk-room-filter');
    const roomFilterValue = (roomFilterSelect && roomFilterSelect.value) ? roomFilterSelect.value : 'ALL';
    
    // Filter active students for the selected room
    const roomStudents = (roomFilterValue === 'ALL')
        ? students
        : students.filter(s => `${s.grade}/${s.room}` === roomFilterValue);
    
    // Calculate badge counts for the selected room
    let countAbsent = 0;
    let countLate = 0;
    roomStudents.forEach(s => {
        const stat = statsMap[s.studentId] || { absent: 0, late: 0 };
        if (stat.absent >= 3) countAbsent++;
        if (stat.late >= 3) countLate++;
    });
    
    const badgeAbsent = document.getElementById('badge-tab-absent');
    const badgeLate = document.getElementById('badge-tab-late');
    if (badgeAbsent) badgeAbsent.innerText = countAbsent;
    if (badgeLate) badgeLate.innerText = countLate;
    
    // Filter students by current tab threshold (absent >= 3 or late >= 3)
    const targetList = [];
    roomStudents.forEach(s => {
        const stat = statsMap[s.studentId] || { absent: 0, late: 0, absentDates: [], lateDates: [] };
        const meetsCriteria = (currentAtRiskTab === 'absent') ? (stat.absent >= 3) : (stat.late >= 3);
        if (meetsCriteria) {
            targetList.push({
                studentId: s.studentId,
                fullName: s.fullName,
                grade: s.grade,
                room: s.room,
                no: s.no,
                absent: stat.absent,
                late: stat.late,
                absentDates: stat.absentDates || [],
                lateDates: stat.lateDates || []
            });
        }
    });
    
    // Secondary status filter (active, all, exempted)
    const filterSelect = document.getElementById('at-risk-filter');
    const filterValue = (filterSelect && filterSelect.value) ? filterSelect.value : 'active';
    
    let filteredList = targetList;
    if (filterValue === 'active') {
        filteredList = filteredList.filter(s => !isStudentExemptedForTab(s.studentId, currentAtRiskTab));
    } else if (filterValue === 'exempted') {
        filteredList = filteredList.filter(s => isStudentExemptedForTab(s.studentId, currentAtRiskTab));
    }
    
    // Sort by grade/room, then student number (no), then studentId
    filteredList.sort((a, b) => {
        const roomA = `${a.grade}/${a.room}`;
        const roomB = `${b.grade}/${b.room}`;
        if (roomA !== roomB) return roomA.localeCompare(roomB, 'th', { numeric: true });
        const noA = Number(a.no) || 0;
        const noB = Number(b.no) || 0;
        if (noA !== noB) return noA - noB;
        return a.studentId.localeCompare(b.studentId);
    });
    
    container.innerHTML = "";
    
    if (filteredList.length === 0) {
        const tabTitle = currentAtRiskTab === 'absent' ? 'ขาดเรียน (ป.ค. 9)' : 'มาสาย (ป.ค. 8)';
        if (targetList.length === 0) {
            container.innerHTML = `
                <div style="grid-column: 1 / -1; text-align: center; padding: 50px 20px; background: white; border-radius: 16px; box-shadow: 0 2px 10px rgba(0,0,0,0.03);">
                    <div class="empty-state">
                        <i class="fa-solid fa-circle-check" style="font-size: 42px; color: #10b981; margin-bottom: 12px;"></i>
                        <p style="font-size: 16px; font-weight: 700; color: #1e293b; margin: 0 0 6px 0;">ไม่มีนักเรียนกลุ่มเสี่ยง${tabTitle}</p>
                        <span style="font-size: 13px; color: #64748b;">ยอดเยี่ยมมากครับ! นักเรียนทุกคนในห้องนี้มีสถิติตามเกณฑ์ปกติ</span>
                    </div>
                </div>
            `;
        } else {
            container.innerHTML = `
                <div style="grid-column: 1 / -1; text-align: center; padding: 45px 20px; background: white; border-radius: 16px; box-shadow: 0 2px 10px rgba(0,0,0,0.03); border: 1px dashed #cbd5e1;">
                    <div class="empty-state" style="color: var(--text-muted);">
                        <i class="fa-solid fa-circle-check" style="font-size: 38px; color: #10b981; margin-bottom: 10px;"></i>
                        <p style="margin: 0; font-weight: 700; font-size: 15px; color: #1e293b;">ไม่พบรายการนักเรียนตามเงื่อนไขที่เลือก</p>
                        <span style="font-size: 13px; color: #64748b;">(ลองปรับเปลี่ยนตัวเลือกห้องเรียน หรือตัวกรองสถานะด้านบน)</span>
                    </div>
                </div>
            `;
        }
        return;
    }
    
    filteredList.forEach((s, index) => {
        let statsText = "";
        
        if (currentAtRiskTab === 'absent') {
            // Focus on ขาด
            if (s.absent >= 9) statsText += `<div class="at-risk-stat-badge" style="border: 1px solid #fee2e2; color: #b91c1c; background: #fef2f2;"><span>ขาด</span> <strong>${s.absent}</strong></div>`;
            else if (s.absent >= 6) statsText += `<div class="at-risk-stat-badge" style="border: 1px solid #ffedd5; color: #c2410c; background: #fff7ed;"><span>ขาด</span> <strong>${s.absent}</strong></div>`;
            else if (s.absent >= 3) statsText += `<div class="at-risk-stat-badge" style="border: 1px solid #fef9c3; color: #a16207; background: #fefce8;"><span>ขาด</span> <strong>${s.absent}</strong></div>`;
            
            // Context: สาย (if any)
            if (s.late > 0) {
                statsText += `<div class="at-risk-stat-badge" style="border: 1px solid #f1f5f9; color: #64748b; background: #f8fafc;"><span>สาย</span> <strong>${s.late}</strong></div>`;
            }
        } else {
            // Focus on สาย
            if (s.late >= 8) statsText += `<div class="at-risk-stat-badge" style="border: 1px solid #fde68a; color: #92400e; background: #fffbeb;"><span>สาย</span> <strong>${s.late}</strong></div>`;
            else if (s.late >= 5) statsText += `<div class="at-risk-stat-badge" style="border: 1px solid #fed7aa; color: #c2410c; background: #fff7ed;"><span>สาย</span> <strong>${s.late}</strong></div>`;
            else if (s.late >= 3) statsText += `<div class="at-risk-stat-badge" style="border: 1px solid #fef3c7; color: #b45309; background: #fffdf5;"><span>สาย</span> <strong>${s.late}</strong></div>`;
            
            // Context: ขาด (if any)
            if (s.absent > 0) {
                statsText += `<div class="at-risk-stat-badge" style="border: 1px solid #f1f5f9; color: #64748b; background: #f8fafc;"><span>ขาด</span> <strong>${s.absent}</strong></div>`;
            }
        }

        // Tab-specific eligible documents
        let eligibleDocs = [];
        if (currentAtRiskTab === 'absent') {
            if (s.absent >= 3) eligibleDocs.push({ type: "ป.ค.9", count: 1 });
            if (s.absent >= 6) eligibleDocs.push({ type: "ป.ค.9", count: 2 });
            if (s.absent >= 9) eligibleDocs.push({ type: "ป.ค.9", count: 3 });
        } else {
            if (s.late >= 3) eligibleDocs.push({ type: "ป.ค.8", count: 1 });
            if (s.late >= 5) eligibleDocs.push({ type: "ป.ค.8", count: 2 });
            if (s.late >= 8) eligibleDocs.push({ type: "ป.ค.8", count: 3 });
        }

        let buttonsHtmlInner = '';
        
        eligibleDocs.forEach(doc => {
            const docType = doc.type;
            const noticeCount = doc.count;
            const fullDocType = `${docType}_ครั้งที่${noticeCount}`;
            const backendKey = `${s.studentId}|${docType}|ครั้งที่${noticeCount}`;
            
            let savedHr = "";
            let savedSa = "";
            let cachedParentSign = "";
            if (atRiskTeachersCache && atRiskTeachersCache[backendKey]) {
                savedHr = atRiskTeachersCache[backendKey].hr || "";
                savedSa = atRiskTeachersCache[backendKey].sa || "";
                cachedParentSign = atRiskTeachersCache[backendKey].parentSign || atRiskTeachersCache[backendKey].signatureBase64 || "";
            }
            
            const existingDoc = (documentsData) ? documentsData.find(d => d.studentId === s.studentId && (d.documentType === fullDocType || d.documentType === docType)) : null;
            const docParentSign = (existingDoc && existingDoc.signatureBase64) ? existingDoc.signatureBase64 : "";
            const isParentSigned = (cachedParentSign && cachedParentSign.length > 50) || (docParentSign && docParentSign.length > 50);
            
            // Color Logic (Pastel)
            let btnStyle = "flex: 1 1 0px; min-width: 90px;";
            let btnClass = "btn at-risk-pill-btn";
            const docPrefix = docType === "ป.ค.9" ? "ป.ค.9" : "ป.ค.8";
            let btnText = `${docPrefix} (${noticeCount})`;
            let icon = docType === "ป.ค.9" ? "fa-user-slash" : "fa-clock";
            
            if (isParentSigned) {
                // ผปค เซ็นแล้ว -> ฟ้าพาสเทล
                btnStyle += " background-color: #bae6fd; color: #0369a1; border: 1px solid #7dd3fc; box-shadow: 0 2px 6px rgba(56,189,248,0.25);";
                icon = "fa-circle-check";
            } else if (savedHr && savedSa) {
                // ครูเซ็นครบสองคน -> เขียวพาสเทล
                btnStyle += " background-color: #bbf7d0; color: #15803d; border: 1px solid #86efac; box-shadow: 0 2px 6px rgba(74,222,128,0.25);";
                icon = "fa-user-check";
            } else if (savedHr || savedSa) {
                // ครูคนใดคนหนึ่งเซ็น -> ม่วงพาสเทล
                btnStyle += " background-color: #e9d5ff; color: #6b21a8; border: 1px solid #d8b4fe; box-shadow: 0 2px 6px rgba(192,132,252,0.25);";
                icon = savedHr ? "fa-user-shield" : "fa-pen-fancy";
            } else {
                // ยังไม่เซ็น -> แดงพาสเทล (ขาด) / ส้มพาสเทล (สาย)
                if (docType === "ป.ค.9") {
                    btnStyle += " background-color: #ffe4e6; color: #9f1239; border: 1px solid #fecdd3;";
                } else {
                    btnStyle += " background-color: #ffedd5; color: #c2410c; border: 1px solid #fed7aa;";
                }
            }
            
            const safeStudentId = String(s.studentId).replace(/'/g, "\\'");
            const safeFullName = String(s.fullName).replace(/'/g, "\\'");
            const safeRoom = String(`${s.grade}/${s.room}`).replace(/'/g, "\\'");
            
            buttonsHtmlInner += `<button class="${btnClass}" style="${btnStyle}" onclick="handleNoticeClick('${safeStudentId}', '${safeFullName}', '${safeRoom}', '${docType}', '${fullDocType}', ${noticeCount})">
                <i class="fa-solid ${icon}"></i> ${btnText}
            </button>`;
        });

        const isExempted = isStudentExemptedForTab(s.studentId, currentAtRiskTab);
        const ex = (exemptionsCache && exemptionsCache[s.studentId]) ? exemptionsCache[s.studentId] : null;
        let actionsHtml = "";
        
        if (isExempted && ex) {
            const safeStudentId = String(s.studentId).replace(/'/g, "\\'");
            actionsHtml = `<div onclick="openExemptionDetailModal('${safeStudentId}')" style="display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 6px 12px; border-radius: 8px; font-size: 13px; font-weight: 600; background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.background='#d1fae5';" onmouseout="this.style.background='#ecfdf5';" title="คลิกเพื่อดูรายละเอียดและประวัติเอกสารย้อนหลัง">
                <span style="display: flex; align-items: center; gap: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 0;">
                    <i class="fa-solid fa-user-shield" style="font-size: 14px; flex-shrink: 0;"></i>
                    <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;"><strong>ผ่อนผัน (${ex.type || 'ทั้งหมด'}):</strong> ${ex.reason || 'ผ่อนผันการติดตาม'}</span>
                </span>
                <span style="font-size: 11px; font-weight: 600; flex-shrink: 0; display: inline-flex; align-items: center; gap: 4px; background: rgba(4, 120, 87, 0.12); color: #047857; padding: 3px 10px; border-radius: 12px; margin-left: 8px;">
                    <i class="fa-solid fa-circle-info"></i> รายละเอียด
                </span>
            </div>`;
        } else {
            actionsHtml = buttonsHtmlInner;
        }

        const card = document.createElement("div");
        card.className = "room-card";
        card.style.marginBottom = "0";
        card.style.cursor = "default";
        
        let circleBg = "";
        let circleColor = "";
        if (isExempted) {
            card.style.background = "linear-gradient(135deg, rgba(16, 185, 129, 0.05) 0%, rgba(255, 255, 255, 0.8) 100%)";
            card.style.border = "1px solid rgba(16, 185, 129, 0.3)";
            circleBg = "rgba(16, 185, 129, 0.15)";
            circleColor = "#047857";
        } else if (currentAtRiskTab === 'absent') {
            card.style.background = "linear-gradient(135deg, rgba(239, 68, 68, 0.04) 0%, rgba(255, 255, 255, 0.7) 100%)";
            card.style.border = "1px solid rgba(239, 68, 68, 0.2)";
            circleBg = "rgba(239, 68, 68, 0.12)";
            circleColor = "#dc2626";
        } else {
            card.style.background = "linear-gradient(135deg, rgba(245, 158, 11, 0.04) 0%, rgba(255, 255, 255, 0.7) 100%)";
            card.style.border = "1px solid rgba(245, 158, 11, 0.25)";
            circleBg = "rgba(245, 158, 11, 0.12)";
            circleColor = "#b45309";
        }
        card.style.boxShadow = "0 4px 12px rgba(0,0,0,0.03)";
        card.style.padding = "10px 14px";
        
        card.innerHTML = `
            <div class="at-risk-card-layout">
                <!-- แถว 1: ข้อมูลนักเรียน และ ป้ายสรุปขาด/สาย -->
                <div class="at-risk-card-top">
                    <div style="display: flex; align-items: center; gap: 8px; flex: 1 1 auto; min-width: 0; overflow: hidden;">
                        <div style="display: flex; align-items: center; justify-content: center; min-width: 26px; height: 26px; background: ${circleBg}; border-radius: 50%; color: ${circleColor}; font-size: 12px; font-weight: 700; flex-shrink: 0;">
                            ${index + 1}
                        </div>
                        <h3 class="room-card-title" style="margin: 0; white-space: nowrap; flex-shrink: 0; font-size: 14px;">${s.grade}/${s.room}</h3>
                        <div class="room-card-count desktop-only" style="color: var(--text-muted); flex-shrink: 0; font-size: 12.5px;">${s.studentId}</div>
                        <div class="at-risk-student-name">
                            ${s.fullName}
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

// ==================== NOTICE & DOCUMENT MANAGEMENT ====================

window.handleNoticeClick = function(studentId, fullName, gradeRoom, docType, fullDocType, explicitCount) {
    let currentRole = null;
    let currentName = "";
    
    if (authenticatedAdminPin) {
        currentRole = "ADMIN";
    } else if (loggedInUser) {
        currentRole = loggedInUser.role;
        currentName = loggedInUser.name;
    }
    
    if (currentRole) {
        processNoticeClick(studentId, fullName, gradeRoom, docType, fullDocType, currentRole, currentName, explicitCount);
    } else {
        requestLogin("ANY", (pin, name, role) => {
            processNoticeClick(studentId, fullName, gradeRoom, docType, fullDocType, role, name, explicitCount);
        });
    }
};

function processNoticeClick(studentId, fullName, gradeRoom, docType, fullDocType, role, name, explicitCount) {
    if (!fullName) {
        const found = students.find(s => s.studentId === studentId);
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
        if (isReasonTextStr(savedParentName)) {
            savedParentName = "";
        }
        savedDocDate = item.docDate || "";
        savedReason = item.reason || "";
        savedHrSign = item.hrSign || "";
        savedSaSign = item.saSign || "";
        savedParentSign = item.parentSign || item.signatureBase64 || "";
    }

    if (!savedParentSign && documentsData && documentsData.length > 0) {
        const existingDoc = documentsData.find(d => d.studentId === studentId && (d.documentType === fullDocType || d.documentType === docType));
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
        openNoticeActionModal(studentId, fullName, gradeRoom, docType, fullDocType, role, backendKey, parsedNoticeCount);
    }
}

window.openNoticeActionModal = function(studentId, fullName, gradeRoom, docType, fullDocType, role, backendKey, explicitCount) {
    const parsedNoticeCount = explicitCount ? parseInt(explicitCount, 10) : extractNoticeCount(fullDocType, 1);
    currentSigningStudent = { 
        studentId, 
        fullName, 
        gradeRoom, 
        docType, 
        fullDocType, 
        documentType: fullDocType, 
        noticeCount: parsedNoticeCount, 
        backendKey: backendKey || `${studentId}|${docType}|ครั้งที่${parsedNoticeCount}` 
    };
    
    document.getElementById("at-risk-action-title").innerText = `รายชื่อลงนาม (${docType} ครั้งที่ ${parsedNoticeCount})`;
    
    // คำนวณสรุปวันที่ขาด/สาย สำหรับเอกสารฉบับนี้
    let datesSummary = "";
    if (allStatsData && allStatsData.logs) {
        const studentLogs = allStatsData.logs
            .filter(log => log.studentId === studentId)
            .sort((a, b) => String(a.date).localeCompare(String(b.date)));
            
        const isAbsentDoc = docType.includes('9') || docType === 'ป.ค.9';
        const targetStatus = isAbsentDoc ? 'ขาด' : 'สาย';
        const allDates = Array.from(new Set(
            studentLogs
                .filter(log => log.status === targetStatus)
                .map(log => formatThaiShortDate(log.date))
        ));
        
        let sliceCount = 3;
        if (isAbsentDoc) {
            sliceCount = parsedNoticeCount === 1 ? 3 : (parsedNoticeCount === 2 ? 6 : allDates.length);
        } else {
            sliceCount = parsedNoticeCount === 1 ? 3 : (parsedNoticeCount === 2 ? 5 : allDates.length);
        }
        const relevantDates = allDates.slice(0, sliceCount);
        if (relevantDates.length > 0) {
            datesSummary = relevantDates.join(', ');
        }
    }

    const subtitleEl = document.getElementById("at-risk-action-subtitle");
    if (subtitleEl) {
        subtitleEl.innerHTML = `
            <div style="font-size: 13.5px; font-weight: 600; color: #1e293b; margin-bottom: 4px;">
                นักเรียน: ${fullName} (${gradeRoom})
            </div>
            ${datesSummary ? `
                <div style="font-size: 12px; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 6px 10px; color: #475569; margin-top: 6px; line-height: 1.5;">
                    <strong style="color: ${docType.includes('9') ? '#b91c1c' : '#b45309'};"><i class="fa-solid fa-calendar-days"></i> วันที่${docType.includes('9') ? 'ขาด' : 'สาย'}ในฉบับนี้ (${parsedNoticeCount}):</strong> ${datesSummary}
                </div>
            ` : ''}
        `;
    }
    
    let teacherOptions = '<option value="">- เลือกครู -</option>';
    users.forEach(u => {
        teacherOptions += `<option value="${u.name}">${u.name}</option>`;
    });
    
    const hrSelect = document.getElementById("action-hr-select");
    const saSelect = document.getElementById("action-sa-select");
    hrSelect.innerHTML = teacherOptions;
    saSelect.innerHTML = teacherOptions;
    
    let savedHr = "";
    let savedSa = "";
    let savedParentName = "";
    let savedDocDate = "";
    let savedReason = "";
    tempHrSign = "";
    tempSaSign = "";
    tempParentSign = "";
    
    if (atRiskTeachersCache && atRiskTeachersCache[currentSigningStudent.backendKey]) {
        const item = atRiskTeachersCache[currentSigningStudent.backendKey];
        savedHr = item.hr || "";
        savedSa = item.sa || "";
        savedParentName = item.parentName || "";
        tempHrSign = item.hrSign || "";
        tempSaSign = item.saSign || "";
        tempParentSign = item.parentSign || item.signatureBase64 || "";
        savedDocDate = item.docDate || "";
        savedReason = item.reason || "";
    }

    if (!tempParentSign && documentsData && documentsData.length > 0) {
        const existingDoc = documentsData.find(d => d.studentId === studentId && (d.documentType === fullDocType || d.documentType === docType));
        if (existingDoc && existingDoc.signatureBase64) {
            tempParentSign = existingDoc.signatureBase64;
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
    if (reasonInput) reasonInput.value = savedReason;
    
    const docDateInput = document.getElementById("action-doc-date");
    if (docDateInput) {
        if (savedDocDate) {
            docDateInput.value = savedDocDate;
        } else {
            const today = new Date();
            const y = today.getFullYear();
            const m = String(today.getMonth() + 1).padStart(2, '0');
            const d = String(today.getDate()).padStart(2, '0');
            docDateInput.value = `${y}-${m}-${d}`;
        }
    }
    
    if (savedHr) hrSelect.value = savedHr;
    if (savedSa) saSelect.value = savedSa;
    
    // Role-based restrictions
    if (role === 'ครูที่ปรึกษา' || role === 'ครูผู้สอน') {
        saSelect.disabled = true;
        saSelect.title = "คุณไม่มีสิทธิ์เปลี่ยนชื่อหัวหน้ากิจการนักเรียน";
    } else {
        saSelect.disabled = false;
        saSelect.title = "";
    }
    
    // Previews
    const hrPreview = document.getElementById("hr-signature-preview");
    const hrContainer = document.getElementById("hr-signature-preview-container");
    if (tempHrSign) {
        hrPreview.src = tempHrSign;
        hrContainer.style.display = "block";
    } else {
        hrContainer.style.display = "none";
        hrPreview.src = "";
    }
    
    const saPreview = document.getElementById("sa-signature-preview");
    const saContainer = document.getElementById("sa-signature-preview-container");
    if (tempSaSign) {
        saPreview.src = tempSaSign;
        saContainer.style.display = "block";
    } else {
        saContainer.style.display = "none";
        saPreview.src = "";
    }
    
    const parentPreview = document.getElementById("parent-signature-preview");
    const parentContainer = document.getElementById("parent-signature-preview-container");
    if (tempParentSign) {
        parentPreview.src = tempParentSign;
        parentContainer.style.display = "block";
    } else {
        parentContainer.style.display = "none";
        parentPreview.src = "";
    }
    
    if (!tempHrSign && hrSelect.value) handleTeacherSelectChange('hr');
    if (!tempSaSign && saSelect.value) handleTeacherSelectChange('sa');
    
    document.getElementById("modal-at-risk-action").classList.add("active");
};

window.handleTeacherSelectChange = function(role) {
    const selectEl = document.getElementById(`action-${role}-select`);
    if (!selectEl) return;
    const teacherName = selectEl.value;
    if (!teacherName) {
        if (role === 'hr') {
            tempHrSign = "";
            document.getElementById("hr-signature-preview-container").style.display = "none";
            document.getElementById("hr-signature-preview").src = "";
        } else {
            tempSaSign = "";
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
            tempHrSign = foundSignature;
            document.getElementById("hr-signature-preview").src = foundSignature;
            document.getElementById("hr-signature-preview-container").style.display = "block";
        } else {
            tempSaSign = foundSignature;
            document.getElementById("sa-signature-preview").src = foundSignature;
            document.getElementById("sa-signature-preview-container").style.display = "block";
        }
    } else {
        if (role === 'hr') {
            tempHrSign = "";
            document.getElementById("hr-signature-preview-container").style.display = "none";
            document.getElementById("hr-signature-preview").src = "";
        } else {
            tempSaSign = "";
            document.getElementById("sa-signature-preview-container").style.display = "none";
            document.getElementById("sa-signature-preview").src = "";
        }
    }
};

window.closeAtRiskActionModal = function() {
    document.getElementById("modal-at-risk-action").classList.remove("active");
};

window.previewAtRiskDocument = async function() {
    if (!currentSigningStudent) return;
    setLoader(true);
    try {
        await saveAtRiskTeachers();
        
        const backendKey = currentSigningStudent.backendKey;
        let saved = { hr: "", sa: "", hrSign: "", saSign: "", parentName: "", parentSign: "", docDate: "", reason: "" };
        if (atRiskTeachersCache && atRiskTeachersCache[backendKey]) {
            saved = { ...atRiskTeachersCache[backendKey] };
        }
        
        currentSigningStudent.homeroomTeacher = saved.hr || '...........................................';
        currentSigningStudent.headOfStudentAffairs = saved.sa || '...........................................';
        currentSigningStudent.hrSign = saved.hrSign;
        currentSigningStudent.saSign = saved.saSign;
        currentSigningStudent.parentName = saved.parentName;
        currentSigningStudent.parentSign = saved.parentSign || saved.signatureBase64;
        currentSigningStudent.signatureBase64 = saved.parentSign || saved.signatureBase64;
        currentSigningStudent.reason = saved.reason || "";
        currentSigningStudent.docDate = saved.docDate || "";
        
        const docToPrint = { ...currentSigningStudent, documentType: currentSigningStudent.fullDocType };
        closeAtRiskActionModal();
        await openDocumentPreview(docToPrint);
    } catch (e) {
        console.error("previewAtRiskDocument error:", e);
        showToast("เกิดข้อผิดพลาดในการเปิดดูเอกสาร", "error");
    } finally {
        setLoader(false);
    }
};

window.saveAtRiskTeachers = async function() {
    if (!currentSigningStudent) return;
    
    const hrSelect = document.getElementById("action-hr-select").value;
    const saSelect = document.getElementById("action-sa-select").value;
    const parentNameInput = document.getElementById("action-parent-name-input");
    const parentNameVal = parentNameInput ? parentNameInput.value.trim() : "";
    const reasonInput = document.getElementById("action-reason-input");
    const reasonVal = reasonInput ? reasonInput.value.trim() : "";
    const docDateInput = document.getElementById("action-doc-date");
    const docDateVal = docDateInput && docDateInput.value ? docDateInput.value : "";
    
    const sId = currentSigningStudent.studentId;
    const dType = currentSigningStudent.docType;
    let nCount = parseInt(currentSigningStudent.noticeCount) || 1;
    const backendKey = currentSigningStudent.backendKey || `${sId}|${dType}|ครั้งที่${nCount}`;
    
    let saved = { hr: "", sa: "", hrSign: "", saSign: "", parentName: "", parentSign: "", docDate: "", reason: "" };
    if (atRiskTeachersCache && atRiskTeachersCache[backendKey]) {
        saved = { ...atRiskTeachersCache[backendKey] };
    }
    
    saved.hr = hrSelect;
    saved.sa = saSelect;
    saved.parentName = parentNameVal;
    saved.reason = reasonVal;
    
    if (tempHrSign === "CLEARED") {
        saved.hrSign = "";
    } else if (tempHrSign && tempHrSign.length > 50) {
        saved.hrSign = tempHrSign;
    }
    
    if (tempSaSign === "CLEARED") {
        saved.saSign = "";
    } else if (tempSaSign && tempSaSign.length > 50) {
        saved.saSign = tempSaSign;
    }
    
    if (tempParentSign === "CLEARED") {
        saved.parentSign = "";
        saved.signatureBase64 = "";
    } else if (tempParentSign && tempParentSign.length > 50) {
        saved.parentSign = tempParentSign;
        saved.signatureBase64 = tempParentSign;
    } else if (!saved.parentSign && saved.signatureBase64) {
        saved.parentSign = saved.signatureBase64;
    }
    
    currentSigningStudent.parentSign = saved.parentSign;
    currentSigningStudent.signatureBase64 = saved.parentSign;
    currentSigningStudent.hrSign = saved.hrSign;
    currentSigningStudent.saSign = saved.saSign;
    currentSigningStudent.parentName = saved.parentName;
    currentSigningStudent.reason = saved.reason;
    if (docDateVal) saved.docDate = docDateVal;
    
    // Save to Cache
    atRiskTeachersCache[backendKey] = saved;
    atRiskTeachersCache[`${sId}|${dType}|ครั้งที่${nCount}`] = saved;
    atRiskTeachersCache[`${sId}|${dType}|${nCount}`] = saved;
    atRiskTeachersCache[`${sId}|${dType}_ครั้งที่${nCount}`] = saved;
    
    renderAtRiskStudents();
    
    // Save directly to Supabase pk8 or pk9 table
    const db = getSupabase();
    if (db) {
        try {
            const isPk8 = dType.includes('8');
            const targetTable = isPk8 ? 'pk8' : 'pk9';
            const hrTeacher = users.find(u => u.name === saved.hr || u.code === saved.hr);
            const saTeacher = users.find(u => u.name === saved.sa || u.code === saved.sa);
            const hrCode = hrTeacher ? (hrTeacher.code || hrTeacher.name) : (saved.hr || '');
            const saCode = saTeacher ? (saTeacher.code || saTeacher.name) : (saved.sa || '');

            const hrSignUrl = await uploadSignatureToSupabase(saved.hrSign, targetTable, `${sId}_${nCount}_hr`);
            const saSignUrl = await uploadSignatureToSupabase(saved.saSign, targetTable, `${sId}_${nCount}_sa`);
            const parentSignUrl = await uploadSignatureToSupabase(saved.parentSign, targetTable, `${sId}_${nCount}_parent`);

            saved.hrSign = hrSignUrl;
            saved.saSign = saSignUrl;
            saved.parentSign = parentSignUrl;
            saved.signatureBase64 = parentSignUrl;

            const stStat = (allStatsData && allStatsData.studentStatsMap && allStatsData.studentStatsMap[sId])
                ? allStatsData.studentStatsMap[sId]
                : { absent: 0, late: 0, absentDates: [], lateDates: [] };

            const payload = {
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
            };

            if (isPk8) {
                payload.late_count = stStat.late || 0;
                payload.late_dates = (stStat.lateDates || []).join(', ');
            } else {
                payload.absent_count = stStat.absent || 0;
                payload.absent_dates = (stStat.absentDates || []).join(', ');
            }

            const { error: dbErr } = await db.from(targetTable).upsert(payload, { onConflict: 'student_id,notice_count' });
            if (dbErr) throw dbErr;

            showToast(`บันทึกข้อมูล ${dType} (ครั้งที่ ${nCount}) ลงตาราง ${targetTable} เรียบร้อยแล้ว ⚡`, "success");
        } catch (err) {
            console.error("Supabase at-risk save error:", err);
            showToast("เกิดข้อผิดพลาดในการบันทึกข้อมูลลงฐานข้อมูล", "error");
        }
    }
};

window.openPreviewDirectly = async function(studentId, fullName, gradeRoom, docType, fullDocType, explicitCount) {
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
    let saved = { hr: "", sa: "", hrSign: "", saSign: "", parentName: "", parentSign: "", reason: "", docDate: "" };
    if (atRiskTeachersCache && atRiskTeachersCache[backendKey]) {
        saved = { ...atRiskTeachersCache[backendKey] };
    }
    
    currentSigningStudent.homeroomTeacher = saved.hr || '...........................................';
    currentSigningStudent.headOfStudentAffairs = saved.sa || '...........................................';
    currentSigningStudent.hrSign = saved.hrSign;
    currentSigningStudent.saSign = saved.saSign;
    currentSigningStudent.parentName = saved.parentName;
    currentSigningStudent.parentSign = saved.parentSign || saved.signatureBase64;
    currentSigningStudent.signatureBase64 = saved.parentSign || saved.signatureBase64;
    currentSigningStudent.reason = saved.reason || "";
    currentSigningStudent.docDate = saved.docDate || "";
    
    const docToPrint = { ...currentSigningStudent, documentType: currentSigningStudent.fullDocType };
    await openDocumentPreview(docToPrint);
};

// ==================== SIGNATURE PAD MODAL ====================

window.openTeacherSignature = function(targetRole) {
    currentSigningTeacherRole = targetRole;
    let roleName = 'ลายเซ็น';
    if (targetRole === 'hr') roleName = 'ครูที่ปรึกษา';
    else if (targetRole === 'sa') roleName = 'หัวหน้ากิจการนักเรียน';
    else if (targetRole === 'parent') roleName = 'ผู้ปกครองนักเรียน';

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
            }
        }, 60);
    }
};

window.clearTeacherSignature = function(targetRole) {
    if (targetRole === 'hr') {
        tempHrSign = "CLEARED";
        const img = document.getElementById("hr-signature-preview");
        const container = document.getElementById("hr-signature-preview-container");
        if (img) img.src = "";
        if (container) container.style.display = "none";
    } else if (targetRole === 'sa') {
        tempSaSign = "CLEARED";
        const img = document.getElementById("sa-signature-preview");
        const container = document.getElementById("sa-signature-preview-container");
        if (img) img.src = "";
        if (container) container.style.display = "none";
    } else if (targetRole === 'parent') {
        tempParentSign = "CLEARED";
        const img = document.getElementById("parent-signature-preview");
        const container = document.getElementById("parent-signature-preview-container");
        if (img) img.src = "";
        if (container) container.style.display = "none";
    }
};

window.clearSignature = function() {
    if (signaturePad) {
        signaturePad.clear();
    } else {
        const canvas = document.getElementById('signature-pad');
        if (canvas) {
            const ctx = canvas.getContext('2d');
            if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
    }
};

window.closeSignatureModal = function() {
    document.getElementById("modal-signature").classList.remove("active");
};

window.saveSignature = function() {
    const canvas = document.getElementById('signature-pad');
    if (!canvas) return;

    if (!signaturePad || signaturePad.isEmpty()) {
        showToast("กรุณาวาดลายเซ็นก่อนกดยืนยัน", "warning");
        return;
    }

    const dataUrl = signaturePad.toDataURL('image/png');
    if (!dataUrl || dataUrl.length < 100) {
        showToast("กรุณาวาดลายเซ็นก่อนกดยืนยัน", "warning");
        return;
    }

    closeSignatureModal();

    if (currentSigningTeacherRole === 'hr') {
        tempHrSign = dataUrl;
        const img = document.getElementById("hr-signature-preview");
        const container = document.getElementById("hr-signature-preview-container");
        if (img) img.src = dataUrl;
        if (container) container.style.display = 'block';
    } else if (currentSigningTeacherRole === 'sa') {
        tempSaSign = dataUrl;
        const img = document.getElementById("sa-signature-preview");
        const container = document.getElementById("sa-signature-preview-container");
        if (img) img.src = dataUrl;
        if (container) container.style.display = 'block';
    } else if (currentSigningTeacherRole === 'parent') {
        tempParentSign = dataUrl;
        const img = document.getElementById("parent-signature-preview");
        const container = document.getElementById("parent-signature-preview-container");
        if (img) img.src = dataUrl;
        if (container) container.style.display = 'block';
        if (currentSigningStudent) {
            currentSigningStudent.parentSign = dataUrl;
            currentSigningStudent.signatureBase64 = dataUrl;
            currentSigningStudent.tempSignature = dataUrl;
        }
    } else if (currentSigningStudent) {
        currentSigningStudent.tempSignature = dataUrl;
        currentSigningStudent.parentSign = dataUrl;
        currentSigningStudent.signatureBase64 = dataUrl;
        openDocumentPreview(currentSigningStudent);
    }
    currentSigningTeacherRole = null;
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

            // Auto-Crop / Auto-Trim whitespace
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

                        if (a > 25 && (r < 240 || g < 240 || b < 240)) {
                            if (x < minX) minX = x;
                            if (x > maxX) maxX = x;
                            if (y < minY) minY = y;
                            if (y > maxY) maxY = y;
                            hasVisiblePixel = true;
                        }
                    }
                }
            } catch (cropErr) {
                console.warn("Auto-crop fallback:", cropErr);
            }

            if (!hasVisiblePixel) {
                minX = 0; minY = 0; maxX = offCanvas.width; maxY = offCanvas.height;
            }

            const cropW = Math.max(maxX - minX + 1, 1);
            const cropH = Math.max(maxY - minY + 1, 1);

            if (signaturePad) signaturePad.clear();

            const ctx = canvas.getContext('2d');
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            const maxAllowedW = canvas.width * 0.76;
            const maxAllowedH = canvas.height * 0.68;
            const scale = Math.min(maxAllowedW / cropW, maxAllowedH / cropH, 2.0);

            const finalW = cropW * scale;
            const finalH = cropH * scale;
            const finalX = (canvas.width - finalW) / 2;
            const finalY = (canvas.height - finalH) / 2;

            ctx.drawImage(offCanvas, minX, minY, cropW, cropH, finalX, finalY, finalW, finalH);
            ctx.restore();

            if (signaturePad) signaturePad._isEmpty = false;
            showToast("เพิ่มรูปภาพลายเซ็นเรียบร้อยแล้ว ⚡", "success");
        };
        img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
};

async function uploadSignatureToSupabase(dataUrl, folder = 'pk8', filename = '') {
    if (!dataUrl) return '';
    if (typeof dataUrl === 'string' && (dataUrl.startsWith('http://') || dataUrl.startsWith('https://'))) {
        return dataUrl;
    }
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image')) {
        return dataUrl;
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
        
        const ext = contentType.includes('webp') ? 'webp' : 'png';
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
            console.warn("Storage upload fallback:", error);
            return dataUrl;
        }
        
        const { data: publicData } = db.storage.from('signatures').getPublicUrl(filePath);
        return (publicData && publicData.publicUrl) ? `${publicData.publicUrl}?t=${Date.now()}` : dataUrl;
    } catch (err) {
        console.error("uploadSignatureToSupabase error:", err);
        return dataUrl;
    }
}

// ==================== DOCUMENT PREVIEW & PDF / PRINT ====================

window.openDocumentPreview = async function(studentInfo) {
    const thaiMonths = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
    
    let formattedDate = "";
    let targetDateStr = studentInfo.docDate || studentInfo.targetDate;
    if (!targetDateStr && studentInfo.backendKey && atRiskTeachersCache && atRiskTeachersCache[studentInfo.backendKey]) {
        targetDateStr = atRiskTeachersCache[studentInfo.backendKey].docDate;
    }
    
    if (targetDateStr) {
        if (targetDateStr.includes('-')) {
            const parts = targetDateStr.split('-');
            if (parts.length === 3) {
                const y = parseInt(parts[0], 10) + 543;
                const m = parseInt(parts[1], 10) - 1;
                const d = parseInt(parts[2], 10);
                if (!isNaN(y) && !isNaN(m) && !isNaN(d) && thaiMonths[m]) {
                    formattedDate = `${d} ${thaiMonths[m]} ${y}`;
                }
            }
        } else {
            formattedDate = targetDateStr;
        }
    }
    
    if (!formattedDate) {
        const today = new Date();
        formattedDate = `${today.getDate()} ${thaiMonths[today.getMonth()]} ${today.getFullYear() + 543}`;
    }
    
    let noticeCount = extractNoticeCount(studentInfo.noticeCount || studentInfo.documentType || studentInfo.fullDocType, 1);
    studentInfo.noticeCount = noticeCount;

    // Filter absent and late dates
    if (allStatsData && allStatsData.logs) {
        const studentLogs = allStatsData.logs
            .filter(log => log.studentId === studentInfo.studentId)
            .sort((a, b) => String(a.date).localeCompare(String(b.date)));

        const allAbsentDates = Array.from(new Set(
            studentLogs
                .filter(log => log.status === 'ขาด')
                .map(log => formatThaiDateString(log.date))
        ));
            
        const allLateDates = Array.from(new Set(
            studentLogs
                .filter(log => log.status === 'สาย')
                .map(log => formatThaiDateString(log.date))
        ));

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

    currentPreviewMode = "individual";
    const reportTabs = document.getElementById("preview-report-tabs");
    const excelBtn = document.getElementById("btn-export-excel-preview");
    if (reportTabs) reportTabs.style.display = "none";
    if (excelBtn) excelBtn.style.display = "none";

    const previewModalTitle = document.getElementById("preview-modal-title");
    if (previewModalTitle) previewModalTitle.innerText = "ตัวอย่างเอกสาร";

    const btnOpenSig = document.getElementById("btn-open-signature");
    const btnSaveSig = document.getElementById("btn-save-signature");
    if (btnOpenSig) btnOpenSig.style.display = "inline-flex";
    if (btnSaveSig) btnSaveSig.style.display = "none";

    let signatureHtml = "";
    if (studentInfo.tempSignature || studentInfo.parentSign || studentInfo.signatureBase64) {
        signatureHtml = `<img src="${studentInfo.tempSignature || studentInfo.parentSign || studentInfo.signatureBase64}" style="max-height: 80px;" alt="ลายเซ็นผู้ปกครอง"><br>`;
    } else {
        signatureHtml = `<div style="height: 80px;"></div>`;
    }
    
    if (typeof generateDocumentHtml !== 'function') {
        showToast("ไม่พบโมดูลแม่แบบเอกสาร (documents.js)", "error");
        return;
    }

    const htmlContent = generateDocumentHtml(studentInfo, signatureHtml, formattedDate);
    const printArea = document.getElementById("document-print-area");
    if (printArea) {
        printArea.style.padding = "0.8cm 2.54cm 0.5cm 2.54cm";
        printArea.innerHTML = htmlContent;
    }
    
    await tintAllSignatures();
    document.getElementById("modal-document-preview").classList.add("active");
    autoFitDocumentPreviewToScreen();
};

window.closeDocumentPreview = function() {
    document.getElementById("modal-document-preview").classList.remove("active");
};

window.openTeacherModalFromPreview = function() {
    closeDocumentPreview();
    if (!currentSigningStudent) return;
    const role = (loggedInUser && loggedInUser.role) ? loggedInUser.role : (authenticatedAdminPin ? "ADMIN" : "ANY");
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

window.saveDocumentData = async function() {
    if (!currentSigningStudent || !currentSigningStudent.tempSignature) return;
    setLoader(true);
    
    const actualDocTypeForSave = currentSigningStudent.fullDocType || currentSigningStudent.documentType || currentSigningStudent.docType;
    const studentId = currentSigningStudent.studentId;
    const sig = currentSigningStudent.tempSignature;
    
    let docType = currentSigningStudent.docType || '';
    if (!docType && actualDocTypeForSave) {
        docType = actualDocTypeForSave.includes('ป.ค.8') ? 'ป.ค.8' : (actualDocTypeForSave.includes('ป.ค.9') ? 'ป.ค.9' : '');
    }
    
    let noticeCount = currentSigningStudent.noticeCount || extractNoticeCount(actualDocTypeForSave, 1);
    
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
            
            const backendKey = currentSigningStudent.backendKey || `${studentId}|${docType}|ครั้งที่${noticeCount}`;
            if (!atRiskTeachersCache[backendKey]) {
                atRiskTeachersCache[backendKey] = { hr: "", sa: "", hrSign: "", saSign: "", parentName: "", parentSign: "", docDate: "", reason: "" };
            }
            atRiskTeachersCache[backendKey].parentSign = uploadedSigUrl;
            atRiskTeachersCache[backendKey].signatureBase64 = uploadedSigUrl;
            atRiskTeachersCache[`${studentId}|${docType}|ครั้งที่${noticeCount}`] = atRiskTeachersCache[backendKey];

            documentsData.push({
                studentId: studentId,
                documentType: `${docType}_ครั้งที่${noticeCount}`,
                signatureBase64: uploadedSigUrl
            });
            
            renderAtRiskStudents();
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

window.printDocument = function() {
    const printContents = document.getElementById("document-print-area")?.innerHTML;
    if (!printContents) return;
    
    const printWrapper = document.createElement('div');
    printWrapper.className = 'print-only-wrapper';
    printWrapper.id = 'temporary-print-wrapper';
    printWrapper.innerHTML = printContents;
    document.body.appendChild(printWrapper);
    
    const cleanup = () => {
        const temp = document.getElementById('temporary-print-wrapper');
        if (temp) temp.remove();
        window.removeEventListener('afterprint', cleanup);
    };

    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
        window.print();
        setTimeout(cleanup, 2500);
    }, 200);
};

window.exportDocumentToPdf = async function() {
    const element = document.getElementById("document-print-area");
    const scaleWrapper = document.getElementById("doc-preview-scale-wrapper");
    if (!element) {
        showToast("ไม่พบข้อมูลเอกสาร", "error");
        return;
    }
    
    let fileName = 'เอกสาร.pdf';
    if (currentPreviewMode === 'report') {
        const typeName = currentReportConfig.reportType === 'absent' ? 'ขาดเรียน_ปค9' : (currentReportConfig.reportType === 'late' ? 'มาสาย_ปค8' : 'กลุ่มเสี่ยง_รวม');
        const roomName = (currentReportConfig.room || 'ALL').replace('/', '-');
        fileName = `รายงานนักเรียน_${typeName}_${roomName}.pdf`;
    } else {
        let docTypeStr = 'เอกสาร';
        let studentNameStr = 'นักเรียน';
        if (currentSigningStudent) {
            docTypeStr = currentSigningStudent.fullDocType || currentSigningStudent.documentType || currentSigningStudent.docType || 'เอกสาร';
            studentNameStr = (currentSigningStudent.fullName || 'นักเรียน').replace(/\s+/g, '_');
        }
        fileName = `${docTypeStr}_${studentNameStr}.pdf`;
    }
    
    showToast("กำลังสร้างไฟล์ PDF กรุณารอสักครู่...", "info");
    setLoader(true);
    
    try {
        if (!window.html2canvas) throw new Error("html2canvas ไม่พร้อมใช้งาน");
        const jsPdfLib = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
        if (!jsPdfLib) throw new Error("jsPDF ไม่พร้อมใช้งาน");
        
        const prevTransform = scaleWrapper ? scaleWrapper.style.transform : '';
        const prevMargin = scaleWrapper ? scaleWrapper.style.margin : '';
        const prevMarginBottom = scaleWrapper ? scaleWrapper.style.marginBottom : '';
        const prevTransformOrigin = scaleWrapper ? scaleWrapper.style.transformOrigin : '';
        
        if (scaleWrapper) {
            scaleWrapper.style.transform = 'none';
            scaleWrapper.style.margin = '0 auto';
            scaleWrapper.style.marginBottom = '0px';
        }
        
        const images = element.querySelectorAll('img');
        const imgPromises = Array.from(images).map(img => {
            if (img.complete) return Promise.resolve();
            return new Promise(resolve => {
                img.onload = resolve;
                img.onerror = resolve;
            });
        });
        await Promise.all(imgPromises);
        await new Promise(r => setTimeout(r, 100));

        const canvas = await window.html2canvas(element, {
            scale: 2,
            useCORS: true,
            allowTaint: true,
            logging: false,
            backgroundColor: '#ffffff'
        });
        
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
        
        const pdfWidth = 210;
        const pageHeight = 297;
        const imgHeight = (canvas.height * pdfWidth) / canvas.width;
        let heightLeft = imgHeight;
        let position = 0;

        pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, imgHeight, undefined, 'FAST');
        heightLeft -= pageHeight;

        while (heightLeft > 5) {
            position -= pageHeight;
            pdf.addPage('a4', 'portrait');
            pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, imgHeight, undefined, 'FAST');
            heightLeft -= pageHeight;
        }

        pdf.save(fileName);
        
        showToast("ดาวน์โหลดไฟล์ PDF เรียบร้อยแล้ว ⚡", "success");
    } catch (err) {
        console.error("exportDocumentToPdf error:", err);
        showToast("เกิดข้อผิดพลาดในการสร้างไฟล์ PDF: " + (err.message || ""), "error");
        if (typeof autoFitDocumentPreviewToScreen === 'function') autoFitDocumentPreviewToScreen();
    } finally {
        setLoader(false);
    }
};

window.autoFitDocumentPreviewToScreen = function() {
    const scaleWrapper = document.getElementById("doc-preview-scale-wrapper");
    const modalBody = document.getElementById("doc-preview-modal-body-wrapper");
    if (!scaleWrapper || !modalBody) return;
    
    scaleWrapper.style.transform = 'none';
    scaleWrapper.style.marginBottom = '0px';
    
    setTimeout(() => {
        const availableWidth = modalBody.clientWidth - 16;
        const nativeWidth = 794;
        
        if (availableWidth > 0 && availableWidth < nativeWidth) {
            const scale = availableWidth / nativeWidth;
            scaleWrapper.style.transformOrigin = 'top left';
            scaleWrapper.style.margin = '0';
            scaleWrapper.style.transform = `scale(${scale})`;
            const visualHeight = scaleWrapper.offsetHeight * scale;
            const extraGap = scaleWrapper.offsetHeight - visualHeight;
            scaleWrapper.style.marginBottom = `-${extraGap}px`;
        } else {
            scaleWrapper.style.transform = 'none';
            scaleWrapper.style.margin = '0 auto';
            scaleWrapper.style.marginBottom = '0px';
        }
    }, 60);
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
        
        const src = img.src || '';
        if (src && (src.startsWith('data:image') || src.startsWith('http://') || src.startsWith('https://'))) {
            return new Promise((resolve) => {
                const tempImg = new Image();
                tempImg.crossOrigin = "Anonymous";
                tempImg.onload = function() {
                    try {
                        const canvas = document.createElement('canvas');
                        canvas.width = tempImg.naturalWidth || tempImg.width;
                        canvas.height = tempImg.naturalHeight || tempImg.height;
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
                    } catch (err) {
                        console.warn("tintAllSignatures canvas error:", err);
                    }
                    resolve();
                };
                tempImg.onerror = () => resolve();
                tempImg.src = src;
            });
        }
        return Promise.resolve();
    });
    
    await Promise.all(promises);
};

// ==================== EXEMPTION SYSTEM ====================

window.openExemptionModal = function(targetStudentId = null) {
    let currentRole = null;
    if (authenticatedAdminPin) currentRole = "ADMIN";
    else if (loggedInUser) currentRole = loggedInUser.role;
    
    const userRole = String(currentRole || "").toUpperCase();
    const isAuthorized = userRole === "ADMIN" || userRole === "STUDENT_AFFAIRS" || userRole === "กิจการนักเรียน";
    
    if (isAuthorized) {
        openExemptionModalInner(targetStudentId);
    } else {
        requestLogin("STUDENT_AFFAIRS_ONLY", () => {
            openExemptionModalInner(targetStudentId);
        });
    }
};

function openExemptionModalInner(targetStudentId) {
    const studentSelect = document.getElementById("exemption-student-select");
    const typeSelect = document.getElementById("exemption-type-select");
    const reasonInput = document.getElementById("exemption-reason-input");
    if (reasonInput) reasonInput.value = "";
    
    // ตั้งค่าประเภทการผ่อนผันตามแถบที่เปิดอยู่
    if (typeSelect) {
        if (currentAtRiskTab === 'absent') {
            typeSelect.value = 'ขาด';
        } else if (currentAtRiskTab === 'late') {
            typeSelect.value = 'สาย';
        } else {
            typeSelect.value = 'ทั้งหมด';
        }
    }
    
    if (studentSelect) {
        studentSelect.innerHTML = '<option value="">-- กรุณาเลือกนักเรียน --</option>';
        const statsMap = (allStatsData && allStatsData.studentStatsMap) ? allStatsData.studentStatsMap : {};
        
        students.forEach(s => {
            const stat = statsMap[s.studentId] || { absent: 0, late: 0 };
            if (stat.absent >= 3 || stat.late >= 3) {
                const opt = document.createElement("option");
                opt.value = s.studentId;
                const isEx = exemptionsCache && exemptionsCache[s.studentId];
                opt.innerText = `${s.grade}/${s.room} - ${s.fullName} (${s.studentId}) [ขาด ${stat.absent}, สาย ${stat.late}]${isEx ? ' (ผ่อนผันอยู่แล้ว)' : ''}`;
                studentSelect.appendChild(opt);
            }
        });
        
        if (targetStudentId) {
            studentSelect.value = targetStudentId;
        }
    }
    
    renderActiveExemptionsInModal();
    document.getElementById("modal-exemption").classList.add("active");
}

function renderActiveExemptionsInModal() {
    const badge = document.getElementById("exemption-count-badge");
    const listContainer = document.getElementById("exemption-list-modal-container");
    if (!listContainer) return;
    
    const activeKeys = Object.keys(exemptionsCache || {});
    if (badge) badge.innerText = `${activeKeys.length} รายการ`;
    
    if (activeKeys.length === 0) {
        listContainer.innerHTML = '<div style="text-align: center; color: var(--text-muted); font-size: 13px; padding: 20px 0;">ไม่มีรายการผ่อนผันที่เปิดใช้งานอยู่</div>';
        return;
    }
    
    listContainer.innerHTML = "";
    activeKeys.forEach(stId => {
        const item = exemptionsCache[stId];
        const row = document.createElement("div");
        row.style.display = "flex";
        row.style.alignItems = "center";
        row.style.justifyContent = "space-between";
        row.style.padding = "8px 12px";
        row.style.background = "#fff";
        row.style.border = "1px solid #e2e8f0";
        row.style.borderRadius = "8px";
        row.style.fontSize = "12px";
        row.style.gap = "8px";
        
        row.innerHTML = `
            <div style="flex: 1; min-width: 0;">
                <div style="font-weight: 700; color: #1e293b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    ${item.gradeRoom || ''} ${item.fullName || item.studentName || stId}
                </div>
                <div style="color: #047857; font-size: 11px;">
                    ผ่อนผัน: <strong>${item.type || 'ทั้งหมด'}</strong> (${item.reason || 'ไม่มีระบุเหตุผล'})
                </div>
            </div>
            <button onclick="deleteExemptionRecord('${stId}')" class="btn btn-sm btn-danger" style="background: #ef4444; border: none; color: #fff; font-size: 11px; padding: 4px 10px; border-radius: 6px; flex-shrink: 0; font-weight: 600; cursor: pointer;" title="ยกเลิกการผ่อนผัน">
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
        showToast("กรุณาเลือกนักเรียนกลุ่มเสี่ยงที่ต้องการผ่อนผัน", "warning");
        return;
    }
    
    const studentId = studentSelect.value;
    const type = typeSelect ? typeSelect.value : "ทั้งหมด";
    const reason = reasonInput ? reasonInput.value.trim() : "";
    
    setLoader(true);
    const db = getSupabase();
    if (db) {
        try {
            await db.from('exm').delete().eq('student_id', studentId);
            const { error: dbErr } = await db.from('exm').upsert({
                student_id: studentId,
                type: type,
                reason: reason
            });
            if (dbErr) throw dbErr;
            
            showToast("บันทึกข้อมูลผ่อนผันนักเรียนสำเร็จ ⚡", "success");
            
            const st = students.find(s => s.studentId === studentId);
            exemptionsCache[studentId] = {
                studentId: studentId,
                studentName: st ? st.fullName : studentId,
                fullName: st ? st.fullName : studentId,
                gradeRoom: st ? `${st.grade}/${st.room}` : '-',
                type: type,
                reason: reason,
                date: new Date().toISOString()
            };
            
            renderActiveExemptionsInModal();
            renderAtRiskStudents();
            closeExemptionModal();
        } catch (err) {
            console.error("saveExemptionRecord error:", err);
            showToast("เกิดข้อผิดพลาดในการบันทึกผ่อนผัน", "error");
        } finally {
            setLoader(false);
        }
    } else {
        setLoader(false);
    }
};

window.deleteExemptionRecord = async function(studentId) {
    if (!confirm("คุณต้องการยกเลิกรายการผ่อนผันของนักเรียนคนนี้ใช่หรือไม่?")) return;
    
    let currentRole = null;
    if (authenticatedAdminPin) currentRole = "ADMIN";
    else if (loggedInUser) currentRole = loggedInUser.role;
    
    const userRole = String(currentRole || "").toUpperCase();
    const isAuthorized = userRole === "ADMIN" || userRole === "STUDENT_AFFAIRS" || userRole === "กิจการนักเรียน";
    
    if (!isAuthorized) {
        requestLogin("STUDENT_AFFAIRS_ONLY", () => deleteExemptionRecord(studentId));
        return;
    }
    
    setLoader(true);
    const db = getSupabase();
    if (db) {
        try {
            const { error: dbErr } = await db.from('exm').delete().eq('student_id', studentId);
            if (dbErr) throw dbErr;
            
            showToast("ยกเลิกการผ่อนผันเรียบร้อยแล้ว", "success");
            delete exemptionsCache[studentId];
            renderActiveExemptionsInModal();
            renderAtRiskStudents();
        } catch (err) {
            console.error("deleteExemptionRecord error:", err);
            showToast("เกิดข้อผิดพลาดในการลบรายการผ่อนผัน", "error");
        } finally {
            setLoader(false);
        }
    } else {
        setLoader(false);
    }
};

window.openExemptionDetailModal = function(studentId) {
    const body = document.getElementById("exemption-detail-body");
    const modal = document.getElementById("modal-exemption-detail");
    if (!body || !modal) return;
    
    try {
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
                
                const safeStudentId = String(studentId).replace(/'/g, "\\'");
                const safeFullName = String(fullName).replace(/'/g, "\\'");
                const safeGradeRoom = String(gradeRoom).replace(/'/g, "\\'");
                const safeDocType = String(doc.docType).replace(/'/g, "\\'");
                const safeFullDocType = String(doc.fullDocType).replace(/'/g, "\\'");
                
                return `
                    <div style="display: flex; flex-direction: row; align-items: center; justify-content: space-between; padding: 10px 12px; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; gap: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.03); flex-wrap: wrap;">
                        <div style="display: flex; flex-direction: column; gap: 2px; flex: 1 1 130px; min-width: 0;">
                            <div style="font-weight: 700; color: #1e293b; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: flex; align-items: center; gap: 6px;">
                                <i class="fa-solid fa-file-contract" style="color: #3b82f6; flex-shrink: 0;"></i>
                                <span>เอกสาร ${doc.docType} (${doc.countStr})</span>
                            </div>
                            <div style="font-size: 11.5px; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                                <i class="fa-regular fa-calendar-check" style="color: #10b981;"></i> วันที่ออก: ${docDateText}
                            </div>
                        </div>
                        <button class="btn btn-outline" onclick="closeExemptionDetailModal(); openPreviewDirectly('${safeStudentId}', '${safeFullName}', '${safeGradeRoom}', '${safeDocType}', '${safeFullDocType}');" style="height: 34px; padding: 0 10px; border-radius: 8px; font-size: 12px; font-weight: 600; flex: 0 0 auto; color: #2563eb; border-color: #bfdbfe; background: #eff6ff; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; white-space: nowrap;">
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
                        <h4 style="margin: 0; font-size: 15px; font-weight: 700; color: #065f46;">${gradeRoom} ${fullName}</h4>
                        <span style="font-size: 11px; color: #047857;">รหัสนักเรียน: ${studentId}</span>
                    </div>
                </div>
                
                <div style="background: rgba(255, 255, 255, 0.75); border-radius: 8px; padding: 10px; margin-top: 8px; font-size: 12px; display: flex; flex-direction: column; gap: 4px; color: #064e3b;">
                    <div><strong>ประเภทการผ่อนผัน:</strong> ผ่อนผัน${ex.type || 'ทั้งหมด'}</div>
                    <div><strong>เหตุผลการผ่อนผัน:</strong> ${ex.reason || 'ผ่านการอนุมัติผ่อนผันการติดตามเรียบร้อยแล้ว'}</div>
                    ${dateDisplay ? `<div><strong>วันที่บันทึกผ่อนผัน:</strong> ${dateDisplay}</div>` : ''}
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
    document.getElementById("modal-exemption-detail").classList.remove("active");
};

// ==================== AT-RISK REPORT SYSTEM (รายงานคนมาสายและคนขาดเรียน) ====================

function getLocalTodayIso() {
    if (typeof window.getLocalDateString === 'function') return window.getLocalDateString();
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Helper: ประเมินสถานะกลุ่มเสี่ยงและการผ่อนผันของนักเรียนแต่ละคนตามประเภทรายงาน ('absent' | 'late' | 'both')
function evaluateStudentReportEligibility(studentId, stat, reportType, statusFilter) {
    const isAbsentRisk = (stat.absent >= 3);
    const isLateRisk = (stat.late >= 3);
    const isExAbsent = isStudentExemptedForTab(studentId, 'absent');
    const isExLate = isStudentExemptedForTab(studentId, 'late');

    let meetsCriteria = false;
    let isExemptedForReport = false;

    if (reportType === 'absent') {
        meetsCriteria = isAbsentRisk;
        isExemptedForReport = isExAbsent;
    } else if (reportType === 'late') {
        meetsCriteria = isLateRisk;
        isExemptedForReport = isExLate;
    } else {
        // โหมด 'both' (รวมขาด+สาย)
        meetsCriteria = isAbsentRisk || isLateRisk;
        // ค้างติดตามเมื่อมีอย่างน้อย 1 หมวดที่ถึงเกณฑ์และยังไม่ได้รับการผ่อนผันในหมวดนั้น
        const hasActiveRisk = (isAbsentRisk && !isExAbsent) || (isLateRisk && !isExLate);
        isExemptedForReport = meetsCriteria && !hasActiveRisk;
    }

    if (!meetsCriteria) return { include: false, isExempted: false };
    if (statusFilter === 'active' && isExemptedForReport) return { include: false, isExempted: true };
    if (statusFilter === 'exempted' && !isExemptedForReport) return { include: false, isExempted: false };

    return { include: true, isExempted: isExemptedForReport };
}

// Helper: ดึงสถานะเอกสาร ป.ค.8 หรือ ป.ค.9 สูงสุดของนักเรียน (ครั้งที่ 3 -> 2 -> 1)
function getStudentHighestNoticeInfo(studentId, docPrefix) {
    let highestNotice = 0;
    let isParentSigned = false;
    let isTeacherSigned = false;

    for (let n = 3; n >= 1; n--) {
        const k = `${studentId}|${docPrefix}|ครั้งที่${n}`;
        const item = (atRiskTeachersCache && atRiskTeachersCache[k]) ? atRiskTeachersCache[k] : null;
        if (item) {
            if (item.parentSign || item.signatureBase64) {
                highestNotice = n;
                isParentSigned = true;
                break;
            } else if (item.hr || item.sa || item.hrSign || item.saSign) {
                highestNotice = n;
                isTeacherSigned = true;
                break;
            }
        }
    }
    return { docPrefix, highestNotice, isParentSigned, isTeacherSigned };
}

window.openAtRiskReportModal = function() {
    populateReportModalRooms();
    
    const roomFilterSelect = document.getElementById('at-risk-room-filter');
    const filterSelect = document.getElementById('at-risk-filter');
    const modalRoom = document.getElementById('report-modal-room-filter');
    const modalStatus = document.getElementById('report-modal-status-filter');
    const modalDate = document.getElementById('report-modal-date');
    
    if (modalRoom && roomFilterSelect) modalRoom.value = roomFilterSelect.value || 'ALL';
    if (modalStatus && filterSelect) modalStatus.value = filterSelect.value || 'active';
    if (modalDate) {
        modalDate.value = getLocalTodayIso();
    }
    
    let defaultType = currentAtRiskTab === 'late' ? 'late' : 'absent';
    highlightReportTypeCard(defaultType);
    updateReportModalCounts();
    
    const modal = document.getElementById('modal-at-risk-report-select');
    if (modal) modal.classList.add('active');
};

window.closeAtRiskReportModal = function() {
    const modal = document.getElementById('modal-at-risk-report-select');
    if (modal) modal.classList.remove('active');
};

window.populateReportModalRooms = function() {
    const modalRoom = document.getElementById('report-modal-room-filter');
    if (!modalRoom) return;
    
    const currentVal = modalRoom.value;
    modalRoom.innerHTML = '<option value="ALL">ทุกห้อง</option>';
    
    const allRooms = [...new Set(students.map(s => `${s.grade}/${s.room}`))].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
    allRooms.forEach(room => {
        const opt = document.createElement('option');
        opt.value = room;
        opt.text = 'ชั้น ' + room;
        modalRoom.appendChild(opt);
    });
    
    if (currentVal && Array.from(modalRoom.options).some(o => o.value === currentVal)) {
        modalRoom.value = currentVal;
    }
};

window.highlightReportTypeCard = function(type) {
    const cardAbsent = document.getElementById('label-report-absent');
    const cardLate = document.getElementById('label-report-late');
    const cardBoth = document.getElementById('label-report-both');
    
    if (cardAbsent) {
        cardAbsent.style.border = type === 'absent' ? '2px solid #ef4444' : '2px solid #e2e8f0';
        cardAbsent.style.background = type === 'absent' ? '#fef2f2' : '#ffffff';
    }
    if (cardLate) {
        cardLate.style.border = type === 'late' ? '2px solid #f59e0b' : '2px solid #e2e8f0';
        cardLate.style.background = type === 'late' ? '#fefce8' : '#ffffff';
    }
    if (cardBoth) {
        cardBoth.style.border = type === 'both' ? '2px solid #4f46e5' : '2px solid #e2e8f0';
        cardBoth.style.background = type === 'both' ? '#eef2ff' : '#ffffff';
    }
    
    const radio = document.querySelector(`input[name="report_type_radio"][value="${type}"]`);
    if (radio) radio.checked = true;
};

window.updateReportModalCounts = function() {
    const statsMap = (allStatsData && allStatsData.studentStatsMap) ? allStatsData.studentStatsMap : {};
    const modalRoom = document.getElementById('report-modal-room-filter');
    const modalStatus = document.getElementById('report-modal-status-filter');
    
    const roomVal = (modalRoom && modalRoom.value) ? modalRoom.value : 'ALL';
    const statusVal = (modalStatus && modalStatus.value) ? modalStatus.value : 'all';
    
    const roomStudents = (roomVal === 'ALL')
        ? students
        : students.filter(s => `${s.grade}/${s.room}` === roomVal);
        
    let countAbsent = 0;
    let countLate = 0;
    let countBoth = 0;
    
    roomStudents.forEach(s => {
        const stat = statsMap[s.studentId] || { absent: 0, late: 0 };
        if (evaluateStudentReportEligibility(s.studentId, stat, 'absent', statusVal).include) countAbsent++;
        if (evaluateStudentReportEligibility(s.studentId, stat, 'late', statusVal).include) countLate++;
        if (evaluateStudentReportEligibility(s.studentId, stat, 'both', statusVal).include) countBoth++;
    });
    
    const badgeAbsent = document.getElementById('report-count-absent');
    const badgeLate = document.getElementById('report-count-late');
    const badgeBoth = document.getElementById('report-count-both');
    
    if (badgeAbsent) badgeAbsent.innerText = `${countAbsent} คน`;
    if (badgeLate) badgeLate.innerText = `${countLate} คน`;
    if (badgeBoth) badgeBoth.innerText = `${countBoth} คน`;
};

window.generateAndPreviewAtRiskReportFromModal = function() {
    const selectedRadio = document.querySelector('input[name="report_type_radio"]:checked');
    const reportType = selectedRadio ? selectedRadio.value : 'absent';
    
    const modalRoom = document.getElementById('report-modal-room-filter');
    const modalStatus = document.getElementById('report-modal-status-filter');
    const modalDate = document.getElementById('report-modal-date');
    
    const roomVal = (modalRoom && modalRoom.value) ? modalRoom.value : 'ALL';
    const statusVal = (modalStatus && modalStatus.value) ? modalStatus.value : 'all';
    const dateVal = (modalDate && modalDate.value) ? modalDate.value : '';
    
    closeAtRiskReportModal();
    renderAtRiskReport(reportType, roomVal, statusVal, dateVal);
};

window.switchPreviewReportType = function(newType) {
    currentReportConfig.reportType = newType;
    renderAtRiskReport(
        currentReportConfig.reportType,
        currentReportConfig.room,
        currentReportConfig.status,
        currentReportConfig.docDate
    );
};

window.renderAtRiskReport = function(reportType = 'absent', roomFilter = 'ALL', statusFilter = 'all', docDate = '') {
    currentPreviewMode = 'report';
    currentReportConfig = {
        reportType: reportType,
        room: roomFilter,
        status: statusFilter,
        docDate: docDate
    };
    
    // UI elements in modal
    const reportTabs = document.getElementById('preview-report-tabs');
    const excelBtn = document.getElementById('btn-export-excel-preview');
    const btnOpenSig = document.getElementById('btn-open-signature');
    const btnSaveSig = document.getElementById('btn-save-signature');
    
    if (reportTabs) reportTabs.style.display = 'flex';
    if (excelBtn) excelBtn.style.display = 'inline-flex';
    if (btnOpenSig) btnOpenSig.style.display = 'none';
    if (btnSaveSig) btnSaveSig.style.display = 'none';
    
    // Update active tab buttons in preview
    const tabAbsent = document.getElementById('btn-preview-tab-absent');
    const tabLate = document.getElementById('btn-preview-tab-late');
    const tabBoth = document.getElementById('btn-preview-tab-both');
    
    const setBtnActive = (btn, isActive, color, border) => {
        if (!btn) return;
        if (isActive) {
            btn.style.background = '#ffffff';
            btn.style.color = color;
            btn.style.border = `1.5px solid ${border}`;
            btn.style.boxShadow = `0 2px 4px rgba(0,0,0,0.1)`;
        } else {
            btn.style.background = '#f1f5f9';
            btn.style.color = '#64748b';
            btn.style.border = '1px solid #cbd5e1';
            btn.style.boxShadow = 'none';
        }
    };
    
    setBtnActive(tabAbsent, reportType === 'absent', '#b91c1c', '#ef4444');
    setBtnActive(tabLate, reportType === 'late', '#b45309', '#f59e0b');
    setBtnActive(tabBoth, reportType === 'both', '#4338ca', '#6366f1');
    
    // Filter students
    const statsMap = (allStatsData && allStatsData.studentStatsMap) ? allStatsData.studentStatsMap : {};
    const roomStudents = (roomFilter === 'ALL')
        ? students
        : students.filter(s => `${s.grade}/${s.room}` === roomFilter);
        
    const filteredList = [];
    roomStudents.forEach(s => {
        const stat = statsMap[s.studentId] || { absent: 0, late: 0, absentDates: [], lateDates: [] };
        const elig = evaluateStudentReportEligibility(s.studentId, stat, reportType, statusFilter);
        if (!elig.include) return;
        
        filteredList.push({
            studentId: s.studentId,
            fullName: s.fullName,
            grade: s.grade,
            room: s.room,
            no: s.no,
            absent: stat.absent,
            late: stat.late,
            absentDates: stat.absentDates || [],
            lateDates: stat.lateDates || [],
            isExempted: elig.isExempted,
            exemptionObj: (exemptionsCache && exemptionsCache[s.studentId]) ? exemptionsCache[s.studentId] : null
        });
    });
    
    // Sort
    filteredList.sort((a, b) => {
        const roomA = `${a.grade}/${a.room}`;
        const roomB = `${b.grade}/${b.room}`;
        if (roomA !== roomB) return roomA.localeCompare(roomB, 'th', { numeric: true });
        const noA = Number(a.no) || 0;
        const noB = Number(b.no) || 0;
        if (noA !== noB) return noA - noB;
        return a.studentId.localeCompare(b.studentId);
    });
    
    // Format dates & headers
    const thaiDateText = formatThaiDateString(docDate) || formatThaiDateString(getLocalTodayIso());
    const termText = (typeof GLOBAL_CONFIG !== 'undefined' && GLOBAL_CONFIG.semester) ? GLOBAL_CONFIG.semester : 'ภาคเรียนที่ 1';
    const yearText = (typeof GLOBAL_CONFIG !== 'undefined' && GLOBAL_CONFIG.academicYear) ? GLOBAL_CONFIG.academicYear : 'ปีการศึกษา 2569';
    const schoolNameText = (typeof GLOBAL_CONFIG !== 'undefined' && GLOBAL_CONFIG.schoolName) ? GLOBAL_CONFIG.schoolName : 'โรงเรียนซับบอนวิทยาคม';
    
    let reportTitle = '';
    let reportDocCode = '';
    if (reportType === 'absent') {
        reportTitle = 'แบบรายงานสรุปรายชื่อนักเรียนที่มีสถิติขาดเรียน (ป.ค. 9)';
        reportDocCode = 'ป.ค. 9 (สรุป)';
    } else if (reportType === 'late') {
        reportTitle = 'แบบรายงานสรุปรายชื่อนักเรียนที่มีสถิติมาเรียนสาย (ป.ค. 8)';
        reportDocCode = 'ป.ค. 8 (สรุป)';
    } else {
        reportTitle = 'แบบรายงานสรุปรายชื่อนักเรียนกลุ่มเสี่ยง (ขาดเรียนและมาสาย)';
        reportDocCode = 'ป.ค. 8 / ป.ค. 9';
    }
    
    const roomTitleText = (roomFilter === 'ALL') ? 'ทุกระดับชั้น' : `ชั้น ${roomFilter}`;
    const statusTitleText = (statusFilter === 'active') ? 'ค้างติดตาม' : ((statusFilter === 'exempted') ? 'ผ่อนผัน' : 'ทั้งหมด');
    
    // Update preview title
    const previewModalTitle = document.getElementById('preview-modal-title');
    if (previewModalTitle) previewModalTitle.innerText = reportTitle;
    
    // Helper สร้าง Badge แสดงสถานะเอกสารของแต่ละหมวด
    const renderNoticeBadgeHtml = (info) => {
        if (info.highestNotice > 0 && info.isParentSigned) {
            return `<span style="display: inline-block; padding: 2px 8px; border-radius: 10px; background: #e0f2fe; color: #0369a1; font-size: 11px; font-weight: 700; margin: 1px;">${info.docPrefix} (${info.highestNotice}) ผปค.ลงนามแล้ว</span>`;
        } else if (info.highestNotice > 0 && info.isTeacherSigned) {
            return `<span style="display: inline-block; padding: 2px 8px; border-radius: 10px; background: #dcfce7; color: #15803d; font-size: 11px; font-weight: 700; margin: 1px;">${info.docPrefix} (${info.highestNotice}) ออกเอกสารแล้ว</span>`;
        }
        return `<span style="display: inline-block; padding: 2px 8px; border-radius: 10px; background: #fee2e2; color: #b91c1c; font-size: 11px; font-weight: 700; margin: 1px;">${info.docPrefix} ค้างติดตาม</span>`;
    };

    // Build table rows
    let tableRowsHtml = '';
    let totalAbsentCount = 0;
    let totalLateCount = 0;
    
    if (filteredList.length === 0) {
        tableRowsHtml = `
            <tr>
                <td colspan="8" style="border: 1px solid #334155; padding: 25px; text-align: center; color: #64748b; font-weight: 600;">
                    <i class="fa-solid fa-circle-check" style="color: #10b981; font-size: 20px; display: block; margin-bottom: 6px;"></i>
                    ไม่พบรายชื่อนักเรียนกลุ่มเสี่ยงตามเงื่อนไขที่เลือก
                </td>
            </tr>
        `;
    } else {
        filteredList.forEach((st, idx) => {
            totalAbsentCount += st.absent;
            totalLateCount += st.late;
            
            // Format Dates
            let datesDisplay = '';
            let statsCountDisplay = '';
            
            if (reportType === 'absent') {
                statsCountDisplay = `<strong style="color: #b91c1c; font-size: 13.5px;">${st.absent}</strong> ครั้ง`;
                const formattedDates = (st.absentDates || []).map(d => formatThaiShortDate(d));
                datesDisplay = formattedDates.length > 0 ? formattedDates.join(', ') : '-';
            } else if (reportType === 'late') {
                statsCountDisplay = `<strong style="color: #b45309; font-size: 13.5px;">${st.late}</strong> ครั้ง`;
                const formattedDates = (st.lateDates || []).map(d => formatThaiShortDate(d));
                datesDisplay = formattedDates.length > 0 ? formattedDates.join(', ') : '-';
            } else {
                statsCountDisplay = `
                    <div style="font-size: 12px; line-height: 1.3;">
                        <span style="color: #b91c1c; font-weight: 700;">ขาด: ${st.absent}</span> | 
                        <span style="color: #b45309; font-weight: 700;">สาย: ${st.late}</span>
                    </div>
                `;
                const absDates = (st.absentDates || []).map(d => formatThaiShortDate(d)).join(', ');
                const ltDates = (st.lateDates || []).map(d => formatThaiShortDate(d)).join(', ');
                datesDisplay = `
                    <div style="font-size: 11px; line-height: 1.3;">
                        ${absDates ? `<div><strong>ขาด:</strong> ${absDates}</div>` : ''}
                        ${ltDates ? `<div><strong>สาย:</strong> ${ltDates}</div>` : ''}
                    </div>
                `;
            }
            
            // Follow-up status text
            let followUpStatusHtml = '';
            if (st.isExempted && st.exemptionObj) {
                followUpStatusHtml = `
                    <div style="color: #047857; font-weight: 700; font-size: 12px;">
                        <i class="fa-solid fa-user-shield"></i> ผ่อนผัน
                    </div>
                    <div style="font-size: 10.5px; color: #065f46; max-width: 130px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${st.exemptionObj.reason || ''}">
                        ${st.exemptionObj.reason || 'อนุมัติผ่อนผัน'}
                    </div>
                `;
            } else if (reportType === 'both') {
                const badges = [];
                if (st.absent >= 3) {
                    if (isStudentExemptedForTab(st.studentId, 'absent')) {
                        badges.push(`<span style="display: inline-block; padding: 2px 8px; border-radius: 10px; background: #d1fae5; color: #047857; font-size: 11px; font-weight: 700; margin: 1px;">ป.ค.9 ผ่อนผัน</span>`);
                    } else {
                        badges.push(renderNoticeBadgeHtml(getStudentHighestNoticeInfo(st.studentId, 'ป.ค.9')));
                    }
                }
                if (st.late >= 3) {
                    if (isStudentExemptedForTab(st.studentId, 'late')) {
                        badges.push(`<span style="display: inline-block; padding: 2px 8px; border-radius: 10px; background: #d1fae5; color: #047857; font-size: 11px; font-weight: 700; margin: 1px;">ป.ค.8 ผ่อนผัน</span>`);
                    } else {
                        badges.push(renderNoticeBadgeHtml(getStudentHighestNoticeInfo(st.studentId, 'ป.ค.8')));
                    }
                }
                followUpStatusHtml = badges.join('<br>');
            } else {
                const docPrefix = reportType === 'late' ? 'ป.ค.8' : 'ป.ค.9';
                const info = getStudentHighestNoticeInfo(st.studentId, docPrefix);
                if (info.highestNotice > 0) {
                    followUpStatusHtml = renderNoticeBadgeHtml(info);
                } else {
                    followUpStatusHtml = `<span style="display: inline-block; padding: 2px 8px; border-radius: 10px; background: #fee2e2; color: #b91c1c; font-size: 11.5px; font-weight: 700;">ค้างติดตาม</span>`;
                }
            }
            
            tableRowsHtml += `
                <tr style="height: 28px; font-size: 12.5px;">
                    <td style="border: 0.6px solid #334155; text-align: center; vertical-align: middle;">${idx + 1}</td>
                    <td style="border: 0.6px solid #334155; text-align: center; vertical-align: middle; white-space: nowrap;">${st.grade}/${st.room}</td>
                    <td style="border: 0.6px solid #334155; text-align: center; vertical-align: middle;">${st.no || '-'}</td>
                    <td style="border: 0.6px solid #334155; text-align: center; vertical-align: middle; white-space: nowrap;">${st.studentId}</td>
                    <td style="border: 0.6px solid #334155; text-align: left; padding: 3px 6px; vertical-align: middle; white-space: nowrap;">${st.fullName}</td>
                    <td style="border: 0.6px solid #334155; text-align: center; vertical-align: middle;">${statsCountDisplay}</td>
                    <td style="border: 0.6px solid #334155; text-align: left; padding: 3px 6px; vertical-align: middle; font-size: 11.5px;">${datesDisplay}</td>
                    <td style="border: 0.6px solid #334155; text-align: center; vertical-align: middle; padding: 2px 4px;">${followUpStatusHtml}</td>
                </tr>
            `;
        });
    }
    
    // Logo HTML
    const logoSrc = (typeof SCHOOL_LOGO_BASE64 !== 'undefined') ? SCHOOL_LOGO_BASE64 : 'logo.png';
    
    const reportHtml = `
        <div style="font-family: 'Sarabun', sans-serif; color: #000; line-height: 1.4;">
            <!-- ส่วนหัวรายงานทางการ -->
            <div style="text-align: center; position: relative; margin-bottom: 12px;">
                <div style="text-align: right; font-weight: bold; font-size: 13px; color: #334155; margin-bottom: 4px;">
                    ${reportDocCode}
                </div>
                <div style="margin-bottom: 6px;">
                    <img src="${logoSrc}" style="height: 72px; width: auto; object-fit: contain;" alt="โลโก้โรงเรียน">
                </div>
                <h2 style="margin: 0; font-size: 17px; font-weight: 800; color: #000;">${reportTitle}</h2>
                <div style="font-size: 14px; font-weight: 700; color: #1e293b; margin-top: 2px;">
                    ${schoolNameText} อำเภอบึงสามพัน จังหวัดเพชรบูรณ์
                </div>
                <div style="font-size: 12.5px; color: #334155; margin-top: 1px;">
                    สำนักงานเขตพื้นที่การศึกษามัธยมศึกษาเพชรบูรณ์ | ${termText} ${yearText}
                </div>
                
                <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1.5px solid #000; padding: 8px 4px 6px 4px; margin-top: 8px; font-size: 12.5px; font-weight: 600;">
                    <div>ระดับชั้น: <span style="font-weight: 800; text-decoration: underline;">${roomTitleText}</span> (สถานะ: ${statusTitleText})</div>
                    <div>ข้อมูล ณ วันที่: <span style="font-weight: 800; text-decoration: underline;">${thaiDateText}</span></div>
                </div>
            </div>
            
            <!-- ตารางรายชื่อนักเรียน -->
            <table style="width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 12px;">
                <thead>
                    <tr style="background-color: #f1f5f9; height: 32px; font-weight: 800; text-align: center;">
                        <th style="border: 0.8px solid #000; width: 36px; padding: 4px;">ลำดับ</th>
                        <th style="border: 0.8px solid #000; width: 50px; padding: 4px;">ห้อง</th>
                        <th style="border: 0.8px solid #000; width: 38px; padding: 4px;">เลขที่</th>
                        <th style="border: 0.8px solid #000; width: 62px; padding: 4px;">รหัส นร.</th>
                        <th style="border: 0.8px solid #000; padding: 4px 6px; text-align: left;">ชื่อ - สกุล</th>
                        <th style="border: 0.8px solid #000; width: 68px; padding: 4px;">สถิติ</th>
                        <th style="border: 0.8px solid #000; padding: 4px 6px; text-align: left;">วันที่บันทึก</th>
                        <th style="border: 0.8px solid #000; width: 135px; padding: 4px;">สถานะการติดตาม</th>
                    </tr>
                </thead>
                <tbody>
                    ${tableRowsHtml}
                </tbody>
            </table>
            
            <!-- สรุปผลท้ายตาราง -->
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 4px; border-bottom: 1px dashed #64748b; font-size: 13px; font-weight: 700; margin-top: 4px;">
                <div>
                    รวมนักเรียนกลุ่มเสี่ยงทั้งสิ้น: <span style="color: #4f46e5; font-size: 14px;">${filteredList.length}</span> คน
                </div>
                <div>
                    ${reportType === 'absent' ? `รวมขาดเรียน: <span style="color: #b91c1c;">${totalAbsentCount}</span> ครั้ง` : ''}
                    ${reportType === 'late' ? `รวมมาสาย: <span style="color: #b45309;">${totalLateCount}</span> ครั้ง` : ''}
                    ${reportType === 'both' ? `รวมขาด: <span style="color: #b91c1c;">${totalAbsentCount}</span> ครั้ง | รวมสาย: <span style="color: #b45309;">${totalLateCount}</span> ครั้ง` : ''}
                </div>
            </div>
            
            <!-- กล่องลงชื่อท้ายรายงานทางการ 3 ตำแหน่ง -->
            <table style="width: 100%; margin-top: 32px; border: none; font-size: 13px; page-break-inside: avoid;">
                <tr style="border: none;">
                    <td style="width: 50%; text-align: center; vertical-align: top; border: none; padding: 0;">
                        ลงชื่อ ..............................................................<br>
                        <div style="margin-top: 4px;">(..............................................................)</div>
                        <div style="font-size: 12px; color: #475569; margin-top: 2px;">ครูที่ปรึกษา / ผู้จัดทำรายงาน</div>
                    </td>
                    <td style="width: 50%; text-align: center; vertical-align: top; border: none; padding: 0;">
                        ลงชื่อ ..............................................................<br>
                        <div style="margin-top: 4px;">(..............................................................)</div>
                        <div style="font-size: 12px; color: #475569; margin-top: 2px;">หัวหน้างานกิจการนักเรียน</div>
                    </td>
                </tr>
                <tr style="border: none;">
                    <td colspan="2" style="text-align: center; padding-top: 30px; border: none;">
                        ลงชื่อ ..............................................................<br>
                        <div style="margin-top: 4px;">(..............................................................)</div>
                        <div style="font-size: 12.5px; font-weight: 600; margin-top: 2px;">ผู้อำนวยการโรงเรียนซับบอนวิทยาคม</div>
                    </td>
                </tr>
            </table>
        </div>
    `;
    
    const printArea = document.getElementById('document-print-area');
    if (printArea) {
        printArea.style.padding = '1cm 1.5cm 1cm 1.5cm';
        printArea.innerHTML = reportHtml;
    }
    
    document.getElementById('modal-document-preview').classList.add('active');
    autoFitDocumentPreviewToScreen();
};

window.exportCurrentReportToExcel = function() {
    exportAtRiskReportToExcel(
        currentReportConfig.reportType,
        currentReportConfig.room,
        currentReportConfig.status,
        currentReportConfig.docDate
    );
};

window.triggerReportExcelExportFromModal = function() {
    const selectedRadio = document.querySelector('input[name="report_type_radio"]:checked');
    const reportType = selectedRadio ? selectedRadio.value : 'absent';
    
    const modalRoom = document.getElementById('report-modal-room-filter');
    const modalStatus = document.getElementById('report-modal-status-filter');
    const modalDate = document.getElementById('report-modal-date');
    
    const roomVal = (modalRoom && modalRoom.value) ? modalRoom.value : 'ALL';
    const statusVal = (modalStatus && modalStatus.value) ? modalStatus.value : 'all';
    const dateVal = (modalDate && modalDate.value) ? modalDate.value : '';
    
    closeAtRiskReportModal();
    exportAtRiskReportToExcel(reportType, roomVal, statusVal, dateVal);
};

window.exportAtRiskReportToExcel = function(reportType = 'absent', roomFilter = 'ALL', statusFilter = 'all', docDate = '') {
    const statsMap = (allStatsData && allStatsData.studentStatsMap) ? allStatsData.studentStatsMap : {};
    const roomStudents = (roomFilter === 'ALL')
        ? students
        : students.filter(s => `${s.grade}/${s.room}` === roomFilter);
        
    const filteredList = [];
    roomStudents.forEach(s => {
        const stat = statsMap[s.studentId] || { absent: 0, late: 0, absentDates: [], lateDates: [] };
        const elig = evaluateStudentReportEligibility(s.studentId, stat, reportType, statusFilter);
        if (!elig.include) return;
        
        filteredList.push({
            studentId: s.studentId,
            fullName: s.fullName,
            grade: s.grade,
            room: s.room,
            no: s.no,
            absent: stat.absent,
            late: stat.late,
            absentDates: stat.absentDates || [],
            lateDates: stat.lateDates || [],
            isExempted: elig.isExempted,
            exemptionObj: (exemptionsCache && exemptionsCache[s.studentId]) ? exemptionsCache[s.studentId] : null
        });
    });
    
    filteredList.sort((a, b) => {
        const roomA = `${a.grade}/${a.room}`;
        const roomB = `${b.grade}/${b.room}`;
        if (roomA !== roomB) return roomA.localeCompare(roomB, 'th', { numeric: true });
        const noA = Number(a.no) || 0;
        const noB = Number(b.no) || 0;
        if (noA !== noB) return noA - noB;
        return a.studentId.localeCompare(b.studentId);
    });
    
    const typeLabel = reportType === 'absent' ? 'ขาดเรียน_ปค9' : (reportType === 'late' ? 'มาสาย_ปค8' : 'กลุ่มเสี่ยง_รวม');
    const roomLabel = roomFilter === 'ALL' ? 'ทุกห้อง' : roomFilter.replace('/', '-');
    const thaiDateText = formatThaiDateString(docDate) || formatThaiDateString(getLocalTodayIso());
    
    const formatCsvNoticeInfo = (info) => {
        if (info.highestNotice > 0 && info.isParentSigned) return `${info.docPrefix} (${info.highestNotice}) ผปค.ลงนามแล้ว`;
        if (info.highestNotice > 0 && info.isTeacherSigned) return `${info.docPrefix} (${info.highestNotice}) ออกเอกสารแล้ว`;
        return `${info.docPrefix} ค้างติดตาม`;
    };

    const bom = "\uFEFF";
    let csv = bom;
    csv += `แบบรายงานสรุปรายชื่อนักเรียนกลุ่มเสี่ยง (${typeLabel}),โรงเรียนซับบอนวิทยาคม\n`;
    csv += `ระดับชั้น: ${roomFilter === 'ALL' ? 'ทุกระดับชั้น' : ('ชั้น ' + roomFilter)},สถานะ: ${statusFilter === 'active' ? 'ค้างติดตาม' : (statusFilter === 'exempted' ? 'ผ่อนผัน' : 'ทั้งหมด')},วันที่: ${thaiDateText}\n\n`;
    
    csv += "ลำดับ,ระดับชั้น,เลขที่,รหัสประจำตัว,ชื่อ - นามสกุล,สถิติขาดเรียน (ครั้ง),วันที่ขาดเรียน,สถิติมาสาย (ครั้ง),วันที่มาสาย,สถานะการติดตาม,หมายเหตุ\n";
    
    filteredList.forEach((st, idx) => {
        const absDates = (st.absentDates || []).map(d => formatThaiShortDate(d)).join('; ');
        const ltDates = (st.lateDates || []).map(d => formatThaiShortDate(d)).join('; ');
        
        let statusText = 'ค้างติดตาม';
        let remarkText = '';
        if (st.isExempted && st.exemptionObj) {
            statusText = 'ผ่อนผัน';
            remarkText = st.exemptionObj.reason || '';
        } else if (reportType === 'both') {
            const parts = [];
            if (st.absent >= 3) {
                parts.push(isStudentExemptedForTab(st.studentId, 'absent') ? 'ป.ค.9 ผ่อนผัน' : formatCsvNoticeInfo(getStudentHighestNoticeInfo(st.studentId, 'ป.ค.9')));
            }
            if (st.late >= 3) {
                parts.push(isStudentExemptedForTab(st.studentId, 'late') ? 'ป.ค.8 ผ่อนผัน' : formatCsvNoticeInfo(getStudentHighestNoticeInfo(st.studentId, 'ป.ค.8')));
            }
            statusText = parts.join(' / ') || 'ค้างติดตาม';
        } else {
            const docPrefix = reportType === 'late' ? 'ป.ค.8' : 'ป.ค.9';
            const info = getStudentHighestNoticeInfo(st.studentId, docPrefix);
            statusText = info.highestNotice > 0 ? formatCsvNoticeInfo(info) : 'ค้างติดตาม';
        }
        
        const cleanName = `"${st.fullName.replace(/"/g, '""')}"`;
        const cleanAbsDates = `"${absDates.replace(/"/g, '""')}"`;
        const cleanLtDates = `"${ltDates.replace(/"/g, '""')}"`;
        const cleanStatus = `"${statusText.replace(/"/g, '""')}"`;
        const cleanRemark = `"${remarkText.replace(/"/g, '""')}"`;
        
        csv += `${idx + 1},${st.grade}/${st.room},${st.no || ''},${st.studentId},${cleanName},${st.absent},${cleanAbsDates},${st.late},${cleanLtDates},${cleanStatus},${cleanRemark}\n`;
    });
    
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const fileName = `รายงานนักเรียน_${typeLabel}_${roomLabel}.csv`;
    
    if (navigator.msSaveBlob) {
        navigator.msSaveBlob(blob, fileName);
    } else {
        link.href = URL.createObjectURL(blob);
        link.setAttribute('download', fileName);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }
    
    showToast(`ส่งออกไฟล์ Excel (${fileName}) เรียบร้อยแล้ว ⚡`, "success");
};

// ==================== INITIALIZATION & EVENT LISTENERS ====================

document.addEventListener("DOMContentLoaded", () => {
    restoreUserSession();
    
    // Keypad PIN listeners
    document.querySelectorAll("#modal-pin .key-btn").forEach(btn => {
        btn.onclick = () => {
            const key = btn.getAttribute("data-key");
            handleKeypadPress(key);
        };
    });
    
    // Keyboard listener for PIN
    window.addEventListener("keydown", (e) => {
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

    // Close modal triggers
    document.querySelectorAll(".close-modal-trigger").forEach(btn => {
        btn.addEventListener("click", () => {
            const overlay = btn.closest(".modal-overlay");
            if (overlay) overlay.classList.remove("active");
        });
    });

    // Close modals on clicking overlay backdrop
    document.querySelectorAll(".modal-overlay").forEach(overlay => {
        overlay.addEventListener("click", (e) => {
            if (e.target === overlay) {
                overlay.classList.remove("active");
            }
        });
    });

    // Registration dropdown dynamic input
    const regSelect = document.getElementById("reg-teacher-select");
    if (regSelect) {
        regSelect.addEventListener("change", (e) => {
            const wrapper = document.getElementById("reg-new-teacher-wrapper");
            if (wrapper) {
                if (e.target.value === "NEW_TEACHER") wrapper.style.display = "block";
                else wrapper.style.display = "none";
            }
        });
    }

    // Submit registration button
    const btnSubmitReg = document.getElementById("btn-submit-registration");
    if (btnSubmitReg) {
        btnSubmitReg.addEventListener("click", submitTeacherRegistration);
    }

    // Window resize event for document scaling
    window.addEventListener("resize", () => {
        if (document.getElementById("modal-document-preview")?.classList.contains("active")) {
            autoFitDocumentPreviewToScreen();
        }
    });

    // Load initial data
    loadAtRiskData();
});

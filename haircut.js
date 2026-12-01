/**
 * haircut.js - ระบบตรวจระเบียบทรงผม (Haircut Check System)
 * โรงเรียนซับบอนวิทยาคม
 * 
 * 1:1 Standalone logic สำหรับ haircut.html
 * - Realtime sync กับฐานข้อมูล Supabase ตาราง public.hair
 * - สวิตช์เปิด-ปิด Zero Delay บันทึกทันที
 * - ตัวกรองชั้น, ห้อง, เพศ, สถานะ และค้นหารายชื่อ
 */

console.log("%c[HAIRCUT v2.5] โค้ดล่าสุดโหลดสำเร็จ (ไม่กรองวัน - รายชื่อค้างตลอดทุกวัน)", "background: #10b981; color: white; font-weight: bold; padding: 4px 8px; border-radius: 4px;");

// =========================================================================
// Global State สำหรับระบบตรวจทรงผม
// =========================================================================
window.haircutCurrentDate = (function() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();
window.haircutActiveGrade = "ALL";
window.haircutActiveRoom = "ALL";
window.haircutActiveGender = "ALL"; // ALL, MALE, FEMALE
window.haircutActiveStatus = "ALL"; // ALL, PASS, FAIL
window.haircutRecordsMap = {}; // { studentId: { status: 'PASS'|'FAIL', note: '' } }

// Global student cache
let _haircutStudentsCache = null;

// Helper: ดึง Supabase Client ที่พร้อมใช้งาน
function getHaircutSupabase() {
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

// Helper: ป้องกัน HTML Injection เมื่อนำไปแสดงใน innerHTML
function escapeHaircutHtml(text) {
    if (text === null || text === undefined) return "";
    return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// Helper: ดึงข้อมูลทั้งหมดจาก Supabase แบบ Pagination (.range) ป้องกันการตัดที่ 1,000 แถว
async function fetchAllHaircutRows(db, tableName, selectCols = '*', orderList = []) {
    if (!db) return { data: [], error: new Error("No database connection") };
    const pageSize = 1000;
    let allRows = [];
    let from = 0;
    let applyOrder = Array.isArray(orderList) && orderList.length > 0;

    while (true) {
        let q = db.from(tableName).select(selectCols).range(from, from + pageSize - 1);
        if (applyOrder) {
            orderList.forEach(o => {
                q = q.order(o.col, { ascending: o.ascending !== false });
            });
        }
        let { data, error } = await q;

        // Fallback หากบางคอลัมน์สำหรับ order ไม่มีใน schema
        if (error && applyOrder) {
            applyOrder = false;
            const retryRes = await db.from(tableName).select(selectCols).range(from, from + pageSize - 1);
            data = retryRes.data;
            error = retryRes.error;
        }

        if (error) {
            return { data: allRows, error };
        }
        if (Array.isArray(data) && data.length > 0) {
            allRows = allRows.concat(data);
        }
        if (!data || data.length < pageSize) {
            break;
        }
        from += pageSize;
    }

    return { data: allRows, error: null };
}

// Helper: ค้นหาข้อมูลบันทึกทรงผมอย่างแม่นยำ (ตัด whitespace และตรวจทั้ง string/number)
function getHaircutRecord(studentId) {
    if (!studentId || !window.haircutRecordsMap) return null;
    const sId = String(studentId).trim();
    if (window.haircutRecordsMap[sId]) return window.haircutRecordsMap[sId];
    const num = parseInt(sId, 10);
    if (!isNaN(num) && window.haircutRecordsMap[String(num)]) {
        return window.haircutRecordsMap[String(num)];
    }
    return null;
}

// Helper: ดึงรายชื่อนักเรียนอย่างปลอดภัยจาก master table std
async function getStudentsSafe() {
    if (_haircutStudentsCache && _haircutStudentsCache.length > 0) {
        return _haircutStudentsCache;
    }
    const db = getHaircutSupabase();
    if (db) {
        try {
            const { data, error } = await fetchAllHaircutRows(db, 'std', '*', [
                { col: 'grade', ascending: true },
                { col: 'room', ascending: true },
                { col: 'no', ascending: true }
            ]);
            if (error) throw error;
            if (data && data.length > 0) {
                // กรองเฉพาะนักเรียนสถานะปกติ (status !== 'ออก' และ no !== 99)
                const activeData = data.filter(r => {
                    const status = String(r.status || '').trim();
                    const noNum = parseInt(r.no, 10);
                    return status !== 'ออก' && noNum !== 99;
                });

                // จัดเรียง ม.1-6, ห้อง 1-n, เลขที่
                activeData.sort((a, b) => {
                    const gA = parseInt(String(a.grade).replace(/\D/g, ''), 10) || 0;
                    const gB = parseInt(String(b.grade).replace(/\D/g, ''), 10) || 0;
                    if (gA !== gB) return gA - gB;

                    const rA = parseInt(String(a.room).replace(/\D/g, ''), 10) || 0;
                    const rB = parseInt(String(b.room).replace(/\D/g, ''), 10) || 0;
                    if (rA !== rB) return rA - rB;

                    const nA = parseInt(a.no, 10) || 0;
                    const nB = parseInt(b.no, 10) || 0;
                    return nA - nB;
                });

                const mapped = activeData.map(r => {
                    let g = String(r.grade || '').trim();
                    let cleanGrade = g.startsWith('ม.') ? g : (g.startsWith('ม') ? `ม.${g.substring(1).trim()}` : (g ? `ม.${g}` : ''));
                    let roomStr = String(r.room || '').trim();
                    let realNo = r.no !== undefined && r.no !== null && r.no !== '' ? parseInt(r.no, 10) : '';
                    let prefix = String(r.prefix || '').trim();
                    let firstName = String(r.first_name || r.name || '').trim();
                    let lastName = String(r.last_name || r.surname || '').trim();
                    let fullName = r.full_name || `${prefix}${firstName}${lastName ? ' ' + lastName : ''}`.trim();

                    return {
                        studentId: String(r.student_id).trim(),
                        prefix: prefix,
                        name: firstName,
                        grade: cleanGrade,
                        room: roomStr,
                        no: realNo,
                        fullName: fullName,
                        gender: String(r.gender || '').trim()
                    };
                });

                _haircutStudentsCache = mapped;
                return mapped;
            }
        } catch (e) {
            console.warn("getStudentsSafe error:", e);
        }
    }
    return [];
}

// =========================================================================
// Realtime Subscription สำหรับ public.hair
// =========================================================================
window._isSavingHair = false;
window._hairSavingTimeout = null;
let _hairRealtimeChannel = null;

function setupHairRealtime() {
    const db = getHaircutSupabase();
    if (db && !_hairRealtimeChannel && db.channel) {
        try {
            _hairRealtimeChannel = db.channel('realtime-hair-sync')
                .on('postgres_changes', { event: '*', schema: 'public', table: 'hair' }, () => {
                    if (window._isSavingHair) {
                        console.log("[Haircut] ข้าม Realtime sync ชั่วคราวเนื่องจากกำลังบันทึกข้อมูลของตนเอง");
                        return;
                    }
                    loadHaircutData().then(() => renderHaircutList());
                })
                .subscribe();
        } catch (e) {
            console.warn("Realtime hair subscription warning:", e);
        }
    }
}

// Helper: แปลงวันที่ YYYY-MM-DD เป็นไทยแบบย่อ เช่น "25 ต.ค. 2569"
function formatThaiShortDate(dateStr) {
    if (!dateStr) return "";
    const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    const parts = String(dateStr).split('-');
    if (parts.length < 3) return String(dateStr);
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const d = parseInt(parts[2], 10);
    const thaiYear = y > 2400 ? y : y + 543;
    return `${d} ${months[m] || ''} ${thaiYear}`;
}

// โหลดข้อมูลสดจากฐานข้อมูล public.hair (ไม่ใช้แคช เพื่อให้ใช้หลายเครื่องพร้อมกันได้)
window.loadHaircutData = async function() {
    setupHairRealtime();

    try {
        if (typeof window.setLoader === 'function') window.setLoader(true);

        let data = null;
        const db = getHaircutSupabase();

        // 1. ดึงผ่าน Supabase JS Client แบบ Pagination (เรียง check_date ascending เพื่อให้วันที่ล่าสุดทับแถวเก่าเสมอ)
        if (db) {
            try {
                const res = await fetchAllHaircutRows(db, 'hair', '*', [{ col: 'check_date', ascending: true }]);
                if (!res.error && Array.isArray(res.data)) {
                    data = res.data;
                }
            } catch (e) {
                console.warn("[Haircut] db client query warning:", e);
            }
        }

        // 2. Fallback ดึงตรงผ่าน REST API แบบแบ่งหน้า (ป้องกันปัญหา SDK / ตัดที่ 1,000 แถว)
        if (data === null) {
            try {
                const url = (typeof GLOBAL_CONFIG !== "undefined" && GLOBAL_CONFIG.supabaseUrl) || "https://lkpgexffxxyczxfevqkc.supabase.co";
                const key = (typeof GLOBAL_CONFIG !== "undefined" && GLOBAL_CONFIG.supabaseKey) || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxrcGdleGZmeHh5Y3p4ZmV2cWtjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc0NzA4ODgsImV4cCI6MjEwMzA0Njg4OH0.nZe6-3Hzw2ogcM_akBIK_w-JC9okXvp0r7GSjVj5YSM";
                const pageSize = 1000;
                let restRows = [];
                let offset = 0;
                let restOk = false;

                while (true) {
                    const res = await fetch(`${url}/rest/v1/hair?select=*&order=check_date.asc&limit=${pageSize}&offset=${offset}`, {
                        headers: {
                            apikey: key,
                            Authorization: `Bearer ${key}`
                        }
                    });
                    if (!res.ok) break;
                    const json = await res.json();
                    if (!Array.isArray(json)) break;
                    restOk = true;
                    restRows = restRows.concat(json);
                    if (json.length < pageSize) break;
                    offset += pageSize;
                }

                if (restOk) {
                    data = restRows;
                }
            } catch (fe) {
                console.warn("[Haircut] REST fallback warning:", fe);
            }
        }

        if (data && Array.isArray(data)) {
            const freshMap = {};
            data.forEach(row => {
                const sId = String(row.student_id || '').trim();
                if (sId) {
                    freshMap[sId] = {
                        status: 'FAIL',
                        checkDate: row.check_date || window.haircutCurrentDate,
                        note: row.note || ''
                    };
                }
            });
            window.haircutRecordsMap = freshMap;
            console.log(`%c[Haircut] โหลดข้อมูลนักเรียนไม่ตัดผมจากฐานข้อมูล: ${data.length} รายการ (แมปได้ ${Object.keys(freshMap).length} คน)`, "color: #10b981; font-weight: bold;");
        } else {
            console.warn("[Haircut] ไม่สามารถดึงข้อมูลจากตาราง hair ได้");
            if (typeof window.showToast === 'function') {
                window.showToast("ไม่สามารถโหลดข้อมูลการตรวจทรงผมได้ กรุณาลองรีเฟรชหน้า", "error");
            }
        }
    } catch (err) {
        console.warn("Error loading hair table:", err);
    } finally {
        if (typeof window.setLoader === 'function') window.setLoader(false);
    }
};

// ฟังก์ชันอัปเดต UI เฉพาะการ์ดนักเรียนคนนั้นแบบทันที (Zero Delay 0ms ไม่ต้อง Render ใหม่ทั้งหมด)
function updateSingleHaircutCardUI(studentId, isFail, checkDate, options = {}) {
    const sId = String(studentId).trim();
    const safeId = escapeHaircutHtml(sId);
    const cardEl = document.getElementById(`hc-card-${sId}`);
    const badgeWrap = document.getElementById(`hc-badge-wrap-${sId}`);
    const inputEl = document.getElementById(`hc-input-${sId}`);
    const sliderEl = document.getElementById(`hc-slider-${sId}`);
    const knobEl = document.getElementById(`hc-knob-${sId}`);
    const dateEl = document.getElementById(`hc-date-${sId}`);

    if (cardEl) {
        cardEl.style.borderColor = isFail ? '#fed7aa' : '#f1f5f9';
    }

    if (badgeWrap) {
        badgeWrap.innerHTML = isFail ? `
            <span data-student-id="${safeId}" onclick="toggleHaircutDirect(this.dataset.studentId)" class="haircut-badge-btn" style="background: #fff7ed; border: 1px solid #fed7aa; color: #c2410c; border-radius: 20px; padding: 6px 12px; font-size: 12px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; -webkit-tap-highlight-color: transparent;">
                <i class="fa-solid fa-triangle-exclamation"></i> ยังไม่ตัด
            </span>
        ` : `
            <span data-student-id="${safeId}" onclick="toggleHaircutDirect(this.dataset.studentId)" class="haircut-badge-btn" style="background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; border-radius: 20px; padding: 6px 12px; font-size: 12px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; -webkit-tap-highlight-color: transparent;">
                <i class="fa-solid fa-circle-check"></i> เรียบร้อย
            </span>
        `;
    }

    if (dateEl) {
        if (isFail) {
            const rInfo = getHaircutRecord(sId);
            const d = checkDate || (rInfo && rInfo.checkDate) || window.haircutCurrentDate;
            dateEl.innerText = `(ตรวจเมื่อ ${formatThaiShortDate(d)})`;
            dateEl.style.display = 'inline';
        } else {
            dateEl.innerText = '';
            dateEl.style.display = 'none';
        }
    }

    if (inputEl) {
        inputEl.checked = isFail;
    }

    if (sliderEl) {
        sliderEl.style.backgroundColor = isFail ? '#22c55e' : '#cbd5e1';
    }

    if (knobEl) {
        knobEl.style.left = isFail ? '23px' : '3px';
    }

    if (!options.skipStats) {
        updateHaircutStatCountersOnly();
    }
}

async function updateHaircutStatCountersOnly() {
    const stdList = await getStudentsSafe();
    let totalAll = 0;
    let failCount = 0;

    stdList.forEach(s => {
        if (!isGradeMatch(s.grade, window.haircutActiveGrade)) return;
        if (!isRoomMatch(s.room, window.haircutActiveRoom)) return;
        totalAll++;
        const rInfo = getHaircutRecord(s.studentId);
        if (rInfo && rInfo.status === "FAIL") {
            failCount++;
        }
    });

    let passCount = Math.max(0, totalAll - failCount);
    const passPct = totalAll > 0 ? Math.round((passCount / totalAll) * 100) : 100;

    if (document.getElementById("haircut-stat-total-val")) document.getElementById("haircut-stat-total-val").innerText = `${totalAll}`;
    if (document.getElementById("haircut-stat-pass-val")) document.getElementById("haircut-stat-pass-val").innerText = `${passCount} (${passPct}%)`;
    if (document.getElementById("haircut-stat-fail-val")) document.getElementById("haircut-stat-fail-val").innerText = `${failCount}`;
}

// คิวลำดับการทำงานต่อรายนักเรียน ป้องกัน Race Condition เมื่อกดสลับสวิตช์เร็วๆ
const _hairSaveQueues = {};
const _hairSaveSeq = {};
let _activeHairSaveCount = 0;

function acquireHairSaveLock() {
    _activeHairSaveCount++;
    window._isSavingHair = true;
    if (window._hairSavingTimeout) {
        clearTimeout(window._hairSavingTimeout);
        window._hairSavingTimeout = null;
    }
}

function releaseHairSaveLock() {
    _activeHairSaveCount = Math.max(0, _activeHairSaveCount - 1);
    if (_activeHairSaveCount === 0) {
        if (window._hairSavingTimeout) clearTimeout(window._hairSavingTimeout);
        window._hairSavingTimeout = setTimeout(() => {
            if (_activeHairSaveCount === 0) {
                window._isSavingHair = false;
            }
        }, 1200);
    }
}

// สวิตช์: isChecked = true คือเปิด (ยังไม่ตัดผม) -> บันทึกลงฐานข้อมูล public.hair
// isChecked = false คือปิด (ตัดแล้ว/เรียบร้อย) -> ลบออกจากฐานข้อมูล public.hair
window.toggleHaircutSwitch = function(studentId, isChecked) {
    const sId = String(studentId || "").trim();
    if (!sId) return;
    const db = getHaircutSupabase();

    const prevRecord = getHaircutRecord(sId) ? { ...getHaircutRecord(sId) } : null;
    const seq = (_hairSaveSeq[sId] || 0) + 1;
    _hairSaveSeq[sId] = seq;
    const checkDate = window.haircutCurrentDate;

    // Optimistic UI update
    if (isChecked) {
        window.haircutRecordsMap[sId] = {
            status: "FAIL",
            checkDate: checkDate,
            note: ""
        };
        updateSingleHaircutCardUI(sId, true, checkDate, { skipStats: window.haircutActiveStatus !== "ALL" });
    } else {
        delete window.haircutRecordsMap[sId];
        updateSingleHaircutCardUI(sId, false, null, { skipStats: window.haircutActiveStatus !== "ALL" });
    }

    if (window.haircutActiveStatus !== "ALL") {
        renderHaircutList();
    }

    if (!db) return;

    acquireHairSaveLock();

    const prevQueue = _hairSaveQueues[sId] || Promise.resolve();
    const nextTask = prevQueue
        .catch(() => {})
        .then(async () => {
            if (isChecked) {
                const { error: delErr } = await db.from('hair').delete().eq('student_id', sId);
                if (delErr) throw delErr;

                let saveRes = await db.from('hair').upsert({
                    check_date: checkDate,
                    student_id: sId,
                    note: ''
                }, { onConflict: 'check_date,student_id' });

                if (saveRes.error) {
                    console.warn("Error saving hair table with note:", saveRes.error);
                    // Fallback เผื่อ schema ไม่มีคอลัมน์ note
                    saveRes = await db.from('hair').upsert({
                        check_date: checkDate,
                        student_id: sId
                    }, { onConflict: 'check_date,student_id' });
                    if (saveRes.error) throw saveRes.error;
                }
            } else {
                const { error: delErr } = await db.from('hair').delete().eq('student_id', sId);
                if (delErr) throw delErr;
            }
        })
        .catch(err => {
            console.error("Haircut save error:", err);
            // คืนสถานะ UI เฉพาะกรณีที่ยังไม่มีการกดสลับครั้งใหม่มาทับ
            if (_hairSaveSeq[sId] === seq) {
                if (prevRecord) {
                    window.haircutRecordsMap[sId] = prevRecord;
                    updateSingleHaircutCardUI(sId, true, prevRecord.checkDate, { skipStats: window.haircutActiveStatus !== "ALL" });
                } else {
                    delete window.haircutRecordsMap[sId];
                    updateSingleHaircutCardUI(sId, false, null, { skipStats: window.haircutActiveStatus !== "ALL" });
                }
                if (window.haircutActiveStatus !== "ALL") {
                    renderHaircutList();
                }
            }
            if (typeof window.showToast === 'function') {
                window.showToast("บันทึกไม่สำเร็จ: " + (err.message || String(err)), "error");
            }
        })
        .finally(() => {
            releaseHairSaveLock();
        });

    _hairSaveQueues[sId] = nextTask;
};

// กดที่ป้ายสถานะเพื่อสลับตรงๆ
window.toggleHaircutDirect = function(studentId) {
    const sId = String(studentId).trim();
    const rInfo = getHaircutRecord(sId);
    const currentIsFail = !!(rInfo && rInfo.status === "FAIL");
    // สลับ: ถ้าเปิดอยู่ (FAIL) ให้ปิด (false), ถ้าปิดอยู่ (PASS) ให้เปิด (true)
    window.toggleHaircutSwitch(sId, !currentIsFail);
};

function formatThaiLongDate(dateStr) {
    if (!dateStr) return "-";
    const days = ["วันอาทิตย์", "วันจันทร์", "วันอังคาร", "วันพุธ", "วันพฤหัสบดี", "วันศุกร์", "วันเสาร์"];
    const months = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
    const parts = dateStr.split('-');
    if (parts.length < 3) return dateStr;
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const d = parseInt(parts[2], 10);
    const dateObj = new Date(y, m, d);
    const dayName = days[dateObj.getDay()];
    const monthName = months[m];
    const thaiYear = y > 2400 ? y : y + 543;
    return `${dayName}ที่ ${d} ${monthName} ${thaiYear}`;
}

function updateHaircutDateDisplay() {
    const textEl = document.getElementById("haircut-date-text");
    if (textEl) {
        textEl.innerText = formatThaiLongDate(window.haircutCurrentDate);
    }
    const input = document.getElementById("haircut-date-input");
    if (input && window.flatpickr && !input._flatpickr) {
        flatpickr(input, {
            locale: "th",
            dateFormat: "Y-m-d",
            defaultDate: window.haircutCurrentDate,
            position: "auto center",
            disableMobile: true,
            onChange: function(dates, dateStr) {
                window.haircutCurrentDate = dateStr;
                if (textEl) {
                    textEl.innerText = formatThaiLongDate(dateStr);
                }
            }
        });
    }
}

window.openHaircutCalendar = function() {
    const input = document.getElementById("haircut-date-input");
    if (input && input._flatpickr) input._flatpickr.open();
};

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

async function populateHaircutRoomPills() {
    const container = document.getElementById("haircut-room-pills-container");
    if (!container) return;

    const stdList = await getStudentsSafe();
    const roomsSet = new Set();
    stdList.forEach(s => {
        if (isGradeMatch(s.grade, window.haircutActiveGrade)) {
            roomsSet.add(s.room);
        }
    });

    const sortedRooms = Array.from(roomsSet).sort((a, b) => Number(a) - Number(b));
    let html = `
        <button type="button" class="haircut-pill ${window.haircutActiveRoom === 'ALL' ? 'active' : ''}" onclick="setHaircutRoomFilter('ALL', this)">ทุกห้อง</button>
    `;
    sortedRooms.forEach(r => {
        const safeRoom = escapeHaircutHtml(r);
        html += `
            <button type="button" class="haircut-pill ${String(window.haircutActiveRoom) === String(r) ? 'active' : ''}" data-room="${safeRoom}" onclick="setHaircutRoomFilter(this.dataset.room, this)">ห้อง ${safeRoom}</button>
        `;
    });
    container.innerHTML = html;
}

window.setHaircutGradeFilter = function(grade, btnEl) {
    window.haircutActiveGrade = grade;
    document.querySelectorAll("#haircut-grade-pills .haircut-pill").forEach(p => p.classList.remove("active"));
    if (btnEl) btnEl.classList.add("active");
    window.haircutActiveRoom = "ALL";
    populateHaircutRoomPills();
    renderHaircutList();
};

window.setHaircutRoomFilter = function(room, btnEl) {
    window.haircutActiveRoom = room;
    document.querySelectorAll("#haircut-room-pills-container .haircut-pill").forEach(p => p.classList.remove("active"));
    if (btnEl) btnEl.classList.add("active");
    renderHaircutList();
};

window.setHaircutGenderFilter = function(gender, btnEl) {
    window.haircutActiveGender = gender;
    document.querySelectorAll("#haircut-gender-pills .haircut-pill").forEach(p => p.classList.remove("active"));
    if (btnEl) btnEl.classList.add("active");
    renderHaircutList();
};

window.setHaircutStatusFilter = function(status, btnEl) {
    window.haircutActiveStatus = status;
    document.querySelectorAll("#haircut-status-pills .haircut-pill").forEach(p => p.classList.remove("active"));
    if (btnEl) btnEl.classList.add("active");
    renderHaircutList();
};

// Helper: ตรวจสอบเพศนักเรียนจากคำนำหน้าและฟิลด์ gender (คืน true=ชาย, false=หญิง, null=ไม่ระบุ)
function isStudentMale(s) {
    const text = `${s.prefix || ''} ${s.fullName || ''} ${s.name || ''}`.trim();
    if (text.includes("ด.ช.") || text.includes("เด็กชาย") || text.includes("นาย")) return true;
    if (text.includes("ด.ญ.") || text.includes("เด็กหญิง") || text.includes("นางสาว") || text.includes("น.ส.") || text.includes("นาง")) return false;

    const g = String(s.gender || '').trim().toLowerCase();
    if (g === '1' || g === 'm' || g === 'male' || g === 'ชาย') return true;
    if (g === '2' || g === 'f' || g === 'female' || g === 'หญิง') return false;
    return null;
}

window.renderHaircutList = async function() {
    const container = document.getElementById("haircut-student-list");
    if (!container) return;

    const stdList = await getStudentsSafe();
    const searchTerm = (document.getElementById("haircut-search-input")?.value || "").trim().toLowerCase();

    const filtered = stdList.filter(s => {
        if (!isGradeMatch(s.grade, window.haircutActiveGrade)) return false;
        if (!isRoomMatch(s.room, window.haircutActiveRoom)) return false;
        
        // Gender filter
        if (window.haircutActiveGender !== "ALL") {
            const isMale = isStudentMale(s);
            if (window.haircutActiveGender === "MALE" && isMale !== true) return false;
            if (window.haircutActiveGender === "FEMALE" && isMale !== false) return false;
        }

        // Status filter (คนที่อยู่ใน haircutRecordsMap คือ FAIL คนที่ไม่อยู่คือ PASS)
        const recordInfo = getHaircutRecord(s.studentId);
        const isFail = !!(recordInfo && recordInfo.status === "FAIL");
        const currentStatus = isFail ? "FAIL" : "PASS";

        if (window.haircutActiveStatus === "PASS" && currentStatus !== "PASS") return false;
        if (window.haircutActiveStatus === "FAIL" && currentStatus !== "FAIL") return false;

        // Search
        if (searchTerm) {
            const matchName = (s.fullName || s.name || "").toLowerCase().includes(searchTerm);
            const matchId = String(s.studentId || "").toLowerCase().includes(searchTerm);
            if (!matchName && !matchId) return false;
        }
        return true;
    });

    let totalAll = stdList.filter(s => {
        if (!isGradeMatch(s.grade, window.haircutActiveGrade)) return false;
        if (!isRoomMatch(s.room, window.haircutActiveRoom)) return false;
        return true;
    }).length;

    let failCount = 0;
    stdList.forEach(s => {
        if (!isGradeMatch(s.grade, window.haircutActiveGrade)) return;
        if (!isRoomMatch(s.room, window.haircutActiveRoom)) return;
        const rInfo = getHaircutRecord(s.studentId);
        if (rInfo && rInfo.status === "FAIL") {
            failCount++;
        }
    });

    let passCount = Math.max(0, totalAll - failCount);
    const passPct = totalAll > 0 ? Math.round((passCount / totalAll) * 100) : 100;

    if (document.getElementById("haircut-stat-total-val")) document.getElementById("haircut-stat-total-val").innerText = `${totalAll}`;
    if (document.getElementById("haircut-stat-pass-val")) document.getElementById("haircut-stat-pass-val").innerText = `${passCount} (${passPct}%)`;
    if (document.getElementById("haircut-stat-fail-val")) document.getElementById("haircut-stat-fail-val").innerText = `${failCount}`;
    if (document.getElementById("haircut-count-summary-text")) document.getElementById("haircut-count-summary-text").innerText = `แสดง ${filtered.length} คน (จากทั้งหมด ${totalAll} คน)`;

    console.log(`[Haircut] กำลังแสดงผล: ทั้งหมด ${totalAll} คน | ยังไม่ตัด ${failCount} คน | ตัดแล้ว ${passCount} คน (สถานะที่เลือก: ${window.haircutActiveStatus})`);

    if (filtered.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; padding: 40px; color: #94a3b8; background: white; border-radius: 18px; border: 1px solid #f1f5f9; margin-top: 10px;">
                <i class="fa-solid fa-scissors" style="font-size: 36px; opacity: 0.3; margin-bottom: 10px;"></i>
                <p style="margin: 0; font-size: 14px;">ไม่พบรายชื่อนักเรียนตามเงื่อนไขที่เลือก</p>
            </div>
        `;
        return;
    }

    let html = "";
    filtered.forEach(s => {
        const sId = String(s.studentId).trim();
        const safeId = escapeHaircutHtml(sId);
        const safeName = escapeHaircutHtml(s.fullName || s.name || '-');
        const safeRoom = escapeHaircutHtml(s.room || '-');
        const safeNo = escapeHaircutHtml(s.no || '-');
        const recordInfo = getHaircutRecord(sId);
        const isFail = !!(recordInfo && recordInfo.status === "FAIL");
        const isPass = !isFail;
        const recordCheckDate = isFail ? (recordInfo.checkDate || window.haircutCurrentDate) : null;
        const isMale = isStudentMale(s);
        const avatarEmoji = isMale === true ? "👦" : (isMale === false ? "👧" : "🧑");
        
        // Clean grade display (ป้องกัน ม.ม.1/1)
        const rawGrade = String(s.grade || "").trim();
        const displayGrade = escapeHaircutHtml(rawGrade ? (rawGrade.startsWith("ม.") ? rawGrade : `ม.${rawGrade}`) : "-");

        html += `
            <div id="hc-card-${safeId}" class="haircut-item-card" style="background: white; border-radius: 18px; padding: 12px 16px; margin-bottom: 10px; box-shadow: 0 2px 8px rgba(0,0,0,0.02); border: 1px solid ${isFail ? '#fed7aa' : '#f1f5f9'};">
                <div class="haircut-card-row" style="display: flex; justify-content: space-between; align-items: center; gap: 12px;">
                    <!-- Left: Avatar & Info -->
                    <div style="display: flex; align-items: center; gap: 12px; flex: 1; min-width: 0;">
                        <div style="width: 44px; height: 44px; border-radius: 14px; background: #e0f2fe; border: 1px solid #bae6fd; display: flex; flex-direction: column; align-items: center; justify-content: center; flex-shrink: 0;">
                            <span style="font-size: 15px; font-weight: 800; color: #0284c7; line-height: 1;">${safeNo}</span>
                            <span style="font-size: 12px; line-height: 1; margin-top: 2px;">${avatarEmoji}</span>
                        </div>
                        <div style="flex: 1; min-width: 0;">
                            <div style="font-weight: 700; font-size: 14.5px; color: #1e293b; line-height: 1.35; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 6px;">
                                <span style="word-break: break-word;">${safeName}</span>
                                <span id="hc-date-${safeId}" style="color: #ef4444; font-size: 12px; font-weight: 600; white-space: nowrap; ${isFail ? '' : 'display: none;'}">${isFail ? `(ตรวจเมื่อ ${escapeHaircutHtml(formatThaiShortDate(recordCheckDate))})` : ''}</span>
                            </div>
                            <div class="haircut-card-meta" style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px 6px; margin-top: 3px;">
                                <span style="background: #ede9fe; color: #6366f1; border-radius: 6px; padding: 2px 8px; font-size: 11px; font-weight: 700; flex-shrink: 0;">${displayGrade}/${safeRoom}</span>
                                <span style="color: #64748b; font-size: 12px; white-space: nowrap; flex-shrink: 0;">รหัส ${safeId}</span>
                            </div>
                        </div>
                    </div>

                    <!-- Right: Badge, Toggle Switch (ไม่ตัด = เปิด / ตัดแล้ว = ปิด) -->
                    <div class="haircut-card-actions" style="display: flex; align-items: center; gap: 10px; flex-shrink: 0;">
                        <div id="hc-badge-wrap-${safeId}">
                            ${isPass ? `
                                <span data-student-id="${safeId}" onclick="toggleHaircutDirect(this.dataset.studentId)" class="haircut-badge-btn" style="background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; border-radius: 20px; padding: 6px 12px; font-size: 12px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap;">
                                    <i class="fa-solid fa-circle-check"></i> เรียบร้อย
                                </span>
                            ` : `
                                <span data-student-id="${safeId}" onclick="toggleHaircutDirect(this.dataset.studentId)" class="haircut-badge-btn" style="background: #fff7ed; border: 1px solid #fed7aa; color: #c2410c; border-radius: 20px; padding: 6px 12px; font-size: 12px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap;">
                                    <i class="fa-solid fa-triangle-exclamation"></i> ยังไม่ตัด
                                </span>
                            `}
                        </div>

                        <!-- iOS Switch Toggle (ไม่ตัด = เปิด/สีเขียว, ตัดแล้ว = ปิด/สีเทา) -->
                        <label class="haircut-toggle-switch" style="position: relative; display: inline-block; width: 46px; height: 26px; margin: 0; cursor: pointer; flex-shrink: 0;">
                            <input id="hc-input-${safeId}" data-student-id="${safeId}" type="checkbox" ${isFail ? 'checked' : ''} onchange="toggleHaircutSwitch(this.dataset.studentId, this.checked)">
                            <span id="hc-slider-${safeId}" class="haircut-slider" style="position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background-color: ${isFail ? '#22c55e' : '#cbd5e1'}; transition: .25s; border-radius: 26px;">
                                <span id="hc-knob-${safeId}" style="position: absolute; content: ''; height: 20px; width: 20px; left: ${isFail ? '23px' : '3px'}; bottom: 3px; background-color: white; transition: .25s; border-radius: 50%; box-shadow: 0 2px 4px rgba(0,0,0,0.2);"></span>
                            </span>
                        </label>
                    </div>
                </div>
            </div>
        `;
    });

    container.innerHTML = html;
};

// Singleton guard for initialization
let _isInitializingHaircut = false;

window.initHaircutView = async function() {
    if (_isInitializingHaircut) return;
    _isInitializingHaircut = true;
    try {
        updateHaircutDateDisplay();
        await getStudentsSafe();
        populateHaircutRoomPills();
        await loadHaircutData();
        await renderHaircutList();
    } catch (err) {
        console.error("initHaircutView error:", err);
    } finally {
        _isInitializingHaircut = false;
    }
};

// Auto initialization when DOM is ready (Run ONCE)
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHaircutView);
} else {
    initHaircutView();
}

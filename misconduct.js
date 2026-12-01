/**
 * misconduct.js - ระบบแจ้งพฤติกรรมนักเรียนแบบสแตนด์อโลน (Standalone Module)
 * โรงเรียนซับบอนวิทยาคม
 * เชื่อมต่อและทำงานผ่าน Supabase Cloud Database 100%
 */

let config = {
    supabaseUrl: (typeof GLOBAL_CONFIG !== "undefined" && GLOBAL_CONFIG.supabaseUrl) ? GLOBAL_CONFIG.supabaseUrl : "https://lkpgexffxxyczxfevqkc.supabase.co",
    supabaseKey: (typeof GLOBAL_CONFIG !== "undefined" && GLOBAL_CONFIG.supabaseKey) ? GLOBAL_CONFIG.supabaseKey : "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxrcGdleGZmeHh5Y3p4ZmV2cWtjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc0NzA4ODgsImV4cCI6MjEwMzA0Njg4OH0.nZe6-3Hzw2ogcM_akBIK_w-JC9okXvp0r7GSjVj5YSM",
    schoolName: "โรงเรียนซับบอนวิทยาคม",
    workGroup: "กลุ่มงานบริหารทั่วไป",
    semester: "ภาคเรียนที่ 1",
    academicYear: "ปีการศึกษา 2569"
};

// Supabase Instance Getter
let _supabaseInstance = null;
function getSupabase() {
    if (!_supabaseInstance && typeof window.supabase !== "undefined" && config.supabaseUrl && config.supabaseKey) {
        try {
            _supabaseInstance = window.supabase.createClient(config.supabaseUrl, config.supabaseKey);
        } catch (e) {
            console.warn("Could not create Supabase client:", e);
        }
    }
    return _supabaseInstance;
}

// Global State
let misconductLogs = [];
let students = [];
let users = [];
let selectedMisconductStudent = null;
let loggedInUser = null;
let pinDigits = "";
let pinCallback = null;
let pinRequiredRole = null;

// Toast Helper
function showToast(message, type = "info") {
    let container = document.getElementById("toast-container");
    if (!container) {
        container = document.createElement("div");
        container.id = "toast-container";
        container.style.cssText = "position: fixed; bottom: 24px; right: 20px; max-width: calc(100vw - 32px); z-index: 100000; display: flex; flex-direction: column; gap: 10px; pointer-events: none;";
        document.body.appendChild(container);
    }
    const toast = document.createElement("div");
    let bg = "#1e293b";
    let iconClass = "fa-info-circle";
    if (type === "success") { bg = "#10b981"; iconClass = "fa-circle-check"; }
    else if (type === "error") { bg = "#ef4444"; iconClass = "fa-circle-exclamation"; }
    else if (type === "warning") { bg = "#f59e0b"; iconClass = "fa-triangle-exclamation"; }

    toast.style.cssText = `background: ${bg}; color: white; padding: 12px 18px; border-radius: 12px; font-size: 14px; font-weight: 600; box-shadow: 0 10px 25px rgba(0,0,0,0.15); display: flex; align-items: center; gap: 10px; pointer-events: auto; animation: slideIn 0.3s ease; font-family: 'Sarabun', sans-serif;`;
    const iconEl = document.createElement("i");
    iconEl.className = `fa-solid ${iconClass}`;
    const spanEl = document.createElement("span");
    spanEl.textContent = String(message || "");
    toast.appendChild(iconEl);
    toast.appendChild(spanEl);
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transform = "translateX(50px)";
        toast.style.transition = "all 0.3s ease";
        setTimeout(() => toast.remove(), 300);
    }, 3200);
}

// Loader Helper
function setLoader(show) {
    const el = document.getElementById("app-loader");
    if (el) {
        el.style.display = show ? "flex" : "none";
    }
}

// Get Local Date YYYY-MM-DD
function getLocalDateString() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Helper: ดึงข้อมูลทั้งหมดจาก Supabase แบบ Pagination (.range) ป้องกันการตัดที่ 1,000 แถว
async function fetchAllMisconductRows(db, tableName, selectCols = '*', orderList = []) {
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

// Helper: แปลงวันที่เป็น dd/mm/yyyy (พ.ศ.) อย่างปลอดภัย ไม่บวก 543 ซ้ำ
function formatThaiSlashDate(dateStr) {
    if (!dateStr) return "-";
    const cleanStr = String(dateStr).trim().slice(0, 10);
    const parts = cleanStr.split("-");
    if (parts.length !== 3) return String(dateStr);
    const y = parseInt(parts[0], 10);
    if (isNaN(y)) return String(dateStr);
    const thaiYear = y > 2400 ? y : y + 543;
    return `${parts[2]}/${parts[1]}/${thaiYear}`;
}

// Load Students Safe
async function getStudentsSafe() {
    if (students && students.length > 0) return students;
    const db = getSupabase();
    if (db) {
        try {
            const { data, error } = await fetchAllMisconductRows(db, 'std', '*', [
                { col: 'grade', ascending: true },
                { col: 'room', ascending: true },
                { col: 'no', ascending: true }
            ]);
            if (error) throw error;
            if (data && data.length > 0) {
                // จัดเรียง ม.1-6, ห้อง 1-n, เลขที่
                data.sort((a, b) => {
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

                // เก็บข้อมูลนักเรียนทั้งหมดรวม status เพื่อให้ประวัติเก่าแสดงชื่อได้ครบ
                students = data.map(r => {
                    let g = String(r.grade || '').trim();
                    let cleanGrade = g.startsWith('ม.') ? g : (g.startsWith('ม') ? `ม.${g.substring(1).trim()}` : (g ? `ม.${g}` : ''));
                    let realNo = (r.no !== undefined && r.no !== null && r.no !== '') ? parseInt(r.no, 10) : '';
                    let firstName = String(r.first_name || r.name || '').trim();
                    let lastName = String(r.last_name || r.surname || '').trim();
                    let fullName = r.full_name || `${r.prefix || ''}${firstName}${lastName ? ' ' + lastName : ''}`.trim();

                    return {
                        studentId: String(r.student_id).trim(),
                        grade: cleanGrade,
                        room: String(r.room || '').trim(),
                        no: realNo,
                        fullName: fullName,
                        gender: r.gender || '1',
                        status: String(r.status || '').trim()
                    };
                });
                return students;
            }
        } catch (e) {
            console.warn("Could not fetch students from Supabase:", e);
        }
    }
    return [];
}

// Load Users Safe
async function getUsersSafe(forceRefresh = false) {
    if (!forceRefresh && users && users.length > 0) return users;
    const db = getSupabase();
    if (db) {
        try {
            let { data, error } = await db.from('usr').select('*').order('id');
            if (error || !data || data.length === 0) {
                const fallback = await db.from('users').select('*');
                data = fallback.data;
            }
            if (data && data.length > 0) {
                users = data.map((u, idx) => {
                    const dbCode = String(u.code || '').trim();
                    const pinStr = String(u.pin || '').trim();
                    return {
                        id: u.id || null,
                        dbCode: dbCode,
                        code: dbCode || ('T' + String(idx + 1).padStart(3, '0')),
                        name: u.name,
                        role: u.role || 'TEACHER',
                        pin: pinStr,
                        hasPin: !!pinStr
                    };
                });
                return users;
            }
        } catch (e) {
            console.warn("Could not fetch users from Supabase:", e);
        }
    }
    return [];
}

// =========================================================
// Misconduct Data Fetch & Render
// =========================================================

async function fetchMisconductDataOnce() {
    setLoader(true);
    const db = getSupabase();
    if (!db) {
        setLoader(false);
        return;
    }
    try {
        await Promise.all([getStudentsSafe(), getUsersSafe()]);
        const { data, error } = await fetchAllMisconductRows(db, 'mis', '*', [
            { col: 'date', ascending: false },
            { col: 'id', ascending: false }
        ]);
        if (error) throw error;
        misconductLogs = (data || []).map(r => {
            const rSid = String(r.student_id || '').trim();
            const st = students.find(s => String(s.studentId || '').trim() === rSid);
            return {
                id: r.id,
                date: r.date,
                studentId: rSid,
                name: st ? st.fullName : '-',
                grade: st ? st.grade : (r.grade || '-'),
                room: st ? st.room : (r.room || '-'),
                description: r.description,
                recorder: r.recorder,
                resolved: !!r.resolved,
                resolution: r.resolution || ""
            };
        });
        renderMisconductTable();
    } catch (e) {
        console.error("Supabase fetchMisconductDataOnce error:", e);
        showToast("เกิดข้อผิดพลาดในการโหลดข้อมูลความประพฤติ", "error");
    } finally {
        setLoader(false);
    }
}

function escapeHtml(text) {
    if (text === null || text === undefined) return '';
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function renderMisconductTable() {
    const tbody = document.getElementById("misconduct-table-tbody");
    if (!tbody) return;
    tbody.innerHTML = "";
    
    const filterVal = document.getElementById("misconduct-filter-select") ? document.getElementById("misconduct-filter-select").value : "ALL";
    const searchQ = (document.getElementById("misconduct-table-search")?.value || "").trim().toLowerCase();

    let displayLogs = misconductLogs;
    if (filterVal === "RESOLVED") {
        displayLogs = displayLogs.filter(log => log.resolved);
    } else if (filterVal === "UNRESOLVED") {
        displayLogs = displayLogs.filter(log => !log.resolved);
    }

    if (searchQ) {
        displayLogs = displayLogs.filter(log => {
            const recTeacher = users.find(u => u.code === log.recorder || u.name === log.recorder);
            const recName = recTeacher ? recTeacher.name : (log.recorder || "");
            const classLabel = `${log.grade}/${log.room}`;
            return (
                String(log.name || "").toLowerCase().includes(searchQ) ||
                String(log.studentId || "").toLowerCase().includes(searchQ) ||
                classLabel.toLowerCase().includes(searchQ) ||
                String(log.description || "").toLowerCase().includes(searchQ) ||
                String(recName || "").toLowerCase().includes(searchQ) ||
                String(log.resolution || "").toLowerCase().includes(searchQ)
            );
        });
    }
    
    if (displayLogs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" class="txt-center" style="color: var(--text-muted); padding: 35px;">ไม่มีบันทึกข้อมูลการทำความผิด</td></tr>';
        return;
    }
    
    displayLogs.forEach((item, index) => {
        const tr = document.createElement("tr");
        
        const formattedDate = formatThaiSlashDate(item.date);
        
        const recorderTeacher = users.find(u => u.code === item.recorder || u.name === item.recorder);
        const displayRecorderName = recorderTeacher ? recorderTeacher.name : (item.recorder || 'ครูผู้สอน');
        
        const classDisplay = (item.grade !== '-' || item.room !== '-') ? `${item.grade}/${item.room}` : '-';
        const safeId = escapeHtml(item.id);
        const safeName = escapeHtml(item.name);
        const safeClass = escapeHtml(classDisplay);
        const safeDate = escapeHtml(formattedDate);
        const safeDesc = escapeHtml(item.description);
        const safeRecorder = escapeHtml(displayRecorderName);
        const safeResolution = escapeHtml(item.resolution || '-');
        
        tr.innerHTML = `
            <td class="txt-center">
                <button type="button" class="btn-toggle-resolve" data-id="${safeId}" style="background: none; border: none; cursor: pointer; color: ${item.resolved ? 'var(--color-success, #10b981)' : '#cbd5e1'}; font-size: 24px; padding: 0; display: flex; align-items: center; justify-content: center; margin: 0 auto; transition: 0.2s;" title="${item.resolved ? 'แก้ไขแล้ว (คลิกเพื่อแก้ไข/ยกเลิก)' : 'ยังไม่แก้ไข (คลิกเพื่อบันทึกการแก้ไข)'}">
                    <i class="fa-${item.resolved ? 'solid fa-square-check' : 'regular fa-square'}" style="pointer-events: none;"></i>
                </button>
            </td>
            <td class="txt-center row-clickable">${index + 1}</td>
            <td class="row-clickable" style="white-space: nowrap;"><strong>${safeName}</strong></td>
            <td class="row-clickable">${safeClass}</td>
            <td class="row-clickable">${safeDate}</td>
            <td class="row-clickable" style="max-width: 140px;"><div style="font-size: 13px; color: #475569; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${safeDesc}">${safeDesc}</div></td>
            <td class="row-clickable" style="max-width: 120px;"><div style="font-size: 12px; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${safeRecorder}">${safeRecorder}</div></td>
            <td class="row-clickable" style="max-width: 140px;"><div style="font-size: 13px; color: ${item.resolution ? '#166534' : 'var(--text-muted)'}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${safeResolution}">${safeResolution}</div></td>
            <td class="txt-center">
                <button type="button" class="delete-btn" data-id="${safeId}" title="ลบรายการ" style="color: #ef4444; background: none; border: none; cursor: pointer; padding: 4px 8px; font-size: 14px;">
                    <i class="fa-solid fa-trash-can" style="pointer-events: none;"></i>
                </button>
            </td>
        `;
        
        // Open details modal on row click
        tr.querySelectorAll('.row-clickable').forEach(td => {
            td.style.cursor = "pointer";
            td.onclick = () => {
                document.getElementById("detail-misconduct-student").innerText = classDisplay !== '-' ? `${item.name} (${classDisplay})` : item.name;
                document.getElementById("detail-misconduct-date").innerText = formattedDate;
                document.getElementById("detail-misconduct-desc").innerText = item.description;
                document.getElementById("detail-misconduct-reporter").innerText = displayRecorderName;
                
                const resolutionGroup = document.getElementById("detail-misconduct-resolution-group");
                if (item.resolved && item.resolution) {
                    document.getElementById("detail-misconduct-resolution").innerText = item.resolution;
                    resolutionGroup.style.display = "block";
                } else {
                    resolutionGroup.style.display = "none";
                }
                
                document.getElementById("modal-misconduct-details").classList.add("active");
            };
        });

        const btnDelete = tr.querySelector(".delete-btn");
        if (btnDelete) {
            btnDelete.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                deleteMisconduct(item.id);
            };
        }
        
        // Toggle resolve button click
        const btnToggle = tr.querySelector(".btn-toggle-resolve");
        btnToggle.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            
            const id = btnToggle.getAttribute("data-id");
            const newStatus = !item.resolved;
            
            const modal = document.getElementById("modal-misconduct-resolve");
            const title = document.getElementById("misconduct-resolve-title");
            const inputGroup = document.getElementById("misconduct-resolve-input-group");
            const confirmText = document.getElementById("misconduct-resolve-confirm-text");
            const input = document.getElementById("misconduct-resolution-input");
            
            input.value = "";
            
            if (newStatus) {
                title.innerText = "บันทึกการแก้ไขความประพฤติ";
                inputGroup.style.display = "block";
                confirmText.style.display = "none";
            } else {
                title.innerText = "ยกเลิกการแก้ไขความประพฤติ?";
                inputGroup.style.display = "none";
                confirmText.style.display = "block";
            }
            
            modal.classList.add("active");
            
            document.getElementById("btn-cancel-misconduct-resolve").onclick = () => {
                modal.classList.remove("active");
            };
            
            document.getElementById("btn-submit-misconduct-resolve").onclick = () => {
                let resolutionText = "";
                if (newStatus) {
                    resolutionText = input.value.trim();
                    if (!resolutionText) {
                        showToast("กรุณาระบุรายละเอียดการแก้ไข", "error");
                        return;
                    }
                }
                
                // รอให้ยืนยัน PIN สำเร็จก่อนจึงปิด modal เพื่อรักษาข้อความกรณีกรอก PIN ผิด/ยกเลิก
                requestLogin("STUDENT_AFFAIRS", async (pin, userName) => {
                    modal.classList.remove("active");
                    setLoader(true);
                    let resolutionFull = "";
                    if (newStatus) {
                        const dateStr = new Date().toLocaleDateString('th-TH');
                        resolutionFull = `${resolutionText} (${userName || "ครูปกครอง"}, ${dateStr})`;
                    }

                    const db = getSupabase();
                    if (db) {
                        try {
                            const { error: dbErr } = await db.from('mis').update({
                                resolved: newStatus,
                                resolution: resolutionFull
                            }).eq('id', id);
                            if (dbErr) throw dbErr;

                            // อัปเดตสถานะและเรนเดอร์ตารางหลังจากคำสั่ง update สำเร็จจริงเท่านั้น
                            item.resolved = newStatus;
                            item.resolution = resolutionFull;
                            renderMisconductTable();
                            showToast("อัปเดตสถานะความประพฤติเรียบร้อย ⚡", "success");
                        } catch (err) {
                            console.error("Supabase toggle resolve error:", err);
                            showToast("เกิดข้อผิดพลาดในการอัปเดตสถานะ: " + (err.message || String(err)), "error");
                        } finally {
                            setLoader(false);
                        }
                    } else {
                        setLoader(false);
                        showToast("ไม่สามารถเชื่อมต่อฐานข้อมูลได้", "error");
                    }
                });
            };
        };
        
        tbody.appendChild(tr);
    });
}

// Delete Misconduct
window.deleteMisconduct = function(id) {
    const modal = document.getElementById("modal-confirm-delete");
    if (modal) {
        const btnConfirm = document.getElementById("btn-confirm-delete-action");
        if (btnConfirm) {
            btnConfirm.onclick = () => {
                modal.classList.remove("active");
                executeDeleteMisconduct(id);
            };
        }
        modal.classList.add("active");
        return;
    }
    executeDeleteMisconduct(id);
};

function executeDeleteMisconduct(id) {
    requestLogin("STUDENT_AFFAIRS", async () => {
        setLoader(true);
        const db = getSupabase();
        if (db) {
            try {
                const { error } = await db.from('mis').delete().eq('id', id);
                if (error) throw error;
                showToast("ลบบันทึกความประพฤติสำเร็จ ⚡", "success");
                await fetchMisconductDataOnce();
            } catch (err) {
                console.error("Supabase delete misconduct error:", err);
                showToast("เกิดข้อผิดพลาดในการลบ", "error");
            } finally {
                setLoader(false);
            }
        } else {
            setLoader(false);
            showToast("ไม่สามารถเชื่อมต่อฐานข้อมูลได้", "error");
        }
    });
}

// =========================================================
// Search & Select Student for Misconduct
// =========================================================

function handleMisconductSearch(query, options = {}) {
    const trimmedQuery = String(query || "").trim();
    const keepCurrentSelection = options.preserveSelection && selectedMisconductStudent && trimmedQuery === String(selectedMisconductStudent.fullName || "").trim();
    if (!keepCurrentSelection) {
        selectedMisconductStudent = null;
        document.getElementById("selected-student-display").classList.add("hidden");
    }
    
    const dropdown = document.getElementById("misconduct-student-dropdown");
    dropdown.innerHTML = "";
    
    if (!trimmedQuery) {
        dropdown.classList.remove("active");
        return;
    }
    
    const qLower = trimmedQuery.toLowerCase();
    // กรองเฉพาะนักเรียนที่ยังศึกษาอยู่ (status !== 'ออก' และ no !== 99)
    const activeStudents = students.filter(s => {
        const isOut = String(s.status || '').trim() === 'ออก';
        const isNo99 = Number(s.no) === 99;
        return !isOut && !isNo99;
    });
    
    const allMatched = activeStudents.filter(s => {
        const classStr = `${s.grade}/${s.room}`.toLowerCase();
        const shortClassStr = classStr.replace('ม.', '');
        return (
            (s.fullName && s.fullName.toLowerCase().includes(qLower)) ||
            (s.studentId && String(s.studentId).toLowerCase().includes(qLower)) ||
            classStr.includes(qLower) ||
            shortClassStr.includes(qLower)
        );
    });
    const maxShow = 25;
    const filtered = allMatched.slice(0, maxShow);
    
    if (filtered.length === 0) {
        dropdown.innerHTML = '<div class="dropdown-item" style="color: var(--text-muted); padding: 8px 12px; cursor: default;">ไม่พบนักเรียน</div>';
    } else {
        filtered.forEach(s => {
            const div = document.createElement("div");
            div.className = "dropdown-item";
            div.style.cssText = "padding: 8px 12px; cursor: pointer; border-bottom: 1px solid #f1f5f9;";
            div.innerText = `${s.studentId} - ${s.fullName} (${s.grade}/${s.room})`;
            div.onclick = () => {
                selectStudentForMisconduct(s);
            };
            dropdown.appendChild(div);
        });
        if (allMatched.length > maxShow) {
            const hintDiv = document.createElement("div");
            hintDiv.className = "dropdown-item";
            hintDiv.style.cssText = "padding: 8px 12px; color: #64748b; font-size: 12px; cursor: default; background: #f8fafc;";
            hintDiv.innerText = `แสดง ${maxShow} จาก ${allMatched.length} รายการ (พิมพ์เพิ่มเพื่อกรองให้แคบลง)`;
            dropdown.appendChild(hintDiv);
        }
    }
    dropdown.classList.add("active");
}

function selectStudentForMisconduct(student) {
    selectedMisconductStudent = student;
    
    const display = document.getElementById("selected-student-display");
    display.querySelector("strong").innerText = `${student.fullName} (ชั้น ${student.grade}/${student.room})`;
    display.classList.remove("hidden");
    
    document.getElementById("misconduct-student-search").value = student.fullName;
    document.getElementById("misconduct-student-dropdown").classList.remove("active");
}

async function submitMisconduct(pinCode, userName = null) {
    const dateInput = document.getElementById("misconduct-date-input").value;
    const descInput = document.getElementById("misconduct-desc-input").value;
    const searchInput = document.getElementById("misconduct-student-search").value.trim();
    
    if (!dateInput || !searchInput || !descInput.trim()) {
        showToast("กรุณากรอกข้อมูลบันทึกความประพฤติให้ครบถ้วน", "error");
        return;
    }

    if (!selectedMisconductStudent || !selectedMisconductStudent.studentId) {
        showToast("กรุณาคลิกเลือกรายชื่อนักเรียนจากรายการค้นหา", "warning");
        return;
    }
    
    setLoader(true);
    const newId = "M" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substring(2, 6).toUpperCase();
    const studentId = String(selectedMisconductStudent.studentId).trim();
    
    let activeTeacher = null;
    if (userName) {
        activeTeacher = users.find(u => u.name === userName);
    }
    if (!activeTeacher && pinCode) {
        activeTeacher = users.find(u => String(u.pin) === String(pinCode));
    }
    if (!activeTeacher && loggedInUser) {
        activeTeacher = loggedInUser;
    }
    
    const teacherCode = (activeTeacher && activeTeacher.code) ? activeTeacher.code : (activeTeacher ? activeTeacher.name : "T001");
    
    const db = getSupabase();
    if (db) {
        try {
            const { error: dbErr } = await db.from('mis').insert({
                id: newId,
                date: dateInput,
                student_id: studentId,
                description: descInput.trim(),
                recorder: teacherCode,
                resolved: false,
                resolution: ""
            });
            if (dbErr) throw dbErr;
            
            showToast("เพิ่มบันทึกความประพฤติสำเร็จ ⚡", "success");
            document.getElementById("modal-add-misconduct").classList.remove("active");
            document.getElementById("misconduct-desc-input").value = "";
            document.getElementById("misconduct-student-search").value = "";
            document.getElementById("selected-student-display").classList.add("hidden");
            selectedMisconductStudent = null;
            
            await fetchMisconductDataOnce();
        } catch (e) {
            console.error("Supabase submitMisconduct error:", e);
            showToast("เกิดข้อผิดพลาดในการบันทึกความประพฤติ", "error");
        } finally {
            setLoader(false);
        }
    } else {
        setLoader(false);
    }
}

// =========================================================
// Keypad & PIN Verification Modal
// =========================================================

function openPinModal(title, roleRequired, onSuccess, subtitleOverride = null) {
    document.getElementById("pin-modal-title").innerText = title;
    const defaultSubtitle = roleRequired === "ADMIN"
        ? "กรุณากรอกรหัสผู้ดูแลระบบ"
        : (roleRequired === "STUDENT_AFFAIRS" || roleRequired === "STUDENT_AFFAIRS_ONLY"
            ? "กรุณากรอกรหัส PIN ฝ่ายกิจการนักเรียน หรือ Admin"
            : "กรุณากรอกรหัสผ่านเพื่อยืนยันสิทธิ์");
    document.getElementById("pin-modal-subtitle").innerText = subtitleOverride || defaultSubtitle;
    document.getElementById("pin-error-message").innerText = "";
    
    pinDigits = "";
    pinCallback = onSuccess;
    pinRequiredRole = roleRequired;
    
    updatePinDots();
    document.getElementById("modal-pin").classList.add("active");
}

function handleKeypadPress(key) {
    const errorMsg = document.getElementById("pin-error-message");
    errorMsg.innerText = "";
    
    if (key === "cancel") {
        document.getElementById("modal-pin").classList.remove("active");
        return;
    }
    
    if (key === "clear") {
        if (pinDigits.length > 0) {
            pinDigits = pinDigits.slice(0, -1);
        }
    } else {
        if (pinDigits.length < 4) {
            pinDigits += key;
        }
    }
    
    updatePinDots();
    
    if (pinDigits.length === 4) {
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
    const errorMsg = document.getElementById("pin-error-message");
    errorMsg.innerText = "กำลังตรวจสอบรหัส...";
    
    if (users.length === 0) {
        await getUsersSafe();
    }
    
    let matchedUser = users.find(u => String(u.pin).trim() === String(pinDigits).trim());
    
    if (!matchedUser && users.length === 0 && pinDigits === "9999") {
        matchedUser = { name: "System Setup", role: "ADMIN", pin: "9999" };
    }
    
    if (matchedUser) {
        const userRole = String(matchedUser.role || "TEACHER").toUpperCase();
        const userName = matchedUser.name;
        
        let isAuthorized = false;
        if (pinRequiredRole === "ANY") {
            isAuthorized = true;
        } else if (pinRequiredRole === "ADMIN" && userRole === "ADMIN") {
            isAuthorized = true;
        } else if (pinRequiredRole === "STUDENT_AFFAIRS" && (userRole === "ADMIN" || userRole === "STUDENT_AFFAIRS" || userRole === "กิจการนักเรียน")) {
            isAuthorized = true;
        } else if (pinRequiredRole === "STUDENT_AFFAIRS_ONLY" && (userRole === "ADMIN" || userRole === "STUDENT_AFFAIRS" || userRole === "กิจการนักเรียน")) {
            isAuthorized = true;
        }
        
        if (isAuthorized) {
            loggedInUser = matchedUser;
            if (window.SBWK_SESSION) window.SBWK_SESSION.setUser(matchedUser);
            updateUserSessionUI();
            document.getElementById("modal-pin").classList.remove("active");
            if (pinCallback) pinCallback(pinDigits, userName, userRole);
        } else {
            errorMsg.innerText = "คุณไม่มีสิทธิ์ในการดำเนินรายการนี้ (เฉพาะแอดมินหรือครูปกครอง)";
            pinDigits = "";
            updatePinDots();
        }
    } else {
        errorMsg.innerText = "รหัส PIN ผิดพลาด กรุณาลองใหม่";
        pinDigits = "";
        updatePinDots();
    }
}

window.requestLogin = function(roleRequired = "ANY", callback = null) {
    if (loggedInUser) {
        let isAuthorized = false;
        const userRole = String(loggedInUser.role || "TEACHER").toUpperCase();
        if (roleRequired === "ANY") isAuthorized = true;
        else if (roleRequired === "ADMIN" && userRole === "ADMIN") isAuthorized = true;
        else if (roleRequired === "STUDENT_AFFAIRS" && (userRole === "ADMIN" || userRole === "STUDENT_AFFAIRS" || userRole === "กิจการนักเรียน")) isAuthorized = true;
        else if (roleRequired === "STUDENT_AFFAIRS_ONLY" && (userRole === "ADMIN" || userRole === "STUDENT_AFFAIRS" || userRole === "กิจการนักเรียน")) isAuthorized = true;
        
        if (isAuthorized) {
            if (callback) callback(loggedInUser.pin, loggedInUser.name, loggedInUser.role);
            return;
        } else {
            const currentName = loggedInUser.name || "ผู้ใช้ปัจจุบัน";
            openPinModal(
                "ยืนยันสิทธิ์เพิ่มเติม",
                roleRequired,
                callback,
                `บัญชี "${currentName}" ไม่มีสิทธิ์รายการนี้ กรุณากรอก PIN ฝ่ายกิจการนักเรียน หรือ Admin`
            );
            return;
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
            let shortName = loggedInUser.name || "ผู้ใช้งาน";
            shortName = shortName.replace(/^(นาย|นางสาว|นาง|ด\.ช\.|ด\.ญ\.|คุณครู|ครู)\s*/, '');
            shortName = shortName.split(/\s+/)[0];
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
    if (window.SBWK_SESSION) window.SBWK_SESSION.clearUser();
    sessionStorage.removeItem("sbwk_admin_auth");
    sessionStorage.removeItem("sbwk_admin_user");
    updateUserSessionUI();
    showToast("ออกจากระบบเรียบร้อยแล้ว");
};

// =========================================================
// Register Modal Functions
// =========================================================

window.openRegisterModal = async function() {
    await getUsersSafe(true);
    const select = document.getElementById("reg-teacher-select");
    if (!select) return;
    select.innerHTML = '<option value="">-- กรุณาเลือก --</option>';
    
    users.forEach(u => {
        const isAdminRole = String(u.role || '').toUpperCase() === 'ADMIN' || String(u.name || '').trim().toLowerCase() === 'admin';
        if (!isAdminRole) {
            const option = document.createElement("option");
            option.value = u.name;
            if (u.hasPin) {
                option.disabled = true;
                option.innerText = `${u.name} ${u.code ? '(' + u.code + ')' : ''} ✅ ตั้งรหัสแล้ว (ติดต่อ Admin)`;
            } else {
                option.innerText = `${u.name} ${u.code ? '(' + u.code + ')' : ''} ❌ ยังไม่มีรหัส`;
            }
            select.appendChild(option);
        }
    });
    
    const newOption = document.createElement("option");
    newOption.value = "NEW_TEACHER";
    newOption.innerText = "** เพิ่มครูคนใหม่ **";
    select.appendChild(newOption);
    
    const wrapper = document.getElementById("reg-new-teacher-wrapper");
    if (wrapper) wrapper.classList.add("hidden");
    const newNameInput = document.getElementById("reg-new-teacher-name");
    if (newNameInput) newNameInput.value = "";
    const pinInput = document.getElementById("reg-teacher-pin");
    if (pinInput) pinInput.value = "";
    
    const modalPin = document.getElementById("modal-pin");
    if (modalPin) modalPin.classList.remove("active");
    const modalReg = document.getElementById("modal-register");
    if (modalReg) modalReg.classList.add("active");
};

window.handleRegisterSubmit = async function() {
    const select = document.getElementById("reg-teacher-select");
    if (!select) return;
    const selectVal = select.value;
    const pinInput = document.getElementById("reg-teacher-pin");
    const pinVal = pinInput ? pinInput.value.trim() : "";
    let name = selectVal;
    
    if (!selectVal) {
        showToast("กรุณาเลือกรายชื่อผู้ต้องการลงทะเบียน", "error");
        return;
    }

    if (selectVal === "NEW_TEACHER") {
        const newNameInput = document.getElementById("reg-new-teacher-name");
        name = newNameInput ? newNameInput.value.trim() : "";
        if (!name) {
            showToast("กรุณาระบุชื่อ-นามสกุลครูท่านใหม่", "error");
            return;
        }
        const duplicateName = users.find(u => String(u.name || "").trim() === name);
        if (duplicateName) {
            showToast("มีรายชื่อคุณครูท่านนี้อยู่ในระบบแล้ว กรุณาเลือกจากรายการด้านบน", "warning");
            return;
        }
    }
    
    const existingUser = users.find(u => String(u.name || "").trim() === String(name || "").trim());
    if (existingUser && existingUser.hasPin) {
        showToast("คุณครูท่านนี้ตั้งรหัส PIN ไว้แล้ว หากลืมรหัสกรุณาติดต่อ Admin", "error");
        return;
    }

    if (!/^[0-9]{4}$/.test(pinVal)) {
        showToast("กรุณากรอกรหัส PIN เป็นตัวเลข 4 หลัก (0-9 เท่านั้น)", "error");
        return;
    }
    
    const duplicateUser = users.find(u => String(u.pin || "").trim() === String(pinVal).trim() && u.name !== name);
    if (duplicateUser) {
        showToast("รหัส PIN นี้ถูกใช้งานโดยคุณครูท่านอื่นแล้ว กรุณาตั้งรหัสอื่น", "error");
        return;
    }
    
    const modalReg = document.getElementById("modal-register");
    if (modalReg) modalReg.classList.remove("active");
    
    const existingRole = existingUser ? (existingUser.role || 'TEACHER') : 'TEACHER';
    const existingCode = existingUser ? (existingUser.dbCode || existingUser.code || '') : '';
    await saveUserRegistration(name, existingCode, pinVal, existingRole);
};

async function saveUserRegistration(name, code, pinCode, role) {
    setLoader(true);
    const db = getSupabase();
    if (!db) {
        setLoader(false);
        return;
    }
    
    try {
        let existingUser = users.find(u => String(u.name || "").trim() === String(name || "").trim() || (code && u.dbCode === code));
        let assignedCode = code;
        
        if (existingUser) {
            // ใช้ id หรือ name (UNIQUE NOT NULL ใน usr) ป้องกันปัญหา match ด้วย code จำลองแล้วไม่อัปเดตใน DB
            assignedCode = existingUser.dbCode || code || ('T' + String(users.length + 1).padStart(3, '0'));
            const updatePayload = {
                pin: pinCode,
                role: role || existingUser.role || 'TEACHER'
            };
            if (!existingUser.dbCode && assignedCode) {
                updatePayload.code = assignedCode;
            }
            let query = db.from('usr').update(updatePayload);
            if (existingUser.id) {
                query = query.eq('id', existingUser.id);
            } else {
                query = query.eq('name', existingUser.name);
            }
            const { data: updatedRows, error } = await query.select();
            if (error) throw error;
            if (!updatedRows || updatedRows.length === 0) {
                throw new Error("ไม่พบข้อมูลคุณครูในฐานข้อมูลเพื่ออัปเดต");
            }
            
            existingUser.dbCode = updatedRows[0].code || assignedCode;
            existingUser.code = existingUser.dbCode;
            existingUser.pin = pinCode;
            existingUser.hasPin = true;
            if (role) existingUser.role = role;
        } else {
            // ครูท่านใหม่ -> คำนวณ max T-number ป้องกันรหัสชน แล้วใช้ insert
            let maxNum = 0;
            users.forEach(u => {
                const match = String(u.code || '').match(/T(\d+)/i);
                if (match) {
                    const num = parseInt(match[1], 10);
                    if (!isNaN(num) && num > maxNum) maxNum = num;
                }
            });
            assignedCode = 'T' + String(maxNum + 1).padStart(3, '0');
            
            const { data: insertedRows, error } = await db.from('usr').insert({
                code: assignedCode,
                name: name,
                pin: pinCode,
                role: role || 'TEACHER'
            }).select();
            if (error) throw error;
            
            const inserted = (insertedRows && insertedRows[0]) ? insertedRows[0] : {};
            users.push({
                id: inserted.id || null,
                dbCode: inserted.code || assignedCode,
                code: inserted.code || assignedCode,
                name: name,
                role: role || 'TEACHER',
                pin: pinCode,
                hasPin: true
            });
        }
        
        showToast(`ลงทะเบียนคุณครู ${name} (${assignedCode}) เรียบร้อย ⚡`, "success");
    } catch (dbErr) {
        console.error("Supabase saveUserRegistration error:", dbErr);
        showToast("เกิดข้อผิดพลาดในการลงทะเบียน: " + (dbErr.message || String(dbErr)), "error");
    } finally {
        setLoader(false);
    }
}

// =========================================================
// Initialization
// =========================================================

document.addEventListener("DOMContentLoaded", async () => {
    // Restore user session if already authenticated
    if (!loggedInUser && window.SBWK_SESSION) {
        const saved = window.SBWK_SESSION.getUser();
        if (saved) loggedInUser = saved;
    }
    updateUserSessionUI();
    // Open Add Misconduct Modal (ล้างค่าค้างจากรอบก่อนทุกครั้ง)
    const btnOpen = document.getElementById("btn-open-add-misconduct");
    if (btnOpen) {
        btnOpen.onclick = () => {
            selectedMisconductStudent = null;
            const dateEl = document.getElementById("misconduct-date-input");
            if (dateEl) dateEl.value = getLocalDateString();
            const searchEl = document.getElementById("misconduct-student-search");
            if (searchEl) searchEl.value = "";
            const descEl = document.getElementById("misconduct-desc-input");
            if (descEl) descEl.value = "";
            const ddEl = document.getElementById("misconduct-student-dropdown");
            if (ddEl) {
                ddEl.innerHTML = "";
                ddEl.classList.remove("active");
            }
            const dispEl = document.getElementById("selected-student-display");
            if (dispEl) dispEl.classList.add("hidden");
            document.getElementById("modal-add-misconduct").classList.add("active");
        };
    }
    
    // Filter Change & Table Search
    const filterSelect = document.getElementById("misconduct-filter-select");
    if (filterSelect) {
        filterSelect.onchange = () => renderMisconductTable();
    }
    const tableSearch = document.getElementById("misconduct-table-search");
    if (tableSearch) {
        tableSearch.oninput = () => renderMisconductTable();
    }
    
    // Search Student
    const searchInput = document.getElementById("misconduct-student-search");
    if (searchInput) {
        searchInput.oninput = (e) => handleMisconductSearch(e.target.value);
        searchInput.onfocus = (e) => {
            if (e.target.value.trim()) handleMisconductSearch(e.target.value, { preserveSelection: true });
        };
    }
    
    // Submit Add Misconduct
    const btnSubmit = document.getElementById("btn-submit-misconduct");
    if (btnSubmit) {
        btnSubmit.onclick = () => {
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

            requestLogin("ANY", (pinCode, userName) => {
                submitMisconduct(pinCode, userName);
            });
        };
    }

    // Register Teacher Select change
    const regSelect = document.getElementById("reg-teacher-select");
    if (regSelect) {
        regSelect.onchange = (e) => {
            const wrapper = document.getElementById("reg-new-teacher-wrapper");
            if (wrapper) {
                if (e.target.value === "NEW_TEACHER") {
                    wrapper.classList.remove("hidden");
                } else {
                    wrapper.classList.add("hidden");
                }
            }
        };
    }
    
    // Register Teacher Submit button
    const btnSubmitReg = document.getElementById("btn-submit-registration");
    if (btnSubmitReg) {
        btnSubmitReg.onclick = () => {
            handleRegisterSubmit();
        };
    }
    
    // Close Modals Trigger (ปิดเฉพาะหน้าต่างปัจจุบัน)
    document.querySelectorAll(".close-modal-trigger").forEach(trigger => {
        trigger.onclick = () => {
            const currentModal = trigger.closest(".modal-overlay");
            if (currentModal) {
                currentModal.classList.remove("active");
            } else {
                document.querySelectorAll(".modal-overlay").forEach(m => m.classList.remove("active"));
            }
            const dd = document.getElementById("misconduct-student-dropdown");
            if (dd) dd.classList.remove("active");
        };
    });

    // คลิกพื้นหลังเพื่อปิด Modal ข้อมูลทั่วไป (ยกเว้น modal-pin ที่ต้องกดปุ่มยกเลิก/ESC)
    ["modal-add-misconduct", "modal-misconduct-details", "modal-misconduct-resolve", "modal-register"].forEach(modalId => {
        const mEl = document.getElementById(modalId);
        if (mEl) {
            mEl.addEventListener("click", (e) => {
                if (e.target === mEl) {
                    mEl.classList.remove("active");
                    const dd = document.getElementById("misconduct-student-dropdown");
                    if (dd) dd.classList.remove("active");
                }
            });
        }
    });
    
    // Keypad Buttons
    document.querySelectorAll("#modal-pin .key-btn").forEach(btn => {
        btn.onclick = () => {
            const key = btn.getAttribute("data-key");
            handleKeypadPress(key);
        };
    });
    
    // Physical Keyboard support for PIN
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
    
    // Outside click to close dropdown
    document.addEventListener("click", (e) => {
        const container = document.querySelector(".searchable-select-container");
        if (container && !container.contains(e.target)) {
            const dropdown = document.getElementById("misconduct-student-dropdown");
            if (dropdown) dropdown.classList.remove("active");
        }
    });

    // Load initial data
    await fetchMisconductDataOnce();
});

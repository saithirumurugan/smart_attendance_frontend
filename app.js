// =============================================================================
//  Smart Attendance System – app.js
//  No authentication required. All features are open.
// =============================================================================

const API_BASE = 'http://127.0.0.1:5000/api';

document.addEventListener('DOMContentLoaded', () => {

    // ─── Set today's date on manual attendance and report inputs ───────────
    const todayISO = new Date().toISOString().split('T')[0];
    const manualDateEl = document.getElementById('manual-date');
    if (manualDateEl) manualDateEl.value = todayISO;
    const reportDateEl = document.getElementById('report-date');
    if (reportDateEl) reportDateEl.value = todayISO;

    // ─── Alert Helper ──────────────────────────────────────────────────────
    function showAlert(message, type = 'info', containerId = null, duration = 5000) {
        const container = containerId
            ? document.getElementById(containerId)
            : document.getElementById('alert-container');
        if (!container) return;

        const div = document.createElement('div');
        div.className = `alert alert-${type}`;
        div.textContent = message;
        container.appendChild(div);
        setTimeout(() => div.remove(), duration);
    }

    // ─── Navigation ───────────────────────────────────────────────────────
    const navLinks = document.querySelectorAll('.nav-link');
    const sections = document.querySelectorAll('.section');

    navLinks.forEach(link => {
        link.addEventListener('click', e => {
            e.preventDefault();
            const id = link.getAttribute('data-target');

            navLinks.forEach(l => l.classList.remove('active'));
            link.classList.add('active');
            sections.forEach(s => s.classList.toggle('active', s.id === id));

            if (id === 'student-management') loadStudents();
            if (id === 'admin-dashboard')    loadDashboard();
            if (id === 'admin-settings')     loadSettings();
        });
    });

    // ==========================================================================
    //  LIVE ATTENDANCE  (getUserMedia → video element → canvas frame capture)
    // ==========================================================================
    let cameraActive   = false;
    let cameraStream   = null;   // MediaStream from getUserMedia
    let cameraInterval = null;   // setInterval handle
    let isScanning     = false;  // guard against concurrent requests

    const videoEl       = document.getElementById('camera-feed');
    const captureCanvas = document.getElementById('capture-canvas');
    const camPlaceholder= document.getElementById('camera-placeholder');
    const statusOverlay = document.getElementById('attendance-status');
    const statusIcon    = document.getElementById('status-icon');
    const statusText    = document.getElementById('status-text');
    const toggleBtn     = document.getElementById('toggle-camera-btn');
    const scansBody     = document.getElementById('recent-scans-body');

    // ── Coloured status overlay above the video ────────────────────────────
    function setStatus(icon, text, colorClass) {
        if (!statusOverlay) return;
        statusOverlay.style.display = 'flex';
        statusOverlay.className = 'camera-overlay';
        if (colorClass) statusOverlay.classList.add(colorClass);
        if (statusIcon) statusIcon.textContent = icon;
        if (statusText) statusText.textContent  = text;
    }

    // ── Capture one JPEG frame from the live <video> element ───────────────
    function captureFrame() {
        if (!videoEl || !videoEl.videoWidth) return null;
        captureCanvas.width  = videoEl.videoWidth;
        captureCanvas.height = videoEl.videoHeight;
        captureCanvas.getContext('2d').drawImage(videoEl, 0, 0);
        return captureCanvas.toDataURL('image/jpeg', 0.80);
    }

    // ── Send one frame to the backend and update UI ────────────────────────
    async function scanFrame() {
        if (!cameraActive || isScanning) return;
        isScanning = true;

        // Show yellow "Scanning…" only when no decisive result is showing
        const curText = statusText ? statusText.textContent : '';
        if (!curText || curText === 'Scanning Face...' || curText.startsWith('No face')) {
            setStatus('🔍', 'Scanning Face...', 'status-yellow');
        }

        const base64Image = captureFrame();
        if (!base64Image) { isScanning = false; return; }

        try {
            const res  = await fetch(`${API_BASE}/attendance`, {
                method:  'POST',
                headers: { 'Content-Type': 'application/json' },
                body:    JSON.stringify({ face_image: base64Image })
            });
            const data = await res.json();

            if (!res.ok) {
                setStatus('⚠️', data.error || 'Server error', 'status-red');
                isScanning = false;
                return;
            }

            switch (data.status) {
                case 'Success':
                    // ✅ GREEN
                    setStatus('✅', `Present Successfully — ${data.name}`, 'status-green');
                    addScanRow(data.name, data.student_id, data.time, data.attendance_status);
                    break;

                case 'Already Marked':
                    // 🔵 BLUE
                    setStatus('🔵', `Already Present Today — ${data.name}`, 'status-blue');
                    break;

                case 'Unknown Person':
                    // 🔴 RED
                    setStatus('❌', 'Unknown Person', 'status-red');
                    break;

                case 'Poor Quality':
                    // 🟠 ORANGE
                    setStatus('🟠', 'Face Not Clear / Poor Lighting / Shadow Detected. Please Scan Again.', 'status-orange');
                    break;

                case 'No Face':
                    // 🟡 YELLOW (no face yet — keep scanning)
                    setStatus('🔍', 'Scanning Face...', 'status-yellow');
                    break;

                case 'Multiple Faces':
                    // 🟠 ORANGE
                    setStatus('👥', 'Multiple faces detected. Please stand alone.', 'status-orange');
                    break;

                case 'No Students':
                    setStatus('📋', 'No students registered yet. Please register first.', 'status-yellow');
                    break;

                default:
                    setStatus('🔍', 'Scanning Face...', 'status-yellow');
            }
        } catch (err) {
            setStatus('⚠️', 'Cannot reach backend — is Flask running on port 5000?', 'status-red');
        }

        isScanning = false;
    }

    // ── Add a row to Recent Scans table ───────────────────────────────────
    function addScanRow(name, id, time, attStatus) {
        const emptyRow = scansBody ? scansBody.querySelector('.empty-row') : null;
        if (emptyRow) emptyRow.closest('tr').remove();

        const tagClass =
            attStatus === 'Present'    ? 'status-tag-present' :
            attStatus === 'Late Comer' ? 'status-tag-late'    : 'status-tag-absent';

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${name}</td>
            <td>${id}</td>
            <td>${time}</td>
            <td><span class="status-tag ${tagClass}">${attStatus}</span></td>
        `;
        if (scansBody) {
            scansBody.prepend(tr);
            while (scansBody.children.length > 20) scansBody.removeChild(scansBody.lastChild);
        }
    }

    // ── Start / Stop Camera button ────────────────────────────────────────
    if (toggleBtn) {
        toggleBtn.addEventListener('click', async () => {
            if (!cameraActive) {
                // ── START ──
                try {
                    cameraStream = await navigator.mediaDevices.getUserMedia({
                        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
                        audio: false
                    });

                    videoEl.srcObject      = cameraStream;
                    videoEl.style.display  = 'block';
                    if (camPlaceholder) camPlaceholder.style.display = 'none';

                    cameraActive = true;
                    toggleBtn.textContent = '⏹ Stop Camera';

                    // Wait for metadata so videoWidth/videoHeight are available
                    videoEl.onloadedmetadata = () => {
                        videoEl.play();
                        setStatus('🔍', 'Scanning Face...', 'status-yellow');
                        // Start scanning every 2.5 seconds
                        cameraInterval = setInterval(scanFrame, 2500);
                    };

                } catch (err) {
                    const msg = err.name === 'NotAllowedError'
                        ? 'Camera permission denied. Please allow camera access and refresh.'
                        : `Camera error: ${err.message}`;
                    showAlert(msg, 'danger', null, 8000);
                    console.error('[Camera]', err);
                }

            } else {
                // ── STOP ──
                cameraActive = false;
                clearInterval(cameraInterval);
                cameraInterval = null;
                isScanning     = false;

                if (cameraStream) {
                    cameraStream.getTracks().forEach(t => t.stop());
                    cameraStream = null;
                }

                videoEl.srcObject    = null;
                videoEl.style.display = 'none';
                if (camPlaceholder) camPlaceholder.style.display = 'flex';
                if (statusOverlay)  statusOverlay.style.display  = 'none';
                toggleBtn.textContent = '▶ Start Camera';
            }
        });
    }


    // ==========================================================================
    //  STUDENT REGISTRATION
    // ==========================================================================
    let regStream       = null;
    let capturedImage   = null;
    const regVideo      = document.getElementById('registration-video');
    const regCanvas     = document.getElementById('registration-canvas');
    const regPreview    = document.getElementById('registration-preview');
    const regPlaceholder= document.getElementById('registration-placeholder');
    const captureBtn    = document.getElementById('capture-face');
    const retakeBtn     = document.getElementById('retake-face');
    const startCamBtn   = document.getElementById('start-reg-camera');
    const submitRegBtn  = document.getElementById('submit-reg');
    const captureStatus = document.getElementById('capture-status-box');
    const regForm       = document.getElementById('registration-form');

    function showCaptureStatus(message, type) {
        if (!captureStatus) return;
        captureStatus.style.display = 'block';
        captureStatus.className     = `capture-status-box capture-status-${type}`;
        captureStatus.textContent   = message;
    }

    if (startCamBtn) {
        startCamBtn.addEventListener('click', async () => {
            try {
                regStream = await navigator.mediaDevices.getUserMedia({ video: true });
                regVideo.srcObject = regStream;
                regVideo.style.display = 'block';
                regPlaceholder.style.display = 'none';
                regPreview.style.display = 'none';
                captureBtn.disabled = false;
                retakeBtn.style.display = 'none';
                submitRegBtn.disabled = true;
                capturedImage = null;
                if (captureStatus) captureStatus.style.display = 'none';
            } catch (err) {
                showAlert('Camera access denied: ' + err.message, 'danger');
            }
        });
    }

    if (captureBtn) {
        captureBtn.addEventListener('click', async () => {
            if (!regStream) return;
            regCanvas.width  = regVideo.videoWidth;
            regCanvas.height = regVideo.videoHeight;
            regCanvas.getContext('2d').drawImage(regVideo, 0, 0);
            const base64 = regCanvas.toDataURL('image/jpeg', 0.85);

            showCaptureStatus('⏳ Validating face quality...', 'info');
            captureBtn.disabled = true;

            try {
                const res  = await fetch(`${API_BASE}/validate_face`, {
                    method:  'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify({ face_image: base64 })
                });
                const data = await res.json();

                if (!res.ok) {
                    showCaptureStatus(`⚠️ ${data.error}`, 'error');
                    captureBtn.disabled = false;
                    return;
                }

                // Valid — show preview
                regPreview.src = base64;
                regPreview.style.display = 'block';
                regVideo.style.display   = 'none';
                capturedImage = base64;

                // Stop stream
                regStream.getTracks().forEach(t => t.stop());
                regStream = null;

                retakeBtn.style.display = 'inline-block';
                captureBtn.style.display = 'none';
                submitRegBtn.disabled = false;
                showCaptureStatus('✅ Face captured successfully! Ready to register.', 'success');

            } catch (err) {
                showCaptureStatus('⚠️ Cannot reach backend. Is Flask running?', 'error');
                captureBtn.disabled = false;
            }
        });
    }

    if (retakeBtn) {
        retakeBtn.addEventListener('click', async () => {
            capturedImage = null;
            regPreview.style.display  = 'none';
            retakeBtn.style.display   = 'none';
            captureBtn.style.display  = 'inline-block';
            captureBtn.disabled       = false;
            submitRegBtn.disabled     = true;
            if (captureStatus) captureStatus.style.display = 'none';

            try {
                regStream = await navigator.mediaDevices.getUserMedia({ video: true });
                regVideo.srcObject = regStream;
                regVideo.style.display = 'block';
                regPlaceholder.style.display = 'none';
            } catch (err) {
                showAlert('Camera access denied: ' + err.message, 'danger');
            }
        });
    }

    if (regForm) {
        regForm.addEventListener('submit', async e => {
            e.preventDefault();
            if (!capturedImage) {
                showAlert('Please capture a face image first.', 'warning');
                return;
            }

            const payload = {
                student_id:  document.getElementById('student-id').value.trim(),
                name:        document.getElementById('student-name').value.trim(),
                department:  document.getElementById('department').value.trim(),
                face_image:  capturedImage
            };

            submitRegBtn.disabled = true;
            submitRegBtn.textContent = 'Registering...';

            try {
                const res  = await fetch(`${API_BASE}/register`, {
                    method:  'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify(payload)
                });
                const data = await res.json();

                if (res.ok) {
                    showAlert(data.message || 'Student registered successfully!', 'success');
                    regForm.reset();
                    capturedImage = null;
                    regPreview.style.display    = 'none';
                    retakeBtn.style.display     = 'none';
                    captureBtn.style.display    = 'inline-block';
                    captureBtn.disabled         = true;
                    regPlaceholder.style.display = 'flex';
                    if (captureStatus) captureStatus.style.display = 'none';
                } else {
                    showAlert(data.error || 'Registration failed.', 'danger');
                    submitRegBtn.disabled = false;
                }
            } catch (err) {
                showAlert('Network error — is the backend running?', 'danger');
                submitRegBtn.disabled = false;
            } finally {
                submitRegBtn.textContent = 'Register Student';
                submitRegBtn.disabled    = false;
            }
        });
    }


    // ==========================================================================
    //  DASHBOARD
    // ==========================================================================
    let pieChart = null;

    async function loadDashboard() {
        try {
            const res  = await fetch(`${API_BASE}/admin/dashboard`);
            const data = await res.json();
            if (!res.ok) { showAlert(data.error || 'Dashboard load failed', 'danger'); return; }

            document.getElementById('stat-total').textContent   = data.total_students;
            document.getElementById('stat-present').textContent = data.present_students;
            document.getElementById('stat-late').textContent    = data.late_students;
            document.getElementById('stat-absent').textContent  = data.absent_students;
            document.getElementById('stat-percent').textContent = data.attendance_percentage + '%';

            // Pie chart
            const ctx = document.getElementById('attendancePieChart');
            if (!ctx) return;
            if (pieChart) pieChart.destroy();
            pieChart = new Chart(ctx, {
                type: 'doughnut',
                data: {
                    labels: ['Present', 'Late Comers', 'Absent'],
                    datasets: [{
                        data: [data.present_students, data.late_students, data.absent_students],
                        backgroundColor: ['#22c55e', '#f59e0b', '#ef4444'],
                        borderWidth: 2,
                        borderColor: '#1e293b'
                    }]
                },
                options: {
                    responsive: true,
                    plugins: {
                        legend: {
                            labels: { color: '#cbd5e1', font: { family: 'Inter' } }
                        }
                    }
                }
            });
        } catch (err) {
            showAlert('Cannot reach backend.', 'danger');
        }
    }

    // Auto-refresh dashboard every 30 seconds when visible
    setInterval(() => {
        const dash = document.getElementById('admin-dashboard');
        if (dash && dash.classList.contains('active')) loadDashboard();
    }, 30000);


    // ==========================================================================
    //  MANAGE STUDENTS
    // ==========================================================================
    async function loadStudents(search = '') {
        const tbody = document.getElementById('students-table-body');
        if (!tbody) return;
        tbody.innerHTML = '<tr><td colspan="5" class="empty-row">Loading...</td></tr>';

        try {
            const url = `${API_BASE}/students` + (search ? `?search=${encodeURIComponent(search)}` : '');
            const res  = await fetch(url);
            const data = await res.json();
            if (!res.ok) { showAlert(data.error || 'Failed to load students', 'danger'); return; }

            const badge = document.getElementById('student-count-badge');
            if (badge) badge.textContent = `${data.length} student${data.length !== 1 ? 's' : ''}`;

            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="5" class="empty-row">No students found</td></tr>';
                return;
            }

            tbody.innerHTML = '';
            data.forEach(student => {
                const created = student.created_at
                    ? new Date(student.created_at).toLocaleDateString()
                    : '—';
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${student.id}</td>
                    <td>${student.name}</td>
                    <td>${student.department}</td>
                    <td>${created}</td>
                    <td>
                        <button class="btn btn-sm btn-edit"   data-id="${student.id}"
                                data-name="${student.name}"   data-dept="${student.department}">Edit</button>
                        <button class="btn btn-sm btn-danger btn-delete" data-id="${student.id}"
                                data-name="${student.name}">Delete</button>
                    </td>
                `;
                tbody.appendChild(tr);
            });

            // Bind Edit buttons
            tbody.querySelectorAll('.btn-edit').forEach(btn => {
                btn.addEventListener('click', () => openEditModal(
                    btn.dataset.id, btn.dataset.name, btn.dataset.dept
                ));
            });

            // Bind Delete buttons
            tbody.querySelectorAll('.btn-delete').forEach(btn => {
                btn.addEventListener('click', () => deleteStudent(btn.dataset.id, btn.dataset.name));
            });

        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="5" class="empty-row">Backend not reachable</td></tr>';
        }
    }

    // Search
    const searchBtn = document.getElementById('btn-search-students');
    const searchInput = document.getElementById('student-search');
    if (searchBtn) {
        searchBtn.addEventListener('click', () => loadStudents(searchInput?.value || ''));
    }
    if (searchInput) {
        searchInput.addEventListener('keyup', e => {
            if (e.key === 'Enter') loadStudents(searchInput.value);
        });
    }

    // Edit Modal
    function openEditModal(id, name, dept) {
        document.getElementById('edit-student-id').value   = id;
        document.getElementById('edit-student-name').value = name;
        document.getElementById('edit-student-dept').value = dept;
        document.getElementById('edit-modal').style.display = 'flex';
    }

    const editForm = document.getElementById('edit-student-form');
    if (editForm) {
        editForm.addEventListener('submit', async e => {
            e.preventDefault();
            const id   = document.getElementById('edit-student-id').value;
            const name = document.getElementById('edit-student-name').value.trim();
            const dept = document.getElementById('edit-student-dept').value.trim();

            try {
                const res  = await fetch(`${API_BASE}/students/${encodeURIComponent(id)}`, {
                    method:  'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify({ name, department: dept })
                });
                const data = await res.json();
                if (res.ok) {
                    showAlert(data.message || 'Student updated', 'success');
                    document.getElementById('edit-modal').style.display = 'none';
                    loadStudents(searchInput?.value || '');
                } else {
                    showAlert(data.error || 'Update failed', 'danger');
                }
            } catch (err) {
                showAlert('Network error', 'danger');
            }
        });
    }

    const closeEditBtn = document.getElementById('close-edit-modal');
    if (closeEditBtn) {
        closeEditBtn.addEventListener('click', () => {
            document.getElementById('edit-modal').style.display = 'none';
        });
    }

    // Close modal on backdrop click
    const editModal = document.getElementById('edit-modal');
    if (editModal) {
        editModal.addEventListener('click', e => {
            if (e.target === editModal) editModal.style.display = 'none';
        });
    }

    async function deleteStudent(id, name) {
        if (!confirm(`Delete student "${name}" (${id})? This will also remove their attendance records.`)) return;

        try {
            const res  = await fetch(`${API_BASE}/students/${encodeURIComponent(id)}`, { method: 'DELETE' });
            const data = await res.json();
            if (res.ok) {
                showAlert(data.message || 'Student deleted', 'success');
                loadStudents(searchInput?.value || '');
            } else {
                showAlert(data.error || 'Delete failed', 'danger');
            }
        } catch (err) {
            showAlert('Network error', 'danger');
        }
    }

    // Manual Attendance
    const manualForm = document.getElementById('manual-attendance-form');
    if (manualForm) {
        manualForm.addEventListener('submit', async e => {
            e.preventDefault();
            const payload = {
                student_id: document.getElementById('manual-student-id').value.trim(),
                status:     document.getElementById('manual-status').value,
                date:       document.getElementById('manual-date').value
            };
            if (!payload.student_id) { showAlert('Enter a student ID', 'warning'); return; }

            try {
                const res  = await fetch(`${API_BASE}/attendance/manual`, {
                    method:  'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify(payload)
                });
                const data = await res.json();
                if (res.ok) {
                    showAlert(data.message || 'Attendance recorded', 'success');
                    manualForm.reset();
                    manualDateEl.value = todayISO;
                } else {
                    showAlert(data.error || 'Failed to record attendance', 'danger');
                }
            } catch (err) {
                showAlert('Network error', 'danger');
            }
        });
    }


    // ==========================================================================
    //  REPORTS
    // ==========================================================================
    let reportData = [];

    function renderReports(rows) {
        const tbody = document.getElementById('report-table-body');
        const summary = document.getElementById('report-summary');
        if (!tbody) return;

        tbody.innerHTML = '';
        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" class="empty-row">No data found for this date</td></tr>';
            if (summary) summary.style.display = 'none';
            return;
        }

        let presentCnt = 0, lateCnt = 0, absentCnt = 0;
        rows.forEach(row => {
            const statusClass =
                row.status === 'Present'    ? 'status-tag-present' :
                row.status === 'Late Comer' ? 'status-tag-late'    : 'status-tag-absent';
            if (row.status === 'Present')    presentCnt++;
            else if (row.status === 'Late Comer') lateCnt++;
            else absentCnt++;

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${row.student_id}</td>
                <td>${row.name}</td>
                <td>${row.department}</td>
                <td>${row.date}</td>
                <td>${row.time}</td>
                <td><span class="status-tag ${statusClass}">${row.status}</span></td>
            `;
            tbody.appendChild(tr);
        });

        // Summary
        if (summary) {
            summary.style.display = 'flex';
            const total = presentCnt + lateCnt + absentCnt;
            const pct   = total > 0 ? Math.round(((presentCnt + lateCnt) / total) * 100) : 0;
            document.getElementById('badge-present').textContent = `Present: ${presentCnt}`;
            document.getElementById('badge-late').textContent    = `Late: ${lateCnt}`;
            document.getElementById('badge-absent').textContent  = `Absent: ${absentCnt}`;
            document.getElementById('badge-pct').textContent     = `Attendance: ${pct}%`;
        }
    }

    const fetchReportBtn = document.getElementById('fetch-report');
    const reportSearch   = document.getElementById('report-search');

    if (fetchReportBtn) {
        fetchReportBtn.addEventListener('click', async () => {
            const date = reportDateEl?.value;
            if (!date) { showAlert('Please select a date', 'warning'); return; }

            try {
                const res  = await fetch(`${API_BASE}/reports?date=${date}`);
                const data = await res.json();
                if (!res.ok) { showAlert(data.error || 'Failed to load report', 'danger'); return; }
                reportData = data;
                renderReports(reportData);
            } catch (err) {
                showAlert('Network error', 'danger');
            }
        });
    }

    if (reportSearch) {
        reportSearch.addEventListener('input', () => {
            const q = reportSearch.value.toLowerCase();
            if (!reportData.length) return;
            const filtered = reportData.filter(r =>
                r.name.toLowerCase().includes(q) ||
                r.student_id.toLowerCase().includes(q)
            );
            renderReports(filtered);
        });
    }

    // Export CSV
    const exportCsvBtn = document.getElementById('export-csv');
    if (exportCsvBtn) {
        exportCsvBtn.addEventListener('click', () => {
            if (!reportData.length) { showAlert('No report data to export.', 'warning'); return; }
            const header = ['Student ID', 'Name', 'Department', 'Date', 'Time', 'Status'];
            const rows   = reportData.map(r =>
                [r.student_id, r.name, r.department, r.date, r.time, r.status]
                    .map(v => `"${String(v).replace(/"/g, '""')}"`)
                    .join(',')
            );
            const csv  = [header.join(','), ...rows].join('\n');
            const blob = new Blob([csv], { type: 'text/csv' });
            const a    = document.createElement('a');
            a.download = `attendance_${reportDateEl?.value || 'report'}.csv`;
            a.href     = URL.createObjectURL(blob);
            a.style.display = 'none';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            showAlert('CSV exported successfully!', 'success');
        });
    }


    // ==========================================================================
    //  SETTINGS & TOOLS
    // ==========================================================================
    async function loadSettings() {
        try {
            const res  = await fetch(`${API_BASE}/admin/settings`);
            const data = await res.json();
            if (!res.ok) return;

            const presentEl = document.getElementById('setting-present');
            const lateEl    = document.getElementById('setting-late');
            const absentEl  = document.getElementById('setting-absent');
            if (presentEl) presentEl.value = data.present_time   || '09:00';
            if (lateEl)    lateEl.value    = data.late_threshold || '09:15';
            if (absentEl)  absentEl.value  = data.absent_threshold || '09:30';
        } catch (err) { /* silent */ }

        loadHolidays();
        loadBackups();
    }

    const timeSettingsForm = document.getElementById('time-settings-form');
    if (timeSettingsForm) {
        timeSettingsForm.addEventListener('submit', async e => {
            e.preventDefault();
            const payload = {
                present_time:      document.getElementById('setting-present').value,
                late_threshold:    document.getElementById('setting-late').value,
                absent_threshold:  document.getElementById('setting-absent').value,
            };

            try {
                const res  = await fetch(`${API_BASE}/admin/settings`, {
                    method:  'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify(payload)
                });
                const data = await res.json();
                showAlert(res.ok ? 'Time settings saved!' : (data.error || 'Save failed'),
                          res.ok ? 'success' : 'danger');
            } catch (err) {
                showAlert('Network error', 'danger');
            }
        });
    }

    // Holidays
    async function loadHolidays() {
        const list = document.getElementById('holiday-list');
        if (!list) return;
        try {
            const res  = await fetch(`${API_BASE}/admin/holidays`);
            const data = await res.json();
            list.innerHTML = '';
            if (!data.length) {
                list.innerHTML = '<li style="color:var(--text-muted);font-size:0.9rem;">No holidays set</li>';
                return;
            }
            data.forEach(h => {
                const li = document.createElement('li');
                li.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:0.4rem 0;border-bottom:1px solid rgba(255,255,255,0.07);';
                li.innerHTML = `
                    <span>${h.date} — ${h.description || '(no description)'}</span>
                    <button class="btn btn-sm btn-danger" data-hid="${h.id}">✕</button>
                `;
                li.querySelector('button').addEventListener('click', async () => {
                    await fetch(`${API_BASE}/admin/holidays?id=${h.id}`, { method: 'DELETE' });
                    loadHolidays();
                });
                list.appendChild(li);
            });
        } catch (err) { /* silent */ }
    }

    const holidayForm = document.getElementById('holiday-form');
    if (holidayForm) {
        holidayForm.addEventListener('submit', async e => {
            e.preventDefault();
            const payload = {
                date:        document.getElementById('holiday-date').value,
                description: document.getElementById('holiday-desc').value.trim()
            };
            try {
                const res  = await fetch(`${API_BASE}/admin/holidays`, {
                    method:  'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify(payload)
                });
                const data = await res.json();
                if (res.ok) {
                    showAlert('Holiday added!', 'success');
                    holidayForm.reset();
                    loadHolidays();
                } else {
                    showAlert(data.error || 'Failed to add holiday', 'danger');
                }
            } catch (err) {
                showAlert('Network error', 'danger');
            }
        });
    }

    // Backups
    async function loadBackups() {
        const tbody = document.getElementById('backup-list');
        if (!tbody) return;
        try {
            const res  = await fetch(`${API_BASE}/admin/backups`);
            const data = await res.json();
            tbody.innerHTML = '';
            if (!data.length) {
                tbody.innerHTML = '<tr><td colspan="2" class="empty-row">No backups yet</td></tr>';
                return;
            }
            data.forEach(b => {
                const tr = document.createElement('tr');
                tr.innerHTML = `<td>${b.timestamp}</td><td>${b.filename}</td>`;
                tbody.appendChild(tr);
            });
        } catch (err) { /* silent */ }
    }

    const backupBtn = document.getElementById('btn-backup');
    if (backupBtn) {
        backupBtn.addEventListener('click', async () => {
            try {
                const res  = await fetch(`${API_BASE}/admin/backup`, { method: 'POST' });
                const data = await res.json();
                showAlert(res.ok ? `Backup created: ${data.filename}` : (data.error || 'Backup failed'),
                          res.ok ? 'success' : 'danger');
                if (res.ok) loadBackups();
            } catch (err) {
                showAlert('Network error', 'danger');
            }
        });
    }


    // ==========================================================================
    //  AUTO-ABSENT: trigger after absent_threshold if not already done today
    // ==========================================================================
    async function checkAutoAbsent() {
        try {
            const settingsRes = await fetch(`${API_BASE}/admin/settings`);
            const settings    = await settingsRes.json();
            const absentThresh = settings.absent_threshold || '09:30';

            const now = new Date();
            const currentHM = now.getHours().toString().padStart(2,'0') + ':' + now.getMinutes().toString().padStart(2,'0');

            const storageKey = `auto_absent_done_${now.toISOString().split('T')[0]}`;
            if (currentHM >= absentThresh && !localStorage.getItem(storageKey)) {
                const res = await fetch(`${API_BASE}/attendance/auto_absent`, { method: 'POST' });
                const data = await res.json();
                if (res.ok && data.count > 0) {
                    console.log(`[AutoAbsent] ${data.message}`);
                }
                // Only run once per day
                localStorage.setItem(storageKey, '1');
            }
        } catch (err) { /* silent — backend might not be up */ }
    }

    // Run auto-absent check on load and then every 5 minutes
    checkAutoAbsent();
    setInterval(checkAutoAbsent, 5 * 60 * 1000);

    // ==========================================================================
    //  INIT: load settings when Settings tab is first shown
    // ==========================================================================
    const settingsNavLink = document.getElementById('nav-settings');
    if (settingsNavLink) {
        // Eagerly load settings on page load for the time inputs to be populated
        loadSettings();
    }

});

// =============================================================================
//  Smart Attendance System – app.js
//  No authentication required. All features are open.
// =============================================================================

// 1 & 2 & 3: Detect the current host automatically. Use 127.0.0.1 for localhost, else use current IP.
const host = window.location.hostname;
const isLocalhost = host === 'localhost' || host === '127.0.0.1';
const API_BASE = isLocalhost ? 'http://127.0.0.1:5000/api' : `http://${host}:5000/api`;

document.addEventListener('DOMContentLoaded', () => {
    let pieChart = null;

    // ─── Theme Management ──────────────────────────────────────────────────
    const themeToggleBtn = document.getElementById('theme-toggle');
    let currentTheme = localStorage.getItem('theme') || 'dark';

    function updateChartTheme() {
        if (typeof pieChart !== 'undefined' && pieChart) {
            pieChart.options.plugins.legend.labels.color = currentTheme === 'light' ? '#475569' : '#cbd5e1';
            pieChart.data.datasets[0].borderColor = currentTheme === 'light' ? '#ffffff' : '#1e293b';
            pieChart.update();
        }
    }

    function applyTheme(theme) {
        if (theme === 'light') {
            document.documentElement.setAttribute('data-theme', 'light');
            document.body.setAttribute('data-theme', 'light');
            if (themeToggleBtn) themeToggleBtn.innerHTML = '🌙 Dark Mode';
        } else {
            document.documentElement.removeAttribute('data-theme');
            document.body.removeAttribute('data-theme');
            if (themeToggleBtn) themeToggleBtn.innerHTML = '☀️ Light Mode';
        }
        currentTheme = theme;
        localStorage.setItem('theme', theme);
        updateChartTheme();
    }

    // Initialize theme on load
    applyTheme(currentTheme);

    if (themeToggleBtn) {
        themeToggleBtn.addEventListener('click', () => {
            const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
            applyTheme(newTheme);
        });
    }

    // ─── Set today's date on manual attendance and report inputs ───────────
    const todayISO = new Date().toISOString().split('T')[0];
    const manualDateEl = document.getElementById('manual-date');
    if (manualDateEl) manualDateEl.value = todayISO;
    const reportFromDateEl = document.getElementById('report-from-date');
    const reportToDateEl = document.getElementById('report-to-date');
    if (reportFromDateEl) reportFromDateEl.value = todayISO;
    if (reportToDateEl) reportToDateEl.value = todayISO;

    // Load reports automatically on page load
    setTimeout(() => {
        fetchReportsForDateRange();
    }, 500);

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
            if (id === 'admin-dashboard') loadDashboard();
            if (id === 'admin-settings') loadSettings();
        });
    });

    const navBtnManageStudents = document.getElementById('nav-btn-manage-students');
    if (navBtnManageStudents) {
        navBtnManageStudents.addEventListener('click', (e) => {
            if (e) e.preventDefault();
            navLinks.forEach(l => l.classList.remove('active'));
            sections.forEach(s => {
                s.classList.remove('active');
                if (s.id === 'student-management') s.classList.add('active');
            });
            loadStudents();
        });
    }

    // ==========================================================================
    //  LIVE ATTENDANCE  (getUserMedia → video element → canvas frame capture)
    // ==========================================================================
    let cameraActive = false;
    let cameraStream = null;   // MediaStream from getUserMedia
    let cameraInterval = null;   // setInterval handle
    let isScanning = false;  // guard against concurrent requests

    const videoEl = document.getElementById('camera-feed');
    const captureCanvas = document.getElementById('capture-canvas');
    const camPlaceholder = document.getElementById('camera-placeholder');
    const statusOverlay = document.getElementById('attendance-status');
    const statusIcon = document.getElementById('status-icon');
    const statusText = document.getElementById('status-text');
    const toggleBtn = document.getElementById('toggle-camera-btn');
    const scansBody = document.getElementById('recent-scans-body');

    // ── Coloured status overlay above the video ────────────────────────────
    function setStatus(icon, text, colorClass) {
        if (!statusOverlay) return;
        statusOverlay.style.display = 'flex';
        statusOverlay.className = 'camera-overlay';
        if (colorClass) statusOverlay.classList.add(colorClass);
        if (statusIcon) statusIcon.textContent = icon;
        if (statusText) statusText.textContent = text;
    }

    // ── Capture one JPEG frame from the live <video> element ───────────────
    function captureFrame() {
        if (!videoEl || !videoEl.videoWidth) return null;
        captureCanvas.width = videoEl.videoWidth;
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
            const res = await fetch(`${API_BASE}/attendance`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ face_image: base64Image })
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
                case 'Already Present Today':
                case 'Duplicate Attendance':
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
        if (!scansBody) return;
        const emptyRow = scansBody.querySelector('.empty-row');
        if (emptyRow) {
            const tr = emptyRow.closest('tr');
            if (tr) tr.remove();
        }

        const tagClass =
            attStatus === 'Present' ? 'status-tag-present' :
                attStatus === 'Late Comer' ? 'status-tag-late' : 'status-tag-absent';

        const rowHTML = `
            <tr>
                <td>${name}</td>
                <td>${id}</td>
                <td>${time}</td>
                <td><span class="status-tag ${tagClass}">${attStatus}</span></td>
            </tr>
        `;

        scansBody.insertAdjacentHTML('afterbegin', rowHTML);

        while (scansBody.children.length > 20) {
            scansBody.removeChild(scansBody.lastChild);
        }
    }

    // ── Start / Stop Camera button ────────────────────────────────────────
    if (toggleBtn) {
        toggleBtn.addEventListener('click', async () => {
            if (!cameraActive) {
                // ── START ──
                // 7. Add compatibility checks for mobile browsers where needed.
                if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                    showAlert('Camera API is not supported in this browser. Please ensure you are using HTTPS or localhost.', 'danger', null, 8000);
                    return;
                }

                try {
                    // 5 & 6: Fix mobile camera support using navigator.mediaDevices.getUserMedia() and handle browser permission requests correctly.
                    cameraStream = await navigator.mediaDevices.getUserMedia({
                        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
                        audio: false
                    });

                    videoEl.srcObject = cameraStream;
                    videoEl.style.display = 'block';
                    if (camPlaceholder) camPlaceholder.style.display = 'none';

                    cameraActive = true;
                    toggleBtn.textContent = 'Stop Camera';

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
                if (cameraInterval) {
                    clearInterval(cameraInterval);
                    cameraInterval = null;
                }
                isScanning = false;

                if (cameraStream) {
                    cameraStream.getTracks().forEach(t => t.stop());
                    cameraStream = null;
                }

                videoEl.srcObject = null;
                videoEl.style.display = 'none';

                // Clear video preview completely
                if (captureCanvas) {
                    const ctx = captureCanvas.getContext('2d');
                    ctx.clearRect(0, 0, captureCanvas.width, captureCanvas.height);
                }

                if (camPlaceholder) camPlaceholder.style.display = 'flex';
                if (statusOverlay) statusOverlay.style.display = 'none';
                toggleBtn.textContent = 'Start Camera';
            }
        });
    }


    // ==========================================================================
    //  STUDENT REGISTRATION
    // ==========================================================================
    let regStream = null;
    let capturedImage = null;
    const regVideo = document.getElementById('registration-video');
    const regCanvas = document.getElementById('registration-canvas');
    const regPreview = document.getElementById('registration-preview');
    const regPlaceholder = document.getElementById('registration-placeholder');
    const captureBtn = document.getElementById('capture-face');
    const retakeBtn = document.getElementById('retake-face');
    const startCamBtn = document.getElementById('start-reg-camera');
    const submitRegBtn = document.getElementById('submit-reg');
    const captureStatus = document.getElementById('capture-status-box');
    const regForm = document.getElementById('registration-form');

    function showCaptureStatus(message, type) {
        if (!captureStatus) return;
        captureStatus.style.display = 'block';
        captureStatus.className = `capture-status-box capture-status-${type}`;
        captureStatus.textContent = message;
    }

    let regCamActive = false;

    async function startRegCamera() {
        if (regCamActive) return;
        if (startCamBtn) startCamBtn.disabled = true;

        // 7. Add compatibility checks for mobile browsers where needed.
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            showAlert('Camera API not supported in this browser context (requires HTTPS or localhost).', 'danger');
            if (startCamBtn) startCamBtn.disabled = false;
            return;
        }

        try {
            // 5 & 6: Fix mobile camera support using navigator.mediaDevices.getUserMedia() and handle browser permission requests correctly.
            regStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
            regVideo.srcObject = regStream;

            await new Promise(resolve => {
                regVideo.onloadedmetadata = () => {
                    regVideo.play().catch(() => { });
                    resolve();
                };
            });

            regVideo.style.display = 'block';
            regPlaceholder.style.display = 'none';
            regPreview.style.display = 'none';
            regPreview.removeAttribute('src');
            captureBtn.style.display = 'inline-block';
            captureBtn.disabled = false;
            retakeBtn.style.display = 'none';
            submitRegBtn.disabled = true;
            capturedImage = null;
            if (captureStatus) captureStatus.style.display = 'none';

            regCamActive = true;
            if (startCamBtn) {
                startCamBtn.textContent = 'Stop Camera';
                startCamBtn.disabled = false;
            }
        } catch (err) {
            showAlert('Camera access denied: ' + err.message, 'danger');
            if (startCamBtn) startCamBtn.disabled = false;
        }
    }

    function stopRegCamera(keepPreview = false) {
        if (regStream) {
            regStream.getTracks().forEach(t => t.stop());
            regStream = null;
        }
        regVideo.srcObject = null;
        regVideo.style.display = 'none';

        if (!keepPreview) {
            regPlaceholder.style.display = 'flex';
            regPreview.style.display = 'none';
            regPreview.removeAttribute('src');
            capturedImage = null;
            captureBtn.style.display = 'inline-block';
            captureBtn.disabled = true;
            retakeBtn.style.display = 'none';
            submitRegBtn.disabled = true;
            if (captureStatus) captureStatus.style.display = 'none';
        }

        regCamActive = false;
        if (startCamBtn) startCamBtn.textContent = 'Start Camera';
    }

    if (startCamBtn) {
        startCamBtn.addEventListener('click', async () => {
            if (!regCamActive) {
                await startRegCamera();
            } else {
                stopRegCamera();
            }
        });
    }

    if (captureBtn) {
        captureBtn.addEventListener('click', async () => {
            if (!regStream) return;
            regCanvas.width = regVideo.videoWidth;
            regCanvas.height = regVideo.videoHeight;
            regCanvas.getContext('2d').drawImage(regVideo, 0, 0);
            const base64 = regCanvas.toDataURL('image/jpeg', 0.85);

            showCaptureStatus('⏳ Validating face quality...', 'info');
            captureBtn.disabled = true;

            try {
                const res = await fetch(`${API_BASE}/validate_face`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ face_image: base64 })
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
                regVideo.style.display = 'none';
                capturedImage = base64;

                // Automatically stop the webcam, release all media tracks, reset the button
                stopRegCamera(true);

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
            await startRegCamera();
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
                student_id: document.getElementById('student-id').value.trim(),
                name: document.getElementById('student-name').value.trim(),
                department: document.getElementById('department').value.trim(),
                year: document.getElementById('year').value.trim(),
                section: document.getElementById('section').value.trim(),
                mother_name: document.getElementById('mother-name').value.trim(),
                father_name: document.getElementById('father-name').value.trim(),
                parent_contact: document.getElementById('parent-contact').value.trim(),
                sibling_name: document.getElementById('sibling-name').value.trim() || 'NIL',
                face_image: capturedImage
            };

            if (!/^\d{10,15}$/.test(payload.parent_contact)) {
                showAlert('Please enter a valid Parent Contact Number (10 to 15 digits).', 'warning');
                return;
            }

            submitRegBtn.disabled = true;
            submitRegBtn.textContent = 'Registering...';

            try {
                const res = await fetch(`${API_BASE}/register`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const data = await res.json();

                if (res.ok) {
                    showAlert(data.message || 'Student registered successfully!', 'success');
                    regForm.reset();
                    capturedImage = null;
                    regPreview.style.display = 'none';
                    retakeBtn.style.display = 'none';
                    captureBtn.style.display = 'inline-block';
                    captureBtn.disabled = true;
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
                submitRegBtn.disabled = false;
            }
        });
    }


    // ==========================================================================
    //  DASHBOARD
    // ==========================================================================

    async function loadDashboard() {
        try {
            const res = await fetch(`${API_BASE}/admin/dashboard`);
            const data = await res.json();
            if (!res.ok) { showAlert(data.error || 'Dashboard load failed', 'danger'); return; }

            document.getElementById('stat-total').textContent = data.total_students;
            document.getElementById('stat-present').textContent = data.present_students;
            document.getElementById('stat-late').textContent = data.late_students;
            document.getElementById('stat-absent').textContent = data.absent_students;
            document.getElementById('stat-percent').textContent = data.attendance_percentage + '%';

            // Doughnut chart
            const ctx = document.getElementById('attendancePieChart');
            if (!ctx) return;

            // Update HTML center text
            const centerVal = document.getElementById('chart-center-val');
            if (centerVal) centerVal.textContent = data.attendance_percentage + '%';

            if (pieChart) pieChart.destroy();

            pieChart = new Chart(ctx, {
                type: 'doughnut',
                data: {
                    labels: ['Present', 'Late Comers', 'Absent'],
                    datasets: [{
                        data: [data.present_students, data.late_students, data.absent_students],
                        backgroundColor: ['#2ecc71', '#f1c40f', '#ff5b6e'],
                        borderWidth: 0,
                        hoverOffset: 4
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: '75%',
                    animation: {
                        animateScale: true,
                        animateRotate: true,
                        duration: 1500,
                        easing: 'easeOutQuart'
                    },
                    plugins: {
                        legend: {
                            position: 'bottom',
                            labels: {
                                color: currentTheme === 'light' ? '#334155' : '#9db7d8',
                                font: { family: 'Inter', size: 13 },
                                padding: 20,
                                usePointStyle: true,
                                pointStyle: 'circle'
                            }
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
            const res = await fetch(url);
            const data = await res.json();
            if (!res.ok) { showAlert(data.error || 'Failed to load students', 'danger'); return; }

            const badge = document.getElementById('student-count-badge');
            if (badge) badge.textContent = `${data.length} student${data.length !== 1 ? 's' : ''}`;

            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7" class="empty-row">No students found</td></tr>';
                return;
            }

            tbody.innerHTML = '';
            data.forEach(student => {
                const tr = document.createElement('tr');
                tr.style.cursor = 'pointer';
                tr.innerHTML = `
                    <td class="student-cell" data-id="${student.id}"><div style="width:40px;height:40px;border-radius:50%;background:#334155;display:flex;align-items:center;justify-content:center;font-size:1.2rem;">👤</div></td>
                    <td class="student-cell" data-id="${student.id}">${student.name}</td>
                    <td class="student-cell" data-id="${student.id}">${student.id}</td>
                    <td class="student-cell">${student.department}</td>
                    <td class="student-cell">${student.year || '-'}</td>
                    <td class="student-cell">${student.section || '-'}</td>
                    <td>
                        <button class="btn btn-sm btn-danger btn-delete" data-id="${student.id}" data-name="${student.name}">Delete</button>
                    </td>
                `;
                tr.addEventListener('click', () => {
                    loadStudentProfile(student.id);
                });
                tbody.appendChild(tr);
            });

            // Bind Delete buttons
            tbody.querySelectorAll('.btn-delete').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    deleteStudent(btn.dataset.id, btn.dataset.name);
                });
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
    function openEditModal(id, name, dept, year, section, mother, father, contact, sibling) {
        document.getElementById('edit-student-id').value = id;
        document.getElementById('edit-student-name').value = name;
        document.getElementById('edit-student-dept').value = dept;
        document.getElementById('edit-student-year').value = year;
        document.getElementById('edit-student-section').value = section;
        document.getElementById('edit-student-mother').value = mother;
        document.getElementById('edit-student-father').value = father;
        document.getElementById('edit-student-contact').value = contact;
        document.getElementById('edit-student-sibling').value = sibling === 'NIL' ? '' : sibling;
        document.getElementById('edit-modal').style.display = 'flex';
    }

    const editForm = document.getElementById('edit-student-form');
    if (editForm) {
        editForm.addEventListener('submit', async e => {
            e.preventDefault();
            const originalId = document.getElementById('btn-edit-profile').dataset.id;
            const newId = document.getElementById('edit-student-id').value.trim();
            const name = document.getElementById('edit-student-name').value.trim();
            const dept = document.getElementById('edit-student-dept').value.trim();
            const year = document.getElementById('edit-student-year').value.trim();
            const section = document.getElementById('edit-student-section').value.trim();
            const mother = document.getElementById('edit-student-mother').value.trim();
            const father = document.getElementById('edit-student-father').value.trim();
            const contact = document.getElementById('edit-student-contact').value.trim();
            const sibling = document.getElementById('edit-student-sibling').value.trim() || 'NIL';

            if (!/^\d{10,15}$/.test(contact)) {
                showAlert('Please enter a valid Parent Contact Number (10 to 15 digits).', 'warning');
                return;
            }

            try {
                const res = await fetch(`${API_BASE}/students/${encodeURIComponent(originalId)}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name, department: dept, year, section,
                        mother_name: mother, father_name: father,
                        parent_contact: contact, sibling_name: sibling,
                        id: newId
                    })
                });
                const data = await res.json();
                if (res.ok) {
                    showAlert(data.message || 'Student updated', 'success');
                    document.getElementById('edit-modal').style.display = 'none';
                    loadStudents(searchInput?.value || '');

                    // If the profile page is currently active for this student, reload it
                    const profileSection = document.getElementById('student-profile');
                    if (profileSection && profileSection.classList.contains('active')) {
                        loadStudentProfile(originalId);
                    }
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
            const res = await fetch(`${API_BASE}/students/${encodeURIComponent(id)}`, { method: 'DELETE' });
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

    // Student Profile
    async function loadStudentProfile(studentId) {
        try {
            const res = await fetch(`${API_BASE}/students/${encodeURIComponent(studentId)}/profile`);
            const data = await res.json();
            if (!res.ok) { showAlert(data.error || 'Failed to load profile', 'danger'); return; }

            const stu = data.student;
            const att = data.attendance;

            const editBtn = document.getElementById('btn-edit-profile');
            if (editBtn) {
                editBtn.dataset.id = stu.id;
                editBtn.dataset.name = stu.name;
                editBtn.dataset.dept = stu.department;
                editBtn.dataset.year = stu.year || '';
                editBtn.dataset.section = stu.section || '';
                editBtn.dataset.mother = stu.mother_name || '';
                editBtn.dataset.father = stu.father_name || '';
                editBtn.dataset.contact = stu.parent_contact || '';
                editBtn.dataset.sibling = stu.sibling_name || '';
            }

            document.getElementById('profile-id').textContent = stu.id;
            document.getElementById('profile-name').textContent = stu.name;
            document.getElementById('profile-dept').textContent = stu.department;
            document.getElementById('profile-year').textContent = stu.year || '-';
            document.getElementById('profile-section').textContent = stu.section || '-';
            document.getElementById('profile-mother').textContent = stu.mother_name || '-';
            document.getElementById('profile-father').textContent = stu.father_name || '-';
            document.getElementById('profile-contact').textContent = stu.parent_contact || '-';
            document.getElementById('profile-sibling').textContent = stu.sibling_name || '-';
            document.getElementById('profile-reg-date').textContent = new Date(stu.created_at).toLocaleString();

            document.getElementById('profile-att-pct').textContent = `${att.percentage}%`;
            document.getElementById('profile-att-present').textContent = att.total_present;
            document.getElementById('profile-att-absent').textContent = att.total_absent;
            document.getElementById('profile-att-late').textContent = att.total_late;
            document.getElementById('profile-last-att').textContent = att.last_attendance;

            navLinks.forEach(l => l.classList.remove('active'));
            sections.forEach(s => s.classList.toggle('active', s.id === 'student-profile'));

        } catch (err) {
            showAlert('Network error', 'danger');
        }
    }

    const backToStudentsBtn = document.getElementById('btn-back-to-students');
    if (backToStudentsBtn) {
        backToStudentsBtn.addEventListener('click', (e) => {
            if (e) e.preventDefault();
            sections.forEach(s => {
                s.classList.remove('active');
                if (s.id === 'student-management') s.classList.add('active');
            });
        });
    }

    document.addEventListener('click', (e) => {
        const editBtn = e.target.closest('#btn-edit-profile');
        if (editBtn) {
            e.preventDefault();
            openEditModal(
                editBtn.dataset.id, editBtn.dataset.name, editBtn.dataset.dept,
                editBtn.dataset.year, editBtn.dataset.section, editBtn.dataset.mother,
                editBtn.dataset.father, editBtn.dataset.contact, editBtn.dataset.sibling
            );
        }
    });

    // Manual Attendance
    const manualForm = document.getElementById('manual-attendance-form');
    if (manualForm) {
        manualForm.addEventListener('submit', async e => {
            e.preventDefault();
            const payload = {
                student_id: document.getElementById('manual-student-id').value.trim(),
                status: document.getElementById('manual-status').value,
                date: document.getElementById('manual-date').value
            };
            if (!payload.student_id) { showAlert('Enter a student ID', 'warning'); return; }

            try {
                const res = await fetch(`${API_BASE}/attendance/manual`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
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

    function filterReports() {
        const q = (document.getElementById('report-search')?.value || '').toLowerCase();

        const filtered = reportData.filter(r => {
            return r.name.toLowerCase().includes(q) || r.student_id.toLowerCase().includes(q);
        });

        renderReports(filtered);
    }

    function renderReports(rows) {
        const tbody = document.getElementById('report-table-body');
        const summary = document.getElementById('report-summary');
        if (!tbody) return;

        tbody.innerHTML = '';
        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" class="empty-row" style="padding:3rem 0; font-size:1.1rem; color:var(--text-muted);">No records found matching criteria</td></tr>';
            if (summary) {
                document.getElementById('summary-present').textContent = '0';
                document.getElementById('summary-absent').textContent = '0';
                document.getElementById('summary-late').textContent = '0';
                document.getElementById('summary-total').textContent = '0';
            }
            return;
        }

        let presentCnt = 0, lateCnt = 0, absentCnt = 0;
        rows.forEach(row => {
            const statusClass =
                row.status === 'Present' ? 'status-tag-present' :
                    row.status === 'Late Comer' ? 'status-tag-late' : 'status-tag-absent';
            if (row.status === 'Present') presentCnt++;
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

        if (summary) {
            summary.style.display = 'flex';
            const total = presentCnt + lateCnt + absentCnt;
            document.getElementById('summary-present').textContent = presentCnt;
            document.getElementById('summary-absent').textContent = absentCnt;
            document.getElementById('summary-late').textContent = lateCnt;
            document.getElementById('summary-total').textContent = total;
        }
    }

    async function fetchReportsForDateRange() {
        const fromDate = document.getElementById('report-from-date')?.value;
        const toDate = document.getElementById('report-to-date')?.value;
        if (!fromDate || !toDate) return;

        try {
            const start = new Date(fromDate);
            const end = new Date(toDate);
            if (start > end) {
                showAlert('From Date cannot be after To Date', 'warning');
                return;
            }

            let allData = [];
            let currentDate = new Date(start);

            // Loop through each date
            while (currentDate <= end) {
                const dateStr = currentDate.toISOString().split('T')[0];
                const res = await fetch(`${API_BASE}/reports?date=${dateStr}`);
                if (res.ok) {
                    const data = await res.json();
                    allData = allData.concat(data);
                }
                currentDate.setDate(currentDate.getDate() + 1);
            }

            reportData = allData;
            filterReports();
        } catch (err) {
            showAlert('Network error fetching reports', 'danger');
        }
    }

    const filterInputs = ['report-from-date', 'report-to-date', 'report-search'];
    filterInputs.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener(id === 'report-search' ? 'input' : 'change', () => {
                if (id === 'report-from-date' || id === 'report-to-date') {
                    fetchReportsForDateRange();
                } else {
                    filterReports();
                }
            });
        }
    });

    const fetchReportsBtn = document.getElementById('btn-fetch-reports');
    if (fetchReportsBtn) {
        fetchReportsBtn.addEventListener('click', () => {
            fetchReportsForDateRange();
        });
    }

    const exportCsvBtn = document.getElementById('btn-export-csv');
    if (exportCsvBtn) {
        exportCsvBtn.addEventListener('click', () => {
            const q = (document.getElementById('report-search')?.value || '').toLowerCase();
            const filtered = reportData.filter(r =>
                r.name.toLowerCase().includes(q) || r.student_id.toLowerCase().includes(q)
            );

            if (!filtered.length) { showAlert('No report data to export.', 'warning'); return; }
            const header = ['Student ID', 'Name', 'Department', 'Date', 'Time', 'Status'];
            const rows = filtered.map(r =>
                [r.student_id, r.name, r.department, r.date, r.time, r.status]
                    .map(v => `"${String(v).replace(/"/g, '""')}"`)
                    .join(',')
            );
            const csv = [header.join(','), ...rows].join('\n');
            const blob = new Blob([csv], { type: 'text/csv' });
            const a = document.createElement('a');
            a.download = `attendance_report.csv`;
            a.href = URL.createObjectURL(blob);
            a.style.display = 'none';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            showAlert('CSV exported successfully!', 'success');
        });
    }

    const exportPdfBtn = document.getElementById('btn-export-pdf');
    if (exportPdfBtn) {
        exportPdfBtn.addEventListener('click', () => {
            const q = (document.getElementById('report-search')?.value || '').toLowerCase();
            const filtered = reportData.filter(r =>
                r.name.toLowerCase().includes(q) || r.student_id.toLowerCase().includes(q)
            );

            if (!filtered.length) { showAlert('No report data to export.', 'warning'); return; }

            if (typeof window.jspdf !== 'undefined') {
                const { jsPDF } = window.jspdf;
                const doc = new jsPDF();

                doc.setFontSize(18);
                doc.text('Smart Attendance Report', 14, 22);

                doc.setFontSize(11);
                const fromD = document.getElementById('report-from-date')?.value || '';
                const toD = document.getElementById('report-to-date')?.value || '';
                doc.text(`Date Range: ${fromD} to ${toD}`, 14, 30);

                const tableColumn = ["ID", "Name", "Dept", "Date", "Time", "Status"];
                const tableRows = [];

                filtered.forEach(r => {
                    const rowData = [
                        r.student_id, r.name, r.department, r.date, r.time, r.status
                    ];
                    tableRows.push(rowData);
                });

                doc.autoTable({
                    head: [tableColumn],
                    body: tableRows,
                    startY: 35,
                    theme: 'grid',
                    styles: { fontSize: 9 },
                    headStyles: { fillColor: [51, 65, 85] }
                });

                doc.save(`attendance_${fromD || 'report'}.pdf`);
                showAlert('PDF exported successfully!', 'success');
            } else {
                showAlert('PDF library failed to load. Try checking your internet connection.', 'danger');
            }
        });
    }


    // ==========================================================================
    //  SETTINGS & TOOLS
    // ==========================================================================
    async function loadSettings() {
        try {
            const res = await fetch(`${API_BASE}/admin/settings`);
            const data = await res.json();
            if (!res.ok) return;

            const presentEl = document.getElementById('setting-present');
            const lateEl = document.getElementById('setting-late');
            const absentEl = document.getElementById('setting-absent');
            if (presentEl) presentEl.value = data.present_time || '09:00';
            if (lateEl) lateEl.value = data.late_threshold || '09:15';
            if (absentEl) absentEl.value = data.absent_threshold || '09:30';
        } catch (err) { /* silent */ }

        loadHolidays();
        loadBackups();
    }

    const timeSettingsForm = document.getElementById('time-settings-form');
    if (timeSettingsForm) {
        timeSettingsForm.addEventListener('submit', async e => {
            e.preventDefault();
            const payload = {
                present_time: document.getElementById('setting-present').value,
                late_threshold: document.getElementById('setting-late').value,
                absent_threshold: document.getElementById('setting-absent').value,
            };

            try {
                const res = await fetch(`${API_BASE}/admin/settings`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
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
            const res = await fetch(`${API_BASE}/admin/holidays`);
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
                date: document.getElementById('holiday-date').value,
                description: document.getElementById('holiday-desc').value.trim()
            };
            try {
                const res = await fetch(`${API_BASE}/admin/holidays`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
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
            const res = await fetch(`${API_BASE}/admin/backups`);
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
                const res = await fetch(`${API_BASE}/admin/backup`, { method: 'POST' });
                const data = await res.json();
                showAlert(res.ok ? `Backup created: ${data.filename}` : (data.error || 'Backup failed'),
                    res.ok ? 'success' : 'danger');
                if (res.ok) loadBackups();
            } catch (err) {
                showAlert('Network error', 'danger');
            }
        });
    }


    // Auto-absent removed completely per FIX 4

    // ==========================================================================
    //  INIT: load settings when Settings tab is first shown
    // ==========================================================================
    const settingsNavLink = document.getElementById('nav-settings');
    if (settingsNavLink) {
        // Eagerly load settings on page load for the time inputs to be populated
        loadSettings();
    }

});

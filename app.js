document.addEventListener('DOMContentLoaded', () => {

    // ─── Navigation ───────────────────────────────────────
    const navLinks = document.querySelectorAll('.nav-link');
    const sections = document.querySelectorAll('.section');

    navLinks.forEach(link => {
        link.addEventListener('click', e => {
            e.preventDefault();
            navLinks.forEach(l => l.classList.remove('active'));
            link.classList.add('active');
            const id = link.getAttribute('data-target');
            sections.forEach(s => s.classList.toggle('active', s.id === id));
        });
    });

    const API_BASE = 'http://localhost:5000/api';

    // ─── ALERT SYSTEM ─────────────────────────────────────
    // One alert at a time per ID. Supports:
    //   'success' (green) | 'danger' (red) | 'warning' (yellow) | 'orange' | 'info' (blue)
    let activeAlerts = {};  // id → alertDiv

    const ALERT_ICONS = {
        success: '✅',
        danger:  '⛔',
        warning: '⚠️',
        orange:  '🟠',
        info:    'ℹ️'
    };

    function showAlert(message, type, id = null, duration = 4500, progress = null) {
        const container = document.getElementById('alert-container');
        if (!container) return;

        // If same-id alert exists, update it rather than creating a new one
        if (id && activeAlerts[id]) {
            const alertDiv = activeAlerts[id];
            alertDiv.className = `alert alert-${type}`;

            const iconSpan = alertDiv.querySelector('.alert-icon');
            if (iconSpan) iconSpan.textContent = ALERT_ICONS[type] || 'ℹ️';

            const msgSpan = alertDiv.querySelector('.alert-msg');
            if (msgSpan) {
                msgSpan.innerHTML = buildMsgHTML(message, progress);
            }

            if (alertDiv._timeoutId) clearTimeout(alertDiv._timeoutId);
            if (duration !== Infinity) {
                alertDiv._timeoutId = setTimeout(() => dismissAlert(alertDiv, id), duration);
            }
            return;
        }

        const alertDiv = document.createElement('div');
        alertDiv.className = `alert alert-${type}`;
        alertDiv.innerHTML = `
            <span class="alert-icon">${ALERT_ICONS[type] || 'ℹ️'}</span>
            <span class="alert-msg">${buildMsgHTML(message, progress)}</span>
            <button class="alert-close" aria-label="Dismiss">✕</button>
        `;
        alertDiv.querySelector('.alert-close').addEventListener('click', () => dismissAlert(alertDiv, id));

        container.appendChild(alertDiv);
        if (id) activeAlerts[id] = alertDiv;

        if (duration !== Infinity) {
            alertDiv._timeoutId = setTimeout(() => dismissAlert(alertDiv, id), duration);
        }
    }

    function buildMsgHTML(message, progress) {
        if (progress !== null) {
            return `<div>${message}</div>
                <div class="scan-progress-bar-container">
                    <div class="scan-progress-bar" style="width: ${progress}%"></div>
                </div>`;
        }
        return message;
    }

    function dismissAlert(alertDiv, id) {
        if (!alertDiv || !alertDiv.parentElement) return;
        alertDiv.classList.add('alert-out');
        setTimeout(() => {
            alertDiv.remove();
            if (id && activeAlerts[id] === alertDiv) delete activeAlerts[id];
        }, 400);
    }

    function clearAlert(id) {
        if (activeAlerts[id]) {
            dismissAlert(activeAlerts[id], id);
        }
    }

    function clearAllAlerts() {
        Object.keys(activeAlerts).forEach(id => clearAlert(id));
        // Also clear any untracked alerts
        document.querySelectorAll('.alert').forEach(el => {
            el.classList.add('alert-out');
            setTimeout(() => el.remove(), 400);
        });
        activeAlerts = {};
    }

    // ─── DATE ─────────────────────────────────────────────
    const dateInput = document.getElementById('report-date');
    if (dateInput) dateInput.valueAsDate = new Date();

    // ─── REGISTRATION ─────────────────────────────────────
    const regVideo        = document.getElementById('registration-video');
    const regCanvas       = document.getElementById('registration-canvas');
    const regPreview      = document.getElementById('registration-preview');
    const startRegCamBtn  = document.getElementById('start-reg-camera');
    const captureFaceBtn  = document.getElementById('capture-face');
    const retakeFaceBtn   = document.getElementById('retake-face');
    const regPlaceholder  = document.getElementById('registration-placeholder');
    const captureStatusBox = document.getElementById('capture-status-box');
    const regForm         = document.getElementById('registration-form');
    const submitRegBtn    = document.getElementById('submit-reg');

    let regCameraStream = null;
    let capturedImageBase64 = null; // single validated image

    function setCaptureStatusBox(message, type) {
        // type: 'success' | 'error' | 'info'
        captureStatusBox.className = `capture-status-box capture-status-${type}`;
        captureStatusBox.textContent = message;
        captureStatusBox.style.display = 'block';
    }

    function resetRegistrationUI() {
        capturedImageBase64 = null;
        submitRegBtn.disabled = true;
        retakeFaceBtn.style.display = 'none';
        captureFaceBtn.style.display = 'inline-flex';
        captureStatusBox.style.display = 'none';
        if (regPreview) regPreview.style.display = 'none';
        if (regVideo) regVideo.style.display = regCameraStream ? 'block' : 'none';
        if (regPlaceholder) regPlaceholder.style.display = regCameraStream ? 'none' : 'flex';
    }

    if (startRegCamBtn) {
        startRegCamBtn.addEventListener('click', async () => {
            if (!regCameraStream) {
                try {
                    regCameraStream = await navigator.mediaDevices.getUserMedia({
                        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }
                    });
                    regVideo.srcObject = regCameraStream;
                    regVideo.style.display = 'block';
                    regPlaceholder.style.display = 'none';
                    if (regPreview) regPreview.style.display = 'none';
                    captureFaceBtn.disabled = false;
                    startRegCamBtn.textContent = 'Stop Camera';
                    startRegCamBtn.classList.add('btn-danger');
                    captureStatusBox.style.display = 'none';
                } catch {
                    showAlert('Camera access denied. Please allow camera permissions.', 'danger', 'reg-cam', 6000);
                }
            } else {
                // Stop camera
                regCameraStream.getTracks().forEach(t => t.stop());
                regCameraStream = null;
                regVideo.style.display = 'none';
                regPlaceholder.style.display = 'flex';
                captureFaceBtn.disabled = true;
                startRegCamBtn.textContent = 'Start Camera';
                startRegCamBtn.classList.remove('btn-danger');
                resetRegistrationUI();
            }
        });
    }

    if (captureFaceBtn) {
        captureFaceBtn.addEventListener('click', async () => {
            if (!regCameraStream) return;

            captureFaceBtn.textContent = 'Validating…';
            captureFaceBtn.disabled = true;
            captureStatusBox.style.display = 'none';

            // Draw frame from live video
            regCanvas.width  = regVideo.videoWidth  || 640;
            regCanvas.height = regVideo.videoHeight || 480;
            regCanvas.getContext('2d').drawImage(regVideo, 0, 0);
            const imgBase64 = regCanvas.toDataURL('image/jpeg', 0.93);

            try {
                const res  = await fetch(`${API_BASE}/validate_face`, {
                    method:  'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify({ face_image: imgBase64 })
                });
                const data = await res.json();

                if (!res.ok) {
                    // Validation failed — show reason, allow retake
                    setCaptureStatusBox(`❌ ${data.error}`, 'error');
                    captureFaceBtn.textContent = 'Capture Face';
                    captureFaceBtn.disabled = false;
                    return;
                }

                // ✅ Valid image captured
                capturedImageBase64 = imgBase64;

                // Show preview; hide live feed
                if (regPreview) {
                    regPreview.src = imgBase64;
                    regPreview.style.display = 'block';
                }
                regVideo.style.display = 'none';

                captureFaceBtn.style.display = 'none';
                retakeFaceBtn.style.display = 'inline-flex';
                submitRegBtn.disabled = false;
                setCaptureStatusBox('✅ Face captured successfully! You can now register.', 'success');

            } catch {
                setCaptureStatusBox('❌ Cannot connect to backend. Is the server running?', 'error');
                captureFaceBtn.textContent = 'Capture Face';
                captureFaceBtn.disabled = false;
            }
        });
    }

    if (retakeFaceBtn) {
        retakeFaceBtn.addEventListener('click', () => {
            capturedImageBase64 = null;
            submitRegBtn.disabled = true;
            retakeFaceBtn.style.display = 'none';
            captureFaceBtn.style.display = 'inline-flex';
            captureFaceBtn.textContent = 'Capture Face';
            captureFaceBtn.disabled = false;
            if (regPreview) regPreview.style.display = 'none';
            regVideo.style.display = 'block';
            captureStatusBox.style.display = 'none';
        });
    }

    if (regForm) {
        regForm.addEventListener('submit', async e => {
            e.preventDefault();

            if (!capturedImageBase64) {
                showAlert('Please capture a valid face image first.', 'warning', 'reg-warn', 4000);
                return;
            }

            const studentId  = document.getElementById('student-id').value.trim();
            const name       = document.getElementById('student-name').value.trim();
            const department = document.getElementById('department').value.trim();

            if (!studentId || !name || !department) {
                showAlert('Please fill in all fields before registering.', 'warning', 'reg-warn', 4000);
                return;
            }

            submitRegBtn.disabled = true;
            submitRegBtn.textContent = 'Registering…';

            try {
                const res  = await fetch(`${API_BASE}/register`, {
                    method:  'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify({
                        student_id:  studentId,
                        name,
                        department,
                        face_image:  capturedImageBase64
                    })
                });
                const data = await res.json();

                if (res.ok) {
                    showAlert(`✅ ${name} registered successfully!`, 'success', null, 6000);
                    regForm.reset();
                    capturedImageBase64 = null;

                    // Stop camera and reset UI
                    if (regCameraStream) { regCameraStream.getTracks().forEach(t => t.stop()); regCameraStream = null; }
                    regVideo.style.display = 'none';
                    if (regPreview) regPreview.style.display = 'none';
                    regPlaceholder.style.display = 'flex';
                    startRegCamBtn.textContent = 'Start Camera';
                    startRegCamBtn.classList.remove('btn-danger');
                    captureFaceBtn.textContent = 'Capture Face';
                    captureFaceBtn.style.display = 'inline-flex';
                    captureFaceBtn.disabled = true;
                    retakeFaceBtn.style.display = 'none';
                    captureStatusBox.style.display = 'none';
                } else {
                    showAlert(`❌ ${data.error}`, 'danger', null, 6000);
                }
            } catch {
                showAlert('Cannot connect to backend. Is the server running?', 'danger', null, 6000);
            } finally {
                submitRegBtn.disabled = !capturedImageBase64;
                submitRegBtn.textContent = 'Register Student';
            }
        });
    }

    // ─── LIVE ATTENDANCE STATE MACHINE ────────────────────
    const toggleCamBtn    = document.getElementById('toggle-camera-btn');
    const recentScansBody = document.getElementById('recent-scans-body');

    let liveCameraStream = null;
    let attendanceTimer = null;

    // State machine
    const STATE_EMPTY    = 'EMPTY';
    const STATE_SCANNING = 'SCANNING';
    const STATE_VERIFIED = 'verified';
    const STATE_UNKNOWN  = 'UNKNOWN';

    // To scan for 5 seconds, take 5 frames at 1 second intervals
    const MAX_SCAN_FRAMES = 5;

    let currentState       = STATE_EMPTY;
    let noFaceCount        = 0;
    let scanCount          = 0;
    let accumulatedMatches = [];
    let activeVerifiedUser = null;

    if (toggleCamBtn) {
        toggleCamBtn.addEventListener('click', async () => {
            if (!liveCameraStream) {
                try {
                    liveCameraStream = await navigator.mediaDevices.getUserMedia({
                        video: { width: { ideal: 640 }, height: { ideal: 480 } }
                    });

                    const videoEl         = document.createElement('video');
                    videoEl.srcObject     = liveCameraStream;
                    videoEl.autoplay      = true;
                    videoEl.playsInline   = true;
                    videoEl.id            = 'camera-feed';
                    videoEl.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:12px;';

                    const feed = document.getElementById('camera-feed');
                    feed.parentNode.replaceChild(videoEl, feed);

                    toggleCamBtn.textContent = 'Stop Camera / Disconnect';
                    toggleCamBtn.classList.add('btn-danger');

                    // Reset state
                    noFaceCount        = 0;
                    currentState       = STATE_EMPTY;
                    scanCount          = 0;
                    accumulatedMatches = [];
                    activeVerifiedUser = null;

                    // Initial status
                    clearAllAlerts();
                    showAlert('No Face Detected.', 'orange', 'attendance', Infinity);

                    const liveCanvas = document.createElement('canvas');

                    attendanceTimer = setInterval(async () => {
                        if (videoEl.videoWidth === 0) return;

                        liveCanvas.width  = videoEl.videoWidth;
                        liveCanvas.height = videoEl.videoHeight;
                        liveCanvas.getContext('2d').drawImage(videoEl, 0, 0);
                        const frameBase64 = liveCanvas.toDataURL('image/jpeg', 0.88);

                        try {
                            const res  = await fetch(`${API_BASE}/attendance`, {
                                method:  'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body:    JSON.stringify({ face_image: frameBase64 })
                            });
                            if (!res.ok) return;
                            const data = await res.json();
                            handleAttendanceResponse(data);
                        } catch { /* silent network error */ }

                    }, 1000);

                } catch {
                    showAlert('Camera unavailable. Please check your camera or permissions.', 'danger', null, 6000);
                }

            } else {
                stopLiveCamera(toggleCamBtn);
            }
        });
    }

    function stopLiveCamera(btn) {
        if (liveCameraStream) { liveCameraStream.getTracks().forEach(t => t.stop()); liveCameraStream = null; }
        clearInterval(attendanceTimer);
        noFaceCount        = 0;
        currentState       = STATE_EMPTY;
        scanCount          = 0;
        accumulatedMatches = [];
        activeVerifiedUser = null;

        const imgEl         = document.createElement('img');
        imgEl.id            = 'camera-feed';
        imgEl.src           = 'placeholder.jpg';
        imgEl.alt           = 'Camera Feed';
        imgEl.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:12px;';

        const feed = document.getElementById('camera-feed');
        if (feed) feed.parentNode.replaceChild(imgEl, feed);

        btn.textContent = 'Start Camera / Connect to Backend';
        btn.classList.remove('btn-danger');

        clearAllAlerts();
    }

    /**
     * Centralised alert dispatcher for live attendance.
     * Enforces: only one alert at a time, exact messages, correct colours.
     */
    function setAttendanceAlert(message, type) {
        // Replace existing attendance alert with the new one (no duplicates)
        clearAlert('attendance');
        showAlert(message, type, 'attendance', Infinity);
    }

    function handleAttendanceResponse(data) {
        const status = data.status;

        // ── Hard stops: conditions that abort scanning ──────
        if (status === 'Multiple Faces' || data.message?.includes('Multiple faces')) {
            currentState       = STATE_EMPTY;
            scanCount          = 0;
            accumulatedMatches = [];
            activeVerifiedUser = null;
            noFaceCount        = 0;
            setAttendanceAlert('Multiple Faces Detected.', 'danger');
            return;
        }

        if (status === 'Low Light' || data.message?.includes('Low light')) {
            currentState       = STATE_EMPTY;
            scanCount          = 0;
            accumulatedMatches = [];
            activeVerifiedUser = null;
            noFaceCount        = 0;
            setAttendanceAlert('Low Lighting Detected. Please move to a brighter area.', 'orange');
            return;
        }
        
        if (data.message?.includes('mask') || data.message?.includes('remove your mask')) {
            currentState       = STATE_EMPTY;
            scanCount          = 0;
            accumulatedMatches = [];
            activeVerifiedUser = null;
            noFaceCount        = 0;
            setAttendanceAlert('Please remove your mask.', 'orange');
            return;
        }
        
        if (data.message?.includes('too far') || data.message?.includes('move closer')) {
            currentState       = STATE_EMPTY;
            scanCount          = 0;
            accumulatedMatches = [];
            activeVerifiedUser = null;
            noFaceCount        = 0;
            setAttendanceAlert('Face is too far away. Please move closer.', 'warning');
            return;
        }
        
        if (data.message?.includes('not centered') || data.message?.includes('align your face')) {
            currentState       = STATE_EMPTY;
            scanCount          = 0;
            accumulatedMatches = [];
            activeVerifiedUser = null;
            noFaceCount        = 0;
            setAttendanceAlert('Face is not centered. Please align your face in the middle.', 'warning');
            return;
        }

        // ── No face in frame ────────────────────────────────
        if (status === 'No Face') {
            noFaceCount++;

            if (noFaceCount >= 3) {
                // Confirmed empty frame
                if (currentState !== STATE_EMPTY) {
                    currentState       = STATE_EMPTY;
                    scanCount          = 0;
                    accumulatedMatches = [];
                    activeVerifiedUser = null;
                    setAttendanceAlert('No Face Detected.', 'orange');
                }
            } else {
                // Transient miss — prompt user to look at camera
                if (currentState !== STATE_EMPTY) {
                    setAttendanceAlert('Please look directly at the camera.', 'warning');
                }
            }
            return;
        }

        // ── Face is present ─────────────────────────────────
        noFaceCount = 0;

        if (currentState === STATE_EMPTY || currentState === STATE_VERIFIED || currentState === STATE_UNKNOWN) {
            if (currentState === STATE_VERIFIED &&
                (status === 'Success' || status === 'Already Marked') &&
                data.student_id === activeVerifiedUser) {
                // Same verified person still in frame — keep current alert, no update needed
                return;
            }

            // New person entering or changing — start scanning
            currentState       = STATE_SCANNING;
            scanCount          = 0;
            accumulatedMatches = [];
        }

        if (currentState === STATE_SCANNING) {
            scanCount++;
            const progress = Math.min((scanCount / MAX_SCAN_FRAMES) * 100, 100);

            if (status === 'Success' || status === 'Already Marked') {
                accumulatedMatches.push(data);
            } else {
                // Unknown person or no_students
                accumulatedMatches.push(null);
            }

            // Show scanning progress alert (yellow)
            setAttendanceAlert(`Please look directly at the camera.`, 'warning');

            // Show scanning progress via direct update with bar
            if (activeAlerts['attendance']) {
                const msgSpan = activeAlerts['attendance'].querySelector('.alert-msg');
                if (msgSpan) {
                    msgSpan.innerHTML = buildMsgHTML(
                        `Please look directly at the camera.`,
                        progress
                    );
                }
            }

            if (scanCount >= MAX_SCAN_FRAMES) {
                // Evaluate accumulated results
                const validMatches = accumulatedMatches.filter(m => m !== null);

                // Count votes per student_id
                const voteCounts = {};
                for (const m of validMatches) {
                    const sid = m.student_id;
                    voteCounts[sid] = (voteCounts[sid] || 0) + 1;
                }

                // Find best candidate (majority vote: ≥ 2 of 5)
                let bestMatch = null;
                let bestVotes = 0;
                for (const [sid, count] of Object.entries(voteCounts)) {
                    if (count > bestVotes) {
                        bestVotes = count;
                        bestMatch = validMatches.find(m => m.student_id === sid);
                    }
                }

                if (bestMatch && bestVotes >= 2) {
                    currentState       = STATE_VERIFIED;
                    activeVerifiedUser = bestMatch.student_id;

                    clearAlert('attendance');
                    if (bestMatch.status === 'Success') {
                        showAlert('Attendance marked successfully.', 'success', 'attendance', 6000);
                        addRecentScan(bestMatch.name, bestMatch.student_id, bestMatch.time, bestMatch.attendance_status || 'Present');
                    } else {
                        // Already Marked
                        showAlert('Attendance already marked.', 'info', 'attendance', 6000);
                    }

                } else {
                    // Unknown person
                    currentState       = STATE_UNKNOWN;
                    activeVerifiedUser = null;
                    clearAlert('attendance');
                    showAlert('Unknown Person Detected.', 'danger', 'attendance', 7000);
                }

                // Reset for next scan cycle
                scanCount          = 0;
                accumulatedMatches = [];
            }
        }
    }

    function addRecentScan(name, id, time, status) {
        if (!recentScansBody) return;

        // Remove placeholder row
        if (recentScansBody.children.length === 1 &&
            recentScansBody.children[0].innerText.includes('No scans yet')) {
            recentScansBody.innerHTML = '';
        }

        const row = document.createElement('tr');
        row.style.animation = 'rowIn 0.4s ease';
        const badgeClass = status ? `status-${status.replace(/\s+/g, '-').toLowerCase()}` : 'status-present';
        
        row.innerHTML = `
            <td>${name}</td>
            <td>${id}</td>
            <td>${time}</td>
            <td><span class="status-badge ${badgeClass}">${status}</span></td>
        `;
        recentScansBody.prepend(row);

        // Keep max 30 rows
        while (recentScansBody.children.length > 30) {
            recentScansBody.removeChild(recentScansBody.lastChild);
        }
    }

    // ─── REPORTS ──────────────────────────────────────────
    const fetchReportBtn  = document.getElementById('fetch-report');
    const reportTableBody = document.getElementById('report-table-body');
    const exportCsvBtn    = document.getElementById('export-csv');

    if (fetchReportBtn) {
        fetchReportBtn.addEventListener('click', async () => {
            const date = dateInput.value;
            if (!date) { showAlert('Please select a date.', 'warning', 'rep-warn', 4000); return; }

            fetchReportBtn.disabled    = true;
            fetchReportBtn.textContent = 'Loading…';

            try {
                const res  = await fetch(`${API_BASE}/reports?date=${date}`);
                const data = await res.json();

                reportTableBody.innerHTML = '';

                if (!res.ok) {
                    showAlert(`Error: ${data.error}`, 'danger', null, 5000);
                    return;
                }

                if (data.length === 0) {
                    reportTableBody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);">No attendance records found for this date</td></tr>';
                    showAlert('No records found for the selected date.', 'info', null, 4000);
                    return;
                }

                data.forEach(r => {
                    const row = document.createElement('tr');
                    const badgeClass = r.status ? `status-${r.status.replace(/\s+/g, '-').toLowerCase()}` : 'status-present';
                    row.innerHTML = `
                        <td>${r.student_id}</td>
                        <td>${r.name}</td>
                        <td>${r.department}</td>
                        <td>${r.date}</td>
                        <td>${r.time}</td>
                        <td><span class="status-badge ${badgeClass}">${r.status}</span></td>
                    `;
                    reportTableBody.appendChild(row);
                });

                showAlert(`${data.length} record(s) loaded for ${date}.`, 'success', null, 4000);

            } catch {
                showAlert('Error fetching reports. Is the backend running?', 'danger', null, 5000);
            } finally {
                fetchReportBtn.disabled    = false;
                fetchReportBtn.textContent = 'Fetch Report';
            }
        });
    }

    if (exportCsvBtn) {
        exportCsvBtn.addEventListener('click', () => {
            const rows = document.querySelectorAll('#report-table-body tr');
            if (!rows.length || rows[0].innerText.includes('No attendance') || rows[0].innerText.includes('Select a date')) {
                showAlert('No data to export.', 'warning', null, 3000);
                return;
            }

            const csv = ['Student ID,Name,Department,Date,Time,Status'];
            rows.forEach(row => {
                const cols = row.querySelectorAll('td');
                if (cols.length) csv.push([...cols].map(c => `"${c.innerText.trim()}"`).join(','));
            });

            const blob = new Blob([csv.join('\n')], { type: 'text/csv' });
            const a    = document.createElement('a');
            a.download = `attendance_${dateInput.value}.csv`;
            a.href     = URL.createObjectURL(blob);
            a.style.display = 'none';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            showAlert('CSV exported successfully!', 'success', null, 3000);
        });
    }

    // ─── ADMIN LOGIC ────────────────────────────────────────

    async function apiCall(endpoint, method = 'GET', body = null) {
        const headers = { 'Content-Type': 'application/json' };
        
        const options = { method, headers };
        if (body) options.body = JSON.stringify(body);
        
        const res = await fetch(`${API_BASE}${endpoint}`, options);
        return res;
    }

    // Dashboard Load
    const dashboardNav = document.getElementById('nav-dashboard');
    let pieChart = null;
    
    if (dashboardNav) {
        dashboardNav.addEventListener('click', async () => {
            try {
                const res = await apiCall('/admin/dashboard');
                const data = await res.json();
                
                document.getElementById('stat-total').textContent = data.total_students;
                document.getElementById('stat-present').textContent = data.present_students;
                document.getElementById('stat-late').textContent = data.late_students;
                document.getElementById('stat-absent').textContent = data.absent_students;
                document.getElementById('stat-percent').textContent = `${data.attendance_percentage}%`;
                
                // Update Chart
                const ctx = document.getElementById('attendancePieChart');
                if (ctx) {
                    if (pieChart) pieChart.destroy();
                    pieChart = new Chart(ctx, {
                        type: 'pie',
                        data: {
                            labels: ['Present', 'Late Present', 'Absent'],
                            datasets: [{
                                data: [data.present_students, data.late_students, data.absent_students],
                                backgroundColor: ['#10b981', '#f59e0b', '#ef4444'],
                                borderWidth: 0
                            }]
                        },
                        options: {
                            responsive: true,
                            plugins: {
                                legend: { position: 'bottom', labels: { color: '#e2e8f0' } }
                            }
                        }
                    });
                }
            } catch (err) {
                console.error("Dashboard load failed", err);
            }
        });
    }

    // Settings & Holidays
    const settingsNav = document.getElementById('nav-settings');
    if (settingsNav) {
        settingsNav.addEventListener('click', async () => {
            try {
                const res = await apiCall('/admin/settings');
                const settings = await res.json();
                if (settings.class_start_time) document.getElementById('setting-start').value = settings.class_start_time;
                if (settings.late_threshold) document.getElementById('setting-late').value = settings.late_threshold;
                if (settings.absent_threshold) document.getElementById('setting-absent').value = settings.absent_threshold;
                
                loadHolidays();
                loadBackups();
            } catch (err) {
                console.error("Settings load failed", err);
            }
        });
    }

    const timeForm = document.getElementById('time-settings-form');
    if (timeForm) {
        timeForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const data = {
                class_start_time: document.getElementById('setting-start').value,
                late_threshold: document.getElementById('setting-late').value,
                absent_threshold: document.getElementById('setting-absent').value,
            };
            try {
                const res = await apiCall('/admin/settings', 'POST', data);
                if (res.ok) showAlert('Time settings saved', 'success');
            } catch (err) { }
        });
    }

    async function loadHolidays() {
        const ul = document.getElementById('holiday-list');
        if (!ul) return;
        try {
            const res = await apiCall('/admin/holidays');
            const data = await res.json();
            ul.innerHTML = data.map(h => `
                <li style="display:flex; justify-content:space-between; margin-bottom:0.5rem; background:rgba(0,0,0,0.2); padding:0.5rem; border-radius:4px;">
                    <span>${h.date} - ${h.description}</span>
                    <button class="btn btn-secondary" style="padding:0.2rem 0.5rem; font-size:0.8rem;" onclick="deleteHoliday(${h.id})">Del</button>
                </li>
            `).join('');
        } catch (e) {}
    }

    window.deleteHoliday = async function(id) {
        try {
            const res = await apiCall(`/admin/holidays?id=${id}`, 'DELETE');
            if (res.ok) { showAlert('Holiday deleted', 'info'); loadHolidays(); }
        } catch(e) {}
    }

    const holForm = document.getElementById('holiday-form');
    if (holForm) {
        holForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const date = document.getElementById('holiday-date').value;
            const desc = document.getElementById('holiday-desc').value;
            try {
                const res = await apiCall('/admin/holidays', 'POST', { date, description: desc });
                if (res.ok) { showAlert('Holiday added', 'success'); holForm.reset(); loadHolidays(); }
            } catch(e) {}
        });
    }

    async function loadBackups() {
        const tbody = document.getElementById('backup-list');
        if (!tbody) return;
        try {
            const res = await apiCall('/admin/backups');
            const data = await res.json();
            tbody.innerHTML = data.map(b => `
                <tr><td>${b.timestamp}</td><td>${b.filename}</td></tr>
            `).join('');
        } catch (e) {}
    }

    const btnBackup = document.getElementById('btn-backup');
    if (btnBackup) {
        btnBackup.addEventListener('click', async () => {
            btnBackup.disabled = true;
            btnBackup.textContent = 'Backing up...';
            try {
                const res = await apiCall('/admin/backup', 'POST');
                if (res.ok) { showAlert('Backup created successfully', 'success'); loadBackups(); }
                else showAlert('Backup failed', 'danger');
            } catch (e) {
                showAlert('Backup failed', 'danger');
            }
            btnBackup.disabled = false;
            btnBackup.textContent = 'Create Database Backup';
        });
    }

    // Search and Filter functionality for reports
    const searchInput = document.getElementById('report-search');
    if (searchInput) {
        searchInput.addEventListener('input', () => {
            const term = searchInput.value.toLowerCase();
            const rows = document.querySelectorAll('#report-table-body tr');
            rows.forEach(row => {
                if (row.children.length > 1) { // ignore placeholder row
                    const text = row.innerText.toLowerCase();
                    row.style.display = text.includes(term) ? '' : 'none';
                }
            });
        });
    }

});

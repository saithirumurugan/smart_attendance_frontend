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
    // type: 'success' (green) | 'danger' (red) | 'warning' (yellow) | 'orange' | 'info' (blue)
    let activeAlerts = {};  // id → alertDiv, to prevent duplicates

    function showAlert(message, type, id = null, duration = 4500) {
        const container = document.getElementById('alert-container');
        if (!container) return;

        // If same-id alert already showing, skip
        if (id && activeAlerts[id]) return;

        const icons = {
            success: '✅',
            danger:  '⛔',
            warning: '👀',
            orange:  '📷',
            info:    'ℹ️'
        };

        const alertDiv = document.createElement('div');
        alertDiv.className = `alert alert-${type}`;

        alertDiv.innerHTML = `
            <span class="alert-icon">${icons[type] || 'ℹ️'}</span>
            <span class="alert-msg">${message}</span>
            <button class="alert-close" onclick="this.parentElement.remove()">✕</button>
        `;

        container.appendChild(alertDiv);
        if (id) activeAlerts[id] = alertDiv;

        setTimeout(() => {
            alertDiv.classList.add('alert-out');
            setTimeout(() => {
                alertDiv.remove();
                if (id) delete activeAlerts[id];
            }, 400);
        }, duration);
    }

    function clearAlert(id) {
        if (activeAlerts[id]) {
            activeAlerts[id].classList.add('alert-out');
            setTimeout(() => {
                if (activeAlerts[id]) {
                    activeAlerts[id].remove();
                    delete activeAlerts[id];
                }
            }, 400);
        }
    }

    // ─── DATE ─────────────────────────────────────────────
    const dateInput = document.getElementById('report-date');
    if (dateInput) dateInput.valueAsDate = new Date();

    // ─── REGISTRATION ─────────────────────────────────────
    const regVideo       = document.getElementById('registration-video');
    const regCanvas      = document.getElementById('registration-canvas');
    const startRegCamBtn = document.getElementById('start-reg-camera');
    const captureFaceBtn = document.getElementById('capture-face');
    const regPlaceholder = document.getElementById('registration-placeholder');
    const captureStatus  = document.getElementById('capture-status');
    const regForm        = document.getElementById('registration-form');

    let regStream = null;
    let capturedImageBase64 = null;

    if (startRegCamBtn) {
        startRegCamBtn.addEventListener('click', async () => {
            if (!regStream) {
                try {
                    regStream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
                    regVideo.srcObject = regStream;
                    regVideo.style.display = 'block';
                    regPlaceholder.style.display = 'none';
                    captureFaceBtn.disabled = false;
                    startRegCamBtn.textContent = 'Stop Camera';
                } catch {
                    showAlert('Camera access denied. Please allow camera permissions.', 'danger');
                }
            } else {
                regStream.getTracks().forEach(t => t.stop());
                regStream = null;
                regVideo.style.display = 'none';
                regPlaceholder.style.display = 'flex';
                captureFaceBtn.disabled = true;
                startRegCamBtn.textContent = 'Start Camera';
            }
        });
    }

    if (captureFaceBtn) {
        captureFaceBtn.addEventListener('click', () => {
            if (!regStream) return;
            regCanvas.width  = regVideo.videoWidth;
            regCanvas.height = regVideo.videoHeight;
            regCanvas.getContext('2d').drawImage(regVideo, 0, 0);
            capturedImageBase64 = regCanvas.toDataURL('image/jpeg', 0.92);
            captureStatus.style.display = 'block';
            showAlert('Face captured! Fill in details and submit.', 'success', null, 3000);
            setTimeout(() => captureStatus.style.display = 'none', 3000);
        });
    }

    if (regForm) {
        regForm.addEventListener('submit', async e => {
            e.preventDefault();
            if (!capturedImageBase64) {
                showAlert('Please capture a face image first!', 'warning');
                return;
            }

            const studentId  = document.getElementById('student-id').value.trim();
            const name       = document.getElementById('student-name').value.trim();
            const department = document.getElementById('department').value.trim();

            const btn = document.getElementById('submit-reg');
            btn.disabled = true;
            btn.textContent = 'Registering...';

            try {
                const res  = await fetch(`${API_BASE}/register`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ student_id: studentId, name, department, face_image: capturedImageBase64 })
                });
                const data = await res.json();

                if (res.ok) {
                    showAlert(`✅ ${name} registered successfully!`, 'success', null, 5000);
                    regForm.reset();
                    capturedImageBase64 = null;
                    if (regStream) { regStream.getTracks().forEach(t => t.stop()); regStream = null; }
                    regVideo.style.display = 'none';
                    regPlaceholder.style.display = 'flex';
                    startRegCamBtn.textContent = 'Start Camera';
                    captureFaceBtn.disabled = true;
                } else {
                    showAlert(`Error: ${data.error}`, 'danger', null, 6000);
                }
            } catch {
                showAlert('Cannot connect to backend. Is the server running?', 'danger');
            } finally {
                btn.disabled = false;
                btn.textContent = 'Register Student';
            }
        });
    }

    // ─── LIVE ATTENDANCE ──────────────────────────────────
    const toggleCamBtn    = document.getElementById('toggle-camera-btn');
    const recentScansBody = document.getElementById('recent-scans-body');

    let liveStream        = null;
    let attendanceTimer   = null;

    // Cooldown: don't re-alert same person within 60 seconds
    const studentCooldowns = {};   // student_id → timestamp

    // "No face" consecutive counter — to distinguish "looking away" vs "empty room"
    let noFaceCount = 0;

    if (toggleCamBtn) {
        toggleCamBtn.addEventListener('click', async () => {
            if (!liveStream) {
                try {
                    liveStream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });

                    const videoEl       = document.createElement('video');
                    videoEl.srcObject   = liveStream;
                    videoEl.autoplay    = true;
                    videoEl.playsInline = true;
                    videoEl.id          = 'camera-feed';
                    videoEl.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:12px;';

                    const feed = document.getElementById('camera-feed');
                    feed.parentNode.replaceChild(videoEl, feed);

                    toggleCamBtn.textContent = 'Stop Camera / Disconnect';
                    toggleCamBtn.classList.add('btn-danger');

                    noFaceCount = 0;
                    const liveCanvas = document.createElement('canvas');

                    attendanceTimer = setInterval(async () => {
                        if (videoEl.videoWidth === 0) return;

                        liveCanvas.width  = videoEl.videoWidth;
                        liveCanvas.height = videoEl.videoHeight;
                        liveCanvas.getContext('2d').drawImage(videoEl, 0, 0);

                        const frameBase64 = liveCanvas.toDataURL('image/jpeg', 0.88);

                        try {
                            const res  = await fetch(`${API_BASE}/attendance`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ face_image: frameBase64 })
                            });
                            if (!res.ok) return;
                            const data = await res.json();
                            handleResponse(data);
                        } catch { /* silent */ }

                    }, 3000);

                } catch {
                    showAlert('Cannot access camera. Please allow permissions.', 'danger');
                }

            } else {
                stopLiveCamera(toggleCamBtn);
            }
        });
    }

    function stopLiveCamera(btn) {
        if (liveStream) { liveStream.getTracks().forEach(t => t.stop()); liveStream = null; }
        clearInterval(attendanceTimer);
        noFaceCount = 0;

        const imgEl   = document.createElement('img');
        imgEl.id      = 'camera-feed';
        imgEl.src     = 'placeholder.jpg';
        imgEl.alt     = 'Camera Feed';
        imgEl.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:12px;';

        const feed = document.getElementById('camera-feed');
        if (feed) feed.parentNode.replaceChild(imgEl, feed);

        btn.textContent = 'Start Camera / Connect to Backend';
        btn.classList.remove('btn-danger');

        // Clear any active attendance alerts
        clearAlert('attendance');
    }

    function handleResponse(data) {
        const status = data.status;

        if (status === 'Success') {
            // ✅ GREEN — Verified, attendance marked
            noFaceCount = 0;
            const sid   = data.student_id;
            const now   = Date.now();

            // 1-minute cooldown per student
            if (studentCooldowns[sid] && (now - studentCooldowns[sid]) < 60000) return;
            studentCooldowns[sid] = now;

            clearAlert('attendance');
            showAlert(`✅ Verified! Welcome, ${data.name} — Attendance Marked`, 'success', 'attendance', 5000);
            addRecentScan(data.name, data.student_id, data.time, 'Present');

        } else if (status === 'Already Marked') {
            // ✅ GREEN (softer) — Already marked, recognised person
            noFaceCount = 0;
            const sid   = data.student_id;
            const now   = Date.now();

            if (studentCooldowns[sid] && (now - studentCooldowns[sid]) < 60000) return;
            studentCooldowns[sid] = now;

            clearAlert('attendance');
            showAlert(`✅ ${data.name} — Already Verified Today`, 'success', 'attendance', 4000);

        } else if (status === 'Unknown Person') {
            // ⛔ RED — Unknown face
            noFaceCount = 0;
            clearAlert('attendance');
            showAlert('⛔ Unknown Person! Please register first.', 'danger', 'attendance', 5000);

        } else if (status === 'No Face') {
            // No face detected — distinguish between "looking away" and "empty room"
            noFaceCount++;

            if (noFaceCount >= 4) {
                // 4+ consecutive = room likely empty
                // 📷 ORANGE — No one in camera
                if (!activeAlerts['attendance'] || !activeAlerts['attendance'].classList.contains('alert-orange')) {
                    clearAlert('attendance');
                    showAlert('📷 No one in camera frame', 'orange', 'attendance', 4000);
                }
            } else {
                // 1–3 consecutive = person there but not looking properly
                // 👀 YELLOW — See the camera
                if (!activeAlerts['attendance'] || !activeAlerts['attendance'].classList.contains('alert-warning')) {
                    clearAlert('attendance');
                    showAlert('👀 See the camera! Please look directly at the camera.', 'warning', 'attendance', 3500);
                }
            }
        }
    }

    function addRecentScan(name, id, time, status) {
        if (!recentScansBody) return;

        if (recentScansBody.children.length === 1 &&
            recentScansBody.children[0].innerText.includes('No scans yet')) {
            recentScansBody.innerHTML = '';
        }

        const row = document.createElement('tr');
        row.style.animation = 'rowIn 0.4s ease';
        row.innerHTML = `
            <td>${name}</td>
            <td>${id}</td>
            <td>${time}</td>
            <td><span class="status-badge status-present">${status}</span></td>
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
            if (!date) { showAlert('Please select a date.', 'warning'); return; }

            fetchReportBtn.disabled    = true;
            fetchReportBtn.textContent = 'Loading...';

            try {
                const res  = await fetch(`${API_BASE}/reports?date=${date}`);
                const data = await res.json();

                reportTableBody.innerHTML = '';

                if (!res.ok) {
                    showAlert(`Error: ${data.error}`, 'danger');
                    return;
                }

                if (data.length === 0) {
                    reportTableBody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);">No attendance records found for this date</td></tr>';
                    showAlert('No records found for selected date.', 'info');
                    return;
                }

                data.forEach(r => {
                    const row = document.createElement('tr');
                    row.innerHTML = `
                        <td>${r.student_id}</td>
                        <td>${r.name}</td>
                        <td>${r.department}</td>
                        <td>${r.date}</td>
                        <td>${r.time}</td>
                        <td><span class="status-badge status-present">${r.status}</span></td>
                    `;
                    reportTableBody.appendChild(row);
                });

                showAlert(`${data.length} record(s) loaded for ${date}`, 'success');

            } catch {
                showAlert('Error fetching reports. Is the backend running?', 'danger');
            } finally {
                fetchReportBtn.disabled    = false;
                fetchReportBtn.textContent = 'Fetch Report';
            }
        });
    }

    if (exportCsvBtn) {
        exportCsvBtn.addEventListener('click', () => {
            const rows = document.querySelectorAll('#report-table-body tr');
            if (!rows.length || rows[0].innerText.includes('No attendance')) {
                showAlert('No data to export.', 'warning'); return;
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
            showAlert('CSV exported!', 'success', null, 3000);
        });
    }
});

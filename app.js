document.addEventListener('DOMContentLoaded', () => {
    // Navigation Logic
    const navLinks = document.querySelectorAll('.nav-link');
    const sections = document.querySelectorAll('.section');

    navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            
            // Update active link
            navLinks.forEach(l => l.classList.remove('active'));
            link.classList.add('active');
            
            // Show target section
            const targetId = link.getAttribute('data-target');
            sections.forEach(sec => {
                if(sec.id === targetId) {
                    sec.classList.add('active');
                } else {
                    sec.classList.remove('active');
                }
            });
        });
    });

    const API_BASE = 'http://localhost:5000/api';

    // Set today's date in report input
    const dateInput = document.getElementById('report-date');
    if(dateInput) {
        dateInput.valueAsDate = new Date();
    }

    // --- REGISTRATION LOGIC ---
    const regVideo = document.getElementById('registration-video');
    const regCanvas = document.getElementById('registration-canvas');
    const startRegCamBtn = document.getElementById('start-reg-camera');
    const captureFaceBtn = document.getElementById('capture-face');
    const regPlaceholder = document.getElementById('registration-placeholder');
    const captureStatus = document.getElementById('capture-status');
    const regForm = document.getElementById('registration-form');
    
    let regStream = null;
    let capturedImageBase64 = null;

    if(startRegCamBtn) {
        startRegCamBtn.addEventListener('click', async () => {
            if (!regStream) {
                try {
                    regStream = await navigator.mediaDevices.getUserMedia({ video: true });
                    regVideo.srcObject = regStream;
                    regVideo.style.display = 'block';
                    regPlaceholder.style.display = 'none';
                    captureFaceBtn.disabled = false;
                    startRegCamBtn.textContent = 'Stop Camera';
                } catch (err) {
                    console.error('Error accessing camera:', err);
                    alert('Could not access camera. Please allow permissions.');
                }
            } else {
                regStream.getTracks().forEach(track => track.stop());
                regStream = null;
                regVideo.style.display = 'none';
                regPlaceholder.style.display = 'flex';
                captureFaceBtn.disabled = true;
                startRegCamBtn.textContent = 'Start Camera';
            }
        });
    }

    if(captureFaceBtn) {
        captureFaceBtn.addEventListener('click', () => {
            if (regStream) {
                regCanvas.width = regVideo.videoWidth;
                regCanvas.height = regVideo.videoHeight;
                const ctx = regCanvas.getContext('2d');
                ctx.drawImage(regVideo, 0, 0, regCanvas.width, regCanvas.height);
                capturedImageBase64 = regCanvas.toDataURL('image/jpeg', 0.8);
                
                captureStatus.style.display = 'block';
                setTimeout(() => captureStatus.style.display = 'none', 3000);
            }
        });
    }

    if(regForm) {
        regForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            if (!capturedImageBase64) {
                alert('Please capture a face image first.');
                return;
            }

            const studentId = document.getElementById('student-id').value;
            const name = document.getElementById('student-name').value;
            const department = document.getElementById('department').value;

            try {
                const res = await fetch(`${API_BASE}/register`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        student_id: studentId,
                        name: name,
                        department: department,
                        face_image: capturedImageBase64
                    })
                });
                const data = await res.json();
                
                if (res.ok) {
                    alert('Student registered successfully!');
                    regForm.reset();
                    capturedImageBase64 = null;
                } else {
                    alert(`Error: ${data.error}`);
                }
            } catch (err) {
                console.error(err);
                alert('Error connecting to backend.');
            }
        });
    }

    // --- LIVE ATTENDANCE LOGIC ---
    const toggleCamBtn = document.getElementById('toggle-camera-btn');
    const liveCamFeed = document.getElementById('camera-feed');
    const attendanceStatus = document.getElementById('attendance-status');
    const recentScansBody = document.getElementById('recent-scans-body');
    
    let liveStream = null;
    let attendanceInterval = null;

    if(toggleCamBtn) {
        toggleCamBtn.addEventListener('click', async () => {
            if (!liveStream) {
                try {
                    liveStream = await navigator.mediaDevices.getUserMedia({ video: true });
                    const videoEl = document.createElement('video');
                    videoEl.srcObject = liveStream;
                    videoEl.autoplay = true;
                    videoEl.playsInline = true;
                    videoEl.id = 'camera-feed';
                    videoEl.style.width = '100%';
                    videoEl.style.height = '100%';
                    videoEl.style.objectFit = 'cover';
                    
                    const currentCamFeed = document.getElementById('camera-feed');
                    currentCamFeed.parentNode.replaceChild(videoEl, currentCamFeed);
                    toggleCamBtn.textContent = 'Stop Camera / Disconnect';
                    toggleCamBtn.classList.add('btn-danger');

                    // Start tracking loop
                    const liveCanvas = document.createElement('canvas');
                    attendanceInterval = setInterval(async () => {
                        if (videoEl.videoWidth > 0) {
                            liveCanvas.width = videoEl.videoWidth;
                            liveCanvas.height = videoEl.videoHeight;
                            liveCanvas.getContext('2d').drawImage(videoEl, 0, 0);
                            const frameBase64 = liveCanvas.toDataURL('image/jpeg', 0.8);
                            
                            try {
                                const res = await fetch(`${API_BASE}/attendance`, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ face_image: frameBase64 })
                                });
                                
                                if (res.ok) {
                                    const data = await res.json();
                                    if (data.status === 'Success' || data.status === 'Already Marked') {
                                        attendanceStatus.textContent = data.message;
                                        attendanceStatus.style.display = 'block';
                                        attendanceStatus.style.color = data.status === 'Success' ? 'var(--success)' : '#f59e0b';
                                        
                                        setTimeout(() => attendanceStatus.style.display = 'none', 3000);
                                        
                                        if (data.status === 'Success') {
                                            addRecentScan(data.name, data.student_id, data.time, 'Present');
                                        }
                                    }
                                }
                            } catch(e) {
                                // silent
                            }
                        }
                    }, 3000); // Check every 3 seconds

                } catch (err) {
                    console.error('Error accessing camera:', err);
                    alert('Could not access camera.');
                }
            } else {
                liveStream.getTracks().forEach(track => track.stop());
                liveStream = null;
                clearInterval(attendanceInterval);
                
                const imgEl = document.createElement('img');
                imgEl.id = 'camera-feed';
                imgEl.src = 'placeholder.jpg';
                document.getElementById('camera-feed').parentNode.replaceChild(imgEl, document.getElementById('camera-feed'));
                
                toggleCamBtn.textContent = 'Start Camera / Connect to Backend';
                toggleCamBtn.classList.remove('btn-danger');
            }
        });
    }

    function addRecentScan(name, id, time, status) {
        if(!recentScansBody) return;
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${name}</td>
            <td>${id}</td>
            <td>${time}</td>
            <td><span class="status-badge status-present">${status}</span></td>
        `;
        
        if (recentScansBody.children.length === 1 && recentScansBody.children[0].innerText.includes('No scans yet')) {
            recentScansBody.innerHTML = '';
        }
        
        recentScansBody.prepend(row);
    }

    // --- REPORTS LOGIC ---
    const fetchReportBtn = document.getElementById('fetch-report');
    const reportTableBody = document.getElementById('report-table-body');
    const exportCsvBtn = document.getElementById('export-csv');

    if(fetchReportBtn) {
        fetchReportBtn.addEventListener('click', async () => {
            const date = dateInput.value;
            if (!date) return;
            
            try {
                const res = await fetch(`${API_BASE}/reports?date=${date}`);
                const data = await res.json();
                
                if (res.ok) {
                    reportTableBody.innerHTML = '';
                    if (data.length === 0) {
                        reportTableBody.innerHTML = '<tr><td colspan="6" style="text-align:center; color: var(--text-muted);">No attendance records found for this date</td></tr>';
                        return;
                    }
                    
                    data.forEach(record => {
                        const row = document.createElement('tr');
                        row.innerHTML = `
                            <td>${record.student_id}</td>
                            <td>${record.name}</td>
                            <td>${record.department}</td>
                            <td>${record.date}</td>
                            <td>${record.time}</td>
                            <td><span class="status-badge status-present">${record.status}</span></td>
                        `;
                        reportTableBody.appendChild(row);
                    });
                } else {
                    alert(`Error: ${data.error}`);
                }
            } catch (e) {
                console.error(e);
                alert('Error fetching reports.');
            }
        });
    }

    if(exportCsvBtn) {
        exportCsvBtn.addEventListener('click', () => {
            let csv = [];
            const rows = document.querySelectorAll("#report-table-body tr");
            if (rows.length === 1 && rows[0].innerText.includes('No attendance records')) return;
            
            csv.push("Student ID,Name,Department,Date,Time,Status");
            
            for (let i = 0; i < rows.length; i++) {
                let row = [], cols = rows[i].querySelectorAll("td");
                for (let j = 0; j < cols.length; j++) 
                    row.push(cols[j].innerText);
                csv.push(row.join(","));
            }

            const csvFile = new Blob([csv.join("\n")], {type: "text/csv"});
            const downloadLink = document.createElement("a");
            downloadLink.download = `attendance_report_${dateInput.value}.csv`;
            downloadLink.href = window.URL.createObjectURL(csvFile);
            downloadLink.style.display = "none";
            document.body.appendChild(downloadLink);
            downloadLink.click();
            document.body.removeChild(downloadLink);
        });
    }
});

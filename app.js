// Tuktuk Hire Manager Logic - Fixed & Robust

// 1. Database & State
let state = {
    trips: [],
    expenses: [],
    dayEndLogs: [],
    user: { name: 'Tuktuk Captain' }
};

// Safe Database Loading
try {
    state.trips = JSON.parse(localStorage.getItem('tuktuk_trips')) || [];
    state.expenses = JSON.parse(localStorage.getItem('tuktuk_expenses')) || [];
    state.dayEndLogs = JSON.parse(localStorage.getItem('tuktuk_dayend_logs')) || [];
} catch (e) {
    console.error("Storage error:", e);
}

// Meter State
let meter = {
    active: false,
    distance: 0,
    fare: 0,
    startTime: null,
    watchId: null,
    lastPos: null,
    timerId: null,
    path: [], // Store [lat, lng] pairs
    map: null,
    trackLayer: null,
    marker: null
};

// Pricing Config
const PRICING = {
    firstKm: 100,
    nextKm: 90
};

// 2. DOM Elements with Null Checks
const getEl = (id) => document.getElementById(id);

const elements = {
    pages: document.querySelectorAll('.page'),
    navItems: document.querySelectorAll('.nav-item'),
    tripForm: getEl('trip-form'),
    tripModal: getEl('trip-modal'),
    expenseModal: getEl('expense-modal'),
    expenseForm: getEl('expense-form'),
    meterScreen: getEl('meter-screen'),
    dayEndModal: getEl('day-end-modal'),
    addTripBtn: getEl('add-trip-btn'),
    startMeterBtn: getEl('start-meter-btn'),
    stopMeterBtn: getEl('stop-meter-btn'),
    closeMeterBtn: getEl('close-meter'),
    addExpenseBtn: getEl('add-expense-btn'),
    dayEndBtn: getEl('day-end-btn'),
    closeModalBtns: document.querySelectorAll('.close-modal'),
    closeExpenseModalBtn: document.querySelector('.close-expense-modal'),
    closeDayModalBtn: document.querySelector('.close-day-modal'),
    recentTripsList: getEl('recent-trips-list'),
    fullHistoryList: getEl('full-history-list'),
    expenseList: getEl('expense-list'),
    logsContainer: getEl('logs-container')
};

// 3. Navigation
elements.navItems.forEach(item => {
    item.addEventListener('click', () => {
        const target = item.getAttribute('data-target');
        if (!target) return;

        elements.navItems.forEach(i => i.classList.remove('active'));
        item.classList.add('active');

        elements.pages.forEach(p => {
            p.classList.remove('active');
            if (p.id === target) p.classList.add('active');
        });

        if (target === 'stats') {
            initStats();
            renderExpenses();
        }
        if (target === 'settings') {
            renderDayEndLogs();
        }
    });
});

// 4. Modal & Meter UI Logic
if (elements.addTripBtn) elements.addTripBtn.addEventListener('click', () => elements.tripModal?.classList.add('active'));
if (elements.addExpenseBtn) elements.addExpenseBtn.addEventListener('click', () => elements.expenseModal?.classList.add('active'));
if (elements.startMeterBtn) elements.startMeterBtn.addEventListener('click', startTaxiMeter);
if (elements.stopMeterBtn) elements.stopMeterBtn.addEventListener('click', stopTaxiMeter);

if (elements.closeMeterBtn) {
    elements.closeMeterBtn.addEventListener('click', () => {
        if (!meter.active || confirm('Trip is still running. Close meter display?')) {
            elements.meterScreen?.classList.remove('active');
        }
    });
}

if (elements.dayEndBtn) elements.dayEndBtn.addEventListener('click', runDayEnd);

elements.closeModalBtns.forEach(btn => btn.addEventListener('click', () => elements.tripModal?.classList.remove('active')));
if (elements.closeExpenseModalBtn) elements.closeExpenseModalBtn.addEventListener('click', () => elements.expenseModal?.classList.remove('active'));
if (elements.closeDayModalBtn) elements.closeDayModalBtn.addEventListener('click', () => elements.dayEndModal?.classList.remove('active'));

// 5. Meter Logic
function startTaxiMeter() {
    if (!navigator.geolocation) {
        alert('GPS is not supported on your device.');
        return;
    }

    meter.active = true;
    meter.distance = 0;
    meter.fare = PRICING.firstKm;
    meter.startTime = new Date();
    meter.lastPos = null;
    meter.path = [];

    elements.meterScreen?.classList.add('active');
    updateMeterUI();

    // Initialize Map
    setTimeout(initMap, 100);

    meter.watchId = navigator.geolocation.watchPosition(
        handleGpsUpdate,
        (err) => console.warn('GPS Error:', err),
        { enableHighAccuracy: true, maximumAge: 1000 }
    );

    meter.timerId = setInterval(updateDuration, 1000);
}

function initMap() {
    if (meter.map) {
        meter.map.remove();
    }

    // Default to Colombo center if no GPS yet
    meter.map = L.map('meter-map').setView([6.9271, 79.8612], 15);

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; OpenStreetMap contributors &copy; CARTO'
    }).addTo(meter.map);

    meter.trackLayer = L.polyline([], { color: '#ffcc00', weight: 4 }).addTo(meter.map);
    meter.marker = L.circleMarker([6.9271, 79.8612], {
        radius: 8,
        color: '#fff',
        fillColor: '#ffcc00',
        fillOpacity: 1
    }).addTo(meter.map);
}

function handleGpsUpdate(position) {
    if (!meter.active) return;
    const currentPos = { lat: position.coords.latitude, lng: position.coords.longitude };

    // Update Map
    if (meter.map) {
        meter.map.setView([currentPos.lat, currentPos.lng]);
        meter.path.push([currentPos.lat, currentPos.lng]);
        meter.trackLayer.setLatLngs(meter.path);
        meter.marker.setLatLng([currentPos.lat, currentPos.lng]);
    }

    if (meter.lastPos) {
        const dist = calculateDistance(meter.lastPos.lat, meter.lastPos.lng, currentPos.lat, currentPos.lng);
        if (dist > 0.005) {
            meter.distance += dist;
            meter.fare = meter.distance <= 1 ? PRICING.firstKm : PRICING.firstKm + (meter.distance - 1) * PRICING.nextKm;
            meter.lastPos = currentPos;
            updateMeterUI();
        }
    } else {
        meter.lastPos = currentPos;
    }
}

function stopTaxiMeter() {
    if (!confirm('Finish trip and save hire?')) return;

    // Capture path as a string or array to save
    const tripPath = [...meter.path];

    saveTrip({
        id: Date.now(),
        pickup: 'GPS Trip',
        destination: 'Arrived',
        fare: Math.round(meter.fare),
        distance: parseFloat(meter.distance.toFixed(2)),
        payment: 'cash',
        date: new Date().toISOString(),
        type: 'meter',
        path: tripPath,
        archived: false
    });

    meter.active = false;
    navigator.geolocation.clearWatch(meter.watchId);
    if (meter.timerId) clearInterval(meter.timerId);

    if (meter.map) {
        meter.map.remove();
        meter.map = null;
    }

    elements.meterScreen?.classList.remove('active');
    updateUI();
}

function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function updateMeterUI() {
    if (getEl('live-fare')) getEl('live-fare').textContent = Math.round(meter.fare).toFixed(2);
    if (getEl('live-distance')) getEl('live-distance').innerHTML = `${meter.distance.toFixed(2)} <small>km</small>`;
}

function updateDuration() {
    if (!meter.startTime) return;
    const diff = Math.floor((new Date() - meter.startTime) / 1000);
    const mins = Math.floor(diff / 60).toString().padStart(2, '0');
    const secs = (diff % 60).toString().padStart(2, '0');
    if (getEl('live-duration')) getEl('live-duration').textContent = `${mins}:${secs}`;
}

// 6. Day End Logic
function runDayEnd() {
    if (!confirm('Are you sure you want to close today? This will clear the dashboard.')) return;
    const today = new Date().toLocaleDateString();

    const activeTodayTrips = state.trips.filter(t => new Date(t.date).toLocaleDateString() === today && !t.archived);
    const activeTodayExpenses = state.expenses.filter(e => new Date(e.date).toLocaleDateString() === today && !e.archived);

    if (activeTodayTrips.length === 0 && activeTodayExpenses.length === 0) {
        alert("No active hires or expenses found for today to close.");
        return;
    }

    const totalIncome = activeTodayTrips.reduce((acc, t) => acc + t.fare, 0);
    const totalExpenses = activeTodayExpenses.reduce((acc, e) => acc + e.amount, 0);
    const profit = totalIncome - totalExpenses;

    state.trips.forEach(t => { if (new Date(t.date).toLocaleDateString() === today) t.archived = true; });
    state.expenses.forEach(e => { if (new Date(e.date).toLocaleDateString() === today) e.archived = true; });

    state.dayEndLogs.unshift({
        date: today, trips: activeTodayTrips.length, income: totalIncome, expenses: totalExpenses, profit: profit, closedAt: new Date().toISOString()
    });

    localStorage.setItem('tuktuk_trips', JSON.stringify(state.trips));
    localStorage.setItem('tuktuk_expenses', JSON.stringify(state.expenses));
    localStorage.setItem('tuktuk_dayend_logs', JSON.stringify(state.dayEndLogs));

    if (getEl('sum-hires')) getEl('sum-hires').textContent = activeTodayTrips.length;
    if (getEl('sum-income')) getEl('sum-income').textContent = `Rs. ${totalIncome.toFixed(2)}`;
    if (getEl('sum-expenses')) getEl('sum-expenses').textContent = `Rs. ${totalExpenses.toFixed(2)}`;
    if (getEl('sum-profit')) getEl('sum-profit').textContent = `Rs. ${profit.toFixed(2)}`;

    elements.dayEndModal?.classList.add('active');
    updateUI();
    renderDayEndLogs();
}

function renderDayEndLogs() {
    if (!elements.logsContainer) return;
    elements.logsContainer.innerHTML = state.dayEndLogs.length ? state.dayEndLogs.map(log => `
        <div class="log-item">
            <div class="log-info">
                <span class="log-date">${log.date}</span>
                <p>${log.trips} Hires • Profit: Rs. ${log.profit.toFixed(0)}</p>
                <small style="color:var(--text-dim); font-size:10px;">Closed at: ${new Date(log.closedAt).toLocaleTimeString()}</small>
            </div>
            <div class="log-profit">Rs. ${log.profit.toFixed(0)}</div>
        </div>
    `).join('') : '<p class="empty-state">No logs yet.</p>';
}

// 7. Data Handlers
function saveTrip(trip) {
    state.trips.unshift(trip);
    localStorage.setItem('tuktuk_trips', JSON.stringify(state.trips));
    updateUI();
}

if (elements.tripForm) {
    elements.tripForm.addEventListener('submit', (e) => {
        e.preventDefault();
        saveTrip({
            id: Date.now(),
            pickup: getEl('pickup').value,
            destination: getEl('destination').value,
            fare: parseFloat(getEl('fare').value),
            distance: parseFloat(getEl('distance').value) || 0,
            payment: document.querySelector('input[name="payment"]:checked').value,
            date: new Date().toISOString(),
            archived: false,
            path: [] // Manual entry has no path
        });
        elements.tripForm.reset();
        elements.tripModal?.classList.remove('active');
    });
}

if (elements.expenseForm) {
    elements.expenseForm.addEventListener('submit', (e) => {
        e.preventDefault();
        state.expenses.unshift({
            id: Date.now(),
            type: getEl('expense-type').value,
            amount: parseFloat(getEl('expense-amount').value),
            note: getEl('expense-note').value,
            date: new Date().toISOString(),
            archived: false
        });
        localStorage.setItem('tuktuk_expenses', JSON.stringify(state.expenses));
        elements.expenseForm.reset();
        elements.expenseModal?.classList.remove('active');
        updateUI();
        renderExpenses();
    });
}

// 8. UI Rendering
function updateUI() {
    const today = new Date().toLocaleDateString();
    const activeTodayTrips = state.trips.filter(t => new Date(t.date).toLocaleDateString() === today && !t.archived);
    const activeTodayExpenses = state.expenses.filter(e => new Date(e.date).toLocaleDateString() === today && !e.archived);

    const todayIncome = activeTodayTrips.reduce((acc, t) => acc + t.fare, 0);
    const todayExpenses = activeTodayExpenses.reduce((acc, e) => acc + e.amount, 0);

    if (getEl('today-income')) getEl('today-income').textContent = `Rs. ${todayIncome.toFixed(2)}`;
    if (getEl('today-trips')) getEl('today-trips').textContent = activeTodayTrips.length;
    if (getEl('today-expenses')) getEl('today-expenses').textContent = `Rs. ${todayExpenses.toFixed(0)}`;

    renderTrips(activeTodayTrips.slice(0, 5), elements.recentTripsList);
    renderTrips(state.trips, elements.fullHistoryList);
}

function renderTrips(trips, container) {
    if (!container) return;
    container.innerHTML = trips.length ? trips.map(t => `
        <div class="trip-item ${t.archived ? 'archived' : ''}">
            <div class="trip-info">
                <h4>${t.pickup} → ${t.destination}</h4>
                <p>${new Date(t.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • ${t.distance} km • ${t.payment} ${t.archived ? '(Closed)' : ''}</p>
                ${t.path && t.path.length > 0 ? `<button class="view-path-btn" onclick="showTripPath(${t.id})">🗺️ View Path</button>` : ''}
            </div>
            <div class="trip-amount"><span class="fare">Rs. ${t.fare.toFixed(2)}</span></div>
        </div>
    `).join('') : '<div class="empty-state"><i data-lucide="map-pin"></i><p>No hires recorded.</p></div>';
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

// Function to show captured path in a temporary modal or alert for now
window.showTripPath = (tripId) => {
    const trip = state.trips.find(t => t.id === tripId);
    if (!trip || !trip.path) return;

    // Create a temporary full-screen map modal
    const mapModal = document.createElement('div');
    mapModal.className = 'meter-overlay active';
    mapModal.style.zIndex = '3000';
    mapModal.innerHTML = `
        <div class="meter-content-full">
            <div class="meter-header">
                <h3>Trip Path: ${trip.pickup}</h3>
                <button onclick="this.closest('.meter-overlay').remove()" class="icon-btn"><i data-lucide="x"></i></button>
            </div>
            <div id="history-map" style="flex:1; border-radius:24px; margin:20px 0;"></div>
            <div class="meter-stats">
                <div class="m-stat"><span class="label">Distance</span><h2>${trip.distance} km</h2></div>
                <div class="m-stat"><span class="label">Fare</span><h2>Rs. ${trip.fare}</h2></div>
            </div>
        </div>
    `;
    document.body.appendChild(mapModal);
    lucide.createIcons();

    const hMap = L.map('history-map').setView(trip.path[0], 15);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png').addTo(hMap);
    L.polyline(trip.path, { color: '#ffcc00', weight: 5 }).addTo(hMap);

    // Fit map to path
    const bounds = L.latLngBounds(trip.path);
    hMap.fitBounds(bounds, { padding: [20, 20] });
};

function renderExpenses() {
    if (!elements.expenseList) return;
    const activeExpenses = state.expenses.filter(e => !e.archived);
    elements.expenseList.innerHTML = activeExpenses.length ? activeExpenses.slice(0, 5).map(e => `
        <div class="expense-item">
            <div class="expense-info"><h4>${e.type}</h4><p>${new Date(e.date).toLocaleDateString()} • ${e.note || 'No note'}</p></div>
            <div class="expense-amount">-Rs. ${e.amount.toFixed(2)}</div>
        </div>
    `).join('') : '<p class="empty-state">No active expenses.</p>';
}

// 9. Stats
let incomeChart = null;
function initStats() {
    const ctx = getEl('incomeChart');
    if (!ctx || typeof Chart === 'undefined') return;
    const last7Days = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(); d.setDate(d.getDate() - i); return d.toLocaleDateString();
    }).reverse();
    const data = last7Days.map(date => state.trips.filter(t => new Date(t.date).toLocaleDateString() === date).reduce((acc, t) => acc + t.fare, 0));

    if (incomeChart) incomeChart.destroy();
    incomeChart = new Chart(ctx.getContext('2d'), {
        type: 'line',
        data: {
            labels: last7Days.map(d => d.split('/')[0] + '/' + d.split('/')[1]),
            datasets: [{ label: 'Earnings', data: data, borderColor: '#ffcc00', backgroundColor: 'rgba(255, 204, 0, 0.1)', borderWidth: 3, tension: 0.4, fill: true }]
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true }, x: { grid: { display: false } } }, plugins: { legend: { display: false } } }
    });

    const totalIncome = state.trips.reduce((acc, t) => acc + t.fare, 0);
    const totalExp = state.expenses.reduce((acc, e) => acc + e.amount, 0);
    if (getEl('weekly-profit')) getEl('weekly-profit').textContent = `Rs. ${(totalIncome - totalExp).toFixed(2)}`;
    if (getEl('avg-fare')) getEl('avg-fare').textContent = `Rs. ${(state.trips.length ? totalIncome / state.trips.length : 0).toFixed(0)}`;
}

// Initial Run
updateUI();
if (typeof lucide !== 'undefined') lucide.createIcons();

// 10. Service Worker Registration
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js')
            .then(reg => console.log('Service Worker Registered!', reg))
            .catch(err => console.log('Service Worker Error', err));
    });
}

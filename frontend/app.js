console.log("✅ app.js v2.0 loaded");

/* ========== Settings (persist) ========== */
const Settings = {
  get theme()    { return localStorage.getItem("theme") || "light"; },
  set theme(v)   { localStorage.setItem("theme", v); applyTheme(); },

  get unitTemp() { return localStorage.getItem("unit_temp") || "c"; },
  set unitTemp(v){ localStorage.setItem("unit_temp", v); },

  get unitWind() { return localStorage.getItem("unit_wind") || "kmh"; },
  set unitWind(v){ localStorage.setItem("unit_wind", v); },
};
function applyTheme(){
  document.body.classList.toggle("theme-dark", Settings.theme === "dark");
  document.body.classList.toggle("theme-light", Settings.theme === "light");
}
applyTheme();

/* ========== Small utils ========== */
const $ = s => document.querySelector(s);
function toast(m){ const t=document.createElement("div"); t.className="toast"; t.textContent=m; document.body.appendChild(t); setTimeout(()=>t.remove(), 2200); }
const Loader = { el: $("#loader"), show(){this.el?.classList.remove("hidden")}, hide(){this.el?.classList.add("hidden")} };
const toF = c => Math.round((c*9)/5 + 32);
const toMPH = kmh => Math.round(kmh*0.621371);
function cacheGet(k,max=10*60*1000){ try{const r=localStorage.getItem(k); if(!r) return null; const o=JSON.parse(r); if(Date.now()-o.t>max) return null; return o.v;}catch{return null}}
function cacheSet(k,v){ localStorage.setItem(k,JSON.stringify({t:Date.now(),v})) }
function saveLast(city,lat,lon){ localStorage.setItem("last_city",city); localStorage.setItem("last_lat",lat); localStorage.setItem("last_lon",lon); }
function loadLast(){ return { city:localStorage.getItem("last_city")||"", lat:+(localStorage.getItem("last_lat")||0), lon:+(localStorage.getItem("last_lon")||0) } }

/* ========== Backend helpers ========== */
async function fetchWeather(lat,lon){
  const key=`wx_${lat}_${lon}`; const c=cacheGet(key); if(c) return c;
  Loader.show();
  try{
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&models=best_match&current_weather=true&hourly=temperature_2m,weathercode,apparent_temperature,precipitation_probability,relativehumidity_2m,windspeed_10m&daily=temperature_2m_max,temperature_2m_min,weathercode,sunrise,sunset,uv_index_max&timezone=auto&forecast_days=10`;
    const r = await fetch(url);
    if(!r.ok) throw new Error("Weather fetch failed");
    const j = await r.json(); cacheSet(key,j); return j;
  } finally { Loader.hide(); }
}
async function reverseGeocode(lat,lon){
  try{
    const r=await fetch(`https://geocoding-api.open-meteo.com/v1/reverse?latitude=${lat}&longitude=${lon}&language=en`);
    const j=await r.json(); return j.results?.[0]?.name || "Your Location";
  }catch{return "Your Location"}
}
async function geocodeCity(q){
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5`);
  if(!r.ok) throw new Error("geocode failed"); return r.json();
}

/* ========== Icons + descriptions ========== */
const svg = {
  sunny:  () => `<svg viewBox="0 0 64 64"><circle class="sun-core" cx="32" cy="32" r="12"></circle><g class="sun-ray">${Array.from({length:8}).map((_,i)=>`<line x1="32" y1="6" x2="32" y2="14" transform="rotate(${i*45} 32 32)"/>`).join("")}</g></svg>`,
  cloudy: () => `<svg viewBox="0 0 64 64"><ellipse class="cloud" cx="28" cy="36" rx="16" ry="10"></ellipse><ellipse class="cloud" cx="42" cy="36" rx="14" ry="9"></ellipse></svg>`,
  rain:   () => `<svg viewBox="0 0 64 64"><ellipse class="cloud" cx="28" cy="30" rx="16" ry="10"></ellipse><ellipse class="cloud" cx="42" cy="30" rx="14" ry="9"></ellipse><g class="rain"><line x1="22" y1="42" x2="22" y2="52"></line><line x1="32" y1="42" x2="32" y2="52"></line><line x1="42" y1="42" x2="42" y2="52"></line></g></svg>`,
  storm:  () => `<svg viewBox="0 0 64 64"><ellipse class="cloud" cx="28" cy="30" rx="16" ry="10"></ellipse><ellipse class="cloud" cx="42" cy="30" rx="14" ry="9"></ellipse><polygon class="bolt" points="30,42 38,42 33,50 42,50 32,60"></polygon></svg>`,
  snow:   () => `<svg viewBox="0 0 64 64"><ellipse class="cloud" cx="28" cy="30" rx="16" ry="10"></ellipse><ellipse class="cloud" cx="42" cy="30" rx="14" ry="9"></ellipse><g fill="#94a3b8"><circle cx="24" cy="48" r="2"></circle><circle cx="32" cy="52" r="2"></circle><circle cx="40" cy="48" r="2"></circle></g></svg>`,
};
function iconFromCode(code){
  if(code===0) return svg.sunny();
  if([1,2,3,45,48].includes(code)) return svg.cloudy();
  if([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code)) return svg.rain();
  if([95,96,99].includes(code)) return svg.storm();
  if([71,73,75,77,85,86].includes(code)) return svg.snow();
  return svg.cloudy();
}
function describe(code){
  const m={
    0:"Clear sky",1:"Mainly clear",2:"Partly cloudy",3:"Overcast",
    45:"Fog",48:"Icy fog",51:"Light drizzle",53:"Drizzle",55:"Heavy drizzle",
    61:"Light rain",63:"Rain",65:"Heavy rain",71:"Light snow",73:"Snow",
    75:"Heavy snow",77:"Snow grains",80:"Showers",81:"Heavy showers",82:"Violent showers",
    85:"Snow showers",86:"Snow showers",95:"Thunderstorm",96:"Storm with hail",99:"Severe thunderstorm"
  }; return m[code] || "Weather update";
}

/* ========== Charts (Chart.js) ========== */
const chartInstances = {};
function getChartColor() { return getComputedStyle(document.body).getPropertyValue("--primary").trim() || "#2563eb"; }
function getGridColor() { return getComputedStyle(document.body).getPropertyValue("--grid").trim() || "#e2e8f0"; }
function getTextColor() { return getComputedStyle(document.body).getPropertyValue("--text").trim() || "#1e293b"; }

function destroyChart(canvasId) { if(chartInstances[canvasId]) { chartInstances[canvasId].destroy(); } }

function drawLineChart(canvas, vals){
  if(!canvas) return; const ctx=canvas.getContext("2d"); destroyChart(canvas.id);
  const labels = Array.from({length: vals.length}, (_, i) => `${i}:00`);
  chartInstances[canvas.id] = new Chart(ctx, {
    type: 'line', data: { labels, datasets: [{ data: vals, borderColor: getChartColor(), backgroundColor: getChartColor(), tension: 0.4, borderWidth: 3, pointRadius: 2, pointHoverRadius: 6 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { mode: 'index', intersect: false } }, scales: { x: { grid: { display: false }, ticks: { color: getTextColor() } }, y: { grid: { color: getGridColor() }, ticks: { color: getTextColor() } } } }
  });
}
function drawBarChart(canvas, vals){
  if(!canvas) return; const ctx=canvas.getContext("2d"); destroyChart(canvas.id);
  const labels = Array.from({length: vals.length}, (_, i) => `${i}:00`);
  chartInstances[canvas.id] = new Chart(ctx, {
    type: 'bar', data: { labels, datasets: [{ data: vals, backgroundColor: getChartColor(), borderRadius: 4 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { mode: 'index', intersect: false } }, scales: { x: { grid: { display: false }, ticks: { color: getTextColor() } }, y: { grid: { color: getGridColor() }, ticks: { color: getTextColor() } } } }
  });
}

/* ========== Settings panel ========== */
(function(){
  const panel=$("#settingsPanel"), open=$("#settingsBtn"), close=$("#closeSettings");
  const themeSel=$("#themeSelect"), unitSel=$("#unitSelect");
  if(!panel) return;
  themeSel.value = Settings.theme; unitSel.value = Settings.unitTemp;
  open.onclick=()=>panel.classList.toggle("hidden");
  close.onclick=()=>panel.classList.add("hidden");
  themeSel.onchange=()=>Settings.theme = themeSel.value;
  unitSel.onchange =()=>{ Settings.unitTemp = unitSel.value; toast(`Unit: ${Settings.unitTemp.toUpperCase()}`); };
})();

/* ========== Home: search + GPS ========== */
(function(){
  const input=$("#cityInput"), search=$("#searchBtn"), gps=$("#useGPS"), sug=$("#suggestions");
  if(!input) return;

  search.onclick=async()=>{
    const q=input.value.trim(); if(!q) return toast("Enter a city");
    try{
      const data=await geocodeCity(q);
      if(!data.results?.length) return toast("City not found");
      const r=data.results[0]; await renderCurrent(r.name,r.latitude,r.longitude,true);
      sug.innerHTML=""; sug.classList.remove("show");
    }catch{ toast("Search failed"); }
  };
  input.addEventListener("keydown",e=>{ if(e.key==="Enter") search.click(); });

  let t; input.addEventListener("input",()=>{
    clearTimeout(t); const q=input.value.trim(); if(!q){sug.innerHTML="";sug.classList.remove("show");return;}
    t=setTimeout(async()=>{ try{
      const d=await geocodeCity(q);
      sug.innerHTML=(d.results||[]).map(r=>`<li data-lat="${r.latitude}" data-lon="${r.longitude}" data-name="${r.name}">${r.name}${r.country?", "+r.country:""}</li>`).join("");
      sug.classList.add("show");
    }catch{} },180);
  });
  sug.onclick=async e=>{
    const li=e.target.closest("li"); if(!li) return;
    const city=li.dataset.name, lat=+li.dataset.lat, lon=+li.dataset.lon;
    input.value=city; sug.classList.remove("show"); await renderCurrent(city,lat,lon,true);
  };
  document.addEventListener("click",e=>{ if(!sug.contains(e.target) && e.target!==input) sug.classList.remove("show"); });

  gps.onclick=()=>{
    if(!navigator.geolocation) return toast("Geolocation not supported");
    Loader.show();
    navigator.geolocation.getCurrentPosition(async pos=>{
      const {latitude:lat, longitude:lon}=pos.coords;
      const name=await reverseGeocode(lat,lon);
      await renderCurrent(name,lat,lon,true);
      Loader.hide();
    },()=>{ Loader.hide(); toast("Location blocked"); });
  };

  const last=loadLast(); if(last.city) renderCurrent(last.city,last.lat,last.lon,false);
})();

/* ========== Render current ========== */
async function renderCurrent(city, lat, lon, persist){
  const icon=$("#currentIcon"), temp=$("#currentTemp"), name=$("#currentCity"),
        desc=$("#currentDesc"), feels=$("#feelsLike"), wind=$("#wind"),
        humidity=$("#humidity"), uvIndex=$("#uvIndex"),
        sunrise=$("#sunrise"), sunset=$("#sunset"), favBtn=$("#saveFav");
  try{
    const data=await fetchWeather(lat,lon);
    const code=data.daily.weathercode?.[0] ?? data.current_weather?.weathercode ?? 0;
    icon.innerHTML=iconFromCode(code);

    const tC=data.current_weather.temperature;
    const t = Settings.unitTemp==="c" ? Math.round(tC) : toF(tC);
    temp.textContent=`${t}°${Settings.unitTemp.toUpperCase()}`;

    name.textContent=city; desc.textContent=describe(code);

    const feelsRaw=data.hourly.apparent_temperature?.[0] ?? tC;
    const f=Settings.unitTemp==="c" ? Math.round(feelsRaw) : toF(feelsRaw);
    feels.textContent=`${f}°${Settings.unitTemp.toUpperCase()}`;

    const wK=data.current_weather.windspeed;
    const w=Settings.unitWind==="kmh" ? Math.round(wK) : toMPH(wK);
    wind.textContent=`${w} ${Settings.unitWind}`;
    
    humidity.textContent = `${data.hourly.relativehumidity_2m?.[0] ?? "-"}%`;
    uvIndex.textContent = data.daily.uv_index_max?.[0] ?? "-";

    sunrise.textContent=`${data.daily.sunrise?.[0]?.split("T")[1] || "-"}`;
    sunset .textContent=`${data.daily.sunset ?. [0]?.split("T")[1] || "-"}`;

    const temps=data.hourly.temperature_2m.slice(0,24);
    drawLineChart($("#hourlyTempChart"), Settings.unitTemp==="c"?temps.map(v=>Math.round(v)):temps.map(v=>toF(v)));

    const rain=data.hourly.precipitation_probability.slice(0,24);
    drawBarChart($("#hourlyRainChart"), rain);

    if(favBtn){ favBtn.disabled=false; favBtn.onclick=async()=>{ await fetch("https://climatepulse-api.onrender.com/favorites/add",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({city,lat,lon})}); toast("Added to Favorites"); }; }
    if(persist) saveLast(city,lat,lon);
  }catch(e){ console.error(e); toast("Couldn't load weather"); }
}

/* ========== Forecast (10 days) ========== */
(async function(){
  const wrap=$("#days"), title=$("#fcCity"); if(!wrap||!title) return;
  const last=loadLast(); if(!last.city){ title.textContent="Select a city on Home"; return; }
  try{
    title.textContent=`${last.city} — Next 10 Days`;
    const data=await fetchWeather(last.lat,last.lon);
    
    // Draw 10-day accordion list
    wrap.innerHTML = data.daily.time.map((d, i) => {
      const code=data.daily.weathercode[i];
      const minC=data.daily.temperature_2m_min[i], maxC=data.daily.temperature_2m_max[i];
      const min=Settings.unitTemp==="c"?Math.round(minC):toF(minC);
      const max=Settings.unitTemp==="c"?Math.round(maxC):toF(maxC);
      return `
        <div class="day-wrap">
          <div class="day day-row" data-index="${i}">
            <div class="d-left"><span class="wx-svg">${iconFromCode(code)}</span><strong>${d}</strong></div>
            <div class="d-right">${min}° / ${max}° <span>▼</span></div>
          </div>
          <div class="day-details" id="details-${i}">
            <div style="position: relative; height: 180px; width: 100%;">
              <canvas id="chart-day-${i}"></canvas>
            </div>
          </div>
        </div>
      `;
    }).join("");
    
    // Attach click listeners
    document.querySelectorAll(".day-row").forEach(row => {
      row.addEventListener("click", () => {
        const i = parseInt(row.dataset.index);
        const details = document.getElementById(`details-${i}`);
        const canvas = document.getElementById(`chart-day-${i}`);
        const isOpen = details.classList.contains("open");
        
        // Close all others
        document.querySelectorAll(".day-details").forEach(d => d.classList.remove("open"));
        
        if(!isOpen) {
          details.classList.add("open");
          const ctx = canvas.getContext("2d");
          destroyChart(canvas.id);
          
          // Extract 24-hour data for this specific day
          const startIdx = i * 24;
          const endIdx = startIdx + 24;
          const hourlyTemps = data.hourly.temperature_2m.slice(startIdx, endIdx);
          const hourlyData = Settings.unitTemp === "c" ? hourlyTemps.map(v=>Math.round(v)) : hourlyTemps.map(v=>toF(v));
          const labels = Array.from({length: 24}, (_, idx) => `${idx}:00`);
          
          chartInstances[canvas.id] = new Chart(ctx, {
            type: 'line', data: { labels, datasets: [{ data: hourlyData, borderColor: getChartColor(), backgroundColor: getChartColor(), tension: 0.4, borderWidth: 3, pointRadius: 1, pointHoverRadius: 5 }] },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { mode: 'index', intersect: false } }, scales: { x: { grid: { display: false }, ticks: { color: getTextColor() } }, y: { grid: { color: getGridColor() }, ticks: { color: getTextColor() } } } }
          });
        }
      });
    });
  }catch(e){ console.error(e); toast("Failed to load forecast"); }
})();

/* ========== Favorites page ========== */
async function loadFavorites(){
  const box=$("#favList"); if(!box) return;
  try{
    const r=await fetch("https://climatepulse-api.onrender.com/favorites"); const favs=await r.json();
    box.innerHTML = favs.length > 0 ? favs.map(f=>`
      <div class="fav-item" style="display:flex; justify-content:space-between; align-items:center; padding: 12px; background: var(--surface); border-radius: 8px; margin-bottom: 8px;">
        <div style="font-weight:bold;">${f.city}</div>
        <div class="fav-actions">
          <button class="btn btn-outline" style="padding: 4px 12px; margin-right: 8px;"
            onclick="document.getElementById('cityInput').value='${f.city}'; document.getElementById('searchBtn').click();">Open</button>
          <button class="btn" style="padding: 4px 12px; background: #ef4444;" onclick="removeFavorite('${f.city}')">Remove</button>
        </div>
      </div>`).join("") : `<div class="fav-item muted">No favorites yet.</div>`;
  }catch{ box.innerHTML=`<div class="fav-item muted">Failed to load favorites.</div>`; }
}
async function removeFavorite(city){
  await fetch("https://climatepulse-api.onrender.com/favorites/remove",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({city})});
  toast("Removed"); loadFavorites();
}
loadFavorites();

/* ========== Compare page ========== */
(function(){
  const aI=$("#cmpA"), bI=$("#cmpB"), aBtn=$("#cmpASearch"), bBtn=$("#cmpBSearch");
  const aT=$("#cmpATitle"), aTemp=$("#cmpATemp"), aDesc=$("#cmpADesc"), aCanvas=$("#cmpAChart");
  const bT=$("#cmpBTitle"), bTemp=$("#cmpBTemp"), bDesc=$("#cmpBDesc"), bCanvas=$("#cmpBChart");
  if(!aI || !bI) return; // not on compare page

  async function handleCity(input, title, tempEl, descEl, canvas){
    const q=input.value.trim(); if(!q) return toast("Enter a city");
    const d=await geocodeCity(q); if(!d.results?.length) return toast("City not found");
    const r=d.results[0]; const wx=await fetchWeather(r.latitude,r.longitude);
    title.textContent = r.name;
    const code = wx.daily.weathercode?.[0] ?? wx.current_weather?.weathercode ?? 0;
    descEl.textContent = describe(code);
    const tC = wx.current_weather.temperature;
    const t = Settings.unitTemp==="c" ? Math.round(tC) : toF(tC);
    tempEl.textContent = `${t}°${Settings.unitTemp.toUpperCase()}`;
    const temps=wx.hourly.temperature_2m.slice(0,24);
    drawLineChart(canvas, Settings.unitTemp==="c"?temps.map(v=>Math.round(v)):temps.map(v=>toF(v)));
  }

  aBtn?.addEventListener("click", ()=>handleCity(aI,aT,aTemp,aDesc,aCanvas));
  bBtn?.addEventListener("click", ()=>handleCity(bI,bT,bTemp,bDesc,bCanvas));
})();
 
/* ========== SW ========== */
if("serviceWorker" in navigator){ navigator.serviceWorker.register("./service-worker.js").catch(()=>{}); }

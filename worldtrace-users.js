
(() => {
  "use strict";

  const SUPABASE_URL = "https://roquwkvvqyoxqldlxkna.supabase.co";
  const SUPABASE_KEY = "sb_publishable_kHJgnInJD8MN46QAtNS66w_SOt1ewQG";

  const CITIES = [
    ["Erbil","Iraq",36.1911,44.0092],
    ["Baghdad","Iraq",33.3152,44.3661],
    ["Basra","Iraq",30.5085,47.7804],
    ["Sulaymaniyah","Iraq",35.5613,45.4309],
    ["Duhok","Iraq",36.8671,42.9447],
    ["Beirut","Lebanon",33.8938,35.5018],
    ["Damascus","Syria",33.5138,36.2765],
    ["Amman","Jordan",31.9454,35.9284],
    ["Istanbul","Turkey",41.0082,28.9784],
    ["Dubai","UAE",25.2048,55.2708],
    ["Riyadh","Saudi Arabia",24.7136,46.6753],
    ["Cairo","Egypt",30.0444,31.2357],
    ["Doha","Qatar",25.2854,51.5310],
    ["London","United Kingdom",51.5072,-0.1276],
    ["Paris","France",48.8566,2.3522],
    ["Berlin","Germany",52.5200,13.4050],
    ["New York","United States",40.7128,-74.0060],
    ["Washington","United States",38.9072,-77.0369],
    ["Toronto","Canada",43.6532,-79.3832],
    ["Tokyo","Japan",35.6762,139.6503],
    ["Seoul","South Korea",37.5665,126.9780],
    ["Singapore","Singapore",1.3521,103.8198],
    ["Sydney","Australia",-33.8688,151.2093],
    ["Mumbai","India",19.0760,72.8777],
    ["São Paulo","Brazil",-23.5505,-46.6333],
    ["Moscow","Russia",55.7558,37.6173],
    ["Amsterdam","Netherlands",52.3676,4.9041],
    ["Madrid","Spain",40.4168,-3.7038],
    ["Rome","Italy",41.9028,12.4964]
  ];

  const AVATARS = ["🧑‍🚀","🦊","🐼","🦁","🐺","🐯","👽","🤖"];

  let db = null;
  let currentUser = null;
  let people = [];
  let peopleChannel = null;
  let mapInstance = null;
  let heartbeat = null;
  let refreshTimer = null;
  let markers = new Map();

  function addStyles() {
    if (document.getElementById("wt-people-style")) return;

    const style = document.createElement("style");
    style.id = "wt-people-style";
    style.textContent = `
      #wt-people-panel {
        position:fixed;z-index:9999;right:16px;bottom:18px;
        width:min(340px,calc(100vw - 32px));
        background:rgba(10,17,25,.96);color:#eef5f8;
        border:1px solid rgba(130,180,190,.22);
        border-radius:15px;padding:17px;
        font:14px/1.5 Arial,sans-serif;
        box-shadow:0 12px 40px #0008;
        backdrop-filter:blur(14px);
      }
      #wt-people-panel * {box-sizing:border-box}
      #wt-people-panel h3 {margin:0 0 5px;font-size:17px}
      #wt-people-panel p {color:#9eafb9;margin:0 0 13px;font-size:12px}
      #wt-people-panel input,
      #wt-people-panel select {
        width:100%;padding:11px;margin:5px 0 10px;
        color:#fff;background:#17232e;
        border:1px solid #344653;border-radius:8px;
        font-size:14px;
      }
      #wt-people-panel button,
      #wt-open-panel {
        border:0;border-radius:8px;padding:10px 13px;
        cursor:pointer;font-weight:600;
      }
      #wt-join {background:#b8e5d2;color:#10231d;width:100%}
      #wt-join:disabled {opacity:.6;cursor:wait}
      #wt-hide {background:#263744;color:#dce8ee;width:100%;margin-top:8px}
      #wt-status {font-size:12px;color:#9fb4bd;margin-top:9px}
      #wt-people-count {font-size:12px;color:#b8e5d2;margin-bottom:12px}
      #wt-open-panel {
        display:none;position:fixed;z-index:9998;
        right:16px;bottom:18px;
        background:#b8e5d2;color:#10231d;
      }
      #wt-person-card {
        display:none;position:fixed;z-index:10000;
        left:50%;top:50%;transform:translate(-50%,-50%);
        width:min(280px,calc(100vw - 40px));
        padding:18px;background:#101b25;color:white;
        border:1px solid #49616c;border-radius:14px;
        box-shadow:0 15px 50px #000a;text-align:center;
        font-family:Arial,sans-serif;
      }
      #wt-person-card .avatar {font-size:38px}
      #wt-person-card button {
        margin-top:12px;background:#263744;color:white;
        padding:9px 20px;border:0;border-radius:8px;
      }
      .wt-map-marker {
        display:flex;flex-direction:column;align-items:center;
        gap:3px;cursor:pointer;user-select:none;
      }
      .wt-avatar-marker {
        width:38px;height:38px;border-radius:50%;
        background:#152b31;border:2px solid #b8e5d2;
        display:flex;align-items:center;justify-content:center;
        font-size:21px;box-shadow:0 0 16px #78d7b877;
      }
      .wt-avatar-name {
        color:white;background:#101b25e8;
        border-radius:5px;padding:2px 5px;
        font:10px Arial,sans-serif;white-space:nowrap;
        max-width:110px;overflow:hidden;text-overflow:ellipsis;
      }
      @media(max-width:600px) {
        #wt-people-panel {right:10px;bottom:10px;width:min(310px,calc(100vw - 20px))}
        #wt-open-panel {right:10px;bottom:10px}
      }
    `;
    document.head.appendChild(style);
  }

  function addInterface() {
    if (document.getElementById("wt-people-panel")) return;

    const panel = document.createElement("section");
    panel.id = "wt-people-panel";
    panel.innerHTML = `
      <h3>People on WorldTrace</h3>
      <p>Meet people exploring the world.</p>
      <div id="wt-people-count">Connecting...</div>
      <input id="wt-name" maxlength="24" placeholder="Choose a nickname">
      <select id="wt-avatar">
        ${AVATARS.map((a,i) => `<option value="${i}">${a}</option>`).join("")}
      </select>
      <input id="wt-city-search" placeholder="Search your city">
      <select id="wt-city"></select>
      <button id="wt-join">Join the globe</button>
      <button id="wt-hide">Hide my character</button>
      <div id="wt-status">Choose a city to get started.</div>
    `;
    document.body.appendChild(panel);

    const openButton = document.createElement("button");
    openButton.id = "wt-open-panel";
    openButton.textContent = "My WorldTrace";
    document.body.appendChild(openButton);

    openButton.addEventListener("click", () => {
      panel.style.display = "block";
      openButton.style.display = "none";
    });

    const card = document.createElement("div");
    card.id = "wt-person-card";
    card.innerHTML = `
      <div class="avatar" id="wt-card-avatar"></div>
      <h3 id="wt-card-name"></h3>
      <p id="wt-card-city"></p>
      <button id="wt-card-close">Close</button>
    `;
    document.body.appendChild(card);

    document.getElementById("wt-city-search")
      .addEventListener("input", renderCities);
    document.getElementById("wt-join")
      .addEventListener("click", join);
    document.getElementById("wt-hide")
      .addEventListener("click", hide);
    document.getElementById("wt-card-close")
      .addEventListener("click", () => card.style.display = "none");

    renderCities();
  }

  function renderCities() {
    const search = document.getElementById("wt-city-search").value.toLowerCase();
    const select = document.getElementById("wt-city");
    const previous = select.value;

    const filtered = CITIES
      .map((city,index) => ({city,index}))
      .filter(item => `${item.city[0]} ${item.city[1]}`.toLowerCase().includes(search));

    select.replaceChildren();

    if (!filtered.length) {
      const option = document.createElement("option");
      option.textContent = "No matching city";
      option.value = "";
      select.appendChild(option);
      return;
    }

    filtered.forEach(({city,index}) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = `${city[0]}, ${city[1]}`;
      select.appendChild(option);
    });

    if (filtered.some(item => String(item.index) === previous)) {
      select.value = previous;
    }
  }

  function status(message) {
    const el = document.getElementById("wt-status");
    if (el) el.textContent = message;
  }

  async function connect() {
    if (!window.supabase) {
      await new Promise((resolve,reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
        script.onload = resolve;
        script.onerror = () => reject(new Error("Supabase library failed to load"));
        document.head.appendChild(script);
      });
    }

    db = window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);

    let {data,error} = await db.auth.getSession();
    if (error) throw error;

    if (!data.session) {
      const result = await db.auth.signInAnonymously();
      if (result.error) throw result.error;
      data = {session:result.data.session};
    }

    if (!data.session) throw new Error("No authenticated session");
    currentUser = data.session.user;
  }

  async function join() {
    const button = document.getElementById("wt-join");

    try {
      if (!currentUser) throw new Error("User is not connected");

      const name = document.getElementById("wt-name").value.trim();
      const avatarIndex = Number(document.getElementById("wt-avatar").value);
      const cityIndex = Number(document.getElementById("wt-city").value);
      const city = CITIES[cityIndex];

      if (!name) return status("Please choose a nickname.");
      if (!city) return status("Please select a city.");

      button.disabled = true;
      button.textContent = "Joining...";
      status("Joining WorldTrace...");

      const profile = {
        user_id:currentUser.id,
        display_name:name,
        avatar:AVATARS[avatarIndex] || AVATARS[0],
        city:city[0],
        country:city[1],
        latitude:city[2],
        longitude:city[3],
        is_visible:true,
        last_seen:new Date().toISOString()
      };

      const {error} = await db
        .from("worldtrace_users")
        .upsert(profile,{onConflict:"user_id"});

      if (error) throw error;

      document.getElementById("wt-people-panel").style.display = "none";
      document.getElementById("wt-open-panel").style.display = "block";
      status("Your character is now on the map.");

      await loadPeople();

    } catch(error) {
      console.error("WorldTrace join error:",error);
      status(error.message || "Could not join. Please try again.");
    } finally {
      button.disabled = false;
      button.textContent = "Join the globe";
    }
  }

  async function hide() {
    if (!currentUser || !db) return;

    try {
      const {error} = await db
        .from("worldtrace_users")
        .update({is_visible:false})
        .eq("user_id",currentUser.id);

      if (error) throw error;

      document.getElementById("wt-people-panel").style.display = "block";
      document.getElementById("wt-open-panel").style.display = "none";
      status("Your character is hidden.");

      await loadPeople();

    } catch(error) {
      console.error("WorldTrace hide error:",error);
      status("Could not hide your character.");
    }
  }

  async function loadPeople() {
    if (!db) return;

    const cutoff = new Date(Date.now() - 5 * 60 * 1000).toISOString();

    const {data,error} = await db
      .from("worldtrace_users")
      .select("user_id,display_name,avatar,city,country,latitude,longitude,last_seen")
      .eq("is_visible",true)
      .gt("last_seen",cutoff);

    if (error) {
      console.error("WorldTrace people error:",error);
      return;
    }

    people = (data || []).filter(person =>
      Number.isFinite(Number(person.latitude)) &&
      Number.isFinite(Number(person.longitude))
    );

    updateCount();
    updateMapMarkers();
  }

  function updateCount() {
    const el = document.getElementById("wt-people-count");
    if (el) el.textContent = `${people.length} active recently`;
  }

  function showPerson(person) {
    document.getElementById("wt-card-avatar").textContent = person.avatar || "🧑‍🚀";
    document.getElementById("wt-card-name").textContent = person.display_name || "Explorer";
    document.getElementById("wt-card-city").textContent =
      `${person.city || ""}, ${person.country || ""} · City-level location`;
    document.getElementById("wt-person-card").style.display = "block";
  }

  function createMarker(person) {
    const wrap = document.createElement("div");
    wrap.className = "wt-map-marker";

    const avatar = document.createElement("div");
    avatar.className = "wt-avatar-marker";
    avatar.textContent = person.avatar || "🧑‍🚀";

    const label = document.createElement("div");
    label.className = "wt-avatar-name";
    label.textContent = person.display_name || "Explorer";

    wrap.append(avatar,label);

    wrap.addEventListener("click",event => {
      event.stopPropagation();
      showPerson(person);
    });

    return new maplibregl.Marker({
      element:wrap,
      anchor:"bottom"
    }).setLngLat([
      Number(person.longitude),
      Number(person.latitude)
    ]).addTo(mapInstance);
  }

  function updateMapMarkers() {
    if (!mapInstance || !window.maplibregl) return;

    const activeIds = new Set();

    people.forEach(person => {
      const id = person.user_id;
      activeIds.add(id);

      const existing = markers.get(id);

      if (existing) {
        existing.setLngLat([
          Number(person.longitude),
          Number(person.latitude)
        ]);

        const element = existing.getElement();
        const avatar = element.querySelector(".wt-avatar-marker");
        const label = element.querySelector(".wt-avatar-name");

        if (avatar) avatar.textContent = person.avatar || "🧑‍🚀";
        if (label) label.textContent = person.display_name || "Explorer";

        element.onclick = event => {
          event.stopPropagation();
          showPerson(person);
        };
      } else {
        markers.set(id,createMarker(person));
      }
    });

    for (const [id,marker] of markers.entries()) {
      if (!activeIds.has(id)) {
        marker.remove();
        markers.delete(id);
      }
    }
  }

  function attachMap(map) {
    if (!map || !window.maplibregl) {
      console.error("WorldTrace: MapLibre map is not available.");
      return;
    }

    mapInstance = map;
    updateMapMarkers();
  }

  function subscribe() {
    if (peopleChannel) db.removeChannel(peopleChannel);

    peopleChannel = db
      .channel("worldtrace-people")
      .on(
        "postgres_changes",
        {event:"*",schema:"public",table:"worldtrace_users"},
        () => loadPeople()
      )
      .subscribe();
  }

  async function beat() {
    if (!currentUser || !db) return;

    try {
      const {error} = await db
        .from("worldtrace_users")
        .update({last_seen:new Date().toISOString()})
        .eq("user_id",currentUser.id)
        .eq("is_visible",true);

      if (error) console.error("WorldTrace heartbeat error:",error);
    } catch(error) {
      console.error("WorldTrace heartbeat error:",error);
    }
  }

  async function start() {
    addStyles();
    addInterface();

    try {
      status("Connecting to WorldTrace...");
      await connect();

      if (window.worldTraceMap) {
        attachMap(window.worldTraceMap);
      }

      window.addEventListener("worldtrace-map-ready",() => {
        if (window.worldTraceMap) attachMap(window.worldTraceMap);
      });

      await loadPeople();
      subscribe();

      if (heartbeat) clearInterval(heartbeat);
      heartbeat = setInterval(beat,60000);

      if (refreshTimer) clearInterval(refreshTimer);
      refreshTimer = setInterval(loadPeople,60000);

      const {data,error} = await db
        .from("worldtrace_users")
        .select("display_name,avatar,city,is_visible")
        .eq("user_id",currentUser.id)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        document.getElementById("wt-name").value = data.display_name || "";
        document.getElementById("wt-avatar").value =
          Math.max(0,AVATARS.indexOf(data.avatar));

        const cityIndex = CITIES.findIndex(city => city[0] === data.city);
        if (cityIndex >= 0) {
          document.getElementById("wt-city").value = String(cityIndex);
        }

        if (data.is_visible) {
          document.getElementById("wt-people-panel").style.display = "none";
          document.getElementById("wt-open-panel").style.display = "block";
          status("Connected. Your character is on the map.");
        } else {
          status("Your character is hidden. Join again to appear.");
        }
      } else {
        status("Connected. Choose your city to join.");
      }

    } catch(error) {
      console.error("WorldTrace connection error:",error);
      status(error.message || "Connection failed. Check your Supabase settings.");
    }
  }

  window.worldTraceAttachMap = attachMap;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded",start);
  } else {
    start();
  }
})();

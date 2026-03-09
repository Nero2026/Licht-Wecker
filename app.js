const API_BASE = "https://licht-wecker-worker.example.workers.dev"
const POLL_MS = 30000

const elements = {
  alarmTime: document.getElementById("alarmTime"),
  alarmPreview: document.getElementById("alarmPreview"),
  saveBtn: document.getElementById("saveBtn"),
  clearBtn: document.getElementById("clearBtn")
}

function formatTime(value) {
  if (!value) return "--:--"
  const [hour, minute] = value.split(":")
  return `${hour}:${minute}`
}

function renderAlarm(alarm) {
  const time = alarm && alarm.time ? alarm.time : elements.alarmTime.value
  elements.alarmPreview.textContent = formatTime(time)

  if (alarm && alarm.time) {
    elements.alarmTime.value = alarm.time
  }
}

async function api(path, init = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init.headers || {})
    }
  })

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    const error = payload.error || `HTTP ${response.status}`
    throw new Error(error)
  }

  return response.json()
}

async function loadAlarm() {
  try {
    const payload = await api("/api/alarm")
    renderAlarm(payload)
  } catch {
    renderAlarm(null)
  }
}

async function saveAlarm() {
  const time = elements.alarmTime.value
  if (!time) return

  elements.saveBtn.disabled = true
  try {
    const payload = await api("/api/alarm", {
      method: "POST",
      body: JSON.stringify({ time })
    })
    renderAlarm(payload)
  } catch {
    // UI bleibt absichtlich still.
  } finally {
    elements.saveBtn.disabled = false
  }
}

async function clearAlarm() {
  elements.clearBtn.disabled = true
  try {
    const payload = await api("/api/alarm", { method: "DELETE" })
    renderAlarm(payload)
  } catch {
    // UI bleibt absichtlich still.
  } finally {
    elements.clearBtn.disabled = false
  }
}

elements.alarmTime.addEventListener("input", () => {
  elements.alarmPreview.textContent = formatTime(elements.alarmTime.value)
})

elements.saveBtn.addEventListener("click", saveAlarm)
elements.clearBtn.addEventListener("click", clearAlarm)

renderAlarm(null)
loadAlarm()
setInterval(loadAlarm, POLL_MS)

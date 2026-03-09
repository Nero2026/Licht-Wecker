const API_BASE = "https://licht-wecker-worker.example.workers.dev"
const POLL_MS = 30000
const WHEEL_ITEM_HEIGHT = 52

const elements = {
  pickerFrame: document.getElementById("pickerFrame"),
  hourWheel: document.getElementById("hourWheel"),
  minuteWheel: document.getElementById("minuteWheel"),
  alarmPreview: document.getElementById("alarmPreview"),
  saveBtn: document.getElementById("saveBtn"),
  clearBtn: document.getElementById("clearBtn")
}

const wheelState = {
  hour: "07",
  minute: "00"
}

function renderAlarm(alarm) {
  const time = alarm && alarm.time ? alarm.time : getSelectedTime()
  setSelectedTime(time)
  elements.alarmPreview.textContent = formatTime(time)
  elements.pickerFrame.classList.toggle("active", Boolean(alarm && alarm.enabled))
}

function formatTime(value) {
  if (!value) return "--:--"
  const [hour, minute] = value.split(":")
  return `${hour}:${minute}`
}

function getSelectedTime() {
  return `${wheelState.hour}:${wheelState.minute}`
}

function buildWheel(column, count, type) {
  const fragment = document.createDocumentFragment()
  for (let index = 0; index < count; index += 1) {
    const item = document.createElement("button")
    item.type = "button"
    item.className = "wheelItem"
    item.textContent = String(index).padStart(2, "0")
    item.dataset.value = item.textContent
    item.dataset.type = type
    item.addEventListener("click", () => setWheelValue(type, item.dataset.value, true))
    fragment.appendChild(item)
  }
  column.replaceChildren(fragment)
}

function setWheelValue(type, value, shouldScroll = false) {
  wheelState[type] = value
  const column = type === "hour" ? elements.hourWheel : elements.minuteWheel
  const items = column.querySelectorAll(".wheelItem")
  items.forEach((item, index) => {
    const isActive = item.dataset.value === value
    item.classList.toggle("active", isActive)
    if (isActive && shouldScroll) {
      column.scrollTo({ top: index * WHEEL_ITEM_HEIGHT, behavior: "smooth" })
    }
  })
  elements.alarmPreview.textContent = getSelectedTime()
}

function setSelectedTime(time) {
  const [hour = "07", minute = "00"] = String(time || "07:00").split(":")
  setWheelValue("hour", hour.padStart(2, "0"))
  setWheelValue("minute", minute.padStart(2, "0"))
}

function bindWheelScroll(column, type) {
  let timer = null
  column.addEventListener("scroll", () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      const index = Math.round(column.scrollTop / WHEEL_ITEM_HEIGHT)
      const item = column.querySelectorAll(".wheelItem")[index]
      if (!item) return
      setWheelValue(type, item.dataset.value)
      column.scrollTo({ top: index * WHEEL_ITEM_HEIGHT, behavior: "smooth" })
    }, 60)
  })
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
  const time = getSelectedTime()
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

elements.saveBtn.addEventListener("click", saveAlarm)
elements.clearBtn.addEventListener("click", clearAlarm)

buildWheel(elements.hourWheel, 24, "hour")
buildWheel(elements.minuteWheel, 60, "minute")
bindWheelScroll(elements.hourWheel, "hour")
bindWheelScroll(elements.minuteWheel, "minute")
setSelectedTime("07:00")
loadAlarm()
setInterval(loadAlarm, POLL_MS)

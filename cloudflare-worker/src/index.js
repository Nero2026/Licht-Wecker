const corsHeaders = {
  "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400",
  "cache-control": "no-store",
  "content-type": "application/json; charset=utf-8"
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("origin") || ""
    const headers = buildCorsHeaders(env, origin)

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers })
    }

    if (!isOriginAllowed(env, origin)) {
      return json({ error: "origin_forbidden" }, 403, headers)
    }

    const url = new URL(request.url)
    if (url.pathname === "/api/alarm" && request.method === "GET") {
      return handleGetAlarm(env, headers)
    }

    if (url.pathname === "/api/alarm" && request.method === "POST") {
      return handleSetAlarm(request, env, headers)
    }

    if (url.pathname === "/api/alarm" && request.method === "DELETE") {
      return handleDeleteAlarm(env, headers)
    }

    return json({ error: "not_found" }, 404, headers)
  },

  async scheduled(_event, env) {
    const alarm = await readAlarm(env)
    if (!alarm.enabled || !alarm.nextTriggerAt) {
      return
    }

    const now = Date.now()
    const dueAt = Date.parse(alarm.nextTriggerAt)
    if (!Number.isFinite(dueAt) || dueAt > now) {
      return
    }

    const shelly = await switchShellyOn(env)
    const nextAlarm = {
      ...alarm,
      enabled: false,
      lastTriggeredAt: new Date(now).toISOString(),
      nextTriggerAt: null,
      shellyStatus: shelly
    }

    await env.ALARM_STATE.put("alarm", JSON.stringify(nextAlarm))
  }
}

async function handleGetAlarm(env, headers) {
  const alarm = await readAlarm(env)
  const shellyStatus = await safeFetchShellyStatus(env)
  return json({ ...alarm, shellyStatus }, 200, headers)
}

async function handleSetAlarm(request, env, headers) {
  const body = await request.json().catch(() => null)
  const time = String(body && body.time ? body.time : "").trim()
  if (!/^\d{2}:\d{2}$/.test(time)) {
    return json({ error: "invalid_time" }, 400, headers)
  }

  const timezone = String(env.DEFAULT_TIMEZONE || "Europe/Zurich")
  const now = Date.now()
  const nextTriggerAt = computeNextOccurrence(time, timezone, now)
  const alarm = {
    time,
    timezone,
    enabled: true,
    nextTriggerAt,
    lastTriggeredAt: null
  }

  await env.ALARM_STATE.put("alarm", JSON.stringify(alarm))
  const shellyStatus = await safeFetchShellyStatus(env)
  return json({ ...alarm, shellyStatus }, 200, headers)
}

async function handleDeleteAlarm(env, headers) {
  const previous = await readAlarm(env)
  const alarm = {
    time: previous.time || "07:00",
    timezone: previous.timezone || String(env.DEFAULT_TIMEZONE || "Europe/Zurich"),
    enabled: false,
    nextTriggerAt: null,
    lastTriggeredAt: previous.lastTriggeredAt || null
  }

  await env.ALARM_STATE.put("alarm", JSON.stringify(alarm))
  const shellyStatus = await safeFetchShellyStatus(env)
  return json({ ...alarm, shellyStatus }, 200, headers)
}

async function readAlarm(env) {
  const raw = await env.ALARM_STATE.get("alarm")
  if (!raw) {
    return {
      time: "07:00",
      timezone: String(env.DEFAULT_TIMEZONE || "Europe/Zurich"),
      enabled: false,
      nextTriggerAt: null,
      lastTriggeredAt: null
    }
  }

  try {
    return JSON.parse(raw)
  } catch {
    return {
      time: "07:00",
      timezone: String(env.DEFAULT_TIMEZONE || "Europe/Zurich"),
      enabled: false,
      nextTriggerAt: null,
      lastTriggeredAt: null
    }
  }
}

function computeNextOccurrence(time, timezone, nowMs) {
  const [targetHour, targetMinute] = time.split(":").map(Number)
  const nowLocal = getZonedParts(new Date(nowMs), timezone)

  const todayCandidate = zonedDateTimeToUtc(
    {
      year: nowLocal.year,
      month: nowLocal.month,
      day: nowLocal.day,
      hour: targetHour,
      minute: targetMinute
    },
    timezone
  )

  let next = todayCandidate
  if (next <= nowMs) {
    const tomorrow = addCivilDays(nowLocal.year, nowLocal.month, nowLocal.day, 1)
    next = zonedDateTimeToUtc(
      {
        year: tomorrow.year,
        month: tomorrow.month,
        day: tomorrow.day,
        hour: targetHour,
        minute: targetMinute
      },
      timezone
    )
  }

  return new Date(next).toISOString()
}

function addCivilDays(year, month, day, amount) {
  const date = new Date(Date.UTC(year, month - 1, day))
  date.setUTCDate(date.getUTCDate() + amount)
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate()
  }
}

function zonedDateTimeToUtc(input, timezone) {
  let guess = Date.UTC(input.year, input.month - 1, input.day, input.hour, input.minute, 0)
  for (let index = 0; index < 4; index += 1) {
    const current = getZonedParts(new Date(guess), timezone)
    const currentUtc = Date.UTC(
      current.year,
      current.month - 1,
      current.day,
      current.hour,
      current.minute,
      current.second
    )
    const targetUtc = Date.UTC(input.year, input.month - 1, input.day, input.hour, input.minute, 0)
    guess += targetUtc - currentUtc
  }
  return guess
}

function getZonedParts(date, timezone) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  })

  const parts = formatter.formatToParts(date)
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second)
  }
}

async function fetchShellyStatus(env) {
  const baseUrl = String(env.SHELLY_PROXY_URL || "").replace(/\/+$/, "")
  const deviceKey = String(env.SHELLY_DEVICE_KEY || "test-shelly")
  if (!baseUrl) {
    return { online: false, on: false }
  }

  const response = await fetch(`${baseUrl}/api/${encodeURIComponent(deviceKey)}/status`, {
    method: "GET",
    headers: { "cache-control": "no-store" }
  })

  if (!response.ok) {
    return { online: false, on: false }
  }

  return response.json()
}

async function safeFetchShellyStatus(env) {
  try {
    return await fetchShellyStatus(env)
  } catch {
    return { online: false, on: false }
  }
}

async function switchShellyOn(env) {
  const baseUrl = String(env.SHELLY_PROXY_URL || "").replace(/\/+$/, "")
  const deviceKey = String(env.SHELLY_DEVICE_KEY || "test-shelly")
  if (!baseUrl) {
    throw new Error("missing_SHELLY_PROXY_URL")
  }

  const response = await fetch(`${baseUrl}/api/${encodeURIComponent(deviceKey)}/on`, {
    method: "GET",
    headers: { "cache-control": "no-store" }
  })

  if (!response.ok) {
    throw new Error(`shelly_http_${response.status}`)
  }

  return response.json()
}

function buildCorsHeaders(env, origin) {
  return {
    ...corsHeaders,
    "access-control-allow-origin": isOriginAllowed(env, origin) ? (origin || "*") : "null"
  }
}

function isOriginAllowed(env, origin) {
  const allowed = String(env.ALLOWED_ORIGIN || "").trim()
  if (!allowed) return true
  if (!origin) return true
  return origin === allowed
}

function json(payload, status, headers) {
  return new Response(JSON.stringify(payload), { status, headers })
}
